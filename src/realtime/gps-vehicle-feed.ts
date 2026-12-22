// Micros con GPS del mapa: solo micros con posición GPS real, con la forma
// común MapVehicle. Nunca lleva estimadas: las de los sentidos sin GPS las
// suma map-vehicle-feed.ts desde la simulación.
//
// Se arma con dos orígenes de la misma fuente de Transapp:
// - /api/route-vehicles: las micros de las líneas en el mapa (use-route-vehicles);
// - las llegadas del paradero abierto que traen GPS y posición, que pueden ser
//   de líneas que no están en el mapa, con las que la lista no trae y el GPS
//   de su línea ve venir (stop-gps.ts).
// La misma patente en los dos queda una vez, con la posición más reciente.
//
// useGpsMode publica aquí y map-vehicle-feed.ts se suscribe sin pasar por React.

import type { BusSpeeds } from '@/lib/bus-speeds';
import { directionCode, routeMode } from '@/lib/route-labels';
import { gpsTooltip } from '@/lib/vehicle-labels';
import {
  departureLabel,
  gpsArrivals,
  type LiveArrival,
  type LiveServiceMatch,
  type LiveView,
} from '@/realtime/live-arrivals';
import { estimateAhead, usableSpeeds } from '@/realtime/gps-ahead';
import {
  GPS_MAX_AGE_MS,
  GPS_STALE_AFTER_MS,
  gpsVehiclesForMap,
  type GpsSelection,
  type ServiceGps,
} from '@/realtime/route-vehicles';
import type { Route } from '@/types/transport';
import type { DirectionId, MapVehicle, VehicleFeed } from '@/types/ui-contracts';

/** Llegadas con GPS y posición del paradero abierto que el mapa dibuja, y la edad de esa consulta. */
export interface StopGpsArrivals {
  arrivals: ReadonlyArray<LiveArrival & { position: { lat: number; lng: number } }>;
  ageMs: number;
  /**
   * Consulta de ese dato (ms Unix). Una micro que la fuente dejó de anunciar
   * trae la posición de la última vez que lo hizo (`seenAt`), más vieja.
   */
  fetchedAt: number;
  /** Dato de más de GPS_STALE_AFTER_MS: se dibuja desteñida, con un punto ámbar. */
  stale: boolean;
}

/**
 * Las micros del paradero abierto que dibuja el mapa: las con GPS y
 * posición de una consulta de hasta GPS_MAX_AGE_MS (la ficha las sigue
 * listando hasta 10 min, pero el mapa ya no). Una sola regla para el mapa y
 * para lo que la ficha dice del mapa.
 */
export function stopGpsOnMap(view: LiveView): StopGpsArrivals | null {
  if (view.ageMs == null || view.fetchedAt == null || view.ageMs > GPS_MAX_AGE_MS) return null;
  const arrivals = gpsArrivals(view);
  return arrivals.length > 0
    ? { arrivals, ageMs: view.ageMs, fetchedAt: view.fetchedAt, stale: view.ageMs > GPS_STALE_AFTER_MS }
    : null;
}

export interface GpsMapInput {
  byService: Record<string, ServiceGps>;
  routeByPair: GpsSelection['routeByPair'];
  /** Recorridos consultados, por id. */
  routesById: ReadonlyMap<string, Route>;
  /** Nombre de la fuente → recorrido y sentido (indexLiveServices de todos los recorridos). */
  liveServices: ReadonlyMap<string, LiveServiceMatch>;
  stop: StopGpsArrivals | null;
  /** Hora en el reloj del servidor de /api/route-vehicles (sourceClock). */
  now: number;
  /**
   * Velocidades de la última hora por tramo (/api/speeds): con ellas cada
   * micro avanza desde su último GPS (gps-ahead.ts). Sin ellas, se dibuja
   * donde reportó.
   */
  speeds?: BusSpeeds | null;
}

function destinationOf(route: Route, directionId: DirectionId): string | null {
  const direction = route.directions?.find((d) => d.directionId === directionId);
  return direction?.destination ?? direction?.headsign ?? null;
}

function toMapVehicle(
  route: Route,
  directionId: DirectionId,
  v: {
    id: string;
    lat: number;
    lng: number;
    bearing: number | null;
    plate: string | null;
    ageMs: number;
    /** "sale 19:00" o "saliendo" si su viaje todavía no sale de la cabecera. */
    departure?: string | null;
    /** Bus con acceso universal según la fuente (isUniversalAccessVehicle). */
    universalAccess: boolean;
    /** Bus eléctrico según la fuente. */
    electric: boolean;
    /** La lista del paradero no la trae: la ve solo el GPS de su línea (stop-gps.ts). */
    unlisted?: boolean;
  },
  speeds: BusSpeeds | null = null,
): MapVehicle {
  const code = directionCode(route, directionId);
  const { universalAccess, electric } = v;
  // En la cabecera espera su salida: no avanza.
  const direction = speeds && !v.departure ? route.directions?.find((d) => d.directionId === directionId) : undefined;
  const ahead = direction && speeds ? estimateAhead(direction, v, v.ageMs, speeds) : null;
  return {
    id: v.id,
    kind: 'gps',
    routeId: route.id,
    directionId,
    lat: ahead?.lat ?? v.lat,
    lng: ahead?.lng ?? v.lng,
    bearing: ahead?.bearing ?? v.bearing,
    ...(ahead ? { aheadM: ahead.aheadM, trail: ahead.trail } : {}),
    color: route.color,
    code,
    mode: routeMode(route),
    stale: v.ageMs > GPS_STALE_AFTER_MS,
    universalAccess,
    electric,
    tooltip: gpsTooltip({
      destination: destinationOf(route, directionId),
      ageMs: v.ageMs,
      plate: v.plate,
      departure: v.departure,
      aheadM: ahead?.aheadM,
      unlisted: v.unlisted,
    }),
  };
}

