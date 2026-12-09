// Micros que el GPS de su línea ve venir a un paradero y que la lista de la
// fuente (stopInfo) no trae. La lista deja fuera a veces una micro que viene:
// el recolector lo midió en toda la red (un día, 9-12-2026): de las consultas
// en que el GPS veía venir una micro a 2 a 15 min, en el 6 % la lista no la
// traía, en cualquier línea. El mapa en modo GPS sí la dibuja, porque dibuja
// el GPS de cada línea: la ficha decía otra cosa que el mapa. Bitácora:
// docs/research/llegadas-que-la-app-omite-2026-12-09.md.
//
// Por eso las llegadas en vivo suman esas micros, marcadas:
// - Se consulta el GPS (/api/route-vehicles) de todos los sentidos que pasan
//   por el paradero, sin los que nacen o terminan en él (en la cabecera las
//   micros esperan su salida; donde termina nadie sube), de a lo más
//   STOP_GPS.maxPairs por vuelta: así una ficha abierta pide a lo más 16 por
//   minuto aunque el paradero tenga 55 sentidos (O'Higgins esq. Orompello).
//   Si tiene más, las tandas rotan: va primero el que hace más tiempo no se
//   pide (en la primera, los que la lista no trae y están en servicio, luego
//   los que trae con menos micros y al final los de servicio fuera de hora),
//   así cada sentido se vuelve a pedir a lo más cada N / maxPairs vueltas
//   (3,5 min con 55), y lo que trajeron las anteriores sigue valiendo
//   mientras su GPS no pase de GPS_MAX_AGE_MS. Si la intermediaria dice que
//   llegó a su tope, un minuto sin pedir (STOP_GPS.pauseMs).
// - Una micro viene si su GPS es de hace a lo más GPS_MAX_AGE_MS (lo mismo
//   que el mapa), está a AHEAD.maxOffsetM o menos de su trazado y en el
//   sentido de su rumbo (la misma regla con que el mapa la hace avanzar),
//   fuera de la cabecera y antes del paradero o recién pasándolo.
// - Sus minutos los estima el visor desde ese GPS con la velocidad medida en
//   la última hora en cada tramo (/api/speeds, la misma con que el mapa la
//   hace avanzar). Si menos de STOP_GPS.minMeasuredShare del camino tiene
//   velocidad medida no se dan minutos, solo la distancia: la velocidad de
//   respaldo solo ordena (como en el planificador). Entran las que llegarían
//   en STOP_GPS.horizonMs, lo mismo que anuncia la fuente.
// - Nunca se repite una micro que la lista trae (por patente; ver
//   gpsOnlyArrivals en live-arrivals.ts) y nunca entra una sin GPS.

import type { BusSpeeds } from '@/lib/bus-speeds';
import { isRouteOperatingAt } from '@/lib/operating-hours';
import { AHEAD, directionTrack, secondsAlong, trackSpeeds, usableSpeeds, type DirectionTrack } from '@/realtime/gps-ahead';
import { arrivalOrder, isGone, visorServiceNames, type LiveArrival, type LiveDirection } from '@/realtime/live-arrivals';
import { GPS_MAX_AGE_MS, vehicleAge, type GpsVehicle, type ServiceGps } from '@/realtime/route-vehicles';
import type { Route, RouteDirection } from '@/types/transport';

export const STOP_GPS = {
  /** Sentidos que se piden a lo más en cada vuelta (la intermediaria acepta 16 y el mapa usa los suyos). */
  maxPairs: 8,
  /** La intermediaria llegó a su tope (rate_limited): tanto sin pedir GPS para el paradero. */
  pauseMs: 60_000,
  /** La fuente anuncia las micros que llegan en los próximos ~30 min: lo mismo aquí. */
  horizonMs: 30 * 60_000,
  /** Recién pasada o detenida en el paradero: todavía cuenta (como en Cerca de ti). */
  passedM: 40,
  /** Parte del camino con velocidad medida para dar minutos (la regla del planificador). */
  minMeasuredShare: 0.7,
  /** Sin ninguna velocidad medida, solo para ordenar y para el horizonte: nunca se muestra. */
  orderKmh: 20,
} as const;

export interface StopGpsTarget {
  route: Route;
  direction: RouteDirection;
}

export interface StopGpsSelection {
  /** Pares "<SERVICIO>:<I|R>" a pedir en esta vuelta, en orden de prioridad (a lo más STOP_GPS.maxPairs). */
  pairs: string[];
  /** Recorrido y sentido del visor de cada par del paradero, también de los que esta vez no se piden. */
  targets: Map<string, StopGpsTarget>;
}

/** Lo que va quedando de las tandas anteriores para un paradero. */
export interface StopGpsRotation {
  /** Cuándo se pidió cada par por última vez (hora del equipo). */
  askedAt: Readonly<Record<string, number>>;
}

