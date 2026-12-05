// Planificador de un solo viaje: dado un origen y un destino, qué recorridos
// llevan de A a B en el sentido correcto. En cada sentido busca el paradero
// donde subir (a 400 m o menos de A) y uno donde bajar (a 400 m o menos de B)
// que venga después en la secuencia del sentido. Los que solo pasan cerca en
// el orden contrario no sirven y se cuentan aparte.
//
// Sin minutos de viaje en micro (las duraciones del programa no son fiables:
// la 201 trae 2 h 46 min contra 1 h 54 min del operador) ni transbordos
// (habría que inventar las esperas).

import { distanceMeters, type LatLng } from '@/lib/geo';
import type { LatLngTuple, Route, Stop } from '@/types/transport';
import type { DirectionId } from '@/types/ui-contracts';

export const PLANNER_RADIUS_M = 400;

export interface PlannedTrip {
  route: Route;
  /** Sentido del GTFS; null en el Biotrén, que va por `route.stops`. */
  directionId: DirectionId | null;
  /** «gtfs-route-835#0», o «forward»/«reverse» en el Biotrén (como los patrones de EFE). */
  directionKey: string;
  /** Hacia dónde va ese sentido («Higueras»). */
  destination: string;
  board: Stop;
  /** Metros en línea recta de A al paradero donde se sube. */
  boardMeters: number;
  alight: Stop;
  /** Metros en línea recta del paradero donde se baja a B. */
  alightMeters: number;
  /** Paradas que recorre: de la de subida a la de bajada. */
  stopsBetween: number;
  /** Kilómetros por el trazado del sentido, entre la subida y la bajada. */
  km: number;
}

export interface TripPlan {
  /** Ordenados por lo que se camina (A al paradero más el paradero a B), luego por km. */
  trips: PlannedTrip[];
  /** Pasan cerca de A y de B, pero solo en el orden contrario. */
  oppositeOnly: Route[];
}

interface Leg {
  directionId: DirectionId | null;
  key: string;
  destination: string;
  stops: readonly Stop[];
  path: readonly LatLngTuple[];
}

/** Los sentidos de un recorrido; en el Biotrén, `route.stops` hacia adelante y hacia atrás. */
function legsOf(route: Route): Leg[] {
  if (route.directions && route.directions.length > 0) {
    return route.directions.map((d) => ({
      directionId: d.directionId,
      key: `${route.id}#${d.directionId}`,
      destination: d.destination ?? d.headsign,
      stops: d.stops,
      path: d.path,
    }));
  }
  if (route.stops.length < 2) return [];
  const reversed = [...route.stops].reverse();
  return [
    { directionId: null, key: 'forward', destination: route.stops[route.stops.length - 1].name, stops: route.stops, path: route.path },
    { directionId: null, key: 'reverse', destination: reversed[reversed.length - 1].name, stops: reversed, path: [...route.path].reverse() },
  ];
}

const toLatLng = (stop: Stop): LatLng => [stop.lat, stop.lng];

/** Índice del vértice de `path` más cercano a `point`, desde `from`. */
function nearestVertex(path: readonly LatLngTuple[], point: LatLng, from = 0): number {
  let best = from;
  let bestMeters = Infinity;
  for (let i = from; i < path.length; i++) {
    const meters = distanceMeters([path[i][0], path[i][1]], point);
    if (meters < bestMeters) {
      bestMeters = meters;
      best = i;
    }
  }
  return best;
}

/** Kilómetros por el trazado entre dos paraderos, en el orden del sentido. */
function kmAlong(path: readonly LatLngTuple[], from: Stop, to: Stop): number {
  if (path.length < 2) return distanceMeters(toLatLng(from), toLatLng(to)) / 1000;
  const start = nearestVertex(path, toLatLng(from));
  const end = nearestVertex(path, toLatLng(to), start);
  let meters = 0;
  for (let i = start + 1; i <= end; i++) {
    meters += distanceMeters([path[i - 1][0], path[i - 1][1]], [path[i][0], path[i][1]]);
  }
  return meters / 1000;
}

