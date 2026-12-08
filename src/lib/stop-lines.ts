// Las líneas de un paradero como las muestra la fila de paradero
// (src/components/stop-row.tsx): su letrero, color y sentido, a partir del
// índice de paraderos con sus recorridos (crece cuando llega el GTFS).

import { ROUTES_BY_ID } from '@/data/routes';
import { findStop } from '@/lib/stop-index';
import { stopLineRefs, type StopLineRef } from '@/lib/stop-search';

/** stop_id del GTFS ("gtfs-stop-37520" → "37520"); Biotrén y paraderos OSM no tienen. */
export function stopCode(stopId: string): string | undefined {
  return /^gtfs-stop-(.+)$/.exec(stopId)?.[1];
}

/** Las líneas que se detienen en el paradero, sin `exceptRouteId` (la del recorrido que se mira). */
export function linesAtStop(stopId: string, exceptRouteId?: string): StopLineRef[] {
  const stop = findStop(stopId);
  if (!stop) return [];
  const routes = stop.routes.flatMap((id) => {
    const route = ROUTES_BY_ID.get(id);
    return route && route.id !== exceptRouteId ? [route] : [];
  });
  return stopLineRefs(stopId, routes);
}