const pairDirection = (direction: Pick<RouteDirection, 'directionId'>): LiveDirection => (direction.directionId === 0 ? 'I' : 'R');

/**
 * Los sentidos del paradero y cuáles se piden en esta vuelta (ver la
 * cabecera). `listed` son las micros que la lista trae ahora; `at`, la hora
 * para saber qué recorridos están en servicio; `rotation`, cuándo se pidió
 * cada par (sin ella, todos cuentan como nunca pedidos).
 */
export function stopGpsSelection(
  stopId: string,
  routes: readonly Route[],
  listed: readonly Pick<LiveArrival, 'route' | 'direction'>[],
  at: Date,
  rotation?: StopGpsRotation,
): StopGpsSelection {
  const listedCount = new Map<string, number>();
  for (const arrival of listed) {
    const key = `${arrival.route}:${arrival.direction ?? ''}`;
    listedCount.set(key, (listedCount.get(key) ?? 0) + 1);
  }
  const candidates: Array<{ pair: string; target: StopGpsTarget; listed: number; operating: boolean; order: number }> = [];
  const seen = new Set<string>();
  for (const route of routes) {
    // Sin horario de servicio no se sabe: cuenta como en servicio.
    const operating = !route.serviceSpans || isRouteOperatingAt(route, at);
    for (const direction of route.directions ?? []) {
      const index = direction.stops.findIndex((stop) => stop.id === stopId);
      if (index <= 0 || index === direction.stops.length - 1) continue;
      for (const name of visorServiceNames(route.code, direction)) {
        const pair = `${name}:${pairDirection(direction)}`;
        if (seen.has(pair)) continue;
        seen.add(pair);
        const count = (listedCount.get(`${name}:${pairDirection(direction)}`) ?? 0) + (listedCount.get(`${name}:`) ?? 0);
        candidates.push({ pair, target: { route, direction }, listed: count, operating, order: candidates.length });
      }
    }
  }
  // Primero el que hace más tiempo no se pide (uno nunca pedido, antes que
  // todos); a igual, los que la lista no trae y están en servicio, luego los
  // que trae (con menos micros primero) y al final los de servicio fuera de hora.
  const rank = (c: (typeof candidates)[number]) => (c.listed === 0 ? (c.operating ? 0 : 2) : 1);
  const askedAt = (c: (typeof candidates)[number]) => rotation?.askedAt[c.pair] ?? Number.NEGATIVE_INFINITY;
  const order = (a: (typeof candidates)[number], b: (typeof candidates)[number]) => {
    const older = askedAt(a) - askedAt(b);
    // Dos nunca pedidos (−Infinity − −Infinity) empatan.
    if (older && !Number.isNaN(older)) return older;
    return rank(a) - rank(b) || a.listed - b.listed || a.order - b.order;
  };
  candidates.sort(order);
  return {
    pairs: candidates.slice(0, STOP_GPS.maxPairs).map((c) => c.pair),
    targets: new Map(candidates.map((c) => [c.pair, c.target])),
  };
}

/** El GPS de los sentidos de un paradero que van trayendo las tandas. */
export interface StopGpsMemory extends StopGpsRotation {
  stopId: string;
  askedAt: Record<string, number>;
  /** Lo último bueno de cada par (reloj del servidor). */
  services: Record<string, Extract<ServiceGps, { status: 'ok' }>>;
  /** Hasta cuándo no se pide GPS (hora del equipo): la intermediaria llegó a su tope. */
  pausedUntil: number;
}

export function emptyStopGpsMemory(stopId: string): StopGpsMemory {
  return { stopId, askedAt: {}, services: {}, pausedUntil: 0 };
}

/**
 * Suma una tanda a lo que se sabe del paradero: cada par pedido queda con su
 * hora (hora del equipo, `at`) aunque esta vez no haya respondido, para que
 * la rotación siga; uno que no respondió conserva su último dato bueno (lo
 * descarta approachingVehicles cuando su GPS pasa de GPS_MAX_AGE_MS) y uno
 * más viejo que el que ya se tiene (caché de otra instancia) no lo pisa. Si
 * alguno vino «rate_limited», se pausa STOP_GPS.pauseMs.
 */
export function rememberStopGps(
  memory: StopGpsMemory,
  services: Readonly<Record<string, ServiceGps>>,
  asked: readonly string[],
  at: number,
): StopGpsMemory {
  const askedAt = { ...memory.askedAt };
  const kept = { ...memory.services };
  let limited = false;
  for (const pair of asked) {
    askedAt[pair] = at;
    const answer = services[pair];
    if (answer?.status === 'ok') {
      const previous = kept[pair];
      if (!previous || previous.fetchedAt <= answer.fetchedAt) kept[pair] = answer;
    } else if (answer?.status === 'rate_limited') {
      limited = true;
    }
  }
  return { ...memory, askedAt, services: kept, pausedUntil: limited ? at + STOP_GPS.pauseMs : memory.pausedUntil };
}