/**
 * La mejor subida y bajada de un sentido: la pareja en orden (subida antes que
 * bajada) que menos hace caminar. `reversed` dice si hay una pareja en el orden
 * contrario: un paradero cerca de B antes que uno cerca de A (el mismo paradero
 * cerca de los dos no cuenta).
 */
function bestInLeg(
  leg: Leg,
  origin: LatLng,
  destination: LatLng,
  radius: number,
): { board: number; alight: number; boardMeters: number; alightMeters: number } | { reversed: boolean } {
  const toA = leg.stops.map((stop) => distanceMeters(toLatLng(stop), origin));
  const toB = leg.stops.map((stop) => distanceMeters(toLatLng(stop), destination));
  let bestBoard = -1;
  let best: { board: number; alight: number; boardMeters: number; alightMeters: number } | null = null;
  let seenNearB = false;
  let reversed = false;
  for (let j = 0; j < leg.stops.length; j++) {
    // La subida tiene que quedar antes que la bajada: se mira la mejor hasta j - 1.
    if (bestBoard >= 0 && toB[j] <= radius) {
      const walk = toA[bestBoard] + toB[j];
      if (!best || walk < best.boardMeters + best.alightMeters) {
        best = { board: bestBoard, alight: j, boardMeters: toA[bestBoard], alightMeters: toB[j] };
      }
    }
    if (toA[j] <= radius && (bestBoard < 0 || toA[j] < toA[bestBoard])) bestBoard = j;
    reversed ||= seenNearB && toA[j] <= radius;
    seenNearB ||= toB[j] <= radius;
  }
  return best ?? { reversed };
}

/** Recorridos que llevan de A a B sin transbordo, en el sentido que sirve. */
export function planTrips(origin: LatLng, destination: LatLng, routes: readonly Route[], radius = PLANNER_RADIUS_M): TripPlan {
  const trips: PlannedTrip[] = [];
  const oppositeOnly: Route[] = [];
  for (const route of routes) {
    let bestTrip: PlannedTrip | null = null;
    let reversed = false;
    for (const leg of legsOf(route)) {
      const found = bestInLeg(leg, origin, destination, radius);
      if ('reversed' in found) {
        reversed ||= found.reversed;
        continue;
      }
      if (bestTrip && bestTrip.boardMeters + bestTrip.alightMeters <= found.boardMeters + found.alightMeters) continue;
      const board = leg.stops[found.board];
      const alight = leg.stops[found.alight];
      bestTrip = {
        route,
        directionId: leg.directionId,
        directionKey: leg.key,
        destination: leg.destination,
        board,
        boardMeters: found.boardMeters,
        alight,
        alightMeters: found.alightMeters,
        stopsBetween: found.alight - found.board,
        km: kmAlong(leg.path, board, alight),
      };
    }
    if (bestTrip) trips.push(bestTrip);
    else if (reversed) oppositeOnly.push(route);
  }
  trips.sort((a, b) => a.boardMeters + a.alightMeters - (b.boardMeters + b.alightMeters) || a.km - b.km);
  return { trips, oppositeOnly };
}

/** Entre qué líneas se buscó, con «Solo las del mapa»: «la única línea del mapa», «las 3 líneas del mapa». */
export function plannerPoolLabel(linesOnMap: number): string {
  if (linesOnMap === 0) return 'ninguna línea del mapa';
  return linesOnMap === 1 ? 'la única línea del mapa' : `las ${linesOnMap} líneas del mapa`;
}

/** «2 recorridos pasan cerca, pero en el otro sentido». */
export function oppositeOnlySentence(count: number): string {
  return count === 1
    ? '1 recorrido pasa cerca, pero en el otro sentido'
    : `${count} recorridos pasan cerca, pero en el otro sentido`;
}
