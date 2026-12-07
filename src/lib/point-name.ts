// Cómo se nombra un punto del planificador (A o B): por el paradero o el
// lugar (centro de atracción o terminal) más cercano. Las coordenadas quedan
// de detalle y solo son el nombre lejos de todo paradero.

import { nearestStop } from './nearest-stop.ts';
import type { LatLng } from '@/types/ui-contracts';

interface Named {
  name?: string;
  lat: number;
  lng: number;
}

/** Hasta dónde un paradero o lugar sirve para decir «Cerca de …». */
export const NEAR_RADIUS_M = 300;
/** Más lejos que esto, «A 2 km de …» ya no orienta. */
export const FAR_RADIUS_M = 2000;
/**
 * Un lugar gana al paradero solo si está claramente más cerca: el planificador
 * habla de paraderos, y el punto de un lugar es el centro de su terreno.
 */
const PLACE_MARGIN_M = 50;

export interface PointName {
  label: string;
  /** Las coordenadas, cuando el nombre es otro. */
  detail: string | null;
}

export function describePoint(point: LatLng, stops: readonly Named[], places: readonly Named[]): PointName {
  const coords = `${point.lat.toFixed(5)}, ${point.lng.toFixed(5)}`;
  const stop = nearestStop(point, stops, NEAR_RADIUS_M);
  const place = nearestStop(point, places, NEAR_RADIUS_M);
  const near = place && (!stop || place.meters + PLACE_MARGIN_M < stop.meters) ? place : stop;
  if (near) {
    const meters = Math.round(near.meters);
    // Sobre el mismo paradero («Salir desde aquí») la distancia no aporta.
    return { label: meters < 10 ? `Cerca de ${near.stop.name}` : `Cerca de ${near.stop.name} · ${meters} m`, detail: coords };
  }
  const far = nearestStop(point, stops, FAR_RADIUS_M);
  if (far) return { label: `A ${formatDistance(far.meters)} de ${far.stop.name}`, detail: coords };
  return { label: coords, detail: null };
}

/** «450 m», «1,2 km». */
function formatDistance(meters: number): string {
  if (meters < 950) return `${Math.round(meters / 10) * 10} m`;
  return `${(meters / 1000).toLocaleString('es-CL', { maximumFractionDigits: 1 })} km`;
}
