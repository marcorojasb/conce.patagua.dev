// Lo que el GPS de sus líneas dice de las micros que vienen a un paradero.
// La lista de la fuente (stopInfo) no basta:
// - A veces deja fuera una micro que viene: el recolector lo midió en toda la
//   red (un día, 9-12-2026): de las consultas en que el GPS veía venir una
//   micro a 2 a 15 min, en el 6 % la lista no la traía, en cualquier línea.
//   El mapa en modo GPS sí la dibuja: la ficha decía otra cosa que el mapa.
// - Sus minutos son optimistas cerca del paradero: en hora punta, en 8
//   paraderos (9-12-2026), cuando decía «Llegando» la micro estaba a más de
//   2 min en el 53 % de los casos.
// Bitácoras: docs/research/llegadas-que-la-app-omite-2026-12-09.md y
// docs/research/minutos-con-el-gps-2026-12-09.md.
//
// Por eso:
// - En cada vuelta se consulta el GPS (/api/route-vehicles) de todos los
//   sentidos que pasan por el paradero, sin los que nacen o terminan en él
//   (en la cabecera las micros esperan su salida; donde termina nadie sube):
//   en una llamada si son hasta 45 y en dos si son más (O'Higgins esq.
//   Orompello tiene 55; fetchRouteVehicles). Sin tope propio de consultas: la
//   fuente aguantó unas 790 por minuto con la misma identidad sin un rechazo
//   (sonda del recolector, 9-12-2026). Solo si la fuente rechaza consultas
//   (la intermediaria responde "rate_limited") se deja de pedir GPS
//   STOP_GPS.pauseMs.
// - Una micro viene si su GPS es de hace a lo más GPS_MAX_AGE_MS (lo mismo
//   que el mapa), está a AHEAD.maxOffsetM o menos de su trazado y en el
//   sentido de su rumbo (la misma regla con que el mapa la hace avanzar),
//   fuera de la cabecera y antes del paradero o recién pasándolo. Con la
//   misma regla, una que está más allá ya pasó (stopGpsVehicles).
// - Sus minutos los estima el visor desde ese GPS con la velocidad medida en
//   la última hora en cada tramo (/api/speeds, la misma con que el mapa la
//   hace avanzar), esté o no en la lista. Si menos de
//   STOP_GPS.minMeasuredShare del camino tiene velocidad medida no se dan
//   minutos del visor: la velocidad de respaldo solo ordena (como en el
//   planificador). Una que la lista no trae entra si llegaría en
//   UNLISTED_HORIZON_MS, lo mismo que anuncia la fuente.
// - Una micro que según esos minutos ya llegó puede seguir en el paradero lo
//   que duran ahí las paradas: la mediana de la última hora en ese paradero
//   (/api/speeds, lib/dwell.ts del recolector; la de la red si el paradero
//   junta pocas) más STOP_GPS.dwellMarginS (stopHoldMs). Pasado eso se da por
//   ida, también si la lista la sigue anunciando. Sin esa medida, hasta
//   PASSED_TOLERANCE_MS como antes. Medido el 9-12-2026: 45–56 % de los
//   «llegando» con GPS eran micros que ya habían salido del paradero (el GPS
//   llega con ~45 s de atraso y la fila seguía 2 min).
// - Cómo se junta con la lista (por patente, nunca una micro sin GPS): ver
//   «Minutos con el GPS» en live-arrivals.ts.

import type { BusSpeeds } from '@/lib/bus-speeds';
import { AHEAD, directionTrack, secondsAlong, trackSpeeds, usableSpeeds, type DirectionTrack } from '@/realtime/gps-ahead';
import { arrivalOrder, visorServiceNames, type LiveArrival, type LiveDirection } from '@/realtime/live-arrivals';
import { GPS_MAX_AGE_MS, vehicleAge, type GpsVehicle, type ServiceGps } from '@/realtime/route-vehicles';
import type { Route, RouteDirection } from '@/types/transport';

