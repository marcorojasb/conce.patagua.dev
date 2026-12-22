// Las dos cabeceras de un recorrido con el nombre de su letrero: dónde parte y
// adónde llega. Las dibuja el mapa al abrir una línea (map/line-ends-layer.tsx).
//
// El punto es la punta del trazado y el nombre es el del letrero, no el del
// paradero («Las Higueras», no «Avenida Colón esq. Malaquías»). En una línea
// que vuelve a donde partió (un circuito) las dos puntas son una.

import { distanceMeters } from '@/lib/geo';
import { routeShortName } from '@/lib/route-labels';
import type { DirectionId } from '@/types/ui-contracts';
import type { LatLngTuple, Route } from '@/types/transport';

export interface RouteEnd {
  name: string;
  at: LatLngTuple;
  /** Hacia dónde sigue la línea desde aquí: el nombre se pone del otro lado. */
  inward: LatLngTuple;
}

/** Dos puntas a menos de esto son la misma cabecera. */
const SAME_PLACE_M = 400;
/** El trecho de línea que dice hacia dónde sigue desde la punta. */
const INWARD_M = 1_500;

function inwardFrom(path: readonly LatLngTuple[]): LatLngTuple {
  return path.find((point) => distanceMeters(path[0], point) >= INWARD_M) ?? path[path.length - 1];
}

/** Los dos lugares de «Hualqui ↔ Mercado (Talcahuano)», el nombre de un servicio sin sentidos (Biotrén). */
function placesOf(route: Pick<Route, 'code' | 'name' | 'directions'>): [string, string] | null {
  const [from, to] = routeShortName(route)
    .split(' ↔ ')
    .map((place) => place.replace(/\s*\(.*\)$/, '').trim());
  return from && to ? [from, to] : null;
}

/**
 * Las cabeceras del recorrido, o del sentido elegido. Vacío si no hay nombres:
 * un punto sin nombre no dice nada que el trazado no muestre.
 */
export function routeEnds(route: Pick<Route, 'code' | 'name' | 'path' | 'directions'>, directionId: DirectionId | null): RouteEnd[] {
  const directions = [...(route.directions ?? [])].sort((a, b) => a.directionId - b.directionId);
  const drawn = directions.find((d) => d.directionId === directionId) ?? directions[0];
  const path = drawn?.path ?? route.path;
  if (path.length < 2) return [];
  const [from, to] = drawn
    ? [directions.find((d) => d !== drawn)?.destination, drawn.destination ?? drawn.headsign]
    : (placesOf(route) ?? []);
  const loop = distanceMeters(path[0], path[path.length - 1]) < SAME_PLACE_M;
  const ends: RouteEnd[] = [];
  if (from && from !== to && !loop) ends.push({ name: from, at: path[0], inward: inwardFrom(path) });
  if (to) ends.push({ name: to, at: path[path.length - 1], inward: inwardFrom([...path].reverse()) });
  return ends;
}
