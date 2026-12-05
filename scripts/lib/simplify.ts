// Ramer–Douglas–Peucker polyline simplification.
// Tolerance is in degrees; ~0.0001 ≈ 11 m at Concepción latitude — invisible
// at city zoom levels but cuts point counts by ~80–95 %.

export type Point = [number, number];

function perpendicularDistance(p: Point, a: Point, b: Point): number {
  const [px, py] = p;
  const [ax, ay] = a;
  const [bx, by] = b;
  const dx = bx - ax;
  const dy = by - ay;
  if (dx === 0 && dy === 0) {
    const ex = px - ax;
    const ey = py - ay;
    return Math.sqrt(ex * ex + ey * ey);
  }
  // Distance from point (px,py) to the line through (ax,ay)→(bx,by).
  const num = Math.abs(dy * px - dx * py + bx * ay - by * ax);
  const den = Math.sqrt(dx * dx + dy * dy);
  return num / den;
}

export function simplify(points: Point[], tolerance: number): Point[] {
  if (points.length < 3) return points.slice();
  // Iterative DP to avoid stack overflow on long lines.
  const keep = new Array<boolean>(points.length).fill(false);
  keep[0] = true;
  keep[points.length - 1] = true;
  const stack: Array<[number, number]> = [[0, points.length - 1]];

  while (stack.length) {
    const [first, last] = stack.pop()!;
    if (last <= first + 1) continue;
    let maxDist = 0;
    let maxIdx = -1;
    for (let i = first + 1; i < last; i++) {
      const d = perpendicularDistance(points[i], points[first], points[last]);
      if (d > maxDist) {
        maxDist = d;
        maxIdx = i;
      }
    }
    if (maxDist > tolerance && maxIdx !== -1) {
      keep[maxIdx] = true;
      stack.push([first, maxIdx], [maxIdx, last]);
    }
  }
  const out: Point[] = [];
  for (let i = 0; i < points.length; i++) {
    if (keep[i]) out.push(points[i]);
  }
  return out;
}

/**
 * Lo mismo en metros y contra el segmento, no contra la recta que lo
 * prolonga: con la recta, en un retorno o una vuelta en U los puntos quedan
 * "cerca" aunque estén lejos del tramo y se pierden (en los trazados del GTFS
 * eso dejaba la línea hasta 27 m fuera de la calle). Los puntos van [lat, lng]
 * y se proyectan a metros con una equirrectangular en la latitud media del
 * trazado, como scripts/lib/geo.ts.
 */
export function simplifyMeters(points: Point[], toleranceMeters: number): Point[] {
  if (points.length < 3) return points.slice();
  const meanLat = points.reduce((sum, [lat]) => sum + lat, 0) / points.length;
  const mPerLat = 111_320;
  const mPerLng = mPerLat * Math.cos((meanLat * Math.PI) / 180);
  const xy = points.map(([lat, lng]) => [lng * mPerLng, lat * mPerLat] as Point);
  const keep = new Array<boolean>(points.length).fill(false);
  keep[0] = true;
  keep[points.length - 1] = true;
  const stack: Array<[number, number]> = [[0, points.length - 1]];
  while (stack.length) {
    const [first, last] = stack.pop()!;
    if (last <= first + 1) continue;
    let maxDist = 0;
    let maxIdx = -1;
    for (let i = first + 1; i < last; i++) {
      const d = segmentDistance(xy[i], xy[first], xy[last]);
      if (d > maxDist) {
        maxDist = d;
        maxIdx = i;
      }
    }
    if (maxDist > toleranceMeters && maxIdx !== -1) {
      keep[maxIdx] = true;
      stack.push([first, maxIdx], [maxIdx, last]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

function segmentDistance(p: Point, a: Point, b: Point): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}