export const STOP_GPS = {
  /** La fuente rechazó consultas (rate_limited): tanto sin pedir GPS para el paradero. */
  pauseMs: 60_000,
  /** Recién pasada, detenida en el paradero o a punto de llegar: está en el paradero (como en Cerca de ti). */
  passedM: 40,
  /** Parte del camino con velocidad medida para dar minutos (la regla del planificador). */
  minMeasuredShare: 0.7,
  /** Sin ninguna velocidad medida, solo para ordenar y para el horizonte: nunca se muestra. */
  orderKmh: 20,
  /**
   * Lo que se suma a la mediana de lo que se quedan las micros en el paradero
   * para darla por ida (stopHoldMs). Con 10 s, sobre lo medido el 9-12-2026 en
   * 15 paraderos (2.393 «llegando»), las de micros que ya habían salido bajan
   * de 49 a 24 %, y se quitan antes de tiempo el 3,5 % de las que aún venían
   * (vuelven con el GPS siguiente) y el 11 % de las que seguían en el
   * paradero (al final de su parada). Con 0 s: 15 %, 8,6 % y 24 %; con 20 s:
   * 31 %, 1,5 % y 5 %.
   */
  dwellMarginS: 10,
} as const;

/** El stop_id del GTFS de un paradero del visor ("gtfs-stop-37506" → "37506"), con el que el recolector lo nombra. */
export function gtfsStopId(stopId: string): string {
  return stopId.replace(/^gtfs-stop-/, '');
}

/**
 * Hasta cuánto después de la hora en que llega según su GPS puede seguir una
 * micro en el paradero: la mediana de lo que se quedan las micros ahí en la
 * última hora (la de la red si el paradero junta pocas paradas) más
 * STOP_GPS.dwellMarginS. null sin esa medida (velocidades viejas, o de un
 * recolector de antes del 10-12-2026): vale PASSED_TOLERANCE_MS.
 */
export function stopHoldMs(speeds: BusSpeeds | null, stopId: string, now: number): number | null {
  const usable = usableSpeeds(speeds, now);
  const dwell = usable?.stopDwell?.get(gtfsStopId(stopId)) ?? usable?.networkDwell ?? null;
  return dwell ? (dwell[0] + STOP_GPS.dwellMarginS) * 1000 : null;
}

export interface StopGpsTarget {
  route: Route;
  direction: RouteDirection;
}

export interface StopGpsSelection {
  /** Pares "<SERVICIO>:<I|R>" de todos los sentidos que pasan por el paradero. */
  pairs: string[];
  /** Recorrido y sentido del visor de cada par. */
  targets: Map<string, StopGpsTarget>;
}

const pairDirection = (direction: Pick<RouteDirection, 'directionId'>): LiveDirection => (direction.directionId === 0 ? 'I' : 'R');

/** Los sentidos que pasan por el paradero, todos, sin los que nacen o terminan en él (ver la cabecera). */
export function stopGpsSelection(stopId: string, routes: readonly Route[]): StopGpsSelection {
  const targets = new Map<string, StopGpsTarget>();
  for (const route of routes) {
    for (const direction of route.directions ?? []) {
      const index = direction.stops.findIndex((stop) => stop.id === stopId);
      if (index <= 0 || index === direction.stops.length - 1) continue;
      for (const name of visorServiceNames(route.code, direction)) {
        const pair = `${name}:${pairDirection(direction)}`;
        if (!targets.has(pair)) targets.set(pair, { route, direction });
      }
    }
  }
  return { pairs: [...targets.keys()], targets };
}

