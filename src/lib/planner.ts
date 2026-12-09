// Planificador de un solo viaje: dado un origen y un destino, qué recorridos
// llevan de A a B en el sentido correcto. En cada sentido busca el paradero
// donde subir (a 500 m o menos a pie de A) y uno donde bajar (a 500 m o menos
// de B) que venga después en la secuencia del sentido. Los que solo pasan
// cerca en el orden contrario no sirven y se cuentan aparte.
//
// Lo que se camina sale de `StreetWalk` (src/lib/street-walk.ts): por calles
// y veredas de OpenStreetMap cuando ya bajaron sus datos, y la línea recta
// por el factor típico mientras tanto. Un cambio de micro solo vale si se
// puede caminar por calles entre los dos paraderos (el Biobío o un cerro no
// se cruzan en línea recta).
//
// Si ninguna va directo, el planificador no se queda callado: busca los
// directos con hasta 1 km a pie (planTrips con PLANNER_WIDE_RADIUS_M) y las
// combinaciones de dos micros con un cambio a pie de 400 m o menos
// (planTransfers): dónde subir, dónde cambiar y dónde bajar. Los minutos de
// cada opción los pone src/lib/trip-times.ts.

import { distanceMeters, type LatLng } from '@/lib/geo';
import { ESTIMATED_WALK, type StreetWalk } from '@/lib/street-walk';
import type { LatLngTuple, Route, Stop } from '@/types/transport';
import type { DirectionId } from '@/types/ui-contracts';

/** Metros a pie, como mucho, de A al paradero de subida y del de bajada a B. */
export const PLANNER_RADIUS_M = 500;
/** Sin directo a 500 m: hasta dónde se amplía la caminata. */
export const PLANNER_WIDE_RADIUS_M = 1000;
/** Cambio de micro: del paradero donde se baja al de la otra, a pie. */
export const TRANSFER_RADIUS_M = 400;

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
  /** Sin directo a 500 m: los directos caminando hasta 1 km. */
  wider?: PlannedTrip[];
  /** Sin directo a 500 m: dos micros con un cambio a pie. */
  transfers?: PlannedTransfer[];
  /** true si los metros a pie son por calles; false si son la estimación en línea recta. */
  streets: boolean;
}

