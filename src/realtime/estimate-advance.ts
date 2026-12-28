// Dónde va una micro estimada a mitad de su viaje. Sale a su hora y llega a
// la hora que dice su viaje (measured-departures.ts); en el medio, en vez de
// avanzar a velocidad pareja, avanza tramo a tramo entre paraderos al ritmo
// que midió el recolector en la última hora (/api/speeds, lo mismo con que
// avanzan las micros con GPS entre reportes, gps-ahead.ts): lenta en el
// centro, rápida en la carretera. Los tramos sin medir van a la mediana de los
// medidos del sentido; un sentido sin ningún tramo medido sigue parejo.
//
// Medido con los recorridos del GPS del 17 dic 2026 (hábil, ~1,2 millones de
// puntos, ritmo de la hora anterior del mismo servicio): avanzar parejo erraba
// 807 m en la mediana (3 % del trazado) y 2,7 km en el p90; por tramos, 361 m
// y 1,5 km.

import type { BusSpeeds } from '@/lib/bus-speeds';
import { directionTrack, trackSpeeds } from '@/realtime/gps-ahead';
import type { RouteDirection } from '@/types/transport';

/** El viaje de un sentido en tiempo: en cada borde (inicio, paraderos, fin), metros y segundos acumulados. */
export interface TimeProfile {
  along: Float64Array;
  seconds: Float64Array;
}

const profiles = new WeakMap<BusSpeeds, WeakMap<RouteDirection, TimeProfile | null>>();

/**
 * El ritmo de un sentido con las velocidades medidas, una vez por foto de
 * velocidades; null si el sentido no tiene ningún tramo medido (avanza parejo).
 */
export function timeProfile(direction: RouteDirection, speeds: BusSpeeds): TimeProfile | null {
  let byDirection = profiles.get(speeds);
  if (!byDirection) profiles.set(speeds, (byDirection = new WeakMap()));
  const cached = byDirection.get(direction);
  if (cached !== undefined) return cached;
  const profile = buildProfile(direction, speeds);
  byDirection.set(direction, profile);
  return profile;
}

function buildProfile(direction: RouteDirection, speeds: BusSpeeds): TimeProfile | null {
  const track = directionTrack(direction);
  if (track.stopAlong.length < 2 || !(track.length > 0)) return null;
  const { bySegment, fallback } = trackSpeeds(track, speeds);
  if (fallback == null || !(fallback > 0) || !bySegment.some((v) => v != null && v > 0)) return null;
  // Bordes: el inicio, cada paradero y el fin. Antes del primer paradero y
  // después del último no hay tramo: van a la de respaldo.
  const edges = [0, ...track.stopAlong.map((m) => Math.min(Math.max(m, 0), track.length)), track.length];
  const along = new Float64Array(edges.length);
  const seconds = new Float64Array(edges.length);
  for (let k = 1; k < edges.length; k++) {
    const from = Math.max(edges[k - 1], along[k - 1]);
    const to = Math.max(edges[k], from);
    const own = k - 2 >= 0 && k - 2 < bySegment.length ? bySegment[k - 2] : null;
    const v = own != null && own > 0 ? own : fallback;
    along[k] = to;
    seconds[k] = seconds[k - 1] + (to - from) / v;
  }
  const total = seconds[seconds.length - 1];
  if (!(total > 0)) return null;
  for (let k = 0; k < along.length; k++) along[k] /= track.length;
  return { along, seconds };
}

/**
 * Qué parte del trazado (0..1) lleva recorrida una micro que lleva `elapsed`
 * (0..1) de su viaje: el viaje dura lo que dice su horario, repartido entre
 * los tramos según su ritmo.
 */
export function distanceAtTime(profile: TimeProfile, elapsed: number): number {
  const { along, seconds } = profile;
  const last = seconds.length - 1;
  const target = Math.max(0, Math.min(1, elapsed)) * seconds[last];
  let lo = 0;
  let hi = last;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (seconds[mid] <= target) lo = mid;
    else hi = mid;
  }
  const span = seconds[hi] - seconds[lo];
  const t = span > 0 ? (target - seconds[lo]) / span : 0;
  return along[lo] + (along[hi] - along[lo]) * t;
}
