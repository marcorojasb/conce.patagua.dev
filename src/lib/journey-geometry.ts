// Lo que se dibuja en el mapa de una opción del planificador: cada micro o
// tren en su color solo entre la subida y la bajada (por su trazado), con su
// código a mitad de camino y los paraderos por los que pasa; los trechos a
// pie (de A a la subida, en cada cambio y de la bajada a B) y los paraderos
// donde se sube, se cambia y se baja. Los trechos a pie van de punta a punta:
// sus metros por calles los cuenta el motor en el navegador y A y B no salen
// a ningún servicio para trazarlos, salvo que se pida en el pase
// (routing.walkPaths, con estos mismos trechos y en su orden).

import { distanceMeters } from '@/lib/geo';
import { legsOf, pathBetween, type RouteLeg } from '@/lib/planner';
import type { Journey } from '@/lib/journeys';
import { directionCode } from '@/lib/route-labels';
import type { LatLngTuple, Route, Stop } from '@/types/transport';

/** Menos que esto es el mismo punto: no hay trecho a pie (como AT_STOP_M del motor). */
const SAME_SPOT_M = 15;

/** Un paradero más lejos que esto del trazado no se marca sobre la línea: el trazado y el paradero no calzan ahí. */
const ON_PATH_M = 60;

export interface RideLine {
  leg: number;
  route: Route;
  /** El código del sentido («30Q»), como en la insignia del pase. */
  code: string;
  path: LatLngTuple[];
  /** Metros del trecho por su trazado. */
  meters: number;
  /** La mitad del trecho por su trazado: ahí va el código de la línea. */
  middle: LatLngTuple;
  /** Los paraderos por los que pasa entre la subida y la bajada, llevados al trazado y en orden. */
  passing: LatLngTuple[];
}

export interface WalkLine {
  /** 'access': de A a la subida; 'transfer': en un cambio; 'egress': de la bajada a B. */
  kind: 'access' | 'transfer' | 'egress';
  from: LatLngTuple;
  to: LatLngTuple;
  /** Metros a pie que contó el motor. */
  meters: number;
}

export interface StopMark {
  /** 'board': la primera subida; 'transfer': donde se baja para cambiar o se sube después; 'alight': la última bajada. */
  kind: 'board' | 'transfer' | 'alight';
  at: LatLngTuple;
  name: string;
  /** La micro de ese paradero: su color marca el punto. */
  route: Route;
}

export interface JourneyGeometry {
  rides: RideLine[];
  walks: WalkLine[];
  stops: StopMark[];
  /** Todos los puntos, para encuadrar el viaje. */
  bounds: LatLngTuple[];
}

/** El dibujo de una opción de A a B. */
export function journeyGeometry(journey: Journey, origin: LatLngTuple, destination: LatLngTuple): JourneyGeometry {
  const rides: RideLine[] = [];
  const walks: WalkLine[] = [];
  const stops: StopMark[] = [];
  const last = journey.legs.length - 1;
  journey.legs.forEach(({ trip }, i) => {
    const board: LatLngTuple = [trip.board.lat, trip.board.lng];
    const alight: LatLngTuple = [trip.alight.lat, trip.alight.lng];
    const leg = legsOf(trip.route).find((candidate) => candidate.key === trip.directionKey);
    const path = leg ? pathBetween(leg.path, trip.board, trip.alight) : [board, alight];
    rides.push({
      leg: i,
      route: trip.route,
      code: directionCode(trip.route, trip.directionId),
      path,
      meters: pathMeters(path),
      middle: pointAlong(path, 0.5),
      passing: leg ? stopsOnPath(path, stopsBetween(leg, trip.board, trip.alight, trip.stopsBetween)) : [],
    });
    if (i === 0) {
      if (trip.boardMeters >= SAME_SPOT_M) walks.push({ kind: 'access', from: origin, to: board, meters: trip.boardMeters });
      stops.push({ kind: 'board', at: board, name: trip.board.name, route: trip.route });
    } else {
      const before = journey.legs[i - 1].trip;
      const meters = journey.transfers[i - 1] ?? 0;
      if (meters >= SAME_SPOT_M) walks.push({ kind: 'transfer', from: [before.alight.lat, before.alight.lng], to: board, meters });
      // En el mismo paradero, un solo punto.
      if (before.alight.id !== trip.board.id) stops.push({ kind: 'transfer', at: board, name: trip.board.name, route: trip.route });
    }
    stops.push({ kind: i === last ? 'alight' : 'transfer', at: alight, name: trip.alight.name, route: trip.route });
    if (i === last && trip.alightMeters >= SAME_SPOT_M) walks.push({ kind: 'egress', from: alight, to: destination, meters: trip.alightMeters });
  });
  const bounds = [origin, destination, ...rides.flatMap((ride) => ride.path)];
  return { rides, walks, stops, bounds };
}

