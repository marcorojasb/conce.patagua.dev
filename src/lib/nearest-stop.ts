import { distanceMeters } from '@/lib/geo';
import type { LatLng } from '@/types/ui-contracts';

interface NamedPoint {
  name?: string;
  lat: number;
  lng: number;
}

/** ~111 km por grado de latitud: descarta lejanos sin calcular la distancia. */
const METERS_PER_DEG_LAT = 111_320;

/**
 * Paradero con nombre más cercano a un punto, si está a `maxMeters` o menos.
 * Sirve para mostrar "Cerca de Plaza Perú · 120 m" en vez de coordenadas.
 */
export function nearestStop<T extends NamedPoint>(
  point: LatLng,
  stops: readonly T[],
  maxMeters: number,
): { stop: T; meters: number } | null {
  const maxDLat = maxMeters / METERS_PER_DEG_LAT;
  const maxDLng = maxDLat / Math.max(Math.cos((point.lat * Math.PI) / 180), 0.01);
  let best: { stop: T; meters: number } | null = null;
  for (const stop of stops) {
    if (!stop.name) continue;
    if (Math.abs(stop.lat - point.lat) > maxDLat || Math.abs(stop.lng - point.lng) > maxDLng) continue;
    const meters = distanceMeters([point.lat, point.lng], [stop.lat, stop.lng]);
    if (meters <= maxMeters && (!best || meters < best.meters)) best = { stop, meters };
  }
  return best;
}

/**
 * Los `limit` puntos más cercanos a `point` dentro de `maxMeters`, del más
 * cercano al más lejano ("Cerca de ti": paraderos y punto de recarga).
 */
export function nearestPoints<T extends { lat: number; lng: number }>(
  point: LatLng,
  items: readonly T[],
  maxMeters: number,
  limit: number,
): Array<{ item: T; meters: number }> {
  const maxDLat = maxMeters / METERS_PER_DEG_LAT;
  const maxDLng = maxDLat / Math.max(Math.cos((point.lat * Math.PI) / 180), 0.01);
  const found: Array<{ item: T; meters: number }> = [];
  for (const item of items) {
    if (Math.abs(item.lat - point.lat) > maxDLat || Math.abs(item.lng - point.lng) > maxDLng) continue;
    const meters = distanceMeters([point.lat, point.lng], [item.lat, item.lng]);
    if (meters <= maxMeters) found.push({ item, meters });
  }
  return found.sort((a, b) => a.meters - b.meters).slice(0, limit);
}
