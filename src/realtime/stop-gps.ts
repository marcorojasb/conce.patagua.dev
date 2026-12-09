// Micros que el GPS de su línea ve venir a un paradero y que la lista de la
// fuente (stopInfo) no trae. La lista deja fuera a veces una micro que viene:
// el recolector lo midió en toda la red (un día, 9-12-2026): de las consultas
// en que el GPS veía venir una micro a 2 a 15 min, en el 6 % la lista no la
// traía, en cualquier línea. El mapa en modo GPS sí la dibuja, porque dibuja
// el GPS de cada línea: la ficha decía otra cosa que el mapa. Bitácora:
// docs/research/llegadas-que-la-app-omite-2026-12-09.md.
//
// Por eso las llegadas en vivo suman esas micros, marcadas:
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
import { AHEAD, directionTrack, secondsAlong, trackSpeeds, usableSpeeds, type DirectionTrack } from '@/realtime/gps-ahead';
import { arrivalOrder, isGone, visorServiceNames, type LiveArrival, type LiveDirection } from '@/realtime/live-arrivals';
import { GPS_MAX_AGE_MS, vehicleAge, type GpsVehicle, type ServiceGps } from '@/realtime/route-vehicles';
import type { Route, RouteDirection } from '@/types/transport';

export const STOP_GPS = {
  /** La fuente rechazó consultas (rate_limited): tanto sin pedir GPS para el paradero. */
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