const metersBetween = (a: LatLngTuple, b: LatLngTuple) => distanceMeters([a[0], a[1]], [b[0], b[1]]);

function pathMeters(path: readonly LatLngTuple[]): number {
  let meters = 0;
  for (let i = 1; i < path.length; i++) meters += metersBetween(path[i - 1], path[i]);
  return meters;
}

/** El punto a esa fracción (0 a 1) del largo del trazado. */
export function pointAlong(path: readonly LatLngTuple[], fraction: number): LatLngTuple {
  const target = pathMeters(path) * Math.min(1, Math.max(0, fraction));
  let walked = 0;
  for (let i = 1; i < path.length; i++) {
    const step = metersBetween(path[i - 1], path[i]);
    if (walked + step >= target && step > 0) {
      const t = (target - walked) / step;
      return [path[i - 1][0] + (path[i][0] - path[i - 1][0]) * t, path[i - 1][1] + (path[i][1] - path[i - 1][1]) * t];
    }
    walked += step;
  }
  return path[path.length - 1];
}

/**
 * Los paraderos entre la subida y la bajada, sin ellas. Un recorrido puede
 * pasar dos veces por un paradero: vale la pareja a la distancia en paradas
 * que contó el motor.
 */
function stopsBetween(leg: RouteLeg, board: Stop, alight: Stop, count: number): Stop[] {
  for (let i = 0; i + count < leg.stops.length; i++) {
    if (leg.stops[i].id === board.id && leg.stops[i + count].id === alight.id) return leg.stops.slice(i + 1, i + count);
  }
  return [];
}

/**
 * Cada paradero en el punto más cercano del trazado, buscando hacia adelante
 * desde el anterior (van en el orden del viaje, y así un trazado que vuelve
 * por la misma calle no los cruza). El que queda lejos del trazado se omite.
 */
function stopsOnPath(path: readonly LatLngTuple[], stops: readonly Stop[]): LatLngTuple[] {
  const out: LatLngTuple[] = [];
  let from = 0;
  for (const stop of stops) {
    const k = Math.cos((stop.lat * Math.PI) / 180);
    let best: { meters: number; at: LatLngTuple; segment: number } | null = null;
    for (let i = from; i + 1 < path.length; i++) {
      const [aLat, aLng] = path[i];
      const [bLat, bLng] = path[i + 1];
      const vx = (bLng - aLng) * k;
      const vy = bLat - aLat;
      const wx = (stop.lng - aLng) * k;
      const wy = stop.lat - aLat;
      const t = Math.max(0, Math.min(1, (wx * vx + wy * vy) / (vx * vx + vy * vy || 1)));
      const at: LatLngTuple = [aLat + (bLat - aLat) * t, aLng + (bLng - aLng) * t];
      const meters = metersBetween(at, [stop.lat, stop.lng]);
      if (!best || meters < best.meters) best = { meters, at, segment: i };
      // Ya pasó junto al paradero y se aleja: lo que venga después es otra pasada.
      else if (best.meters <= ON_PATH_M && meters > best.meters + 4 * ON_PATH_M) break;
    }
    if (best && best.meters <= ON_PATH_M) {
      out.push(best.at);
      from = best.segment;
    }
  }
  return out;
}