/** ¿La fuente rechazó consultas? Lo dice la intermediaria, por par ("rate_limited"). */
export function sourceRejected(services: Readonly<Record<string, ServiceGps>>): boolean {
  return Object.values(services).some((service) => service.status === 'rate_limited');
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

/** Lo que el GPS de las líneas del paradero dice de cada micro: las que vienen y las que ya pasaron. */
export interface StopGpsVehicles {
  /** Las que vienen al paradero (ver la cabecera), una por patente: la de GPS más nuevo. */
  approaching: ApproachingVehicle[];
  /**
   * Patentes que según su GPS ya pasaron el paradero en este viaje (en su
   * trazado, en su sentido y más allá del paradero) y no vienen por otro
   * servicio: la lista de la app puede seguir anunciándolas un rato.
   */
  passed: string[];
}

/**
 * La lista de la fuente, para sumar las micros que el GPS no trae en una
 * consulta (withListedPositions): solo lo que anuncia ahora (sin las que
 * retuvo el visor) y la hora que se les da a sus posiciones (listedPositionAt).
 */
export interface ListedPositions {
  arrivals: readonly LiveArrival[];
  positionAt: number;
}

/**
 * Hora que se le da a la posición que trae la lista, que no trae la suya: la
 * de la consulta de la lista (`listedAt`) menos la edad mediana de las
 * posiciones del GPS al consultarlo (`fresh`, solo la respuesta de ahora: lo
 * conservado de antes es más viejo). Las dos salen del mismo servidor de la
 * fuente. null si el GPS no trae posiciones con hora. Reloj del servidor.
 */
export function listedPositionAt(fresh: Readonly<Record<string, ServiceGps>>, listedAt: number): number | null {
  const ages: number[] = [];
  for (const service of Object.values(fresh)) {
    if (service.status !== 'ok') continue;
    for (const vehicle of service.vehicles) {
      if (vehicle.reportedAt != null) ages.push(Math.max(0, service.fetchedAt - vehicle.reportedAt));
    }
  }
  if (ages.length === 0) return null;
  ages.sort((a, b) => a - b);
  return listedAt - ages[Math.floor(ages.length / 2)];
}

/**
 * Las micros de la lista de la fuente que el GPS de su sentido no trae en esta
 * consulta (ni lo que se conservó de las anteriores, keepMissingVehicles), como
 * micros del GPS de su par. La lista trae la misma posición que el GPS (en 4
 * paraderos el 9-12-2026, 252 de 253 micros con la posición idéntica), pero
 * no su hora ni su rumbo: va con `listed.positionAt` y sin rumbo. Así, al
 * abrir la ficha, una micro que la fuente dejó fuera de esa consulta también
 * va con los minutos del visor y no con los de la app. Solo las que la lista
 * anuncia con patente y posición, en vivo y fuera de la cabecera, en un par
 * del paradero que respondió. `plates`: las que se sumaron.
 */
export function withListedPositions(
  services: Readonly<Record<string, ServiceGps>>,
  listed: ListedPositions,
  selection: StopGpsSelection,
): { services: Readonly<Record<string, ServiceGps>>; plates: Set<string> } {
  const plates = new Set<string>();
  const present = new Set<string>();
  for (const service of Object.values(services)) {
    if (service.status !== 'ok') continue;
    for (const vehicle of service.vehicles) if (vehicle.plate) present.add(vehicle.plate);
  }
  let out: Record<string, ServiceGps> | null = null;
  for (const arrival of listed.arrivals) {
    const { plate, position, direction } = arrival;
    if (!plate || !position || !direction || !arrival.realtime || arrival.departsAt != null || present.has(plate)) continue;
    const pair = `${arrival.route}:${direction}`;
    const service = (out ?? services)[pair];
    if (!selection.targets.has(pair) || service?.status !== 'ok') continue;
    present.add(plate);
    plates.add(plate);
    const vehicle: GpsVehicle = {
      service: arrival.route,
      direction,
      plate,
      lat: position.lat,
      lng: position.lng,
      bearing: null,
      reportedAt: listed.positionAt,
      universalAccess: arrival.universalAccess,
      electric: arrival.electric,
    };
    out ??= { ...services };
    out[pair] = { ...service, vehicles: [...service.vehicles, vehicle] };
  }
  return { services: out ?? services, plates };
}

/**
 * Las micros de los pares consultados, según su GPS y su trazado: las que
 * vienen al paradero y las que ya lo pasaron. `now` en el reloj del servidor
 * de /api/route-vehicles (sourceClock). Con `listed` también las de la lista
 * que el GPS no trae en esta consulta (withListedPositions): sin rumbo ni hora
 * propia, nunca se dan por pasadas. Una micro sin rumbo donde el recorrido
 * pasa dos veces cerca (passesTwice) no se usa: no se sabe en cuál de las dos
 * pasadas va (ni viene ni pasó; la de la lista queda con lo de la fuente).
 */
export function stopGpsVehicles(
  stopId: string,
  selection: StopGpsSelection,
  gps: Readonly<Record<string, ServiceGps>>,
  now: number,
  listed: ListedPositions | null = null,
): StopGpsVehicles {
  const approaching: ApproachingVehicle[] = [];
  const indexByPlate = new Map<string, number>();
  const passed = new Set<string>();
  const fromList = listed ? withListedPositions(gps, listed, selection) : { services: gps, plates: new Set<string>() };
  const services = fromList.services;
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
      if (vehicle.bearing == null && track.passesTwice(vehicle.lat, vehicle.lng, AHEAD.maxOffsetM)) continue;
      // El paradero que le queda por delante (uno que el sentido toca dos veces: el próximo).
      const ahead = stopIndexes.find((i) => track.stopAlong[i] >= projected.along - STOP_GPS.passedM);
      if (ahead == null) {
        if (vehicle.plate && !fromList.plates.has(vehicle.plate)) passed.add(vehicle.plate);
        continue;
      }
      const vehicleApproaching: ApproachingVehicle = { pair, vehicle, positionAt, track, along: projected.along, stopAlong: track.stopAlong[ahead] };
      const known = vehicle.plate ? indexByPlate.get(vehicle.plate) : undefined;
      if (known == null) {
        if (vehicle.plate) indexByPlate.set(vehicle.plate, approaching.length);
        approaching.push(vehicleApproaching);
      } else if (positionAt > approaching[known].positionAt) {
        approaching[known] = vehicleApproaching;
      }
    }
  }
  return { approaching, passed: [...passed].filter((plate) => !indexByPlate.has(plate)) };
}