/** Una micro que viene al paradero, según su GPS y su trazado. */
export interface ApproachingVehicle {
  pair: string;
  vehicle: GpsVehicle;
  /** Hora de su GPS (ms Unix, reloj del servidor): la del reporte o, sin ella, la de la consulta. */
  positionAt: number;
  track: DirectionTrack;
  /** Metros desde el inicio del sentido: su GPS y el paradero. */
  along: number;
  stopAlong: number;
}

/**
 * Las micros de los pares consultados que vienen al paradero (ver la
 * cabecera), una por patente (la de GPS más nuevo). `now` en el reloj del
 * servidor de /api/route-vehicles (sourceClock).
 */
export function approachingVehicles(
  stopId: string,
  selection: StopGpsSelection,
  services: Readonly<Record<string, ServiceGps>>,
  now: number,
): ApproachingVehicle[] {
  const out: ApproachingVehicle[] = [];
  const indexByPlate = new Map<string, number>();
  for (const [pair, target] of selection.targets) {
    const service = services[pair];
    if (service?.status !== 'ok' || service.vehicles.length === 0) continue;
    const track = directionTrack(target.direction);
    const stopIndexes = track.stopIds.flatMap((id, i) => (id === stopId ? [i] : []));
    if (stopIndexes.length === 0) continue;
    for (const vehicle of service.vehicles) {
      const positionAt = vehicle.reportedAt ?? service.fetchedAt;
      const age = vehicleAge(vehicle, now) ?? Math.max(0, now - service.fetchedAt);
      if (age > GPS_MAX_AGE_MS) continue;
      const projected = track.project(vehicle.lat, vehicle.lng, vehicle.bearing);
      if (!projected || !projected.aligned || projected.offset > AHEAD.maxOffsetM || projected.along < AHEAD.headM) continue;
      // El paradero que le queda por delante (uno que el sentido toca dos veces: el próximo).
      const ahead = stopIndexes.find((i) => track.stopAlong[i] >= projected.along - STOP_GPS.passedM);
      if (ahead == null) continue;
      const approaching: ApproachingVehicle = { pair, vehicle, positionAt, track, along: projected.along, stopAlong: track.stopAlong[ahead] };
      const known = vehicle.plate ? indexByPlate.get(vehicle.plate) : undefined;
      if (known == null) {
        if (vehicle.plate) indexByPlate.set(vehicle.plate, out.length);
        out.push(approaching);
      } else if (positionAt > out[known].positionAt) {
        out[known] = approaching;
      }
    }
  }
  return out;
}

/**
 * Las que vienen, como llegadas (`gpsOnly`) con la hora que estima el visor,
 * solo las que llegarían en STOP_GPS.horizonMs, en orden de llegada. `now` en
 * el reloj del servidor; `deviceOffsetMs` (hora del equipo menos la del
 * servidor, solo si el equipo está corrido) pasa las horas al del equipo.
 */
export function approachArrivals(
  approaching: readonly ApproachingVehicle[],
  speeds: BusSpeeds | null,
  now: number,
  deviceOffsetMs = 0,
): LiveArrival[] {
  const usable = usableSpeeds(speeds, now);
  const out: LiveArrival[] = [];
  for (const a of approaching) {
    const from = Math.min(a.along, a.stopAlong);
    const own = usable ? trackSpeeds(a.track, usable) : null;
    const timing = secondsAlong(
      a.track,
      from,
      a.stopAlong,
      (i) => own?.bySegment[i] ?? null,
      own?.fallback ?? STOP_GPS.orderKmh / 3.6,
    );
    if (!timing) continue;
    const meters = a.stopAlong - from;
    const timed = own != null && (meters <= 0 || timing.measuredM / meters >= STOP_GPS.minMeasuredShare);
    const arrivalAt = a.positionAt + timing.seconds * 1000;
    if (arrivalAt - now > STOP_GPS.horizonMs) continue;
    const [service, direction] = a.pair.split(':') as [string, LiveDirection];
    const arrival: LiveArrival = {
      route: service,
      direction,
      arrivalAt: Math.round(arrivalAt + deviceOffsetMs),
      timeLabel: null,
      distanceM: null,
      plate: a.vehicle.plate,
      tripId: null,
      departsAt: null,
      position: { lat: a.vehicle.lat, lng: a.vehicle.lng },
      realtime: true,
      universalAccess: a.vehicle.universalAccess,
      electric: a.vehicle.electric,
      seenAt: now + deviceOffsetMs,
      gpsOnly: {
        alongM: Math.max(0, a.stopAlong - a.along),
        positionAt: a.positionAt + deviceOffsetMs,
        bearing: a.vehicle.bearing,
        timed,
      },
    };
    // Según su GPS ya debía haber pasado: no se dice que viene.
    if (isGone(arrival, now + deviceOffsetMs)) continue;
    out.push(arrival);
  }
  return out.sort((x, y) => arrivalOrder(x) - arrivalOrder(y));
}