/** Dos micros: la primera de A al cambio, la segunda del cambio a B. */
export interface PlannedTransfer {
  /** «gtfs-route-835#0>gtfs-route-901#1»: identifica la combinación (pase abierto). */
  key: string;
  first: PlannedTrip;
  second: PlannedTrip;
  /** Metros a pie entre la bajada de la primera y la subida de la segunda (0: el mismo paradero). */
  transferMeters: number;
  /** Otros recorridos que sirven igual: suben y bajan en los mismos paraderos (la segunda puede dejar en otro cerca de B). */
  alsoFirst: Route[];
  alsoSecond: Route[];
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

interface LegEnd {
  route: Route;
  leg: Leg;
  /** Índice de la subida (cerca de A) o de la bajada (cerca de B). */
  end: number;
  meters: number;
}

/** El paradero del sentido más cerca a pie de `point` y a `radius` o menos; -1 si no hay. */
function closestWithin(stops: readonly Stop[], point: LatLng, radius: number, walk: StreetWalk): { index: number; meters: number } {
  let index = -1;
  let meters = Infinity;
  stops.forEach((stop, i) => {
    const m = walkWithin(walk, point, stop, radius);
    if (m < meters) {
      index = i;
      meters = m;
    }
  });
  return { index, meters };
}

function tripOf(route: Route, leg: Leg, board: number, alight: number, boardMeters: number, alightMeters: number): PlannedTrip {
  return {
    route,
    directionId: leg.directionId,
    directionKey: leg.key,
    destination: leg.destination,
    board: leg.stops[board],
    boardMeters,
    alight: leg.stops[alight],
    alightMeters,
    stopsBetween: alight - board,
    km: kmAlong(leg.path, leg.stops[board], leg.stops[alight]),
  };
}

/** «gtfs-route-835#0»; en el Biotrén, «bt-l1#forward». */
const legId = ({ route, leg }: LegEnd) => (leg.directionId == null ? `${route.id}#${leg.key}` : leg.key);

// Una parada en micro pesa como 75 m a pie (~1 min cada una) al ordenar.
const METERS_PER_STOP = 75;
// Celdas de ~450 m (de este a oeste; ~560 m de norte a sur) para buscar los
// paraderos de cambio: con las de al lado cubren los 400 m del cambio.
const CELL_DEG = 0.005;
const cellOf = (lat: number, lng: number) => `${Math.floor(lat / CELL_DEG)}:${Math.floor(lng / CELL_DEG)}`;

/**
 * Dos micros con un cambio: la primera se toma a `radius` o menos a pie de A
 * y se deja en un paradero desde el que, caminando `transferRadius` o menos,
 * sale otra que llega a `radius` o menos de B. Se queda con la mejor
 * combinación de cada par de recorridos (lo que se camina más las paradas en
 * micro) y devuelve las `limit` mejores; nunca el mismo recorrido dos veces.
 */
export function planTransfers(
  origin: LatLng,
  destination: LatLng,
  routes: readonly Route[],
  {
    radius = PLANNER_RADIUS_M,
    transferRadius = TRANSFER_RADIUS_M,
    limit = 3,
    walk = ESTIMATED_WALK,
  }: { radius?: number; transferRadius?: number; limit?: number; walk?: StreetWalk } = {},
): PlannedTransfer[] {
  const fromA: LegEnd[] = [];
  const toB: LegEnd[] = [];
  for (const route of routes) {
    for (const leg of legsOf(route)) {
      const board = closestWithin(leg.stops, origin, radius, walk);
      // Subiendo en el último paradero no se llega a ninguna parte.
      if (board.index >= 0 && board.index < leg.stops.length - 1) fromA.push({ route, leg, end: board.index, meters: board.meters });
      const alight = closestWithin(leg.stops, destination, radius, walk);
      if (alight.index > 0) toB.push({ route, leg, end: alight.index, meters: alight.meters });
    }
  }
  if (fromA.length === 0 || toB.length === 0) return [];

  // Paraderos donde se puede subir a una micro que llega cerca de B: los de antes de su bajada.
  const boardable = new Map<string, { end: LegEnd; index: number }[]>();
  for (const end of toB) {
    for (let i = 0; i < end.end; i++) {
      const stop = end.leg.stops[i];
      const cell = cellOf(stop.lat, stop.lng);
      let list = boardable.get(cell);
      if (!list) boardable.set(cell, (list = []));
      list.push({ end, index: i });
    }
  }

  const best = new Map<string, { cost: number; first: LegEnd; alight: number; second: LegEnd; board: number; transfer: number }>();
  for (const first of fromA) {
    for (let i = first.end + 1; i < first.leg.stops.length; i++) {
      const stop = first.leg.stops[i];
      const latCell = Math.floor(stop.lat / CELL_DEG);
      const lngCell = Math.floor(stop.lng / CELL_DEG);
      for (let dLat = -1; dLat <= 1; dLat++) {
        for (let dLng = -1; dLng <= 1; dLng++) {
          for (const { end: second, index } of boardable.get(`${latCell + dLat}:${lngCell + dLng}`) ?? []) {
            if (second.route.id === first.route.id) continue;
            const other = second.leg.stops[index];
            if (distanceMeters(toLatLng(stop), toLatLng(other)) > transferRadius) continue;
            const transfer = walk.between(stop, other);
            if (transfer > transferRadius) continue;
            const stops = i - first.end + (second.end - index);
            const cost = first.meters + transfer + second.meters + stops * METERS_PER_STOP;
            const pair = `${first.route.id}>${second.route.id}`;
            const current = best.get(pair);
            if (!current || cost < current.cost) best.set(pair, { cost, first, alight: i, second, board: index, transfer });
          }
        }
      }
    }
  }

  // Las que suben y bajan en los mismos paraderos y cambian en el mismo se
  // juntan en una sola combinación («302 o 304, y luego 41C o 22R»): así las
  // que se muestran son de verdad formas distintas de ir.
  const picked: PlannedTransfer[] = [];
  for (const c of [...best.values()].sort((x, y) => x.cost - y.cost)) {
    const twin = picked.find(
      (t) =>
        t.first.board.id === c.first.leg.stops[c.first.end].id &&
        t.first.alight.id === c.first.leg.stops[c.alight].id &&
        t.second.board.id === c.second.leg.stops[c.board].id,
    );
    if (twin) {
      if (c.first.route.id !== twin.first.route.id && !twin.alsoFirst.includes(c.first.route)) twin.alsoFirst.push(c.first.route);
      if (c.second.route.id !== twin.second.route.id && !twin.alsoSecond.includes(c.second.route)) twin.alsoSecond.push(c.second.route);
      continue;
    }
    if (picked.length === limit) continue;
    picked.push({
      key: `${legId(c.first)}>${legId(c.second)}`,
      first: tripOf(c.first.route, c.first.leg, c.first.end, c.alight, c.first.meters, 0),
      second: tripOf(c.second.route, c.second.leg, c.board, c.second.end, 0, c.second.meters),
      transferMeters: c.transfer,
      alsoFirst: [],
      alsoSecond: [],
    });
  }
  return picked;
}

/**
 * El plan completo: los directos y, si no hay ninguno, los directos con más
 * caminata y las combinaciones con un cambio.
 */
export function planJourney(
  origin: LatLng,
  destination: LatLng,
  routes: readonly Route[],
  walk: StreetWalk = ESTIMATED_WALK,
): TripPlan {
  const plan = planTrips(origin, destination, routes, PLANNER_RADIUS_M, walk);
  if (plan.trips.length > 0) return plan;
  const wider = planTrips(origin, destination, routes, PLANNER_WIDE_RADIUS_M, walk).trips;
  return { ...plan, wider, transfers: planTransfers(origin, destination, routes, { walk }) };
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
