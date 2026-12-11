// Recorridos que van de A a B sin cambios, en el sentido correcto: en cada
// sentido busca el paradero donde subir (a `radius` o menos a pie de A) y uno
// donde bajar (a `radius` o menos de B) que venga después en la secuencia del
// sentido. Los que solo pasan cerca en el orden contrario no sirven y se
// cuentan aparte. El planificador compara opciones con cambios y minutos en
// src/lib/journeys.ts; esto queda para «pasan en el otro sentido» y para las
// líneas con horario que hoy no salen.
//
// Lo que se camina sale de `StreetWalk` (src/lib/street-walk.ts): por calles
// y veredas de OpenStreetMap cuando ya bajaron sus datos, y la línea recta
// por el factor típico mientras tanto.

import { distanceMeters, type LatLng } from '@/lib/geo';
import { ESTIMATED_WALK, type StreetWalk } from '@/lib/street-walk';
import type { LatLngTuple, Route, Stop } from '@/types/transport';
import type { DirectionId } from '@/types/ui-contracts';

/** «Pasa cerca»: los recorridos que pasan en el otro sentido se buscan a esto de A y de B. */
export const PLANNER_RADIUS_M = 500;
/**
 * Las que irían de A a B sin cambiar pero hoy no sirven (no corren, van
 * desviadas o por otra calle) se nombran si suben y bajan a esto o menos a pie
 * de A y de B. Lo que camina una opción lo decide su costo (src/lib/journeys.ts).
 */
export const PLANNER_WIDE_RADIUS_M = 1000;

export interface PlannedTrip {
  route: Route;
  /** Sentido del GTFS; null en el Biotrén, que va por `route.stops`. */
  directionId: DirectionId | null;
  /** «gtfs-route-835#0», o «forward»/«reverse» en el Biotrén (como los patrones de EFE). */
  directionKey: string;
  /** Hacia dónde va ese sentido («Higueras»). */
  destination: string;
  board: Stop;
  /** Metros a pie de A al paradero donde se sube. */
  boardMeters: number;
  alight: Stop;
  /** Metros a pie del paradero donde se baja a B. */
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
  /** true si los metros a pie son por calles; false si son la estimación en línea recta. */
  streets: boolean;
}

/** Un sentido de un recorrido, con sus paraderos en orden. */
export interface RouteLeg {
  directionId: DirectionId | null;
  key: string;
  destination: string;
  stops: readonly Stop[];
  path: readonly LatLngTuple[];
}

/** Los sentidos de un recorrido; en el Biotrén, `route.stops` hacia adelante y hacia atrás. */
export function legsOf(route: Route): RouteLeg[] {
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

/**
 * Metros a pie del punto al paradero, o Infinity si pasan de `radius`. A pie
 * nunca es menos que en línea recta: los que quedan más lejos que eso ni se miden.
 */
function walkWithin(walk: StreetWalk, point: LatLng, stop: Stop, radius: number): number {
  if (distanceMeters(toLatLng(stop), point) > radius) return Infinity;
  const meters = walk.toStop(point, stop);
  return meters <= radius ? meters : Infinity;
}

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

/**
 * El trazado entre dos paraderos, en el orden del sentido, de la subida a la
 * bajada (empieza y termina en los paraderos): lo que se dibuja de una micro
 * en el viaje del planificador.
 */
export function pathBetween(path: readonly LatLngTuple[], from: Stop, to: Stop): LatLngTuple[] {
  const ends: [LatLngTuple, LatLngTuple] = [
    [from.lat, from.lng],
    [to.lat, to.lng],
  ];
  if (path.length < 2) return ends;
  const start = nearestVertex(path, toLatLng(from));
  const end = nearestVertex(path, toLatLng(to), start);
  return [ends[0], ...path.slice(start, end + 1).map(([lat, lng]) => [lat, lng] as LatLngTuple), ends[1]];
}

/** Kilómetros por el trazado entre dos paraderos, en el orden del sentido. */
export function kmAlong(path: readonly LatLngTuple[], from: Stop, to: Stop): number {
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
  leg: RouteLeg,
  origin: LatLng,
  destination: LatLng,
  radius: number,
  walk: StreetWalk,
): { board: number; alight: number; boardMeters: number; alightMeters: number } | { reversed: boolean } {
  const toA = leg.stops.map((stop) => walkWithin(walk, origin, stop, radius));
  const toB = leg.stops.map((stop) => walkWithin(walk, destination, stop, radius));
  let bestBoard = -1;
  let best: { board: number; alight: number; boardMeters: number; alightMeters: number } | null = null;
  let seenNearB = false;
  let reversed = false;
  for (let j = 0; j < leg.stops.length; j++) {
    // La subida tiene que quedar antes que la bajada: se mira la mejor hasta j - 1.
    if (bestBoard >= 0 && toB[j] <= radius) {
      const meters = toA[bestBoard] + toB[j];
      if (!best || meters < best.boardMeters + best.alightMeters) {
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
export function planTrips(
  origin: LatLng,
  destination: LatLng,
  routes: readonly Route[],
  radius = PLANNER_RADIUS_M,
  walk: StreetWalk = ESTIMATED_WALK,
): TripPlan {
  const trips: PlannedTrip[] = [];
  const oppositeOnly: Route[] = [];
  for (const route of routes) {
    let bestTrip: PlannedTrip | null = null;
    let reversed = false;
    for (const leg of legsOf(route)) {
      const found = bestInLeg(leg, origin, destination, radius, walk);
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
  return { trips, oppositeOnly, streets: walk.streets };
}

const NUMBER_WORDS = ['cero', 'una', 'dos', 'tres', 'cuatro'];

/** «tres»: los números chicos de los textos del planificador, con letras («hasta tres micros», «dos pasajes»). */
export function ridesWord(count: number): string {
  return NUMBER_WORDS[count] ?? String(count);
}

/** «500 m», «1 km»: los topes de caminata en los textos del planificador. */
export function walkLimitLabel(meters: number): string {
  return meters < 1000 ? `${meters} m` : `${(meters / 1000).toLocaleString('es-CL', { maximumFractionDigits: 1 })} km`;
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
