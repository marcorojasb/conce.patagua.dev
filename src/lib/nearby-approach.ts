// Qué micros "vienen" a los paraderos de "Cerca de ti": las de un sentido que
// pasa por alguno de ellos, que todavía no llegan y están a APPROACH_M o menos
// por su recorrido (unos 10 min a la velocidad de las micros en el centro).
// Vale igual para las estimadas, que avanzan por el trazado del sentido (su
// `progress` da lo recorrido), y para las GPS, cuya posición se proyecta sobre
// ese trazado; una GPS lejos de él no cuenta.
//
// El mapa destaca las que vienen y atenúa las demás; las de recorridos que
// están en el mapa solo por pasar cerca (no son "mis líneas") no se dibujan
// si no vienen.

import type { LatLngTuple, Route } from '@/types/transport';
import type { MapVehicle } from '@/types/ui-contracts';

export const APPROACH_M = 3_000;
/** Recién pasada o detenida en el paradero: todavía cuenta. */
const PASSED_M = 40;
/** GPS a más de esto del trazado: no se puede decir si viene. */
const OFF_PATH_M = 150;
const METERS_PER_DEG = 111_320;
const CACHE_LIMIT = 5_000;

interface ApproachDirection {
  path: readonly LatLngTuple[];
  /** Metros acumulados por vértice, con la misma aproximación que la simulación. */
  cumulative: number[];
  total: number;
  /** Dónde quedan, por el trazado, los paraderos cercanos que toca este sentido. */
  stopsAlong: number[];
}

export interface Approach {
  /** Por `<routeId>#<directionId>`. */
  directions: ReadonlyMap<string, ApproachDirection>;
  /** Recorridos que pasan por los paraderos cercanos. */
  routeIds: ReadonlySet<string>;
  /** Los que no están en el mapa: sus micros que no vienen no se dibujan. */
  onlyNearby: ReadonlySet<string>;
  /** Proyecciones GPS ya hechas, por sentido y posición. */
  cache: Map<string, number | null>;
}

export type ApproachEmphasis = 'focus' | 'dimmed' | 'hidden';

function directionKey(routeId: string, directionId: number): string {
  return `${routeId}#${directionId}`;
}

function cumulativeOf(path: readonly LatLngTuple[]): number[] {
  const cumulative = [0];
  for (let i = 1; i < path.length; i++) {
    const [aLat, aLng] = path[i - 1];
    const [bLat, bLng] = path[i];
    const dy = (bLat - aLat) * METERS_PER_DEG;
    const dx = (bLng - aLng) * METERS_PER_DEG * Math.cos(((aLat + bLat) / 2) * (Math.PI / 180));
    cumulative.push(cumulative[i - 1] + Math.sqrt(dx * dx + dy * dy));
  }
  return cumulative;
}

/** Metros por el trazado hasta el punto más cercano a `lat,lng`, y a cuánto queda de él. */
function projectAlong(
  direction: Pick<ApproachDirection, 'path' | 'cumulative'>,
  lat: number,
  lng: number,
): { along: number; offset: number } {
  const { path, cumulative } = direction;
  const kx = METERS_PER_DEG * Math.cos(lat * (Math.PI / 180));
  let best = { along: 0, offset: Infinity };
  for (let i = 1; i < path.length; i++) {
    const ax = (path[i - 1][1] - lng) * kx;
    const ay = (path[i - 1][0] - lat) * METERS_PER_DEG;
    const vx = (path[i][1] - path[i - 1][1]) * kx;
    const vy = (path[i][0] - path[i - 1][0]) * METERS_PER_DEG;
    const len2 = vx * vx + vy * vy;
    const t = len2 > 0 ? Math.max(0, Math.min(1, -(ax * vx + ay * vy) / len2)) : 0;
    const dx = ax + t * vx;
    const dy = ay + t * vy;
    const offset = Math.sqrt(dx * dx + dy * dy);
    if (offset < best.offset) {
      best = { along: cumulative[i - 1] + t * (cumulative[i] - cumulative[i - 1]), offset };
    }
  }
  return best;
}

/**
 * Sentidos que pasan por los paraderos dados y dónde quedan en cada uno. null
 * si ninguno pasa (o todavía no llegan los recorridos GTFS).
 */
export function buildApproach(
  stopIds: readonly string[],
  routes: readonly Route[],
  networkIds: readonly string[],
): Approach | null {
  const wanted = new Set(stopIds);
  const directions = new Map<string, ApproachDirection>();
  const routeIds = new Set<string>();
  for (const route of routes) {
    for (const direction of route.directions ?? []) {
      const served = direction.stops.filter((stop) => wanted.has(stop.id));
      if (served.length === 0 || direction.path.length < 2) continue;
      const cumulative = cumulativeOf(direction.path);
      const geometry = { path: direction.path, cumulative };
      directions.set(directionKey(route.id, direction.directionId), {
        ...geometry,
        total: cumulative[cumulative.length - 1],
        stopsAlong: served.map((stop) => projectAlong(geometry, stop.lat, stop.lng).along),
      });
      routeIds.add(route.id);
    }
  }
  if (directions.size === 0) return null;
  const network = new Set(networkIds);
  const onlyNearby = new Set([...routeIds].filter((id) => !network.has(id)));
  return { directions, routeIds, onlyNearby, cache: new Map() };
}

function alongOf(vehicle: ApproachVehicle, key: string, direction: ApproachDirection, cache: Approach['cache']): number | null {
  if (vehicle.kind === 'estimate' && vehicle.progress != null) return vehicle.progress * direction.total;
  const cacheKey = `${key}|${vehicle.lat}|${vehicle.lng}`;
  const cached = cache.get(cacheKey);
  if (cached !== undefined) return cached;
  const { along, offset } = projectAlong(direction, vehicle.lat, vehicle.lng);
  const result = offset <= OFF_PATH_M ? along : null;
  if (cache.size >= CACHE_LIMIT) cache.clear();
  cache.set(cacheKey, result);
  return result;
}

type ApproachVehicle = Pick<MapVehicle, 'kind' | 'routeId' | 'directionId' | 'lat' | 'lng' | 'progress'>;

/** ¿Viene a alguno de los paraderos cercanos? Sin sentido conocido se prueban los dos. */
export function vehicleApproaches(vehicle: ApproachVehicle, approach: Approach): boolean {
  if (!approach.routeIds.has(vehicle.routeId)) return false;
  const directionIds = vehicle.directionId != null ? [vehicle.directionId] : [0, 1];
  for (const directionId of directionIds) {
    const key = directionKey(vehicle.routeId, directionId);
    const direction = approach.directions.get(key);
    if (!direction) continue;
    const along = alongOf(vehicle, key, direction, approach.cache);
    if (along == null) continue;
    for (const stopAlong of direction.stopsAlong) {
      const ahead = stopAlong - along;
      if (ahead >= -PASSED_M && ahead <= APPROACH_M) return true;
    }
  }
  return false;
}

export function approachEmphasis(vehicle: ApproachVehicle, approach: Approach): ApproachEmphasis {
  if (vehicleApproaches(vehicle, approach)) return 'focus';
  return approach.onlyNearby.has(vehicle.routeId) ? 'hidden' : 'dimmed';
}
