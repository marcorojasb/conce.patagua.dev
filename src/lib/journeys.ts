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
//   tramo («10A, 11E, 16H y 12 más»): se espera a la primera que pase (con
//   las esperas medidas w de cada una, la de todas es 1/Σ(1/w)) y se va lo que
//   tarda en promedio la que llega, pesada por cuánto pasa cada una. Las que
//   tardan mucho más que la más rápida en ese tramo (dan una vuelta) no se
//   juntan; las que tardan bastante más, se dicen.
// - El Biotrén y la 201 van con su horario (src/lib/trip-times.ts): la espera
//   es lo que falta para la próxima salida desde ese paradero a la hora en que
//   se llega, y L2 con L1 en Concepción es un solo pasaje (src/lib/trip-fares.ts).
// - Lo que se camina: hasta 1 km de A al paradero y del paradero a B, y hasta
//   400 m en un cambio, por calles (src/lib/street-walk.ts).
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
  TRANSFER_RADIUS_M,
  kmAlong,
  legsOf,
  planTrips,
  type PlannedTrip,
} from '@/lib/planner';
import { chileClock, isChileHoliday } from '@/lib/chile-time';
import { isRouteOperatingAt, isRouteOperatingAtClock } from '@/lib/operating-hours';
import { ESTIMATED_WALK, type StreetWalk } from '@/lib/street-walk';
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
/** Lo que se camina de A al paradero y del paradero a B, como mucho. */
export const ACCESS_MAX_M = PLANNER_WIDE_RADIUS_M;
/** Lo que se camina en un cambio, como mucho. */
export const TRANSFER_MAX_M = TRANSFER_RADIUS_M;
/** Cuántas opciones se muestran como mucho. */
export const MAX_JOURNEYS = 8;

/** Velocidad de respaldo (sin GPS), solo para ordenar: nunca se muestra. */
const URBAN_FALLBACK_KMH = 17;
const INTERURBAN_FALLBACK_KMH = 28;
/** Una micro se junta con la más rápida del tramo si tarda menos de esto (vueltas fuera). */
const GROUP_SLACK = 1.5;
const GROUP_SLACK_S = 180;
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
/** Otra forma de partir, hasta esto más lenta que la más rápida. */
const ALTERNATIVE_SHARE = 1.25;
const ALTERNATIVE_MIN = 5;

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

/** Lo de hoy que solo vale con «Ahora». */
export interface JourneyLive {
  /** Velocidad de la última hora (/api/speeds): el taco de hoy. */
  speeds: BusSpeeds | null;
  /** Paraderos que una línea se está saltando hoy: los que ve el GPS (/api/detours) y los de un aviso de desvío vigente. */
  detours: readonly SkippedStops[];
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
  /** Sentidos que pasan por cada paradero: de atStart[s] a atStart[s + 1]. */
  atStart: Int32Array;
  atPattern: Int32Array;
  atPos: Int32Array;
  cells: Map<string, number[]>;
  scratch: Scratch;
  /** Minutos por sentido y franja de los últimos datos del recolector (y sin datos). */
  times: { travel: TravelTimes | null; byKey: Map<number, PatternTimes> };
}

