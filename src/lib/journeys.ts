// Motor del planificador: las formas de ir de A a B con hasta tres micros o
// trenes (dos cambios), comparadas por lo que demoran, lo que se camina, los
// cambios y el pasaje.
//
// Es una búsqueda por rondas, como RAPTOR (el método de las apps de
// transporte): la ronda k encuentra lo que se alcanza con k micros. En cada
// paradero se guardan solo las llegadas que no pierden en todo contra otra
// (antes, caminando menos, con menos micros o más barato), y al final quedan
// las opciones que ganan en algo, más alguna parecida con otras líneas.
//
// - Las micros que van del mismo paradero al mismo paradero son un solo
//   tramo («10A, 11E, 16H y 12 más»): se espera a la primera que pase de las
//   que conviene tomar y se va lo que tarda en promedio la que llega, pesada
//   por la parte de las veces que pasa primero cada una. Cuáles conviene
//   tomar y cuánto se espera lo dice src/lib/common-lines.ts (la estrategia
//   óptima, con los intervalos de cada línea ajustados por su media y su
//   variación): una que tarda más arriba que lo que cuesta esperar a las más
//   rápidas no se junta. Las que tardan bastante más, se dicen.
// - El Biotrén y la 201 van con su horario (src/lib/trip-times.ts): la espera
//   es lo que falta para la próxima salida desde ese paradero a la hora en que
//   se llega, y L2 con L1 en Concepción es un solo pasaje (src/lib/trip-fares.ts).
// - Lo que se camina, por calles (src/lib/street-walk.ts), lo decide el costo
//   de cada opción, como el resto: un minuto a pie pesa como 1,5 a 2 arriba
//   (src/lib/journey-cost.ts). La búsqueda mira paraderos hasta WALK_REACH_M
//   de A y de B y cambios hasta TRANSFER_REACH_M: es hasta dónde mirar, no un
//   tope de lo que se camina.
// - Una línea sin GPS (la 302 y la 304) o sin datos del recolector se ordena
//   con una velocidad de respaldo y la opción sale «sin medición»: ese número
//   nunca se muestra.
// - Una micro solo se toma si a esa hora corre (sus `serviceSpans`, como
//   «Operando ahora»): la búsqueda puede ser para otra hora u otro día
//   (src/lib/journey-when.ts). Las que van de A a B pero no corren se dicen.
// - Con «Ahora» (`live`): los tramos de la franja de ahora llevan el taco de
//   hoy (src/lib/today-traffic.ts) y no se sube ni se baja en un paradero que
//   el GPS ve que esa línea se está saltando hoy (/api/detours) o que un aviso
//   de desvío vigente dice que no pasa. Las que irían
//   directo pero se saltan el paradero se dicen.
//   Una línea que los detectores del recolector dicen que no pasa ahora
//   (/api/anomalies: ninguna micro cruza la mitad de su recorrido en mucho
//   más que su intervalo común) no tiene espera conocida en la franja de
//   ahora: su espera media de siempre ya no vale. Se ordena como una espera
//   sin medir y el tramo dice cuánto lleva sin pasar; si la llegada en vivo
//   anuncia una micro suya que se alcanza, la espera es hasta ella.
// - A cualquier hora (`bypassed`): no se sube ni se baja en un paradero por
//   donde las micros de esa línea van por otra calle desde hace días
//   (/api/bypassed-stops): el recorrido oficial ya no calza con la calle. Las
//   que irían directo pero no pasan por ese paradero también se dicen.
//
// Todo corre en el navegador: A y B no salen a ningún servicio.

import { distanceMeters, type LatLng } from '@/lib/geo';
import { WALK_M_PER_MIN, walkingMinutes } from '@/lib/nearby';
import {
  PLANNER_RADIUS_M,
  PLANNER_WIDE_RADIUS_M,
  kmAlong,
  legsOf,
  planTrips,
  type PlannedTrip,
} from '@/lib/planner';
import { chileClock, isChileHoliday } from '@/lib/chile-time';
import { isRouteOperatingAt, isRouteOperatingAtClock } from '@/lib/operating-hours';
import { DEFAULT_WALK_FACTOR, ESTIMATED_WALK, type StreetWalk } from '@/lib/street-walk';
import { WALK_LINK_MAX_M, WALK_RINGS_M } from '@/lib/walk-codec';
import { freshSpeeds, todayPatternTimes } from '@/lib/today-traffic';
import {
  FARE_INTEGRATIONS,
  FARE_SYSTEMS,
  adultLegFare,
  fareSystem,
  tripFare,
  type FareSystem,
  type TripFare,
} from '@/lib/trip-fares';
import { CENTRAL_WEIGHTS, COST_WEIGHTS, OUTSIDE_WEIGHTS, journeyCost, journeyCosts, type CostParts } from '@/lib/journey-cost';
import { FirstOfSteps, attractiveCount, fitHeadway, meanWait, type HeadwayFit } from '@/lib/common-lines';
import {
  LATE_WAIT_FACTOR,
  MAX_SCHEDULE_WAIT_MIN,
  MIN_MEASURED_SHARE,
  SCHEDULE_MARGIN_MIN,
  UNKNOWN_WAIT_MIN,
  estimatedPatternTimes,
  gpsPatternTimes,
  legQuality,
  measuredShare,
  scheduledRuns,
  serviceDayOf,
  tripTimeOf,
  type LegTime,
  type PatternTimes,
  type ScheduledRun,
  type TripTime,
} from '@/lib/trip-times';
import type { BusSpeeds } from '@/lib/bus-speeds';
import type { TravelTimes } from '@/realtime/travel-times';
import type { LatLngTuple, Route, Stop } from '@/types/transport';
import type { DirectionId } from '@/types/ui-contracts';

/** Hasta tres micros o trenes: dos cambios. */
export const MAX_RIDES = 3;
/**
 * Hasta dónde se buscan paraderos a pie de A y de B: hasta donde se midió el
 * rodeo de las calles (el último anillo de WALK_RINGS_M). No es un tope de lo
 * que se camina (eso lo decide el costo de cada opción), sino hasta dónde
 * mirar: en el banco de 448 búsquedas (11-12-2026), mirar hasta 3 km no cambió
 * ninguna recomendada, y con 1 km (y cambios de 400 m) la recomendada era otra
 * en 51.
 */
export const WALK_REACH_M: number = WALK_RINGS_M[WALK_RINGS_M.length - 1];
/** Cambios a pie: hasta donde llegan los metros exactos por calles entre paraderos (WALK_LINK_MAX_M). */
export const TRANSFER_REACH_M = WALK_LINK_MAX_M;
/** Para comparar con ir todo a pie, el rodeo de A a B lo dan los paraderos a esto o menos de A y de B. */
const ON_FOOT_STOP_M = 400;
/** Cuántas opciones se muestran como mucho. */
export const MAX_JOURNEYS = 8;

/** Velocidad de respaldo (sin GPS), solo para ordenar: nunca se muestra. */
const URBAN_FALLBACK_KMH = 17;
const INTERURBAN_FALLBACK_KMH = 28;
/** Una línea sin espera medida, en las cuentas de las líneas juntas: al azar, como si se esperara UNKNOWN_WAIT_MIN. */
const UNKNOWN_HEADWAY = fitHeadway(UNKNOWN_WAIT_MIN * 60, 1);
/** Al elegir con cuáles de las líneas de un tramo quedarse, un minuto esperando pesa como en el costo del medio de journey-cost.ts. */
export const WAIT_WEIGHT = CENTRAL_WEIGHTS.outside;
/** Una de las juntas «tarda bastante más» desde esto. */
const SLOWER_MIN_S = 300;
const SLOWER_SHARE = 0.25;
/** Ninguna opción pasa de esto, ni de 1,4 veces la más rápida más 15 min. */
const MAX_TRIP_MIN = 300;
/** Cada cuánto se mira si una micro corre al subirse (minutos), hasta MAX_TRIP_MIN. */
const RUN_SLOT_MIN = 5;
const RUN_SLOTS = MAX_TRIP_MIN / RUN_SLOT_MIN + 1;
const BOUND_SHARE = 1.4;
const BOUND_MIN = 15;
/** Para descartar antes: nada llega a B más rápido que esto en línea recta (60 km/h). */
const MAX_M_PER_MIN = 1000;
// Dentro de la búsqueda, dos llegadas casi iguales cuentan como iguales.
const BAG_EPS_MIN = 0.2;
const BAG_EPS_M = 25;
/** Al elegir qué mostrar, dos costos a menos de esto son iguales: los minutos son estimados. */
export const SHOW_EPS_MIN = 2;
/** Sin medición se muestran pocas: no dicen cuánto demoran. */
const MAX_ESTIMATED = 3;
/**
 * Otra forma de partir puede costar, con los pesos del medio, hasta esto más
 * que la de menor costo: un cuarto de lo que tarda la más rápida y 5 min. Se
 * mide con el costo para que caminar o esperar pesen lo mismo que en todo lo demás.
 */
export const ALTERNATIVE_SHARE = 0.25;
export const ALTERNATIVE_MIN = 5;

/** Menos que esto a pie es «junto al paradero»: no suma minutos. */
const AT_STOP_M = 15;

const SYSTEMS = FARE_SYSTEMS.length;
const SYSTEM_INDEX = new Map(FARE_SYSTEMS.map((system, i) => [system, i]));

/** Un tramo de micro o tren de una opción. */
export interface JourneyLeg {
  /** La línea que más pasa del tramo (o la del horario), con su subida y bajada. */
  trip: PlannedTrip;
  /** Las otras que hacen el mismo tramo: suben y bajan en los mismos paraderos. */
  also: Route[];
  /** De las juntas, las que tardan bastante más en ese tramo. */
  slower: { route: Route; extraMin: number }[];
  time: LegTime;
  /** El 70 % o más de sus tramos medidos (o con horario). */
  measured: boolean;
}

export interface Journey {
  /** Identifica la opción (pase abierto): sentidos, subidas y bajadas. */
  key: string;
  legs: JourneyLeg[];
  /** Metros a pie entre la bajada de cada tramo y la subida del siguiente (0: el mismo paradero). */
  transfers: number[];
  walkMeters: number;
  /** Minutos; null si algún tramo no tiene medición (la opción queda sin minutos). */
  time: TripTime | null;
  /** Minutos con que se ordena, también sin medición (con la velocidad de respaldo). */
  estimateMin: number;
  fare: TripFare;
}

export interface JourneyPlan {
  /** De la más rápida a la más lenta; las sin medición al final. */
  journeys: Journey[];
  /** Pasan cerca de A y de B, pero solo en el orden contrario (si ninguna va sin cambios). */
  oppositeOnly: Route[];
  /**
   * Sin ninguna opción: las líneas con horario (Biotrén, 201) que van de A a
   * B pero no salen en las próximas MAX_SCHEDULE_WAIT_MIN (de noche, un festivo).
   */
  notRunning: Route[];
  /** Con «Ahora»: las que van de A a B sin cambiar pero hoy se saltan ese paradero, según el GPS (y no salen en ninguna opción). */
  skipping: Route[];
  /** Las que van de A a B sin cambiar pero no pasan por ese paradero porque sus micros van por otra calle (y no salen en ninguna opción). */
  bypassing: Route[];
  /**
   * Ir todo a pie de A a B (`onFootMeters`: la línea recta por el rodeo de las
   * calles que miden los paraderos más cercanos a A y a B), si con alguno de
   * los pesos de COST_WEIGHTS es lo mejor o casi (por SHOW_EPS_MIN) contra las
   * opciones, o si les ganó a todas; null si no o si no hubo con qué
   * compararlo. No es una fila: se dice aparte.
   */
  onFoot: { meters: number; minutes: number } | null;
  /** true si los metros a pie son por calles. */
  streets: boolean;
  /** Alguna opción tiene minutos. */
  timed: boolean;
}

