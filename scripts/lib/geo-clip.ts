// Recortes de geometría para scripts/fetch-share-geography.ts: unir tramos de
// OSM, recortarlos a un rectángulo y armar el mar con la línea de costa.
// Los puntos van [lat, lng], como el resto de los datos del visor; el
// rectángulo se recorre en grados, sin proyectar (en un recorte da lo mismo).

export type LatLng = [number, number];

export interface Rect {
  south: number;
  west: number;
  north: number;
  east: number;
}

const same = (a: LatLng, b: LatLng) => a[0] === b[0] && a[1] === b[1];
const last = <T>(xs: T[]): T => xs[xs.length - 1];
export const isClosed = (line: LatLng[]) => line.length > 3 && same(line[0], last(line));

/**
 * Une tramos que comparten un extremo. Con `directed` solo empalma el fin de
 * uno con el inicio del otro: la costa de OSM va con la tierra a la izquierda
 * y no se puede dar vuelta. Sin `directed` (orillas de un río, límites) da
 * vuelta los tramos que haga falta.
 */
export function joinWays(ways: LatLng[][], directed: boolean): LatLng[][] {
  const pool = ways.filter((w) => w.length >= 2).map((w) => w.slice());
  const out: LatLng[][] = [];
  while (pool.length > 0) {
    let chain = pool.pop()!;
    let grew = true;
    while (grew && !isClosed(chain)) {
      grew = false;
      for (let i = 0; i < pool.length; i++) {
        const w = pool[i];
        if (same(last(chain), w[0])) chain = chain.concat(w.slice(1));
        else if (same(last(w), chain[0])) chain = w.concat(chain.slice(1));
        else if (!directed && same(last(chain), last(w))) chain = chain.concat(w.slice(0, -1).reverse());
        else if (!directed && same(w[0], chain[0])) chain = w.slice(1).reverse().concat(chain);
        else continue;
        pool.splice(i, 1);
        grew = true;
        break;
      }
    }
    out.push(chain);
  }
  return out;
}

export const inside = (p: LatLng, r: Rect) => p[0] >= r.south && p[0] <= r.north && p[1] >= r.west && p[1] <= r.east;

/** Liang–Barsky: el tramo a–b recortado al rectángulo, o null si queda fuera. */
function clipSegment(a: LatLng, b: LatLng, r: Rect): [LatLng, LatLng] | null {
  const dx = b[1] - a[1];
  const dy = b[0] - a[0];
  let t0 = 0;
  let t1 = 1;
  const edges: Array<[number, number]> = [
    [-dx, a[1] - r.west],
    [dx, r.east - a[1]],
    [-dy, a[0] - r.south],
    [dy, r.north - a[0]],
  ];
  for (const [p, q] of edges) {
    if (p === 0) {
      if (q < 0) return null;
      continue;
    }
    const t = q / p;
    if (p < 0) {
      if (t > t1) return null;
      if (t > t0) t0 = t;
    } else {
      if (t < t0) return null;
      if (t < t1) t1 = t;
    }
  }
  const at = (t: number): LatLng => (t === 0 ? a : t === 1 ? b : [a[0] + dy * t, a[1] + dx * t]);
  return [at(t0), at(t1)];
}

/** Los pedazos de una línea que caen dentro del rectángulo. */
export function clipPolyline(line: LatLng[], r: Rect): LatLng[][] {
  const pieces: LatLng[][] = [];
  let current: LatLng[] | null = null;
  for (let i = 1; i < line.length; i++) {
    const segment = clipSegment(line[i - 1], line[i], r);
    if (!segment) {
      if (current) pieces.push(current);
      current = null;
      continue;
    }
    const [a, b] = segment;
    if (!current || !same(last(current), a)) {
      if (current) pieces.push(current);
      current = [a];
    }
    current.push(b);
    if (!same(b, line[i])) {
      pieces.push(current);
      current = null;
    }
  }
  if (current) pieces.push(current);
  return pieces.filter((p) => p.length >= 2);
}

/** Sutherland–Hodgman: un polígono recortado al rectángulo (anillo abierto). */
export function clipRing(ring: LatLng[], r: Rect): LatLng[] {
  let pts = isClosed(ring) ? ring.slice(0, -1) : ring.slice();
  const planes: Array<[(p: LatLng) => boolean, (a: LatLng, b: LatLng) => LatLng]> = [
    [(p) => p[1] >= r.west, (a, b) => crossLng(a, b, r.west)],
    [(p) => p[1] <= r.east, (a, b) => crossLng(a, b, r.east)],
    [(p) => p[0] >= r.south, (a, b) => crossLat(a, b, r.south)],
    [(p) => p[0] <= r.north, (a, b) => crossLat(a, b, r.north)],
  ];
  for (const [keep, cross] of planes) {
    if (pts.length === 0) break;
    const next: LatLng[] = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[(i + pts.length - 1) % pts.length];
      const b = pts[i];
      if (keep(b)) {
        if (!keep(a)) next.push(cross(a, b));
        next.push(b);
      } else if (keep(a)) {
        next.push(cross(a, b));
      }
    }
    pts = next;
  }
  return pts;
}