/**
 * Id en el mapa de una micro que llega al paradero: "<SERVICIO>:<I|R>#<patente>",
 * el mismo que trae desde su línea (o, sin patente, el de su viaje). Con él la
 * ficha del paradero le pide al mapa ir a esa micro (vehicle-focus.ts).
 */
export function stopArrivalVehicleId(
  arrival: Pick<LiveArrival, 'route' | 'direction' | 'plate' | 'tripId' | 'arrivalAt'>,
  match: LiveServiceMatch,
): string {
  const direction = arrival.direction ?? (match.direction.directionId === 0 ? 'I' : 'R');
  return arrival.plate
    ? `${arrival.route}:${direction}#${arrival.plate}`
    : `${arrival.route}:${direction}#viaje-${arrival.tripId ?? arrival.arrivalAt}`;
}

/**
 * Micros con GPS para el mapa. Se dibujan las de menos de 5 min (viejas
 * pasados 2 min); un servicio que no está entre los consultados o sin
 * recorrido conocido se salta. El id es "<SERVICIO>:<I|R>#<patente>" en los
 * dos orígenes, así una micro no cambia de id al pasar de uno a otro.
 */
export function buildGpsMapVehicles(input: GpsMapInput): MapVehicle[] {
  const { now } = input;
  const speeds = usableSpeeds(input.speeds ?? null, now);
  const out: MapVehicle[] = [];
  /** Edad de la posición de cada salida, para quedarse con la más nueva por patente. */
  const ageOf: number[] = [];
  const indexByPlate = new Map<string, number>();

  const add = (vehicle: MapVehicle, plate: string | null, ageMs: number) => {
    const index = plate ? indexByPlate.get(plate) : undefined;
    if (index == null) {
      if (plate) indexByPlate.set(plate, out.length);
      out.push(vehicle);
      ageOf.push(ageMs);
    } else if (ageMs < ageOf[index]) {
      // Las llegadas del paradero no traen rumbo: la micro conserva la flecha
      // del reporte GPS de su línea, si es del mismo sentido y no es viejo.
      const previous = out[index];
      out[index] =
        vehicle.bearing == null && previous.bearing != null && !previous.stale && previous.id === vehicle.id
          ? { ...vehicle, bearing: previous.bearing }
          : vehicle;
      ageOf[index] = ageMs;
    }
  };

  const stop = input.stop && input.stop.ageMs <= GPS_MAX_AGE_MS ? input.stop : null;
  const fromStop: Array<{ match: LiveServiceMatch; arrival: StopGpsArrivals['arrivals'][number]; id: string; departure: string | null }> = [];
  // Salida de las que esperan en la cabecera según el paradero, por id: si la
  // misma micro llega por su línea con un dato más nuevo, no pierde el rótulo.
  const departureById = new Map<string, string>();
  for (const arrival of stop?.arrivals ?? []) {
    const match = input.liveServices.get(arrival.route);
    if (!match) continue;
    const id = stopArrivalVehicleId(arrival, match);
    const departure = departureLabel(arrival, now);
    if (departure) departureById.set(id, departure);
    fromStop.push({ match, arrival, id, departure });
  }

  for (const v of gpsVehiclesForMap(input.byService, now)) {
    const target = input.routeByPair.get(`${v.service}:${v.direction}`);
    const route = target ? input.routesById.get(target.routeId) : undefined;
    if (!target || !route) continue;
    add(toMapVehicle(route, target.directionId, { ...v, departure: departureById.get(v.id) ?? null }, speeds), v.plate, v.ageMs);
  }

  for (const { match, arrival, id, departure } of fromStop) {
    const { gps } = arrival;
    // Una que la fuente ya no anuncia en el paradero y el GPS no ve trae la
    // posición de la última vez que la anunció: si su línea la reporta, vale ese reporte.
    const unannounced = !gps && stop != null && arrival.seenAt < stop.fetchedAt;
    if (unannounced && arrival.plate && indexByPlate.has(arrival.plate)) continue;
    // Una que el GPS de su línea ve venir trae la hora y el rumbo de su reporte.
    const ageMs = gps
      ? Math.max(0, now - gps.positionAt)
      : stop
        ? stop.ageMs + Math.max(0, stop.fetchedAt - arrival.seenAt)
        : 0;
    if (ageMs > GPS_MAX_AGE_MS) continue;
    const vehicle = toMapVehicle(match.route, match.direction.directionId, {
      id,
      lat: arrival.position.lat,
      lng: arrival.position.lng,
      bearing: gps?.bearing ?? null,
      plate: arrival.plate,
      ageMs,
      departure,
      universalAccess: arrival.universalAccess,
      electric: arrival.electric,
      unlisted: arrival.unlisted === true,
    }, speeds);
    add(vehicle, arrival.plate, ageMs);
  }
  return out;
}

const EMPTY: readonly MapVehicle[] = [];
let current: readonly MapVehicle[] = EMPTY;
const listeners = new Set<(vehicles: readonly MapVehicle[]) => void>();

/** Lo publica useGpsMode; [] con las micros ocultas. */
export function publishGpsVehicles(vehicles: readonly MapVehicle[]): void {
  const next = vehicles.length === 0 ? EMPTY : vehicles;
  if (next === current) return;
  current = next;
  for (const listener of listeners) listener(current);
}

export const gpsVehicleFeed: VehicleFeed = {
  subscribe(listener) {
    listeners.add(listener);
    listener(current);
    return () => {
      listeners.delete(listener);
    };
  },
};