/** Paraderos por donde un sentido de una línea no pasa (como los mandan /api/detours y /api/bypassed-stops). */
export interface SkippedStops {
  /** Código de la línea («14ZU»). */
  route: string;
  directionId: 0 | 1;
  /** stop_id del GTFS, sin el prefijo del visor. */
  stops: readonly string[];
}

/** Un sentido de una línea del visor que no pasa ahora (/api/anomalies, src/lib/anomalies.ts). */
export interface StalledLine {
  routeId: string;
  directionId: 0 | 1;
  /** Minutos sin cruzar la mitad de su recorrido. */
  minutes: number;
}

/** Lo de hoy que solo vale con «Ahora». */
export interface JourneyLive {
  /** Velocidad de la última hora (/api/speeds): el taco de hoy. */
  speeds: BusSpeeds | null;
  /** Paraderos que una línea se está saltando hoy: los que ve el GPS (/api/detours) y los de un aviso de desvío vigente. */
  detours: readonly SkippedStops[];
  /** Los sentidos que no pasan ahora, según los detectores: sin espera conocida en la franja de ahora. */
  stalled?: readonly StalledLine[];
}

export interface JourneyQuery {
  origin: LatLng;
  destination: LatLng;
  routes: readonly Route[];
  walk?: StreetWalk;
  travel: TravelTimes | null;
  now: Date;
  live?: JourneyLive | null;
  /** Paraderos por donde una línea no pasa porque sus micros van por otra calle desde hace días: valen a cualquier hora. */
  bypassed?: readonly SkippedStops[];
}

interface Pattern {
  route: Route;
  directionId: DirectionId | null;
  key: string;
  destination: string;
  stops: readonly Stop[];
  path: readonly LatLngTuple[];
  /** Índice del motor de cada paradero. */
  at: Int32Array;
  /** Kilómetros acumulados en línea recta entre paraderos seguidos. */
  km: Float64Array;
  system: FareSystem;
  sys: number;
  travelKey: string | null;
  fallbackKmh: number;
}

interface Network {
  key: string;
  stops: Stop[];
  patterns: Pattern[];
  /**
   * Tres números al azar por sentido: un grupo de sentidos se reconoce por el
   * o exclusivo de los suyos (uno da su clave y dos la comprueban).
   */
  hashes: Uint32Array[];
  /** Sentidos que pasan por cada paradero: de atStart[s] a atStart[s + 1]. */
  atStart: Int32Array;
  atPattern: Int32Array;
  atPos: Int32Array;
  cells: Map<string, number[]>;
  scratch: Scratch;
  /** Los tramos en micro de la búsqueda en curso. */
  hopPool: HopPool;
  /**
   * Minutos por sentido y franja de los últimos datos del recolector (y sin
   * datos), y la espera de cada grupo de líneas juntas por franja.
   */
  times: { travel: TravelTimes | null; byKey: Map<number, PatternTimes>; groups: GroupTable; steps: FirstOfSteps };
}

/** Cuántos sentidos guarda, sumando todos sus grupos, la tabla de esperas antes de empezar de nuevo. */
const MAX_GROUP_ENTRIES = 1 << 19;

/**
 * La primera que pase de cada grupo de sentidos ya contado, por franja: cuánto
 * se espera y la parte de cada uno. Una tabla abierta sobre arreglos, sin un
 * objeto por grupo; cada grupo se reconoce por dos huellas de sus sentidos
 * con su franja (`key`, de 30 bits, y `check`, de 53). Pasados
 * MAX_GROUP_ENTRIES sentidos guardados empieza de nuevo (`clearIfFull`, entre
 * tramos), así la memoria no crece sin tope.
 */
class GroupTable {
  private slots = new Int32Array(1 << 14);
  private keys = new Int32Array(1 << 12);
  private checks = new Float64Array(1 << 12);
  count = 0;
  /** Por grupo: la espera (s), y desde dónde y cuántos de sus sentidos en `members` y `shares`. */
  wait = new Float64Array(1 << 12);
  from = new Int32Array(1 << 12);
  size = new Int32Array(1 << 12);
  members = new Int32Array(1 << 15);
  shares = new Float64Array(1 << 15);
  private used = 0;

  /** El grupo con esas huellas, o −1. */
  find(key: number, check: number): number {
    const mask = this.slots.length - 1;
    for (let slot = key & mask; ; slot = (slot + 1) & mask) {
      const group = this.slots[slot] - 1;
      if (group < 0) return -1;
      if (this.keys[group] === key && this.checks[group] === check) return group;
    }
  }

  /** Guarda un grupo: sus `size` sentidos desde `first` en `ps`, con su parte en `shares` (desde 0). */
  add(key: number, check: number, wait: number, ps: ArrayLike<number>, first: number, shares: ArrayLike<number>, size: number): number {
    if (this.count === this.wait.length) {
      const grow = <T extends Int32Array | Float64Array>(array: T): T => {
        const grown = new (array.constructor as new (n: number) => T)(array.length * 2);
        grown.set(array);
        return grown;
      };
      this.keys = grow(this.keys);
      this.checks = grow(this.checks);
      this.wait = grow(this.wait);
      this.from = grow(this.from);
      this.size = grow(this.size);
    }
    if (this.used + size > this.members.length) {
      const length = Math.max(this.members.length * 2, this.used + size);
      const members = new Int32Array(length);
      members.set(this.members);
      this.members = members;
      const kept = new Float64Array(length);
      kept.set(this.shares);
      this.shares = kept;
    }
    const group = this.count++;
    this.keys[group] = key;
    this.checks[group] = check;
    this.wait[group] = wait;
    this.from[group] = this.used;
    this.size[group] = size;
    for (let i = 0; i < size; i++) {
      this.members[this.used + i] = ps[first + i];
      this.shares[this.used + i] = shares[i];
    }
    this.used += size;
    if (this.count * 2 > this.slots.length) this.rehash(this.slots.length * 2);
    else this.place(group);
    return group;
  }

  clearIfFull(): void {
    if (this.used <= MAX_GROUP_ENTRIES) return;
    this.count = 0;
    this.used = 0;
    this.slots.fill(0);
  }

  private place(group: number): void {
    const mask = this.slots.length - 1;
    let slot = this.keys[group] & mask;
    while (this.slots[slot] !== 0) slot = (slot + 1) & mask;
    this.slots[slot] = group + 1;
  }

  private rehash(length: number): void {
    this.slots = new Int32Array(length);
    for (let group = 0; group < this.count; group++) this.place(group);
  }
}

interface Scratch {
  gen: number;
  /** Por destino (paradero y sistema de pago): la vuelta en que se tocó, su primera micro en las de la vuelta y cuántas. */
  stamp: Int32Array;
  head: Int32Array;
  count: Int32Array;
  /** El último sentido anotado en cada destino y su micro: uno que pasa dos veces por ahí cuenta una vez. */
  lastPattern: Int32Array;
  lastEntry: Int32Array;
  /** Las micros de la vuelta: sentido, lo que tarda, si está medida y la siguiente del mismo destino. */
  entryPattern: Int32Array;
  entryRide: Float64Array;
  entryMeasured: Uint8Array;
  entryNext: Int32Array;
}

/** Un número al azar de 32 bits a partir de otro (splitmix32). */
/** Huella de unos sentidos (sus claves, en cualquier orden); 0 sin ninguno. */
function stalledSaltOf(keys: readonly string[]): number {
  if (keys.length === 0) return 0;
  let h = 0x811c9dc5;
  for (const char of [...keys].sort().join('|')) h = Math.imul(h ^ char.charCodeAt(0), 0x01000193);
  return mix32(h) | 1;
}

function mix32(x: number): number {
  let z = (x + 0x9e3779b9) | 0;
  z = Math.imul(z ^ (z >>> 16), 0x85ebca6b);
  z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35);
  return (z ^ (z >>> 16)) >>> 0;
}

const ENTRIES = 4096;

function growEntries(sc: Scratch): void {
  const size = sc.entryPattern.length * 2;
  const grow = <T extends Int32Array | Float64Array | Uint8Array>(old: T, make: (n: number) => T): T => {
    const next = make(size);
    next.set(old);
    return next;
  };
  sc.entryPattern = grow(sc.entryPattern, (n) => new Int32Array(n));
  sc.entryRide = grow(sc.entryRide, (n) => new Float64Array(n));
  sc.entryMeasured = grow(sc.entryMeasured, (n) => new Uint8Array(n));
  sc.entryNext = grow(sc.entryNext, (n) => new Int32Array(n));
}

// Celdas de ~450 m para buscar paraderos cerca.
const CELL_DEG = 0.005;
const cellKey = (latCell: number, lngCell: number) => `${latCell}:${lngCell}`;

function buildNetwork(routes: readonly Route[], key: string): Network {
  const stops: Stop[] = [];
  const index = new Map<string, number>();
  const patterns: Pattern[] = [];
  for (const route of routes) {
    const system = fareSystem(route);
    for (const leg of legsOf(route)) {
      if (leg.stops.length < 2) continue;
      const at = new Int32Array(leg.stops.length);
      const km = new Float64Array(leg.stops.length);
      leg.stops.forEach((stop, i) => {
        let k = index.get(stop.id);
        if (k === undefined) {
          k = stops.length;
          index.set(stop.id, k);
          stops.push(stop);
        }
        at[i] = k;
        if (i > 0) {
          const prev = leg.stops[i - 1];
          km[i] = km[i - 1] + distanceMeters([prev.lat, prev.lng], [stop.lat, stop.lng]) / 1000;
        }
      });
      patterns.push({
        route,
        directionId: leg.directionId,
        key: leg.key,
        destination: leg.destination,
        stops: leg.stops,
        path: leg.path,
        at,
        km,
        system,
        sys: SYSTEM_INDEX.get(system) ?? 0,
        travelKey: leg.directionId == null ? null : `${route.code}#${leg.directionId}`,
        fallbackKmh: system === 'urbano' ? URBAN_FALLBACK_KMH : INTERURBAN_FALLBACK_KMH,
      });
    }
  }
  const atStart = new Int32Array(stops.length + 1);
  for (const pattern of patterns) for (const k of pattern.at) atStart[k + 1]++;
  for (let s = 0; s < stops.length; s++) atStart[s + 1] += atStart[s];
  const fill = atStart.slice(0, stops.length);
  const total = atStart[stops.length];
  const atPattern = new Int32Array(total);
  const atPos = new Int32Array(total);
  patterns.forEach((pattern, p) => {
    pattern.at.forEach((k, i) => {
      atPattern[fill[k]] = p;
      atPos[fill[k]] = i;
      fill[k]++;
    });
  });
  const cells = new Map<string, number[]>();
  stops.forEach((stop, k) => {
    const cell = cellKey(Math.floor(stop.lat / CELL_DEG), Math.floor(stop.lng / CELL_DEG));
    let list = cells.get(cell);
    if (!list) cells.set(cell, (list = []));
    list.push(k);
  });
  const slots = stops.length * SYSTEMS;
  return {
    key,
    stops,
    patterns,
    hashes: [0, 1, 2].map((h) => Uint32Array.from(patterns, (_, p) => mix32(3 * p + h))),
    atStart,
    atPattern,
    atPos,
    cells,
    times: { travel: null, byKey: new Map(), groups: new GroupTable(), steps: new FirstOfSteps() },
    scratch: {
      gen: 0,
      stamp: new Int32Array(slots),
      head: new Int32Array(slots),
      count: new Int32Array(slots),
      lastPattern: new Int32Array(slots),
      lastEntry: new Int32Array(slots),
      entryPattern: new Int32Array(ENTRIES),
      entryRide: new Float64Array(ENTRIES),
      entryMeasured: new Uint8Array(ENTRIES),
      entryNext: new Int32Array(ENTRIES),
    },
    hopPool: new HopPool(),
  };
}