function crossLng(a: LatLng, b: LatLng, lng: number): LatLng {
  const t = (lng - a[1]) / (b[1] - a[1]);
  return [a[0] + (b[0] - a[0]) * t, lng];
}

function crossLat(a: LatLng, b: LatLng, lat: number): LatLng {
  const t = (lat - a[0]) / (b[0] - a[0]);
  return [lat, a[1] + (b[1] - a[1]) * t];
}

/**
 * Posición de un punto del borde, medida en sentido horario desde la esquina
 * noroeste (norte arriba). Un punto que no está en el borde da NaN.
 */
function perimeterPosition(p: LatLng, r: Rect): number {
  const w = r.east - r.west;
  const h = r.north - r.south;
  const eps = 1e-9;
  if (Math.abs(p[0] - r.north) < eps) return p[1] - r.west;
  if (Math.abs(p[1] - r.east) < eps) return w + (r.north - p[0]);
  if (Math.abs(p[0] - r.south) < eps) return w + h + (r.east - p[1]);
  if (Math.abs(p[1] - r.west) < eps) return 2 * w + h + (p[0] - r.south);
  return Number.NaN;
}

/**
 * El mar dentro del rectángulo, armado con la costa de OSM (tierra a la
 * izquierda, agua a la derecha). Cada tramo de costa entra y sale por el
 * borde; el mar sigue la costa y vuelve por el borde en sentido horario hasta
 * la próxima entrada. Las costas cerradas son islas: van aparte, para pintarlas
 * encima del mar. `dropped` cuenta los tramos que terminan dentro del
 * rectángulo (costa cortada en OSM), que no se pueden cerrar.
 */
export function seaPolygons(coast: LatLng[][], r: Rect): { sea: LatLng[][]; islands: LatLng[][]; dropped: number } {
  const islands: LatLng[][] = [];
  const pieces: Array<{ line: LatLng[]; enter: number; exit: number }> = [];
  let dropped = 0;
  for (const chain of joinWays(coast, true)) {
    if (isClosed(chain)) {
      const island = clipRing(chain, r);
      if (island.length >= 3) islands.push(island);
      continue;
    }
    for (const line of clipPolyline(chain, r)) {
      const enter = perimeterPosition(line[0], r);
      const exit = perimeterPosition(last(line), r);
      if (Number.isNaN(enter) || Number.isNaN(exit)) dropped++;
      else pieces.push({ line, enter, exit });
    }
  }
  const w = r.east - r.west;
  const h = r.north - r.south;
  const total = 2 * (w + h);
  const corners: Array<[number, LatLng]> = [
    [0, [r.north, r.west]],
    [w, [r.north, r.east]],
    [w + h, [r.south, r.east]],
    [2 * w + h, [r.south, r.west]],
  ];
  const ahead = (from: number, to: number) => (((to - from) % total) + total) % total;
  const used = new Set<number>();
  const sea: LatLng[][] = [];
  for (let start = 0; start < pieces.length; start++) {
    if (used.has(start)) continue;
    const ring: LatLng[] = [];
    let current = start;
    for (let guard = 0; guard <= pieces.length; guard++) {
      used.add(current);
      ring.push(...pieces[current].line);
      const exit = pieces[current].exit;
      let next = start;
      let gap = ahead(exit, pieces[start].enter);
      pieces.forEach((piece, j) => {
        if (used.has(j)) return;
        const d = ahead(exit, piece.enter);
        if (d < gap) {
          gap = d;
          next = j;
        }
      });
      const passed = corners.filter(([t]) => ahead(exit, t) > 0 && ahead(exit, t) < gap);
      passed.sort((a, b) => ahead(exit, a[0]) - ahead(exit, b[0]));
      ring.push(...passed.map(([, p]) => p));
      if (next === start) break;
      current = next;
    }
    sea.push(ring);
  }
  return { sea, islands, dropped };
}

/** Área de un anillo en km², con una equirrectangular en su latitud media. */
export function ringAreaKm2(ring: LatLng[]): number {
  if (ring.length < 3) return 0;
  const lat0 = (ring.reduce((s, p) => s + p[0], 0) / ring.length) * (Math.PI / 180);
  const kx = 111.32 * Math.cos(lat0);
  const ky = 111.32;
  let area = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    area += a[1] * kx * (b[0] * ky) - b[1] * kx * (a[0] * ky);
  }
  return Math.abs(area / 2);
}
