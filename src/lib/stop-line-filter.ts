// Buscar una línea dentro de la ficha de un paradero: con 20 o más, encontrar
// la propia era bajar por toda la lista. Calza igual que el buscador de la
// barra (routeMatchScore: código, destino o empresa), pero solo con el sentido
// que para aquí: «penco» no trae la 30Q, que en este paradero va a Higueras.

import { directionsServing } from '@/lib/stop-services';
import { matchesRouteQuery } from '@/lib/route-labels';
import type { DirectionId } from '@/types/ui-contracts';
import type { Route } from '@/types/transport';

/** Desde cuántas líneas se ofrece: menos caben casi a la vista. */
export const FILTER_MIN_LINES = 12;

/** Si un sentido (o la línea entera, sin sentido) calza con la búsqueda. */
export function directionMatches(route: Route, directionId: DirectionId | null | undefined, query: string): boolean {
  if (query.trim() === '') return true;
  const direction = route.directions?.find((d) => d.directionId === directionId);
  // El nombre trae los dos destinos: con un sentido, solo cuenta el suyo.
  return matchesRouteQuery(direction ? { ...route, code: direction.variant ?? route.code, name: '', directions: [direction] } : route, query);
}

/** Si alguna línea del paradero calza, en el sentido en que para. */
export function anyLineMatches(routes: readonly Route[], stopId: string, query: string): boolean {
  return routes.some((route) => {
    const here = directionsServing(route, stopId);
    return here.length > 0 ? here.some((d) => directionMatches(route, d.directionId, query)) : directionMatches(route, null, query);
  });
}