let cachedNetwork: Network | null = null;

/**
 * Si la línea corre a cada paso de RUN_SLOT_MIN desde la salida (día 0 =
 * lunes, `clockMin` minutos del día; `holidays` ayer, hoy y mañana); null si
 * corre en toda la búsqueda o si no trae horas de servicio (no se adivina).
 */
function routeRuns(route: Route, day: number, clockMin: number, holidays: readonly boolean[]): Uint8Array | null {
  if (!route.serviceSpans) return null;
  const runs = new Uint8Array(RUN_SLOTS);
  for (let k = 0; k < RUN_SLOTS; k++) {
    const minute = clockMin + k * RUN_SLOT_MIN;
    const ahead = Math.floor(minute / 1440);
    const on = isRouteOperatingAtClock(route, (day + ahead) % 7, minute - ahead * 1440, (offset) => holidays[ahead + offset + 1] ?? false);
    runs[k] = on ? 1 : 0;
  }
  return runs.includes(0) ? runs : null;
}

function networkOf(routes: readonly Route[]): Network {
  const key = routes.map((route) => `${route.id}:${route.directions?.length ?? route.stops.length}`).join(',');
  if (cachedNetwork?.key !== key) cachedNetwork = buildNetwork(routes, key);
  return cachedNetwork;
}

/** Paraderos del motor a `radius` metros o menos en línea recta de un punto. */
function stopsNear(net: Network, lat: number, lng: number, radius: number, visit: (k: number, straight: number) => void): void {
  const dLat = Math.ceil(radius / (CELL_DEG * 111_320));
  const dLng = Math.ceil(radius / (CELL_DEG * 111_320 * Math.cos((lat * Math.PI) / 180)));
  const latCell = Math.floor(lat / CELL_DEG);
  const lngCell = Math.floor(lng / CELL_DEG);
  for (let a = -dLat; a <= dLat; a++) {
    for (let b = -dLng; b <= dLng; b++) {
      for (const k of net.cells.get(cellKey(latCell + a, lngCell + b)) ?? []) {
        const stop = net.stops[k];
        const straight = distanceMeters([lat, lng], [stop.lat, stop.lng]);
        if (straight <= radius) visit(k, straight);
      }
    }
  }
}

interface Neighbors {
  net: Network;
  walk: StreetWalk;
  start: Int32Array;
  to: Int32Array;
  meters: Float64Array;
  /** Sentidos que se pueden tomar en cada paradero o caminando a uno vecino. */
  options: Int32Array;
}

let cachedNeighbors: Neighbors | null = null;

/** Cambios a pie de cada paradero: los que quedan a TRANSFER_REACH_M o menos por calles. */
function neighborsOf(net: Network, walk: StreetWalk): Neighbors {
  if (cachedNeighbors?.net === net && cachedNeighbors.walk === walk) return cachedNeighbors;
  const start = new Int32Array(net.stops.length + 1);
  const to: number[] = [];
  const meters: number[] = [];
  net.stops.forEach((stop, s) => {
    start[s] = to.length;
    stopsNear(net, stop.lat, stop.lng, TRANSFER_REACH_M, (k) => {
      if (k === s) return;
      const m = walk.between(stop, net.stops[k]);
      if (m <= TRANSFER_REACH_M) {
        to.push(k);
        meters.push(m);
      }
    });
  });
  start[net.stops.length] = to.length;
  const options = new Int32Array(net.stops.length);
  const seen = new Int32Array(net.patterns.length).fill(-1);
  for (let s = 0; s < net.stops.length; s++) {
    for (const k of [s, ...to.slice(start[s], start[s + 1])]) {
      for (let e = net.atStart[k]; e < net.atStart[k + 1]; e++) {
        if (seen[net.atPattern[e]] !== s) {
          seen[net.atPattern[e]] = s;
          options[s]++;
        }
      }
    }
  }
  cachedNeighbors = { net, walk, start, to: Int32Array.from(to), meters: Float64Array.from(meters), options };
  return cachedNeighbors;
}

/**
 * Los tramos en micro de una búsqueda: un destino por paradero y sistema de
 * pago, en arreglos que crecen y se reusan de una búsqueda a otra (sin crear
 * arreglos en cada paradero). Los de un paradero en una franja van seguidos
 * (`Hops`).
 */
class HopPool {
  used = 0;
  to = new Int32Array(1 << 14);
  sys = new Uint8Array(1 << 14);
  /**
   * Con varias micros, con cuáles quedarse se elige al usar el tramo
   * (`Search.resolve`): muchos no se usan, porque ni la más rápida llega a
   * tiempo. Hasta entonces `ready` va en 0, `ride` es lo que tarda la más
   * rápida (con eso se descarta un tramo sin elegir) y lo demás, sin llenar.
   */
  ready = new Uint8Array(1 << 14);
  /** Espera de la primera que pase, con las esperas medidas (s); NaN si ninguna tiene. */
  wait = new Float64Array(1 << 14);
  ride = new Float64Array(1 << 14);
  slow = new Float64Array(1 << 14);
  measured = new Uint8Array(1 << 14);
  /** El sentido que más se toma del tramo: no se vuelve a subir a su línea recién bajado. */
  primary = new Int32Array(1 << 14);
  /** Las micros de cada tramo de varias, de la que menos tarda a la que más: desde `first[h]`, `count[h]` de ellas. */
  first = new Int32Array(1 << 14);
  count = new Int32Array(1 << 14);
  candidates = 0;
  ps = new Int32Array(1 << 14);
  rides = new Float64Array(1 << 14);
  rideMeasured = new Uint8Array(1 << 14);

  /** Hace lugar para `n` tramos más y `several` micros de tramos de varias. */
  reserve(n: number, several: number): void {
    const grow = <T extends Int32Array | Float64Array | Uint8Array>(array: T, length: number): T => {
      const grown = new (array.constructor as new (n: number) => T)(length);
      grown.set(array);
      return grown;
    };
    if (this.used + n > this.to.length) {
      const length = Math.max(2 * this.to.length, this.used + n);
      this.to = grow(this.to, length);
      this.sys = grow(this.sys, length);
      this.ready = grow(this.ready, length);
      this.wait = grow(this.wait, length);
      this.ride = grow(this.ride, length);
      this.slow = grow(this.slow, length);
      this.measured = grow(this.measured, length);
      this.primary = grow(this.primary, length);
      this.first = grow(this.first, length);
      this.count = grow(this.count, length);
    }
    if (this.candidates + several > this.ps.length) {
      const length = Math.max(2 * this.ps.length, this.candidates + several);
      this.ps = grow(this.ps, length);
      this.rides = grow(this.rides, length);
      this.rideMeasured = grow(this.rideMeasured, length);
    }
  }
}

/** Tramos en micro desde un paradero en una franja: los `n` de `HopPool` desde `from`. */
interface Hops {
  band: number;
  from: number;
  n: number;
}

type Step =
  | { kind: 'access'; meters: number }
  | { kind: 'walk'; meters: number }
  | {
      kind: 'ride';
      from: number;
      system: FareSystem;
      band: number;
      /** Cuándo se sube, en pasos de RUN_SLOT_MIN (solo donde alguna micro empieza o termina en la búsqueda). */
      slot: number;
      /** Sentido con horario; -1 si es un tramo de micros juntas. */
      pattern: number;
      /** Salida de la subida (minuto del día) con horario. */
      departure: number;
      waitS: number | null;
      rideS: number;
      slowS: number;
      measured: boolean;
    };

interface Label {
  stop: number;
  /** Minutos desde la salida, un día normal (con UNKNOWN_WAIT_MIN en las esperas sin medir). */
  t: number;
  /** Minutos desde la salida un día lento, con las esperas de siempre (el rango que se muestra). */
  slow: number;
  /** Minutos desde la salida un mal día: viajes de día lento y cada espera por LATE_WAIT_FACTOR. Con esto se alcanza una salida con horario. */
  late: number;
  /** Minutos esperando, un día normal (van en t). */
  wait: number;
  walk: number;
  rides: number;
  /** Pasaje adulto ya cerrado y si alguno no se sabe. */
  base: number;
  baseUnknown: boolean;
  /** Tramo integrado abierto (Biotrén): paradero de subida, -1 si no hay; lo que vale hasta aquí. */
  open: number;
  openFare: number;
  openUnknown: boolean;
  /** Algún tramo sin medición. */
  estimated: boolean;
  /** El recorrido del último tramo en micro o tren (también después de caminar). */
  route: Route | null;
  parent: Label | null;
  step: Step;
  dead: boolean;
}

/** Lo que más se le suma a un minuto a pie o esperando en el costo (con el peso más alto de OUTSIDE_WEIGHTS). */
const OUTSIDE_EXTRA = Math.max(...OUTSIDE_WEIGHTS) - 1;

const fareOf = (label: Label) => label.base + label.openFare;
const fareUnknown = (label: Label) => label.baseUnknown || label.openUnknown;

/**
 * La llegada x no pierde en nada contra una con estos valores. Tampoco en el
 * costo del viaje (journey-cost.ts) con ningún peso, así no queda fuera una
 * que podría ser la mejor para alguien: x tampoco suma más minutos con los de
 * afuera (a pie y esperando) al peso más alto (con uno menor, sale de ese y
 * del tiempo solo). También cuenta llegar a tiempo un mal día (`late`): la que
 * llega antes solo con suerte no deja fuera a la que alcanza el tren de verdad.
 */
function beats(
  x: Label,
  rides: number,
  t: number,
  slow: number,
  late: number,
  wait: number,
  walk: number,
  open: number,
  estimated: boolean,
  unknown: boolean,
  fare: number,
): boolean {
  if (x.rides > rides || x.t > t + BAG_EPS_MIN || x.walk > walk + BAG_EPS_M) return false;
  if (x.slow > slow + BAG_EPS_MIN || x.late > late + BAG_EPS_MIN) return false;
  const outside = (wait + walk / WALK_M_PER_MIN - x.wait - x.walk / WALK_M_PER_MIN) * OUTSIDE_EXTRA;
  if (x.t > t + outside + BAG_EPS_MIN || x.slow > slow + outside + BAG_EPS_MIN) return false;
  if (x.open !== open || (x.estimated && !estimated)) return false;
  return fareUnknown(x) === unknown && fareOf(x) <= fare;
}

const dominates = (x: Label, y: Label) =>
  beats(x, y.rides, y.t, y.slow, y.late, y.wait, y.walk, y.open, y.estimated, fareUnknown(y), fareOf(y));

/** Un tramo en micro o tren que se ofrece desde una llegada (se reusa para no crear objetos de más). */
interface Offer {
  system: FareSystem;
  band: number;
  slot: number;
  pattern: number;
  departure: number;
  waitS: number | null;
  rankWaitMin: number;
  rideS: number;
  slowS: number;
  measured: boolean;
}

interface Target {
  label: Label;
  egress: number;
  t: number;
  slow: number;
  walk: number;
  wait: number;
  rides: number;
  fare: number;
  fareUnknown: boolean;
  estimated: boolean;
}

interface Schedule {
  runs: ScheduledRun[];
  schedule: 'efe' | 'operador';
  /** Parte del recorrido de la cabecera hasta cada paradero, por el trazado. */
  share: Float64Array;
}

