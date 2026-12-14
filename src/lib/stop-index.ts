// Índice de paraderos por id para las fichas, el foco del mapa y las llegadas
// en vivo. STOPS (paraderos de los recorridos, con sus líneas) crece cuando
// llega el chunk del GTFS sin cambiar de identidad: el índice se rehace
// cuando cambia su largo. Los paraderos sueltos del GTFS (sin recorrido) no
// cambian.

import { GTFS_STOPS } from '@/data/gtfs-stops';
import { STOPS } from '@/data/routes';
import type { StopWithRoutes } from '@/types/transport';

let onRoute: { size: number; byId: Map<string, StopWithRoutes> } | null = null;
let paraderos: Map<string, (typeof GTFS_STOPS)[number]> | null = null;

function onRouteIndex(): Map<string, StopWithRoutes> {
  if (!onRoute || onRoute.size !== STOPS.length) {
    onRoute = { size: STOPS.length, byId: new Map(STOPS.map((s) => [s.id, s])) };
  }
  return onRoute.byId;
}

/** El paradero con sus recorridos, o uno del GTFS sin recorridos; null si no existe. */
export function findStop(id: string): StopWithRoutes | null {
  const stop = onRouteIndex().get(id);
  if (stop) return stop;
  paraderos ??= new Map(GTFS_STOPS.map((p) => [p.id, p]));
  const paradero = paraderos.get(id);
  if (!paradero) return null;
  return {
    id: paradero.id,
    name: paradero.name ?? `Paradero ${paradero.sourceId ?? ''}`.trim(),
    lat: paradero.lat,
    lng: paradero.lng,
    ref: paradero.ref,
    routes: [],
  };
}

/** Dónde está un paradero del GTFS por su stop_id sin prefijo, como lo nombra el recolector; null si no existe. */
export function gtfsStopPlace(stopId: string): readonly [number, number] | null {
  const stop = findStop(`gtfs-stop-${stopId}`);
  return stop ? [stop.lat, stop.lng] : null;
}
