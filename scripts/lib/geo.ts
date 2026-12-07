// Lightweight geo helpers for build-time scripts.
// Distances use the equirectangular approximation — accurate enough below ~5°
// of separation, which more than covers Concepción metro.

export type LatLng = [number, number];

const M_PER_DEG_LAT = 111_320;

export function distanceMeters(a: LatLng, b: LatLng): number {
  const meanLat = ((a[0] + b[0]) / 2) * (Math.PI / 180);
  const dy = (a[0] - b[0]) * M_PER_DEG_LAT;
  const dx = (a[1] - b[1]) * M_PER_DEG_LAT * Math.cos(meanLat);
  return Math.sqrt(dx * dx + dy * dy);
}

/**
 * Perpendicular distance from `p` to the line segment a–b, in meters,
 * using an equirectangular projection centered on the segment.
 */
export function pointToSegmentMeters(p: LatLng, a: LatLng, b: LatLng): number {
  const latMid = (a[0] + b[0]) / 2;
  const mPerLat = M_PER_DEG_LAT;
  const mPerLng = M_PER_DEG_LAT * Math.cos(latMid * (Math.PI / 180));
  const ax = 0;
  const ay = 0;
  const bx = (b[1] - a[1]) * mPerLng;
  const by = (b[0] - a[0]) * mPerLat;
  const px = (p[1] - a[1]) * mPerLng;
  const py = (p[0] - a[0]) * mPerLat;
  const segLen2 = bx * bx + by * by;
  if (segLen2 === 0) return Math.sqrt((px - ax) ** 2 + (py - ay) ** 2);
  let t = (px * bx + py * by) / segLen2;
  t = Math.max(0, Math.min(1, t));
  const cx = bx * t;
  const cy = by * t;
  return Math.sqrt((px - cx) ** 2 + (py - cy) ** 2);
}

/** Metros acumulados desde el inicio del trazado hasta cada vértice. */
export function pathMeasures(path: readonly LatLng[]): number[] {
  const measures = [0];
  for (let i = 1; i < path.length; i++) measures.push(measures[i - 1] + distanceMeters(path[i - 1], path[i]));
  return measures;
}

export interface PathProjection {
  /** Metros desde el inicio del trazado hasta el punto más cercano. */
  along: number;
  /** Distancia del punto al trazado, en metros. */
  offset: number;
}

/**
 * Punto del trazado más cercano a `p`, mirando solo entre `from` y `to`
 * metros desde el inicio: un trazado que vuelve a pasar cerca (una vuelta, una
 * ida y vuelta por la misma calle) no se confunde si la ventana está acotada.
 * Con empate gana el más temprano.
 */
export function projectOntoPath(
  p: LatLng,
  path: readonly LatLng[],
  measures: readonly number[],
  from = 0,
  to = Infinity,
): PathProjection {
  let best: PathProjection = { along: from, offset: Infinity };
  for (let i = 1; i < path.length; i++) {
    const start = measures[i - 1];
    const length = measures[i] - start;
    if (measures[i] < from || start > to) continue;
    const a = path[i - 1];
    const b = path[i];
    const mPerLng = M_PER_DEG_LAT * Math.cos(((a[0] + b[0]) / 2) * (Math.PI / 180));
    const bx = (b[1] - a[1]) * mPerLng;
    const by = (b[0] - a[0]) * M_PER_DEG_LAT;
    const px = (p[1] - a[1]) * mPerLng;
    const py = (p[0] - a[0]) * M_PER_DEG_LAT;
    const segLen2 = bx * bx + by * by;
    let t = segLen2 === 0 ? 0 : (px * bx + py * by) / segLen2;
    const tMin = length > 0 ? Math.max(0, (from - start) / length) : 0;
    const tMax = length > 0 ? Math.min(1, (to - start) / length) : 1;
    t = Math.max(tMin, Math.min(tMax, t));
    const offset = Math.hypot(px - bx * t, py - by * t);
    if (offset < best.offset) best = { along: start + length * t, offset };
  }
  return best;
}