/** Parte del trazado recorrida hasta cada paradero (0 en el primero, 1 en el último). */
function pathShares(pattern: Pattern): Float64Array {
  const meters = metersOf(pattern);
  const total = meters[meters.length - 1] || 1;
  return meters.map((m) => m / total);
}

/**
 * Metros por el trazado hasta cada paradero, proyectado sobre el tramo del
 * trazado más cercano (al vértice más cercano, en una calle recta con pocos
 * vértices, un tramo entre dos paraderos podía salir de largo cero); sin
 * trazado, en línea recta. Así medidos calzan con los del recolector (±2 % en
 * 9 de cada 10 tramos, 9 dic 2026).
 */
function pathMeters(pattern: Pattern): Float64Array {
  const { path, stops } = pattern;
  const meters = new Float64Array(stops.length);
  if (path.length < 2) {
    for (let i = 0; i < stops.length; i++) meters[i] = pattern.km[i] * 1000;
    return meters;
  }
  const cum = new Float64Array(path.length);
  for (let v = 1; v < path.length; v++) cum[v] = cum[v - 1] + distanceMeters([path[v - 1][0], path[v - 1][1]], [path[v][0], path[v][1]]);
  // Plano local: la longitud achicada por el coseno de la latitud.
  const kx = Math.cos((path[0][0] * Math.PI) / 180);
  let from = 0;
  for (let i = 0; i < stops.length; i++) {
    const px = stops[i].lng * kx;
    const py = stops[i].lat;
    let best = cum[from];
    let bestD = Infinity;
    let bestV = from;
    for (let v = from; v < path.length - 1; v++) {
      const ax = path[v][1] * kx;
      const ay = path[v][0];
      const dx = path[v + 1][1] * kx - ax;
      const dy = path[v + 1][0] - ay;
      const len2 = dx * dx + dy * dy;
      const t = len2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2)) : 0;
      const qx = ax + t * dx - px;
      const qy = ay + t * dy - py;
      const d = qx * qx + qy * qy;
      if (d < bestD) {
        bestD = d;
        best = cum[v] + t * (cum[v + 1] - cum[v]);
        bestV = v;
      }
    }
    meters[i] = i > 0 ? Math.max(best, meters[i - 1]) : best;
    from = bestV;
  }
  return meters;
}

const sharesCache = new WeakMap<readonly LatLngTuple[], Float64Array>();
const metersCache = new WeakMap<readonly LatLngTuple[], Float64Array>();

function metersOf(pattern: Pattern): Float64Array {
  let meters = metersCache.get(pattern.path);
  if (!meters || meters.length !== pattern.stops.length) metersCache.set(pattern.path, (meters = pathMeters(pattern)));
  return meters;
}

const stopCode = (stopId: string) => stopId.replace(/^gtfs-stop-/, '');

/** Por sentido («código#sentido»), todos los paraderos saltados de la lista: un sentido puede venir más de una vez (dos desvíos, un aviso y el GPS). */
function skippedByKey(detours: readonly SkippedStops[]): Map<string, Set<string>> {
  const byKey = new Map<string, Set<string>>();
  for (const item of detours) {
    const key = `${item.route}#${item.directionId}`;
    const stops = byKey.get(key);
    if (stops) for (const stop of item.stops) stops.add(stop);
    else byKey.set(key, new Set(item.stops));
  }
  return byKey;
}

/** Por sentido, los paraderos donde no se sube ni se baja (desvíos de hoy y otra calle); null si ninguno. */
function detourSkips(patterns: readonly Pattern[], detours: readonly SkippedStops[]): (Uint8Array | null)[] {
  const byKey = skippedByKey(detours);
  return patterns.map((pattern) => {
    const skipped = pattern.travelKey ? byKey.get(pattern.travelKey) : undefined;
    if (!skipped) return null;
    const marks = Uint8Array.from(pattern.stops, (stop) => (skipped.has(stopCode(stop.id)) ? 1 : 0));
    return marks.includes(1) ? marks : null;
  });
}

/**
 * Las líneas juntas de un tramo (src/lib/common-lines.ts): con cuáles de sus
 * micros quedarse y lo que eso da. La cuenta de cada grupo de sentidos se
 * hace una vez por franja y se guarda mientras no cambien los datos del
 * recolector (`groups` de la red); al probar las primeras 2, 3, … de un tramo,
 * la que llega se suma a lo ya contado (FirstOfSteps). Lo elegido queda en los
 * campos, para no crear objetos en cada tramo. Una búsqueda con líneas que no
 * pasan ahora (sin espera en la franja de ahora) cuenta esa franja con otra
 * sal (`saltOf`): sus grupos no se mezclan en la tabla con los de siempre.
 */
class Chooser {
  /** Por franja (desde −1) y sentido: intervalos ajustados, espera medida (NaN sin medir), día lento y si pasa más disparejo que al azar; `known` si ya se miró. */
  private readonly fit: HeadwayFit[][] = [];
  private readonly wait: Float64Array[] = [];
  private readonly slowRatio: Float64Array[] = [];
  private readonly irregular: Uint8Array[] = [];
  private readonly known: Uint8Array[] = [];
  /** Por sentido, en el tramo que se elige: lo que tarda y su parte entre las elegidas. */
  private readonly ride: Float64Array;
  private readonly share: Float64Array;
  /** Cuántas de las primeras del tramo tiene contadas `steps` de la red (0: otras). */
  private built = 0;
  private readonly lineup: HeadwayFit[] = [];
  // El tramo que se elige: sus sentidos de la que menos tarda a la que más, desde `first`.
  private band = -1;
  private salt0 = 0;
  private salt1 = 0;
  private salt2 = 0;
  private ps: ArrayLike<number> = [];
  private first = 0;
  private h0 = 0;
  private h1 = 0;
  private h2 = 0;
  /** El grupo de las primeras k, en el lugar k − 1. */
  private prefix = new Int32Array(64);
  /** Lo elegido: cuántas (las primeras del orden), y lo que da. */
  size = 0;
  waitS = Number.NaN;
  rideS = 0;
  slowS = 0;
  measured = false;
  /** La que más se toma (medida primero): su lugar en el orden. */
  primary = 0;

  constructor(
    private readonly net: Network,
    private readonly timesOf: (p: number, band: number) => PatternTimes,
    private readonly saltOf: (band: number) => number = () => 0,
  ) {
    const n = net.patterns.length;
    this.ride = new Float64Array(n);
    this.share = new Float64Array(n);
  }

  /** Mira, una vez por franja, los intervalos, la espera y el día lento del sentido `p`. */
  private look(p: number, b: number): void {
    if (!this.known[b]) {
      const n = this.net.patterns.length;
      this.fit[b] = new Array<HeadwayFit>(n).fill(UNKNOWN_HEADWAY);
      this.wait[b] = new Float64Array(n);
      this.slowRatio[b] = new Float64Array(n);
      this.irregular[b] = new Uint8Array(n);
      this.known[b] = new Uint8Array(n);
    }
    if (this.known[b][p]) return;
    const times = this.timesOf(p, b - 1);
    const fit = times.headway ?? UNKNOWN_HEADWAY;
    this.fit[b][p] = fit;
    this.wait[b][p] = times.waitS ?? Number.NaN;
    this.slowRatio[b][p] = times.slowRatio;
    this.irregular[b][p] = fit.c2 > 1 ? 1 : 0;
    this.known[b][p] = 1;
  }

  /**
   * El grupo de los `size` sentidos de `ps` desde `first`, con sus huellas ya
   * sumadas: de la tabla, o contado. Con `grow` son las primeras del tramo, y
   * si las de antes ya están contadas, se suma la última.
   */
  private group(ps: ArrayLike<number>, first: number, size: number, h0: number, h1: number, h2: number, grow: boolean): number {
    const table = this.net.times.groups;
    const key = (h0 ^ this.salt0) & 0x3fff_ffff;
    const check = ((h1 ^ this.salt1) & 0x1f_ffff) * 0x1_0000_0000 + ((h2 ^ this.salt2) >>> 0);
    const found = table.find(key, check);
    if (found >= 0) return found;
    const fits = this.fit[this.band + 1];
    const { lineup } = this;
    const { steps } = this.net.times;
    if (grow && this.built === size - 1) steps.add(fits[ps[first + size - 1]]);
    else {
      lineup.length = 0;
      for (let i = 0; i < size; i++) lineup.push(fits[ps[first + i]]);
      steps.start(lineup);
    }
    this.built = grow ? size : 0;
    return table.add(key, check, steps.wait, ps, first, steps.shares, size);
  }

  /** Lo que cuesta subirse a la primera que pase de las k primeras del orden (se pide con k = 1, 2, …). */
  private readonly cost = (k: number): number => {
    const p = this.ps[this.first + k - 1];
    const { hashes } = this.net;
    if (k === 1) {
      this.h0 = hashes[0][p];
      this.h1 = hashes[1][p];
      this.h2 = hashes[2][p];
      this.built = 0;
      return WAIT_WEIGHT * meanWait(this.fit[this.band + 1][p]) + this.ride[p];
    }
    this.h0 ^= hashes[0][p];
    this.h1 ^= hashes[1][p];
    this.h2 ^= hashes[2][p];
    const group = this.group(this.ps, this.first, k, this.h0, this.h1, this.h2, true);
    if (k > this.prefix.length) {
      const grown = new Int32Array(2 * k);
      grown.set(this.prefix);
      this.prefix = grown;
    }
    this.prefix[k - 1] = group;
    const table = this.net.times.groups;
    const from = table.from[group];
    let cost = WAIT_WEIGHT * table.wait[group];
    for (let i = 0; i < k; i++) cost += table.shares[from + i] * this.ride[table.members[from + i]];
    return cost;
  };

  /** La parte de las veces que pasa primero la del lugar `i` del orden, entre las elegidas. */
  shareAt(i: number): number {
    return this.size > 1 ? this.share[this.ps[this.first + i]] : 1;
  }

