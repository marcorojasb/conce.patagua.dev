// Metros por el trazado de un sentido hasta cada uno de sus paraderos. Los
// usan el planificador (src/lib/journeys.ts) y los minutos de «Recorrido»
// (src/lib/stop-minutes.ts) para llevar los km/h de la última hora de cada
// tramo (/api/speeds) a minutos: el largo de un tramo por la calle, no en
// línea recta.

import { distanceMeters } from '@/lib/geo';
import type { LatLngTuple } from '@/types/transport';

type StopPoint = { lat: number; lng: number };

/**
 * Metros por el trazado hasta cada paradero, proyectado sobre el tramo del
 * trazado más cercano (al vértice más cercano, en una calle recta con pocos
 * vértices, un tramo entre dos paraderos podía salir de largo cero); sin
 * trazado, en línea recta entre paraderos seguidos. Así medidos calzan con los
 * del recolector (±2 % en 9 de cada 10 tramos, 9 dic 2026).
 */
export function metersAlongPath(path: readonly LatLngTuple[], stops: readonly StopPoint[]): Float64Array {
  const meters = new Float64Array(stops.length);
  if (path.length < 2) {
    for (let i = 1; i < stops.length; i++) {
      meters[i] = meters[i - 1] + distanceMeters([stops[i - 1].lat, stops[i - 1].lng], [stops[i].lat, stops[i].lng]);
    }
    return meters;
  }
  const cum = new Float64Array(path.length);
  for (let v = 1; v < path.length; v++) cum[v] = cum[v - 1] + distanceMeters([path[v - 1][0], path[v - 1][1]], [path[v][0], path[v][1]]);
  // Plano local: la longitud achicada por el coseno de la latitud.
  const kx = Math.cos((path[0][0] * Math.PI) / 180);
  let from = 0;
  for (let i = 0; i < stops.length; i++) {
    const px = stops[i].lng * kx;
    const py = stops[i].lat;
    let best = cum[from];
    let bestD = Infinity;
    let bestV = from;
    for (let v = from; v < path.length - 1; v++) {
      const ax = path[v][1] * kx;
      const ay = path[v][0];
      const dx = path[v + 1][1] * kx - ax;
      const dy = path[v + 1][0] - ay;
      const len2 = dx * dx + dy * dy;
      const t = len2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2)) : 0;
      const qx = ax + t * dx - px;
      const qy = ay + t * dy - py;
      const d = qx * qx + qy * qy;
      if (d < bestD) {
        bestD = d;
        best = cum[v] + t * (cum[v + 1] - cum[v]);
        bestV = v;
      }
    }
    meters[i] = i > 0 ? Math.max(best, meters[i - 1]) : best;
    from = bestV;
  }
  return meters;
}

const cache = new WeakMap<readonly LatLngTuple[], { stops: readonly StopPoint[]; meters: Float64Array }>();

/** Como metersAlongPath, guardado por trazado y lista de paraderos: un sentido se mide una vez. */
export function metersAlongPathCached(path: readonly LatLngTuple[], stops: readonly StopPoint[]): Float64Array {
  const hit = cache.get(path);
  if (hit && hit.stops === stops) return hit.meters;
  const meters = metersAlongPath(path, stops);
  cache.set(path, { stops, meters });
  return meters;
}