interface Scratch {
  gen: number;
  stamp: Int32Array;
  minRide: Float64Array;
  lamAll: Float64Array;
  lamKnown: Float64Array;
  lamMeasured: Float64Array;
  rideMeasured: Float64Array;
  slowMeasured: Float64Array;
  lamEstimated: Float64Array;
  rideEstimated: Float64Array;
  slowEstimated: Float64Array;
  /** El sentido que más pasa del tramo y cuánto pasa. */
  primary: Int32Array;
  primaryLam: Float64Array;
  /** Cuántos sentidos juntos hacen el tramo. */
  members: Int32Array;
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
    atStart,
    atPattern,
    atPos,
    cells,
    times: { travel: null, byKey: new Map() },
    scratch: {
      gen: 0,
      stamp: new Int32Array(slots),
      minRide: new Float64Array(slots),
      lamAll: new Float64Array(slots),
      lamKnown: new Float64Array(slots),
      lamMeasured: new Float64Array(slots),
      rideMeasured: new Float64Array(slots),
      slowMeasured: new Float64Array(slots),
      lamEstimated: new Float64Array(slots),
      rideEstimated: new Float64Array(slots),
      slowEstimated: new Float64Array(slots),
      primary: new Int32Array(slots),
      primaryLam: new Float64Array(slots),
      members: new Int32Array(slots),
    },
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

/** Cambios a pie de cada paradero: los que quedan a TRANSFER_MAX_M o menos por calles. */
function neighborsOf(net: Network, walk: StreetWalk): Neighbors {
  if (cachedNeighbors?.net === net && cachedNeighbors.walk === walk) return cachedNeighbors;
  const start = new Int32Array(net.stops.length + 1);
  const to: number[] = [];
  const meters: number[] = [];
  net.stops.forEach((stop, s) => {
    start[s] = to.length;
    stopsNear(net, stop.lat, stop.lng, TRANSFER_MAX_M, (k) => {
      if (k === s) return;
      const m = walk.between(stop, net.stops[k]);
      if (m <= TRANSFER_MAX_M) {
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

/** Tramos en micro desde un paradero en una franja: un destino por paradero y sistema de pago. */
interface Hops {
  to: Int32Array;
  sys: Uint8Array;
  /** Espera de la primera que pase, con las esperas medidas (s); NaN si ninguna tiene. */
  wait: Float64Array;
  /** Con la que se ordena: la medida, o UNKNOWN_WAIT_MIN. */
  rankWait: Float64Array;
  ride: Float64Array;
  slow: Float64Array;
  measured: Uint8Array;
  /** El recorrido que más pasa del tramo: no se vuelve a subir al mismo recién bajado. */
  route: Route[];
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
  readonly nowBand: number;
  readonly todayTimes = new Map<number, PatternTimes | null>();
  readonly hopsCache = new Map<number, Hops>();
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
    this.travel = travel;
    this.clockMin = chileClock(now).minutes;
    this.bandByHour = new Int8Array(24).fill(-1);
    if (travel) {
      for (let hour = 0; hour < 24; hour++) this.bandByHour[hour] = travel.bands.findIndex(([from, to]) => hour >= from && hour < to);
    }
    this.nowBand = this.bandAt(0);
    this.speeds = live ? freshSpeeds(live.speeds, now.getTime()) : null;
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
    stopsNear(net, destination[0], destination[1], ACCESS_MAX_M, (k) => {
      const meters = walk.toStop(destination, net.stops[k]);
      if (meters <= ACCESS_MAX_M) this.egress[k] = meters;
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
    const cache = this.net.times;
    if (cache.travel !== this.travel) {
      cache.travel = this.travel;
      cache.byKey.clear();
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
      if (today) return today;
    }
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
    for (let pass = 0; pass < 2; pass++) {
      for (let k = net.atStart[s]; k < net.atStart[s + 1]; k++) {
        const p = net.atPattern[k];
        if (this.schedules[p] || !this.running(p, runSlot)) continue;
        const pattern = net.patterns[p];
        const i = net.atPos[k];
        const skip = this.skips[p];
        if (skip?.[i]) continue;
        const times = this.times(p, band);
        const lam = 1 / (times.waitS ?? UNKNOWN_WAIT_MIN * 60);
        const only = last ? this.egressPos[p] : null;
        const count = only ? only.length : pattern.at.length;
        for (let q = only ? 0 : i + 1; q < count; q++) {
          const j = only ? only[q] : q;
          if (j <= i || skip?.[j]) continue;
          const slot = pattern.at[j] * SYSTEMS + pattern.sys;
          const ride = times.cum[j] - times.cum[i];
          if (pass === 0) {
            if (sc.stamp[slot] !== gen) {
              sc.stamp[slot] = gen;
              sc.minRide[slot] = ride;
              sc.lamAll[slot] = sc.lamKnown[slot] = 0;
              sc.lamMeasured[slot] = sc.rideMeasured[slot] = sc.slowMeasured[slot] = 0;
              sc.lamEstimated[slot] = sc.rideEstimated[slot] = sc.slowEstimated[slot] = 0;
              sc.primaryLam[slot] = -1;
              sc.members[slot] = 0;
              touched.push(slot);
            } else if (ride < sc.minRide[slot]) sc.minRide[slot] = ride;
            continue;
          }
          if (ride > sc.minRide[slot] * GROUP_SLACK + GROUP_SLACK_S) continue;
          sc.lamAll[slot] += lam;
          sc.members[slot]++;
          if (times.waitS != null) sc.lamKnown[slot] += lam;
          const measured = measuredShare(times, i, j) >= MIN_MEASURED_SHARE;
          // Como en `members`: la medida que más pasa.
          const weight = lam + (measured ? 1 : 0);
          if (weight > sc.primaryLam[slot]) {
            sc.primaryLam[slot] = weight;
            sc.primary[slot] = p;
          }
          if (measured) {
            sc.lamMeasured[slot] += lam;
            sc.rideMeasured[slot] += lam * ride;
            sc.slowMeasured[slot] += lam * ride * times.slowRatio;
          } else {
            sc.lamEstimated[slot] += lam;
            sc.rideEstimated[slot] += lam * ride;
            sc.slowEstimated[slot] += lam * ride * times.slowRatio;
          }
        }
      }
    }
    // Bajarse solo sirve cerca de B o donde se puede tomar algo que no sea una de estas mismas micros.
    const useful = touched.filter((slot) => {
      const to = Math.floor(slot / SYSTEMS);
      return this.egress[to] >= 0 || this.neighbors.options[to] > sc.members[slot];
    });
    const n = useful.length;
    const hops: Hops = {
      to: new Int32Array(n),
      sys: new Uint8Array(n),
      wait: new Float64Array(n),
      rankWait: new Float64Array(n),
      ride: new Float64Array(n),
      slow: new Float64Array(n),
      measured: new Uint8Array(n),
      route: new Array<Route>(n),
    };
    useful.forEach((slot, h) => {
      hops.to[h] = Math.floor(slot / SYSTEMS);
      hops.sys[h] = slot % SYSTEMS;
      const measured = sc.lamMeasured[slot] > 0;
      hops.measured[h] = measured ? 1 : 0;
      hops.ride[h] = measured ? sc.rideMeasured[slot] / sc.lamMeasured[slot] : sc.rideEstimated[slot] / sc.lamEstimated[slot];
      hops.slow[h] = measured ? sc.slowMeasured[slot] / sc.lamMeasured[slot] : sc.slowEstimated[slot] / sc.lamEstimated[slot];
      hops.wait[h] = sc.lamKnown[slot] > 0 ? 1 / sc.lamKnown[slot] : Number.NaN;
      hops.rankWait[h] = sc.lamKnown[slot] > 0 ? hops.wait[h] : UNKNOWN_WAIT_MIN * 60;
      hops.route[h] = net.patterns[sc.primary[slot]].route;
    });
    this.hopsCache.set(key, hops);
    return hops;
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
    for (let h = 0; h < hops.to.length; h++) {
      // Bajarse y volver a subir a la misma línea no lleva a ninguna parte.
      if (hops.route[h] === from.route) continue;
      const to = hops.to[h];
      if (from.t + (hops.rankWait[h] + hops.ride[h]) / 60 + this.remaining[to] > this.bound) continue;
      const wait = hops.wait[h];
      offer.system = FARE_SYSTEMS[hops.sys[h]];
      offer.band = band;
      offer.pattern = -1;
      offer.departure = -1;
      offer.waitS = Number.isNaN(wait) ? null : wait;
      offer.rankWaitMin = hops.rankWait[h] / 60;
      offer.rideS = hops.ride[h];
      offer.slowS = hops.slow[h];
      offer.measured = hops.measured[h] === 1;
      this.ride(from, to, hops.route[h], offer, out);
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
    stopsNear(net, origin[0], origin[1], ACCESS_MAX_M, (k) => {
      const meters = walk.toStop(origin, net.stops[k]);
      if (meters > ACCESS_MAX_M) return;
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

  /** Las micros que hacen el tramo `from` → `to` en la franja, como en `hops`, de la que más pasa a la que menos. */
  members(from: number, to: number, sys: number, band: number, slot: number) {
    const { net } = this;
    const found: { p: number; i: number; j: number; ride: number; lam: number; measured: boolean; times: PatternTimes }[] = [];
    for (let k = net.atStart[from]; k < net.atStart[from + 1]; k++) {
      const p = net.atPattern[k];
      const pattern = net.patterns[p];
      if (this.schedules[p] || pattern.sys !== sys || !this.running(p, slot)) continue;
      const i = net.atPos[k];
      const j = pattern.at.indexOf(to, i + 1);
      const skip = this.skips[p];
      if (j < 0 || skip?.[i] || skip?.[j]) continue;
      const times = this.times(p, band);
      found.push({
        p,
        i,
        j,
        ride: times.cum[j] - times.cum[i],
        lam: 1 / (times.waitS ?? UNKNOWN_WAIT_MIN * 60),
        measured: measuredShare(times, i, j) >= MIN_MEASURED_SHARE,
        times,
      });
    }
    const fastest = Math.min(...found.map((m) => m.ride));
    return found
      .filter((m) => m.ride <= fastest * GROUP_SLACK + GROUP_SLACK_S)
      .sort((a, b) => Number(b.measured) - Number(a.measured) || b.lam - a.lam || a.ride - b.ride);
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
 * MAX_JOURNEYS, alguna parecida que parte con otra línea.
 */
function pick(search: Search, targets: Target[]): Journey[] {
  const costs = new Map(targets.map((target) => [target, journeyCosts(costParts(target))]));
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
  // esa no pasa, esta sirve. Nunca la misma más una micro.
  const firstLine = (journey: Journey) => journey.legs[0].trip.route.id;
  const starts = new Set(journeys.map(firstLine));
  const measured = chosen.filter((t) => !t.estimated);
  const fastest = Math.min(...measured.map((t) => t.t));
  const fewest = Math.min(...measured.map((t) => t.rides));
  for (const target of unique) {
    if (journeys.length >= MAX_JOURNEYS) break;
    if (chosen.includes(target) || target.estimated || target.rides > fewest) continue;
    if (target.t > fastest * ALTERNATIVE_SHARE + ALTERNATIVE_MIN) continue;
    const journey = search.journey(target);
    if (starts.has(firstLine(journey))) continue;
    starts.add(firstLine(journey));
    journeys.push(journey);
  }
  return journeys.sort((a, b) => {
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
}

/** Todas las formas de ir de A a B que valen la pena, de la más rápida a la más lenta. */
export function planJourneys({ origin, destination, routes, walk = ESTIMATED_WALK, travel, now, live = null, bypassed = [] }: JourneyQuery): JourneyPlan {
  const net = networkOf(routes);
  const search = new Search(net, walk, travel, now, destination, live, bypassed);
  const journeys = pick(search, search.run(origin));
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
    streets: walk.streets,
    timed: journeys.some((journey) => journey.time != null),
  };
}

/** Las que van de A a B sin cambiar, pero subiendo o bajando en un paradero de la lista (que hoy se saltan, o por donde no pasan). */
function skippingRoutes(origin: LatLng, destination: LatLng, routes: readonly Route[], walk: StreetWalk, detours: readonly SkippedStops[]): Route[] {
  if (detours.length === 0) return [];
  const byKey = skippedByKey(detours);
  const found: Route[] = [];
  for (const trip of planTrips(origin, destination, routes, ACCESS_MAX_M, walk).trips) {
    if (found.includes(trip.route) || trip.directionId == null) continue;
    const skipped = byKey.get(`${trip.route.code}#${trip.directionId}`);
    if (skipped && (skipped.has(stopCode(trip.board.id)) || skipped.has(stopCode(trip.alight.id)))) found.push(trip.route);
  }
  return found;
}

/** Lo que se tarda en llegar al paradero antes de mirar si la micro corre (minutos). */
const NOT_RUNNING_AHEAD_MIN = 10;

/**
 * Las líneas que van de A a B sin cambiar (caminando hasta 1 km) pero que a
 * esa hora no corren: las con horario, si no salen en MAX_SCHEDULE_WAIT_MIN;
 * las demás, si sus horas de servicio no la cubren.
 */
function notRunning(origin: LatLng, destination: LatLng, routes: readonly Route[], walk: StreetWalk, now: Date): Route[] {
  const day = serviceDayOf(now);
  const minute = chileClock(now).minutes;
  const soon = new Date(now.getTime() + NOT_RUNNING_AHEAD_MIN * 60_000);
  const found: Route[] = [];
  for (const trip of planTrips(origin, destination, routes, ACCESS_MAX_M, walk).trips) {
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