  /**
   * Con cuáles de las `n` micros de un tramo quedarse, en la franja `band`:
   * desde `first`, `ps` son sus sentidos, de la que menos tarda a la que más,
   * `rides` lo que tardan y `measured` si su tramo está medido. Deja lo
   * elegido en los campos.
   */
  choose(band: number, ps: Int32Array, rides: Float64Array, measured: Uint8Array, first: number, n: number): void {
    const table = this.net.times.groups;
    table.clearIfFull();
    const b = band + 1;
    if (band !== this.band) {
      this.band = band;
      const extra = this.saltOf(band);
      this.salt0 = mix32(1_000_003 + 3 * band) ^ extra;
      this.salt1 = mix32(1_000_004 + 3 * band) ^ mix32(extra);
      this.salt2 = mix32(1_000_005 + 3 * band) ^ mix32(extra + 1);
    }
    this.ps = ps;
    this.first = first;
    let irregular = false;
    for (let i = 0; i < n; i++) {
      const p = ps[first + i];
      this.look(p, b);
      this.ride[p] = rides[first + i];
    }
    const irregularOf = this.irregular[b];
    for (let i = 0; i < n && !irregular; i++) if (irregularOf[ps[first + i]]) irregular = true;
    const size = attractiveCount(n, rides, this.cost, irregular, first);
    this.size = size;
    const chosen = size > 1 ? this.prefix[size - 1] : -1;
    if (chosen >= 0) {
      const from = table.from[chosen];
      for (let i = 0; i < size; i++) this.share[table.members[from + i]] = table.shares[from + i];
    }
    const waits = this.wait[b];
    // La espera que se dice: la de las que tienen espera medida (una sin medir no la acorta).
    let known = 0;
    let anyMeasured = false;
    for (let i = 0; i < size; i++) {
      if (!Number.isNaN(waits[ps[first + i]])) known++;
      if (measured[first + i]) anyMeasured = true;
    }
    if (known === 0) this.waitS = Number.NaN;
    else if (size === 1) this.waitS = waits[ps[first]];
    else if (known === size) this.waitS = table.wait[chosen];
    else {
      const members: number[] = [];
      for (let i = 0; i < size; i++) if (!Number.isNaN(waits[ps[first + i]])) members.push(ps[first + i]);
      if (known === 1) this.waitS = waits[members[0]];
      else {
        const { hashes } = this.net;
        let h0 = 0;
        let h1 = 0;
        let h2 = 0;
        for (const p of members) {
          h0 ^= hashes[0][p];
          h1 ^= hashes[1][p];
          h2 ^= hashes[2][p];
        }
        this.waitS = table.wait[this.group(members, 0, known, h0, h1, h2, false)];
      }
    }
    this.measured = anyMeasured;
    // Lo que tarda la que llega, pesada por su parte: entre las medidas, si hay.
    const slowRatios = this.slowRatio[b];
    let weight = 0;
    let rideS = 0;
    let slowS = 0;
    let primary = 0;
    let primaryShare = 0;
    for (let i = 0; i < size; i++) {
      const share = this.shareAt(i);
      const ride = rides[first + i];
      if (!anyMeasured || measured[first + i]) {
        weight += share;
        rideS += share * ride;
        slowS += share * ride * slowRatios[ps[first + i]];
      }
      if (i === 0 || measured[first + i] > measured[first + primary] || (measured[first + i] === measured[first + primary] && share > primaryShare)) {
        primary = i;
        primaryShare = share;
      }
    }
    this.rideS = rideS / weight;
    this.slowS = slowS / weight;
    this.primary = primary;
  }
}

class Search {
  readonly net: Network;
  readonly walk: StreetWalk;
  readonly neighbors: Neighbors;
  readonly travel: TravelTimes | null;
  readonly clockMin: number;
  readonly bandByHour: Int8Array;
  readonly schedules: (Schedule | null)[];
  /**
   * Si cada sentido sin horario corre al subirse, por paso de RUN_SLOT_MIN
   * desde la salida; null si corre en toda la búsqueda (o no se sabe).
   */
  readonly runs: (Uint8Array | null)[];
  /** Paraderos con algún sentido que empieza o termina de correr dentro de la búsqueda. */
  readonly unsteady: Uint8Array;
  /** Por sentido, los paraderos donde no se sube ni se baja (1): con «Ahora», los que se salta hoy; siempre, los de otra calle. */
  readonly skips: (Uint8Array | null)[];
  /** Con «Ahora»: velocidades de la última hora, para la franja de ahora. */
  readonly speeds: BusSpeeds | null;
  /** Por sentido: los minutos que lleva sin pasar, si los detectores dicen que no pasa (solo con «Ahora»). */
  readonly stalled: (number | null)[];
  /** Huella de los sentidos que no pasan (0 sin ninguno): la sal de la franja de ahora en la tabla de grupos. */
  readonly stalledSalt: number;
  readonly nowBand: number;
  readonly todayTimes = new Map<number, PatternTimes | null>();
  /** Lo de `times`, por franja (desde −1) y sentido, ya mirado en esta búsqueda. */
  private readonly timesRows: (PatternTimes | undefined)[][] = [];
  readonly hopsCache = new Map<number, Hops>();
  /** Con cuáles de las micros de cada tramo quedarse. */
  readonly chooser: Chooser;
  readonly bags: Label[][];
  readonly egress: Float64Array;
  /** Minutos que faltan hasta B, como mínimo (línea recta a MAX_M_PER_MIN). */
  readonly remaining: Float64Array;
  /** Paraderos de cada sentido desde los que se camina a B: la última ronda solo baja ahí. */
  readonly egressPos: Int32Array[];
  bound = MAX_TRIP_MIN;
  readonly offer: Offer = {
    system: 'urbano',
    band: -1,
    slot: 0,
    pattern: -1,
    departure: -1,
    waitS: null,
    rankWaitMin: 0,
    rideS: 0,
    slowS: 0,
    measured: false,
  };

  constructor(
    net: Network,
    walk: StreetWalk,
    travel: TravelTimes | null,
    now: Date,
    destination: LatLng,
    live: JourneyLive | null,
    bypassed: readonly SkippedStops[] = [],
  ) {
    this.net = net;
    this.walk = walk;
    this.neighbors = neighborsOf(net, walk);
    net.hopPool.used = 0;
    net.hopPool.candidates = 0;
    this.chooser = new Chooser(
      net,
      (p, band) => this.times(p, band),
      (band) => (band === this.nowBand ? this.stalledSalt : 0),
    );
    this.travel = travel;
    this.clockMin = chileClock(now).minutes;
    this.bandByHour = new Int8Array(24).fill(-1);
    if (travel) {
      for (let hour = 0; hour < 24; hour++) this.bandByHour[hour] = travel.bands.findIndex(([from, to]) => hour >= from && hour < to);
    }
    this.nowBand = this.bandAt(0);
    this.speeds = live ? freshSpeeds(live.speeds, now.getTime()) : null;
    const stalled = new Map<string, number>((live?.stalled ?? []).map((line) => [`${line.routeId}#${line.directionId}`, line.minutes]));
    this.stalled = net.patterns.map((pattern) => stalled.get(`${pattern.route.id}#${pattern.directionId}`) ?? null);
    this.stalledSalt = stalledSaltOf(net.patterns.flatMap((pattern, p) => (this.stalled[p] != null ? [pattern.key] : [])));
    const skipped = [...(live?.detours ?? []), ...bypassed];
    this.skips = skipped.length > 0 ? detourSkips(net.patterns, skipped) : net.patterns.map(() => null);
    const day = serviceDayOf(now);
    this.schedules = net.patterns.map((pattern) => {
      if (pattern.route.type !== 'biotren' && pattern.system !== 'santa-juana') return null;
      const found = scheduledRuns(pattern.route, pattern.directionId, pattern.key, day);
      if (!found) return null;
      let share = sharesCache.get(pattern.path);
      if (!share || share.length !== pattern.stops.length) sharesCache.set(pattern.path, (share = pathShares(pattern)));
      return { ...found, share };
    });
    const clock = chileClock(now);
    const holidays = [-1, 0, 1].map((offset) => isChileHoliday(now, offset));
    const byRoute = new Map<Route, Uint8Array | null>();
    this.runs = net.patterns.map((pattern, p) => {
      if (this.schedules[p]) return null;
      if (!byRoute.has(pattern.route)) byRoute.set(pattern.route, routeRuns(pattern.route, clock.day, this.clockMin, holidays));
      return byRoute.get(pattern.route) ?? null;
    });
    this.unsteady = new Uint8Array(net.stops.length);
    net.patterns.forEach((pattern, p) => {
      const runs = this.runs[p];
      if (runs && runs.includes(0) && runs.includes(1)) for (const k of pattern.at) this.unsteady[k] = 1;
    });
    this.bags = net.stops.map(() => []);
    this.egress = new Float64Array(net.stops.length).fill(-1);
    stopsNear(net, destination[0], destination[1], WALK_REACH_M, (k) => {
      const meters = walk.toStop(destination, net.stops[k]);
      if (meters <= WALK_REACH_M) this.egress[k] = meters;
    });
    this.remaining = Float64Array.from(net.stops, (stop) => distanceMeters([stop.lat, stop.lng], destination) / MAX_M_PER_MIN);
    this.egressPos = net.patterns.map((pattern) => {
      const positions: number[] = [];
      pattern.at.forEach((k, j) => {
        if (this.egress[k] >= 0) positions.push(j);
      });
      return Int32Array.from(positions);
    });
  }

  /** Franja del GPS a los `t` minutos de la salida; -1 sin datos del recolector. */
  bandAt(t: number): number {
    const minute = (((this.clockMin + t) % 1440) + 1440) % 1440;
    return this.bandByHour[Math.floor(minute / 60)];
  }

  /** El paso de RUN_SLOT_MIN en que se sube a los `t` minutos desde el paradero `s` (0 si ahí nada cambia). */
  slotAt(s: number, t: number): number {
    return this.unsteady[s] ? Math.min(RUN_SLOTS - 1, Math.max(0, Math.round(t / RUN_SLOT_MIN))) : 0;
  }

  /** El sentido `p` corre al subirse en el paso `slot`. */
  running(p: number, slot: number): boolean {
    const runs = this.runs[p];
    return !runs || runs[slot] === 1;
  }

  times(p: number, band: number): PatternTimes {
    const row = (this.timesRows[band + 1] ??= new Array<PatternTimes | undefined>(this.net.patterns.length));
    return (row[p] ??= this.lookTimes(p, band));
  }

  private lookTimes(p: number, band: number): PatternTimes {
    const cache = this.net.times;
    if (cache.travel !== this.travel) {
      cache.travel = this.travel;
      cache.byKey.clear();
      cache.groups = new GroupTable();
      cache.steps = new FirstOfSteps();
    }
    const key = p * 16 + band + 1;
    let times = cache.byKey.get(key);
    if (!times) {
      const pattern = this.net.patterns[p];
      const direction = band >= 0 && pattern.travelKey ? this.travel?.directions.get(pattern.travelKey) : undefined;
      times = direction
        ? gpsPatternTimes(direction, pattern.stops, pattern.km, band, pattern.fallbackKmh)
        : estimatedPatternTimes(pattern.km, pattern.fallbackKmh);
      cache.byKey.set(key, times);
    }
    // El taco de hoy, solo en la franja de ahora (más adelante, lo típico).
    if (this.speeds && band >= 0 && band === this.nowBand) {
      let today = this.todayTimes.get(p);
      if (today === undefined) {
        const pattern = this.net.patterns[p];
        today = todayPatternTimes(times, pattern.stops, metersOf(pattern), this.speeds);
        this.todayTimes.set(p, today);
      }
      if (today) times = today;
    }
    // Una línea que no pasa ahora: en la franja de ahora su espera no se sabe.
    if (band === this.nowBand && this.stalled[p] != null) return { ...times, waitS: null, headwayS: null, headway: null, waitOtherBand: false };
    return times;
  }