/** Solo las que vienen al paradero (stopGpsVehicles). */
export function approachingVehicles(
  stopId: string,
  selection: StopGpsSelection,
  services: Readonly<Record<string, ServiceGps>>,
  now: number,
): ApproachingVehicle[] {
  return stopGpsVehicles(stopId, selection, services, now).approaching;
}

/**
 * Las que vienen, como llegadas (con `gps`) con la hora que estima el visor,
 * en orden de llegada (las que la lista no trae se suman solo si llegarían en
 * UNLISTED_HORIZON_MS: withGpsArrivals en live-arrivals.ts). `now` en
 * el reloj del servidor; `deviceOffsetMs` (hora del equipo menos la del
 * servidor, solo si el equipo está corrido) pasa las horas al del equipo.
 * `holdMs` (stopHoldMs): hasta cuánto después de esa hora puede seguir en el
 * paradero una con minutos del visor (`gps.holdMs`). Una que ya se da por ida
 * también va, para que la lista no la vuelva a mostrar con sus minutos: la
 * ficha no la muestra (isGone).
 */
export function approachArrivals(
  approaching: readonly ApproachingVehicle[],
  speeds: BusSpeeds | null,
  now: number,
  deviceOffsetMs = 0,
  holdMs: number | null = null,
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
    // A STOP_GPS.passedM o menos ya está en el paradero (lo mismo que recién
    // pasándolo): llega a cualquier velocidad, aunque ese trecho no tenga una medida.
    const timed = meters <= STOP_GPS.passedM || (own != null && timing.measuredM / meters >= STOP_GPS.minMeasuredShare);
    const arrivalAt = a.positionAt + timing.seconds * 1000;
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
      gps: {
        alongM: Math.max(0, a.stopAlong - a.along),
        positionAt: a.positionAt + deviceOffsetMs,
        bearing: a.vehicle.bearing,
        timed,
        ...(timed && holdMs != null ? { holdMs } : {}),
      },
    };
    out.push(arrival);
  }
  return out.sort((x, y) => arrivalOrder(x) - arrivalOrder(y));
}
