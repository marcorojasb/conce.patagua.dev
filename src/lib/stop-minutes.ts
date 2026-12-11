// Minutos desde el origen hasta cada paradero de un sentido, con lo que midió
// el GPS en la franja horaria de ahora (/api/travel-times, los mismos tramos
// que usa el planificador: src/lib/trip-times.ts). La ficha de la línea los
// pone junto a cada paradero de «Recorrido». Los tramos sin dato se completan
// con la velocidad de los medidos de ese sentido; si menos del 70 % de los
// tramos está medido, no hay minutos (como en el planificador, «sin
// medición»): nunca salen del programa ni de una velocidad inventada.

import { distanceMeters } from '@/lib/geo';
import { fareSystem } from '@/lib/trip-fares';
import { gpsPatternTimes, measuredShare, MIN_MEASURED_SHARE } from '@/lib/trip-times';
import { travelBand, type TravelTimes } from '@/realtime/travel-times';
import type { Route, Stop } from '@/types/transport';

// Solo completan tramos sin dato de un sentido sin ningún tramo medido, que igual queda sin minutos.
const URBAN_FALLBACK_KMH = 17;
const INTERURBAN_FALLBACK_KMH = 28;

export interface StopMinutes {
  /** Minutos enteros desde el primer paradero hasta cada uno, en el orden de `stops`. */
  minutes: number[];
  /** De punta a punta. */
  totalMin: number;
  /** La franja de la medición, en horas de Chile: [desde, hasta). */
  band: readonly [number, number];
}

/** Clave del sentido en los tiempos de viaje: «30QE#0». */
export function travelKey(route: Pick<Route, 'code'>, directionId: 0 | 1): string {
  return `${route.code}#${directionId}`;
}

/**
 * Los minutos del sentido `directionId` de `route` por sus paraderos `stops`,
 * a la hora de `now`; null sin medición de ese sentido en esa franja o con
 * menos del 70 % de sus tramos medidos.
 */
export function stopMinutes(
  travel: TravelTimes | null,
  route: Pick<Route, 'code' | 'type' | 'network'>,
  directionId: 0 | 1,
  stops: readonly Stop[],
  now: Date,
): StopMinutes | null {
  if (!travel || stops.length < 2) return null;
  const direction = travel.directions.get(travelKey(route, directionId));
  const band = travelBand(travel.bands, now);
  if (!direction || band < 0) return null;
  const km = new Float64Array(stops.length);
  for (let i = 1; i < stops.length; i++) {
    const a = stops[i - 1];
    const b = stops[i];
    km[i] = km[i - 1] + distanceMeters([a.lat, a.lng], [b.lat, b.lng]) / 1000;
  }
  const fallbackKmh = fareSystem(route) === 'urbano' ? URBAN_FALLBACK_KMH : INTERURBAN_FALLBACK_KMH;
  const times = gpsPatternTimes(direction, stops, km, band, fallbackKmh);
  const last = stops.length - 1;
  if (measuredShare(times, 0, last) < MIN_MEASURED_SHARE) return null;
  const minutes = Array.from(times.cum, (seconds) => Math.round(seconds / 60));
  return { minutes, totalMin: minutes[last], band: travel.bands[band] };
}