  /**
   * Los tramos de micros juntas desde `s` en la franja `band` (los sentidos
   * con horario van aparte); con `last`, solo hasta paraderos cerca de B.
   */
  hops(s: number, band: number, last: boolean, runSlot: number): Hops {
    const key = ((s * 16 + band + 1) * 2 + (last ? 1 : 0)) * RUN_SLOTS + runSlot;
    const cached = this.hopsCache.get(key);
    if (cached) return cached;
    const { net } = this;
    const sc = net.scratch;
    const gen = ++sc.gen;
    const touched: number[] = [];
    let entries = 0;
    for (let k = net.atStart[s]; k < net.atStart[s + 1]; k++) {
      const p = net.atPattern[k];
      if (this.schedules[p] || !this.running(p, runSlot)) continue;
      const pattern = net.patterns[p];
      const i = net.atPos[k];
      const skip = this.skips[p];
      if (skip?.[i]) continue;
      const times = this.times(p, band);
      const only = last ? this.egressPos[p] : null;
      const count = only ? only.length : pattern.at.length;
      for (let q = only ? 0 : i + 1; q < count; q++) {
        const j = only ? only[q] : q;
        if (j <= i || skip?.[j]) continue;
        const slot = pattern.at[j] * SYSTEMS + pattern.sys;
        const ride = times.cum[j] - times.cum[i];
        if (sc.stamp[slot] !== gen) {
          sc.stamp[slot] = gen;
          sc.head[slot] = -1;
          sc.count[slot] = 0;
          sc.lastPattern[slot] = -1;
          touched.push(slot);
        } else if (sc.lastPattern[slot] === p) {
          // El mismo sentido llega otra vez ahí (un circuito, o pasa dos veces por `s`: sus pasadas van seguidas en atPattern): vale el viaje más corto.
          const e = sc.lastEntry[slot];
          if (ride < sc.entryRide[e]) {
            sc.entryRide[e] = ride;
            sc.entryMeasured[e] = measuredShare(times, i, j) >= MIN_MEASURED_SHARE ? 1 : 0;
          }
          continue;
        }
        if (entries === sc.entryPattern.length) growEntries(sc);
        const e = entries++;
        sc.entryPattern[e] = p;
        sc.entryRide[e] = ride;
        sc.entryMeasured[e] = measuredShare(times, i, j) >= MIN_MEASURED_SHARE ? 1 : 0;
        sc.entryNext[e] = sc.head[slot];
        sc.head[slot] = e;
        sc.count[slot]++;
        sc.lastPattern[slot] = p;
        sc.lastEntry[slot] = e;
      }
    }
    // Bajarse solo sirve cerca de B o donde se puede tomar algo que no sea una de estas mismas micros.
    let n = 0;
    let several = 0;
    for (const slot of touched) {
      const to = Math.floor(slot / SYSTEMS);
      if (this.egress[to] < 0 && this.neighbors.options[to] <= sc.count[slot]) continue;
      touched[n++] = slot;
      if (sc.count[slot] > 1) several += sc.count[slot];
    }
    const pool = net.hopPool;
    pool.reserve(n, several);
    const hops: Hops = { band, from: pool.used, n };
    const { ps, rides, rideMeasured } = pool;
    for (let u = 0; u < n; u++) {
      const slot = touched[u];
      const h = pool.used++;
      pool.to[h] = Math.floor(slot / SYSTEMS);
      pool.sys[h] = slot % SYSTEMS;
      const candidates = sc.count[slot];
      if (candidates === 1) {
        const e = sc.head[slot];
        const p = sc.entryPattern[e];
        const times = this.times(p, band);
        pool.ready[h] = 1;
        pool.wait[h] = times.waitS ?? Number.NaN;
        pool.ride[h] = sc.entryRide[e];
        pool.slow[h] = sc.entryRide[e] * times.slowRatio;
        pool.measured[h] = sc.entryMeasured[e];
        pool.primary[h] = p;
        continue;
      }
      // De la que menos tarda a la que más (a igual, por sentido).
      const start = pool.candidates;
      for (let e = sc.head[slot]; e >= 0; e = sc.entryNext[e]) {
        const p = sc.entryPattern[e];
        const r = sc.entryRide[e];
        let i = pool.candidates++;
        while (i > start && (rides[i - 1] > r || (rides[i - 1] === r && ps[i - 1] > p))) {
          ps[i] = ps[i - 1];
          rides[i] = rides[i - 1];
          rideMeasured[i] = rideMeasured[i - 1];
          i--;
        }
        ps[i] = p;
        rides[i] = r;
        rideMeasured[i] = sc.entryMeasured[e];
      }
      pool.ready[h] = 0;
      pool.first[h] = start;
      pool.count[h] = candidates;
      pool.ride[h] = rides[start];
    }
    this.hopsCache.set(key, hops);
    return hops;
  }

  /** Elige con cuáles de las micros del tramo `h` (de `HopPool`) quedarse (src/lib/common-lines.ts). */
  resolve(band: number, h: number): void {
    const { chooser } = this;
    const pool = this.net.hopPool;
    const first = pool.first[h];
    chooser.choose(band, pool.ps, pool.rides, pool.rideMeasured, first, pool.count[h]);
    pool.ready[h] = 1;
    pool.wait[h] = chooser.waitS;
    pool.ride[h] = chooser.rideS;
    pool.slow[h] = chooser.slowS;
    pool.measured[h] = chooser.measured ? 1 : 0;
    pool.primary[h] = pool.ps[first + chooser.primary];
  }

  insert(label: Label): boolean {
    for (const other of this.bags[label.stop]) if (dominates(other, label)) return false;
    this.place(label);
    return true;
  }

  /** Guarda una llegada que ninguna otra deja fuera y saca las que ella deja fuera. */
  place(label: Label): void {
    const bag = this.bags[label.stop];
    for (let i = bag.length - 1; i >= 0; i--) {
      if (dominates(label, bag[i])) {
        bag[i].dead = true;
        bag.splice(i, 1);
      }
    }
    bag.push(label);
  }

  /** Llegada a `to` en micro o tren desde la llegada `from`. */
  ride(from: Label, to: number, route: Route, offer: Offer, out: Label[]): void {
    const t = from.t + offer.rankWaitMin + offer.rideS / 60;
    if (t + this.remaining[to] > this.bound) return;
    // Con horario, la salida se alcanzó aun un mal día (relax) y de ahí todo es fijo.
    const scheduled = offer.departure >= 0;
    const slow = scheduled ? t : from.slow + offer.rankWaitMin + offer.slowS / 60;
    const late = scheduled ? t : from.late + offer.rankWaitMin * LATE_WAIT_FACTOR + offer.slowS / 60;
    const { stops } = this.net;
    let base = from.base + from.openFare;
    let baseUnknown = fareUnknown(from);
    let open = -1;
    let openFare = 0;
    let openUnknown = false;
    if (FARE_INTEGRATIONS.includes(offer.system)) {
      // Sigue el mismo viaje integrado si se baja y se sube en la misma estación.
      const continues =
        from.open >= 0 && from.step.kind === 'ride' && from.step.system === offer.system && from.step.pattern !== offer.pattern;
      open = continues ? from.open : from.stop;
      if (continues) {
        base = from.base;
        baseUnknown = from.baseUnknown;
      }
      const amount = adultLegFare(offer.system, stops[open], stops[to]);
      openFare = amount ?? 0;
      openUnknown = amount == null;
    } else {
      const amount = adultLegFare(offer.system, stops[from.stop], stops[to]);
      base += amount ?? 0;
      baseUnknown ||= amount == null;
    }
    const rides = from.rides + 1;
    const estimated = from.estimated || !offer.measured;
    const unknown = baseUnknown || openUnknown;
    const fare = base + openFare;
    const wait = from.wait + offer.rankWaitMin;
    for (const other of this.bags[to]) if (beats(other, rides, t, slow, late, wait, from.walk, open, estimated, unknown, fare)) return;
    const label: Label = {
      stop: to,
      t,
      slow,
      late,
      wait,
      walk: from.walk,
      rides,
      base,
      baseUnknown,
      open,
      openFare,
      openUnknown,
      estimated,
      route,
      parent: from,
      step: {
        kind: 'ride',
        from: from.stop,
        system: offer.system,
        band: offer.band,
        slot: offer.slot,
        pattern: offer.pattern,
        departure: offer.departure,
        waitS: offer.waitS,
        rideS: offer.rideS,
        slowS: offer.slowS,
        measured: offer.measured,
      },
      dead: false,
    };
    this.place(label);
    out.push(label);
  }

  relax(from: Label, out: Label[], last: boolean): void {
    const s = from.stop;
    const band = this.bandAt(from.t);
    const slot = this.slotAt(s, from.t);
    const hops = this.hops(s, band, last, slot);
    const offer = this.offer;
    offer.slot = slot;
    // Aquí no se piden más tramos: los arreglos de `pool` no cambian en la vuelta.
    const pool = this.net.hopPool;
    const { patterns } = this.net;
    for (let h = hops.from, end = hops.from + hops.n; h < end; h++) {
      const to = pool.to[h];
      // Si ni la más rápida, sin esperar, llega a tiempo, no hay nada que elegir.
      if (from.t + pool.ride[h] / 60 + this.remaining[to] > this.bound) continue;
      if (!pool.ready[h]) this.resolve(band, h);
      const route = patterns[pool.primary[h]].route;
      // Bajarse y volver a subir a la misma línea no lleva a ninguna parte.
      if (route === from.route) continue;
      const wait = pool.wait[h];
      // Para ordenar, una espera sin medir cuenta como UNKNOWN_WAIT_MIN.
      const rankWait = Number.isNaN(wait) ? UNKNOWN_WAIT_MIN * 60 : wait;
      if (from.t + (rankWait + pool.ride[h]) / 60 + this.remaining[to] > this.bound) continue;
      offer.system = FARE_SYSTEMS[pool.sys[h]];
      offer.band = band;
      offer.pattern = -1;
      offer.departure = -1;
      offer.waitS = Number.isNaN(wait) ? null : wait;
      offer.rankWaitMin = rankWait / 60;
      offer.rideS = pool.ride[h];
      offer.slowS = pool.slow[h];
      offer.measured = pool.measured[h] === 1;
      this.ride(from, to, route, offer, out);
    }
    // Biotrén y 201: la próxima salida que se alcanza llegando SCHEDULE_MARGIN_MIN
    // antes aun un mal día (la micro de antes tarda); la espera es la de un día normal.
    const { net } = this;
    const arrival = this.clockMin + from.t;
    const reach = this.clockMin + from.late + SCHEDULE_MARGIN_MIN;
    for (let k = net.atStart[s]; k < net.atStart[s + 1]; k++) {
      const p = net.atPattern[k];
      const schedule = this.schedules[p];
      const pattern = net.patterns[p];
      if (!schedule || pattern.route === from.route) continue;
      const i = net.atPos[k];
      const skip = this.skips[p];
      if (skip?.[i]) continue;
      let run: ScheduledRun | null = null;
      let departure = Infinity;
      for (const candidate of schedule.runs) {
        const at = candidate.start + candidate.duration * schedule.share[i];
        if (at >= reach && at < departure) {
          departure = at;
          run = candidate;
        }
      }
      if (!run || departure - arrival > MAX_SCHEDULE_WAIT_MIN) continue;
      const only = last ? this.egressPos[p] : null;
      const count = only ? only.length : pattern.at.length;
      for (let q = only ? 0 : i + 1; q < count; q++) {
        const j = only ? only[q] : q;
        if (j <= i || skip?.[j]) continue;
        const rideS = run.duration * (schedule.share[j] - schedule.share[i]) * 60;
        offer.system = pattern.system;
        offer.band = band;
        offer.pattern = p;
        offer.departure = departure;
        offer.waitS = (departure - arrival) * 60;
        offer.rankWaitMin = departure - arrival;
        offer.rideS = rideS;
        offer.slowS = rideS;
        offer.measured = true;
        this.ride(from, pattern.at[j], pattern.route, offer, out);
      }
    }
  }

  run(origin: LatLng): Target[] {
    const { net, walk } = this;
    let fresh: Label[] = [];
    stopsNear(net, origin[0], origin[1], WALK_REACH_M, (k) => {
      const meters = walk.toStop(origin, net.stops[k]);
      if (meters > WALK_REACH_M) return;
      const label: Label = {
        stop: k,
        t: meters / WALK_M_PER_MIN,
        slow: meters / WALK_M_PER_MIN,
        late: meters / WALK_M_PER_MIN,
        wait: 0,
        walk: meters,
        rides: 0,
        base: 0,
        baseUnknown: false,
        open: -1,
        openFare: 0,
        openUnknown: false,
        estimated: false,
        route: null,
        parent: null,
        step: { kind: 'access', meters },
        dead: false,
      };
      if (this.insert(label)) fresh.push(label);
    });
    const targets: Target[] = [];
    for (let round = 1; round <= MAX_RIDES; round++) {
      const last = round === MAX_RIDES;
      const rode: Label[] = [];
      for (const label of fresh) if (!label.dead) this.relax(label, rode, last);
      const created = [...rode];
      if (!last) {
        // Cambios a pie desde donde se bajó (no se encadenan dos caminatas).
        const { start, to, meters } = this.neighbors;
        for (const label of rode) {
          if (label.dead) continue;
          for (let e = start[label.stop]; e < start[label.stop + 1]; e++) {
            const t = label.t + meters[e] / WALK_M_PER_MIN;
            if (t + this.remaining[to[e]] > this.bound) continue;
            const walk = label.walk + meters[e];
            const unknown = fareUnknown(label);
            const fare = fareOf(label);
            const slow = label.slow + meters[e] / WALK_M_PER_MIN;
            const late = label.late + meters[e] / WALK_M_PER_MIN;
            if (this.bags[to[e]].some((other) => beats(other, label.rides, t, slow, late, label.wait, walk, -1, label.estimated, unknown, fare))) continue;
            const next: Label = {
              stop: to[e],
              t,
              slow,
              late,
              wait: label.wait,
              walk,
              rides: label.rides,
              base: fare,
              baseUnknown: unknown,
              open: -1,
              openFare: 0,
              openUnknown: false,
              estimated: label.estimated,
              route: label.route,
              parent: label,
              step: { kind: 'walk', meters: meters[e] },
              dead: false,
            };
            this.place(next);
            created.push(next);
          }
        }
      }
      for (const label of rode) {
        if (label.dead || this.egress[label.stop] < 0) continue;
        const egress = this.egress[label.stop];
        targets.push({
          label,
          egress,
          t: label.t + egress / WALK_M_PER_MIN,
          slow: label.slow + egress / WALK_M_PER_MIN,
          walk: label.walk + egress,
          wait: label.wait,
          rides: label.rides,
          fare: fareOf(label),
          fareUnknown: fareUnknown(label),
          estimated: label.estimated,
        });
      }
      const best = targets.reduce((min, target) => Math.min(min, target.t), Infinity);
      if (Number.isFinite(best)) this.bound = Math.min(MAX_TRIP_MIN, best * BOUND_SHARE + BOUND_MIN);
      fresh = created;
    }
    return targets;
  }

  /**
   * Las micros con que se queda el tramo `from` → `to` en la franja, como en
   * `hops`: la que más se toma primero (las medidas antes).
   */
  members(from: number, to: number, sys: number, band: number, slot: number) {
    const { net, chooser } = this;
    const found: { p: number; i: number; j: number; ride: number; measured: boolean; times: PatternTimes }[] = [];
    for (let k = net.atStart[from]; k < net.atStart[from + 1]; k++) {
      const p = net.atPattern[k];
      const pattern = net.patterns[p];
      if (this.schedules[p] || pattern.sys !== sys || !this.running(p, slot)) continue;
      const i = net.atPos[k];
      const j = pattern.at.indexOf(to, i + 1);
      const skip = this.skips[p];
      if (j < 0 || skip?.[i] || skip?.[j]) continue;
      const times = this.times(p, band);
      const ride = times.cum[j] - times.cum[i];
      const measured = measuredShare(times, i, j) >= MIN_MEASURED_SHARE;
      // Uno que pasa dos veces por `from` (un circuito) cuenta una vez, con el viaje más corto.
      const twice = found.find((m) => m.p === p);
      if (twice) {
        if (ride < twice.ride) Object.assign(twice, { i, j, ride, measured, times });
      } else found.push({ p, i, j, ride, measured, times });
    }
    found.sort((a, b) => a.ride - b.ride || a.p - b.p);
    chooser.choose(
      band,
      Int32Array.from(found, (m) => m.p),
      Float64Array.from(found, (m) => m.ride),
      Uint8Array.from(found, (m) => (m.measured ? 1 : 0)),
      0,
      found.length,
    );
    const chosen = found.slice(0, chooser.size).map((m, i) => ({ ...m, share: chooser.shareAt(i) }));
    chosen.sort((a, b) => Number(b.measured) - Number(a.measured) || b.share - a.share || a.ride - b.ride || a.p - b.p);
    return chosen;
  }

  leg(label: Label): JourneyLeg {
    const step = label.step;
    if (step.kind !== 'ride') throw new Error('leg sin micro');
    const { net } = this;
    const board = net.stops[step.from];
    const alight = net.stops[label.stop];
    const tripOf = (pattern: Pattern, i: number, j: number): PlannedTrip => ({
      route: pattern.route,
      directionId: pattern.directionId,
      directionKey: pattern.key,
      destination: pattern.destination,
      board,
      boardMeters: 0,
      alight,
      alightMeters: 0,
      stopsBetween: j - i,
      km: kmAlong(pattern.path, board, alight),
    });
    if (step.pattern >= 0) {
      const pattern = net.patterns[step.pattern];
      const schedule = this.schedules[step.pattern];
      const i = pattern.at.indexOf(step.from);
      const j = pattern.at.indexOf(label.stop, i + 1);
      // Cada cuánto sale a esa hora: hasta la salida siguiente.
      let next = Infinity;
      if (schedule) {
        for (const run of schedule.runs) {
          const at = run.start + run.duration * schedule.share[i];
          if (at > step.departure + 0.5 && at < next) next = at;
        }
      }
      return {
        trip: tripOf(pattern, i, j),
        also: [],
        slower: [],
        time: {
          rideS: step.rideS,
          slowS: step.slowS,
          waitS: step.waitS,
          headwayS: Number.isFinite(next) ? (next - step.departure) * 60 : null,
          source: 'horario',
          schedule: schedule?.schedule ?? null,
          departure: step.departure,
          quality: 'linea',
          waitOtherBand: false,
        },
        measured: true,
      };
    }
    const members = this.members(step.from, label.stop, SYSTEM_INDEX.get(step.system) ?? 0, step.band, step.slot);
    const [primary] = members;
    const pattern = net.patterns[primary.p];
    const also: Route[] = [];
    for (const member of members.slice(1)) {
      const route = net.patterns[member.p].route;
      if (route.id !== pattern.route.id && !also.includes(route)) also.push(route);
    }
    const slower = members
      .filter((m) => m.measured && m.ride - step.rideS >= Math.max(SLOWER_MIN_S, step.rideS * SLOWER_SHARE))
      .map((m) => ({ route: net.patterns[m.p].route, extraMin: Math.round((m.ride - step.rideS) / 60) }));
    const headways = members.filter((m) => m.times.headwayS != null);
    const todayDeltaS = todayDelta(primary.times, primary.i, primary.j, step.rideS);
    // La que más pasa del tramo no pasa ahora: el tramo lo dice (si todas las juntas tampoco, su espera no se sabe).
    const stalledMin = step.band === this.nowBand ? this.stalled[primary.p] : null;
    return {
      trip: tripOf(pattern, primary.i, primary.j),
      also,
      slower,
      time: {
        rideS: step.rideS,
        slowS: step.slowS,
        waitS: step.waitS,
        headwayS: headways.length > 0 ? Math.round(1 / headways.reduce((sum, m) => sum + 1 / (m.times.headwayS ?? 1), 0)) : null,
        source: 'gps',
        schedule: null,
        departure: null,
        quality: legQuality(primary.times, primary.i, primary.j),
        waitOtherBand: members.some((m) => m.times.waitS != null && m.times.waitOtherBand),
        ...(todayDeltaS != null && { todayDeltaS }),
        ...(stalledMin != null && { stalledMin }),
      },
      measured: step.measured,
    };
  }

  journey(target: Target): Journey {
    const chain: Label[] = [];
    for (let label: Label | null = target.label; label; label = label.parent) chain.unshift(label);
    const first = chain[0].step;
    const access = first.kind === 'access' ? first.meters : 0;
    const legs: JourneyLeg[] = [];
    const transfers: number[] = [];
    let walked = 0;
    for (const label of chain.slice(1)) {
      if (label.step.kind === 'walk') walked = label.step.meters;
      else if (label.step.kind === 'ride') {
        if (legs.length > 0) transfers.push(walked);
        walked = 0;
        legs.push(this.leg(label));
      }
    }
    legs[0].trip.boardMeters = access;
    legs[legs.length - 1].trip.alightMeters = target.egress;
    const walkMin = [access, ...transfers, target.egress].reduce((sum, meters) => sum + walkMinutesOf(meters), 0);
    const fare = tripFare(
      legs.map(({ trip }) => ({ system: fareSystem(trip.route), board: trip.board, alight: trip.alight })),
      [false, ...transfers.map((meters) => meters > 0)],
    );
    return {
      key: legs.map(({ trip }) => `${trip.route.id}#${trip.directionKey}@${trip.board.id}>${trip.alight.id}`).join('|'),
      legs,
      transfers,
      walkMeters: access + transfers.reduce((a, b) => a + b, 0) + target.egress,
      time: legs.every((leg) => leg.measured) ? tripTimeOf(legs.map((leg) => leg.time), walkMin) : null,
      estimateMin: target.t,
      fare,
    };
  }
}

/**
 * Lo que el taco de hoy suma al tramo `i` → `j` (segundos, sobre `rideS`, que
 * ya lo trae); null si ningún tramo del recorrido tiene la velocidad de hoy.
 */
function todayDelta(times: PatternTimes, i: number, j: number, rideS: number): number | null {
  if (!times.typical || !times.today || times.today[j] === times.today[i]) return null;
  const today = times.cum[j] - times.cum[i];
  if (!(today > 0)) return null;
  return Math.round(rideS * (1 - (times.typical[j] - times.typical[i]) / today));
}

/** Minutos a pie de un trecho; junto al paradero (menos de 15 m), nada. La barra de tiempo los reparte igual. */
export function walkMinutesOf(meters: number): number {
  return meters < AT_STOP_M ? 0 : walkingMinutes(meters);
}

const costParts = (target: Target): CostParts => ({
  totalMin: target.t,
  slowTotalMin: target.slow,
  walkMin: target.walk / WALK_M_PER_MIN,
  waitMin: target.wait,
  rides: target.rides,
  fare: target.fare,
  fareUnknown: target.fareUnknown,
});

/** Los costos de `costParts` sin las esperas sin medir (que cuentan UNKNOWN_WAIT_MIN para ordenar). */
function optimisticCosts(target: Target, costs: number[]): number[] {
  let unknown = 0;
  for (let l: Label | null = target.label; l; l = l.parent) {
    if (l.step.kind === 'ride' && l.step.waitS === null) unknown += UNKNOWN_WAIT_MIN;
  }
  if (unknown === 0) return costs;
  const parts = costParts(target);
  return journeyCosts({ ...parts, totalMin: parts.totalMin - unknown, slowTotalMin: parts.slowTotalMin - unknown, waitMin: parts.waitMin - unknown });
}

/**
 * a deja fuera a b al elegir qué mostrar: con cualquiera de los pesos de
 * COST_WEIGHTS, b no le gana por SHOW_EPS_MIN (y una sin medición no deja
 * fuera a una medida).
 */
function overshadows(a: Target, b: Target, costs: Map<Target, number[]>): boolean {
  if (a.estimated && !b.estimated) return false;
  const [x, y] = [costs.get(a)!, costs.get(b)!];
  return x.every((cost, i) => cost <= y[i] + SHOW_EPS_MIN);
}

/** Los tramos de una llegada: sistema, subida y bajada, para no repetir la misma opción. */
function rideSignature(label: Label): string {
  const parts: string[] = [];
  for (let l: Label | null = label; l; l = l.parent) {
    if (l.step.kind === 'ride') parts.push(`${l.step.system}:${l.step.from}>${l.stop}:${l.step.pattern}`);
  }
  return parts.join('|');
}

/**
 * Elige qué mostrar. Una opción medida va si sería la mejor (o casi, por
 * SHOW_EPS_MIN) para alguien con alguno de los pesos de COST_WEIGHTS, y no
 * repite a otra que ya va; las sin medición, pocas. Después, hasta
 * MAX_JOURNEYS, alguna parecida que parte con otra línea. Ninguna que con
 * todos los pesos pierda contra ir todo a pie (`onFootMin`, minutos).
 */
function pick(search: Search, found: Target[], onFootMin: number): { journeys: Journey[]; onFoot: boolean } {
  const costs = new Map(found.map((target) => [target, journeyCosts(costParts(target))]));
  // Ir todo a pie, con los mismos pesos: sin espera, sin micros y sin pasaje.
  const footCosts = COST_WEIGHTS.map((weights) => weights.outside * onFootMin);
  // Contra ir a pie, una espera sin medir no cuenta (UNKNOWN_WAIT_MIN es para
  // ordenar): se compara con lo mejor que podría ser.
  const sure = new Map(found.map((target) => [target, optimisticCosts(target, costs.get(target)!)]));
  // Una que con ningún peso le gana por más de SHOW_EPS_MIN a ir a pie no va
  // (como `overshadows`): subir para volver caminando, o caminar casi todo.
  const targets = found.filter((target) => sure.get(target)!.some((cost, i) => cost + SHOW_EPS_MIN < footCosts[i]));
  const score = (t: Target) => journeyCost(costParts(t), CENTRAL_WEIGHTS) + (t.estimated ? 1000 : 0);
  const sorted = [...targets].sort((a, b) => score(a) - score(b) || a.walk - b.walk);
  const seen = new Set<string>();
  const unique = sorted.filter((t) => {
    const signature = rideSignature(t.label);
    if (seen.has(signature)) return false;
    seen.add(signature);
    return true;
  });
  // Lo mejor que se puede con cada combinación de pesos, entre las medidas.
  const best = COST_WEIGHTS.map((_, i) =>
    unique.reduce((min, target) => (target.estimated ? min : Math.min(min, costs.get(target)![i])), Infinity),
  );
  const worth = (target: Target) => costs.get(target)!.some((cost, i) => cost <= best[i] + SHOW_EPS_MIN);
  const front: Target[] = [];
  for (const target of unique) {
    if (!target.estimated && worth(target) && !front.some((other) => overshadows(other, target, costs))) front.push(target);
  }
  // Sin medición van pocas, pero la mejor de cada cantidad de micros primero: que
  // la 302 con dos trenes rápidos no deje fuera la 302 con una micro.
  const estimated: Target[] = [];
  const fits = (target: Target) => ![...front, ...estimated].some((other) => overshadows(other, target, costs));
  const rides = new Set<number>();
  for (const target of unique) {
    if (target.estimated && !rides.has(target.rides) && fits(target)) {
      rides.add(target.rides);
      estimated.push(target);
    }
  }
  for (const target of unique) {
    if (estimated.length >= MAX_ESTIMATED) break;
    if (target.estimated && !estimated.includes(target) && fits(target)) estimated.push(target);
  }
  front.push(...estimated.sort((a, b) => score(a) - score(b)));
  const chosen = front.slice(0, MAX_JOURNEYS);
  const journeys = chosen.map((target) => search.journey(target));
  // Otra forma de partir, con las mismas pocas micros que la que menos tiene: si
  // esa no pasa, esta sirve. Nunca la misma más una micro. Se mide con el costo
  // de los pesos del medio: una que camina mucho más tiene que ganarlo en tiempo.
  const firstLine = (journey: Journey) => journey.legs[0].trip.route.id;
  const starts = new Set(journeys.map(firstLine));
  const measured = chosen.filter((t) => !t.estimated);
  const fastest = Math.min(...measured.map((t) => t.t));
  const fewest = Math.min(...measured.map((t) => t.rides));
  const limit = Math.min(...measured.map(score)) + fastest * ALTERNATIVE_SHARE + ALTERNATIVE_MIN;
  for (const target of unique) {
    if (journeys.length >= MAX_JOURNEYS) break;
    if (chosen.includes(target) || target.estimated || target.rides > fewest) continue;
    if (score(target) > limit) continue;
    const journey = search.journey(target);
    if (starts.has(firstLine(journey))) continue;
    starts.add(firstLine(journey));
    journeys.push(journey);
  }
  // A pie se dice si sería lo mejor, o casi, con algún peso (contra las medidas,
  // o las sin medición si no hay), o si les ganó a todas.
  const against = targets.some((t) => !t.estimated) ? targets.filter((t) => !t.estimated) : targets;
  const onFoot =
    found.length > 0 &&
    (against.length === 0 || footCosts.some((cost, i) => against.every((t) => cost <= sure.get(t)![i] + SHOW_EPS_MIN)));
  journeys.sort((a, b) => {
    if (a.time && b.time)
      return (
        a.time.rankMin - b.time.rankMin ||
        a.legs.length - b.legs.length ||
        a.time.slowTotalMin - b.time.slowTotalMin ||
        a.walkMeters - b.walkMeters
      );
    if (a.time) return -1;
    if (b.time) return 1;
    return a.estimateMin - b.estimateMin;
  });
  return { journeys, onFoot };
}

/**
 * Metros a pie de A a B, para comparar con las opciones: la línea recta por el
 * rodeo que miden, hacia el otro punto, el paradero más cercano a A y el más
 * cercano a B (a ON_FOOT_STOP_M o menos; el mayor de los dos, así un río o una
 * vía sin paso de por medio cuenta). Más allá de WALK_REACH_M no hay medición:
 * Infinity, no se compara; tampoco sin paraderos cerca, salvo a menos de un
 * primer anillo (WALK_RINGS_M[0]), con el factor típico.
 */
function onFootMeters(net: Network, walk: StreetWalk, origin: LatLng, destination: LatLng): number {
  const straight = distanceMeters(origin, destination);
  if (straight > WALK_REACH_M) return Infinity;
  let factor = 0;
  for (const [from, to] of [
    [origin, destination],
    [destination, origin],
  ] as const) {
    const stop = nearestStop(net, from, ON_FOOT_STOP_M);
    if (!stop) continue;
    const away = distanceMeters([stop.lat, stop.lng], to);
    if (away >= AT_STOP_M) factor = Math.max(factor, walk.toStop(to, stop) / away);
  }
  if (factor > 0) return straight * Math.max(1, factor);
  return straight <= WALK_RINGS_M[0] ? straight * DEFAULT_WALK_FACTOR : Infinity;
}

/** El paradero de la red más cercano al punto, a `radius` metros o menos en línea recta. */
function nearestStop(net: Network, point: LatLng, radius: number): Stop | null {
  const dLat = radius / 111_000;
  const dLng = dLat / Math.cos((point[0] * Math.PI) / 180);
  let best: Stop | null = null;
  let bestMeters = radius;
  for (const stop of net.stops) {
    if (Math.abs(stop.lat - point[0]) > dLat || Math.abs(stop.lng - point[1]) > dLng) continue;
    const meters = distanceMeters(point, [stop.lat, stop.lng]);
    if (meters <= bestMeters) {
      best = stop;
      bestMeters = meters;
    }
  }
  return best;
}

/** Todas las formas de ir de A a B que valen la pena, de la más rápida a la más lenta. */
export function planJourneys({ origin, destination, routes, walk = ESTIMATED_WALK, travel, now, live = null, bypassed = [] }: JourneyQuery): JourneyPlan {
  const net = networkOf(routes);
  const search = new Search(net, walk, travel, now, destination, live, bypassed);
  const footMeters = onFootMeters(net, walk, origin, destination);
  const { journeys, onFoot } = pick(search, search.run(origin), footMeters / WALK_M_PER_MIN);
  const direct = journeys.some((journey) => journey.legs.length === 1);
  const used = new Set(journeys.flatMap((journey) => journey.legs.flatMap((leg) => [leg.trip.route.id, ...leg.also.map((route) => route.id)])));
  const sleeping = notRunning(origin, destination, routes, walk, now).filter((route) => !used.has(route.id));
  const bypassing = skippingRoutes(origin, destination, routes, walk, bypassed).filter((route) => !used.has(route.id) && !sleeping.includes(route));
  return {
    journeys,
    oppositeOnly: direct ? [] : planTrips(origin, destination, routes, PLANNER_RADIUS_M, walk).oppositeOnly,
    notRunning: sleeping,
    // Una que no pasa por ese paradero desde hace días se dice una vez, como de otra calle.
    skipping: live
      ? skippingRoutes(origin, destination, routes, walk, live.detours).filter(
          (route) => !used.has(route.id) && !sleeping.includes(route) && !bypassing.includes(route),
        )
      : [],
    bypassing,
    onFoot: onFoot ? { meters: footMeters, minutes: walkingMinutes(footMeters) } : null,
    streets: walk.streets,
    timed: journeys.some((journey) => journey.time != null),
  };
}

/** Las que van de A a B sin cambiar (como en `notRunning`), pero subiendo o bajando en un paradero de la lista (que hoy se saltan, o por donde no pasan). */
function skippingRoutes(origin: LatLng, destination: LatLng, routes: readonly Route[], walk: StreetWalk, detours: readonly SkippedStops[]): Route[] {
  if (detours.length === 0) return [];
  const byKey = skippedByKey(detours);
  const found: Route[] = [];
  for (const trip of planTrips(origin, destination, routes, PLANNER_WIDE_RADIUS_M, walk).trips) {
    if (found.includes(trip.route) || trip.directionId == null) continue;
    const skipped = byKey.get(`${trip.route.code}#${trip.directionId}`);
    if (skipped && (skipped.has(stopCode(trip.board.id)) || skipped.has(stopCode(trip.alight.id)))) found.push(trip.route);
  }
  return found;
}

/** Lo que se tarda en llegar al paradero antes de mirar si la micro corre (minutos). */
const NOT_RUNNING_AHEAD_MIN = 10;

/**
 * Las líneas que van de A a B sin cambiar (a PLANNER_WIDE_RADIUS_M o menos a
 * pie de cada uno) pero que a esa hora no corren: las con horario, si no salen
 * en MAX_SCHEDULE_WAIT_MIN; las demás, si sus horas de servicio no la cubren.
 */
function notRunning(origin: LatLng, destination: LatLng, routes: readonly Route[], walk: StreetWalk, now: Date): Route[] {
  const day = serviceDayOf(now);
  const minute = chileClock(now).minutes;
  const soon = new Date(now.getTime() + NOT_RUNNING_AHEAD_MIN * 60_000);
  const found: Route[] = [];
  for (const trip of planTrips(origin, destination, routes, PLANNER_WIDE_RADIUS_M, walk).trips) {
    if (found.includes(trip.route)) continue;
    if (trip.route.type === 'biotren' || fareSystem(trip.route) === 'santa-juana') {
      const scheduled = scheduledRuns(trip.route, trip.directionId, trip.directionKey, day);
      if (scheduled) {
        // En viaje o por salir de la cabecera en las próximas horas.
        const soonRun = scheduled.runs.some((run) => run.start + run.duration >= minute && run.start <= minute + MAX_SCHEDULE_WAIT_MIN);
        if (!soonRun) found.push(trip.route);
        continue;
      }
    }
    if (trip.route.serviceSpans && !isRouteOperatingAt(trip.route, soon)) found.push(trip.route);
  }
  return found;
}
