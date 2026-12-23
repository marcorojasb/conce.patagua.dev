// Geometría del plano de la red sobre la ciudad (/wiki/plano-red-gran-concepcion,
// versión geográfica): la proyección con lupa en el centro de Concepción y
// los corredores de micros por la calle real.
//
// Lupa: una equirrectangular en km alrededor del centro, con la distancia al
// centro pasada por r0·asinh(r/r0). Cerca del centro la escala es la real; a
// 2·r0 ya va a la mitad en el sentido del radio, y Tomé, Lota y Santa Juana
// caben en el mismo pliego sin achicar el centro. Las direcciones desde el
// centro se mantienen: Talcahuano sigue al noroeste y Hualqui al sureste.
//
// Corredores: cada trazado del GTFS (ya en puntos del afiche) se pasa a una
// grilla de `cell` puntos; cada casilla cuenta los recorridos distintos que
// pasan a menos de `radius` puntos (así un par de calles de un sentido, como
// Freire y Maipú, cuenta como un corredor) y cada paso entre casillas vecinas
// lleva el menor conteo de sus dos casillas. Los pasos con `minRoutes` o más
// se unen en tramos por categoría de ancho y se suavizan: el plano dibuja
// cada calle con micros con el ancho de cuántos recorridos la usan.

export type LatLng = readonly [number, number];
export type Point = [number, number];

export interface MapLens {
  /** Centro de la lupa (plaza de la Independencia). */
  center: LatLng;
  /** Radio en km hasta donde la escala es casi la real. */
  r0Km: number;
  /** Puntos del afiche por km en el centro. */
  ptPerKm: number;
  /** Dónde cae el centro en el afiche, en puntos. */
  origin: Point;
}

const KM_PER_DEG_LAT = 110.57;
const KM_PER_DEG_LNG_EQ = 111.32;

export function lensProjector(lens: MapLens): (p: LatLng) => Point {
  const kx = KM_PER_DEG_LNG_EQ * Math.cos((lens.center[0] * Math.PI) / 180);
  return ([lat, lng]) => {
    const x = (lng - lens.center[1]) * kx;
    const y = (lat - lens.center[0]) * KM_PER_DEG_LAT;
    const r = Math.hypot(x, y);
    const k = r > 1e-9 ? (lens.r0Km * Math.asinh(r / lens.r0Km)) / r : 1;
    return [lens.origin[0] + lens.ptPerKm * x * k, lens.origin[1] - lens.ptPerKm * y * k];
  };
}

/** Proyección sin lupa de un recuadro: esquina de arriba a la izquierda, tamaño, centro y escala. */
export function insetProjector(inset: { at: readonly [number, number]; size: readonly [number, number]; center: LatLng; ptPerKm: number }): (p: LatLng) => Point {
  const kx = KM_PER_DEG_LNG_EQ * Math.cos((inset.center[0] * Math.PI) / 180);
  const [cx, cy] = [inset.at[0] + inset.size[0] / 2, inset.at[1] + inset.size[1] / 2];
  return ([lat, lng]) => [cx + (lng - inset.center[1]) * kx * inset.ptPerKm, cy - (lat - inset.center[0]) * KM_PER_DEG_LAT * inset.ptPerKm];
}

/** Puntos del afiche por km reales a `km` del centro, en el sentido del radio y de lado. */
export function lensScaleAt(lens: MapLens, km: number): { radial: number; across: number } {
  const t = km / lens.r0Km;
  return {
    radial: lens.ptPerKm / Math.sqrt(1 + t * t),
    across: km > 0 ? (lens.ptPerKm * lens.r0Km * Math.asinh(t)) / km : lens.ptPerKm,
  };
}

/**
 * Cuántos puntos del afiche mide `km` reales en un punto del afiche, en el
 * sentido del radio (el que más se achica). Con un piso de `min` puntos.
 */
export function lensLength(lens: MapLens, km: number, min = 0): (p: Point) => number {
  return ([x, y]) => {
    const rPt = Math.hypot(x - lens.origin[0], y - lens.origin[1]);
    const rKm = lens.r0Km * Math.sinh(rPt / (lens.ptPerKm * lens.r0Km));
    return Math.max(min, km * lensScaleAt(lens, rKm).radial);
  };
}

// --- Líneas -------------------------------------------------------------------

const dist = (a: Point, b: Point) => Math.hypot(b[0] - a[0], b[1] - a[1]);

function segmentDistance(p: Point, a: Point, b: Point): number {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const len = dx * dx + dy * dy;
  const t = len ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len)) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}

/** Douglas-Peucker en puntos del afiche. */
export function simplifyPoints(points: readonly Point[], tolerance: number): Point[] {
  if (points.length < 3) return points.slice();
  const keep = new Array<boolean>(points.length).fill(false);
  keep[0] = keep[points.length - 1] = true;
  const stack: Array<[number, number]> = [[0, points.length - 1]];
  while (stack.length) {
    const [first, last] = stack.pop()!;
    let worst = -1;
    let worstD = tolerance;
    for (let i = first + 1; i < last; i++) {
      const d = segmentDistance(points[i], points[first], points[last]);
      if (d > worstD) {
        worstD = d;
        worst = i;
      }
    }
    if (worst > 0) {
      keep[worst] = true;
      stack.push([first, worst], [worst, last]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

/** Chaikin: esquinas redondeadas; las puntas no se mueven. */
export function smoothPoints(points: readonly Point[], iterations = 2, closed = false): Point[] {
  let pts = points.slice();
  for (let it = 0; it < iterations && pts.length > 2; it++) {
    const out: Point[] = closed ? [] : [pts[0]];
    const n = pts.length;
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const a = pts[i];
      const b = pts[(i + 1) % n];
      out.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
    }
    if (!closed) {
      out.splice(1, 1);
      out.splice(out.length - 1, 1);
      out.push(pts[n - 1]);
    }
    pts = out;
  }
  return pts;
}

/** Puntos cada `step` como mucho (para muestrear un trazado). */
export function densify(points: readonly Point[], step: number): Point[] {
  const out: Point[] = points.length ? [points[0]] : [];
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]];
    const n = Math.max(1, Math.ceil(dist(a, b) / step));
    for (let k = 1; k <= n; k++) out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  }
  return out;
}

/** Línea paralela a `offset` puntos a la izquierda del sentido de avance, con esquinas a inglete (tope 3×). */
export function offsetLine(points: readonly Point[], offset: number): Point[] {
  if (offset === 0 || points.length < 2) return points.slice();
  const normals = points.slice(1).map((q, i) => {
    const p = points[i];
    const len = dist(p, q) || 1;
    return [-(q[1] - p[1]) / len, (q[0] - p[0]) / len] as Point;
  });
  return points.map((p, i) => {
    const a = normals[Math.max(0, i - 1)];
    const b = normals[Math.min(normals.length - 1, i)];
    let [nx, ny] = [a[0] + b[0], a[1] + b[1]];
    const len = Math.hypot(nx, ny) || 1;
    [nx, ny] = [nx / len, ny / len];
    const cos = nx * b[0] + ny * b[1];
    const k = Math.min(3, 1 / Math.max(cos, 1 / 3));
    return [p[0] + nx * offset * k, p[1] + ny * offset * k];
  });
}

/**
 * Junta los trazados que van por la misma calle (o por un par de calles de un
 * sentido): cada punto se corre hacia el promedio de los trazados que pasan a
 * menos de `radius` en la misma dirección, y cada trazado pesa uno aunque
 * tenga muchos puntos ahí. Las calles que se cruzan no se tiran entre sí. Con
 * unas pocas vueltas, un corredor queda como una sola línea y un desvío se
 * separa en una curva suave, en vez de un tramo doble que tiembla.
 */
export function bundleLines(
  lines: readonly (readonly Point[])[],
  o: { radius: number | ((p: Point) => number); step: number; iterations?: number; strength?: number; smooth?: number },
): Point[][] {
  const radiusAt = typeof o.radius === 'number' ? () => o.radius as number : o.radius;
  let cur = lines.map((l) => densify(l, o.step));
  const strength = o.strength ?? 0.6;
  const radii = cur.map((l) => l.map(radiusAt));
  const G = radii.reduce((m, l) => l.reduce((a, r) => Math.max(a, r), m), 4);
  // Por cada trazado vecino basta su punto más cercano: se busca entre uno de cada dos.
  const bestD = new Float64Array(cur.length);
  const bestX = new Float64Array(cur.length);
  const bestY = new Float64Array(cur.length);
  const stamp = new Int32Array(cur.length).fill(-1);
  const touched: number[] = [];
  for (let it = 0; it < (o.iterations ?? 3); it++) {
    const dirs = cur.map((l) =>
      l.map((_, i) => {
        const [a, b] = [l[Math.max(0, i - 2)], l[Math.min(l.length - 1, i + 2)]];
        const len = dist(a, b) || 1;
        return [(b[0] - a[0]) / len, (b[1] - a[1]) / len] as Point;
      }),
    );
    const grid = new Map<number, number[]>();
    const cellKey = (gx: number, gy: number) => gx * 100003 + gy;
    cur.forEach((l, li) => {
      for (let i = 0; i < l.length; i += 2) {
        const k = cellKey(Math.floor(l[i][0] / G), Math.floor(l[i][1] / G));
        let cell = grid.get(k);
        if (!cell) grid.set(k, (cell = []));
        cell.push(li, i);
      }
    });
    let id = 0;
    cur = cur.map((l, li) => {
      const moved = l.map((p, i) => {
        id++;
        if (i === 0 || i === l.length - 1) return p;
        const r = radii[li][i];
        const r2 = r * r;
        const [dx0, dy0] = dirs[li][i];
        const gx = Math.floor(p[0] / G);
        const gy = Math.floor(p[1] / G);
        touched.length = 0;
        for (let ox = -1; ox <= 1; ox++) {
          for (let oy = -1; oy <= 1; oy++) {
            const cell = grid.get(cellKey(gx + ox, gy + oy));
            if (!cell) continue;
            for (let c = 0; c < cell.length; c += 2) {
              const mj = cell[c];
              if (mj === li) continue;
              const q = cur[mj][cell[c + 1]];
              const ex = q[0] - p[0];
              const ey = q[1] - p[1];
              const e2 = ex * ex + ey * ey;
              if (e2 > r2) continue;
              if (stamp[mj] === id && e2 >= bestD[mj]) continue;
              const dq = dirs[mj][cell[c + 1]];
              if (Math.abs(dx0 * dq[0] + dy0 * dq[1]) < 0.85) continue;
              if (stamp[mj] !== id) {
                stamp[mj] = id;
                touched.push(mj);
              }
              bestD[mj] = e2;
              bestX[mj] = q[0];
              bestY[mj] = q[1];
            }
          }
        }
        if (touched.length === 0) return p;
        let [sx, sy] = p;
        for (const mj of touched) {
          sx += bestX[mj];
          sy += bestY[mj];
        }
        const n = touched.length + 1;
        return [p[0] + (sx / n - p[0]) * strength, p[1] + (sy / n - p[1]) * strength] as Point;
      });
      // Un paso de suavizado a lo largo del trazado, para que el tirón no deje dientes.
      return moved.map((p, i) =>
        i === 0 || i === moved.length - 1 ? p : ([(moved[i - 1][0] + 2 * p[0] + moved[i + 1][0]) / 4, (moved[i - 1][1] + 2 * p[1] + moved[i + 1][1]) / 4] as Point),
      );
    });
  }
  // Al final, el mismo suavizado para todos: los trazados ya juntos siguen juntos.
  return cur.map((l) => smoothAlong(l, o.smooth ?? 0));
}

/** Suavizado 1-2-1 a lo largo de una línea, `iterations` veces; las puntas no se mueven. */
export function smoothAlong(points: readonly Point[], iterations: number): Point[] {
  let cur = points.slice();
  for (let it = 0; it < iterations; it++) {
    cur = cur.map((p, i) => (i === 0 || i === cur.length - 1 ? p : ([(cur[i - 1][0] + 2 * p[0] + cur[i + 1][0]) / 4, (cur[i - 1][1] + 2 * p[1] + cur[i + 1][1]) / 4] as Point)));
  }
  return cur;
}

// --- Corredores ---------------------------------------------------------------

export interface FlowInput {
  code: string;
  /** Un trazado (un sentido) en puntos del afiche. */
  points: readonly Point[];
}

export interface FlowOptions {
  cell: number;
  /** Radio (puntos) en que dos trazados cuentan como la misma calle; puede variar con el lugar. */
  radius: number | ((p: Point) => number);
  minRoutes: number;
  /** Ancho por cantidad de recorridos: de más a menos, como PIPE_TIERS. */
  tiers: ReadonlyArray<{ min: number }>;
  /** Cómo queda cada tramo dibujado (por omisión, simplificado a medio punto). */
  finish?: (points: Point[]) => Point[];
}

export interface FlowStroke {
  /** Índice en `tiers`. */
  tier: number;
  points: Point[];
}

const keyOf = (ix: number, iy: number) => `${ix},${iy}`;
const parseKey = (k: string): [number, number] => k.split(',').map(Number) as [number, number];

/** Casillas por las que pasa un trazado, en orden y sin saltos (vecinas de a ocho). */
function cellWalk(points: readonly Point[], cell: number): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (const [x, y] of densify(points, cell / 3)) {
    const c: [number, number] = [Math.round(x / cell), Math.round(y / cell)];
    const prev = out[out.length - 1];
    if (prev && prev[0] === c[0] && prev[1] === c[1]) continue;
    if (prev) {
      // Un salto de más de una casilla (no debería, con el muestreo a un tercio): se rellena en línea recta.
      const steps = Math.max(Math.abs(c[0] - prev[0]), Math.abs(c[1] - prev[1]));
      for (let k = 1; k < steps; k++) out.push([Math.round(prev[0] + ((c[0] - prev[0]) * k) / steps), Math.round(prev[1] + ((c[1] - prev[1]) * k) / steps)]);
    }
    out.push(c);
  }
  return out;
}

export function corridorFlow(inputs: readonly FlowInput[], o: FlowOptions): FlowStroke[] {
  const step = o.cell / 3;
  const cellOf = ([x, y]: Point) => keyOf(Math.round(x / o.cell), Math.round(y / o.cell));
  const cellCodes = new Map<string, Set<string>>();
  for (const input of inputs) {
    for (const [ix, iy] of cellWalk(input.points, o.cell)) {
      const k = keyOf(ix, iy);
      let codes = cellCodes.get(k);
      if (!codes) cellCodes.set(k, (codes = new Set()));
      codes.add(input.code);
    }
  }
  // Recorridos distintos a menos de `radius` de cada casilla.
  const radiusAt = typeof o.radius === 'number' ? () => o.radius as number : o.radius;
  const count = new Map<string, number>();
  for (const k of cellCodes.keys()) {
    const [ix, iy] = parseKey(k);
    const radius = radiusAt([ix * o.cell, iy * o.cell]);
    const r = Math.ceil(radius / o.cell);
    const near = new Set<string>();
    for (let dx = -r; dx <= r; dx++) {
      for (let dy = -r; dy <= r; dy++) {
        if (Math.hypot(dx, dy) * o.cell > radius) continue;
        const codes = cellCodes.get(keyOf(ix + dx, iy + dy));
        if (codes) for (const c of codes) near.add(c);
      }
    }
    count.set(k, near.size);
  }
  const tierOf = (n: number) => (n < o.minRoutes ? -1 : o.tiers.findIndex((t) => n >= t.min));
  // Cada trazado se dibuja con su propia línea (la calle real), cortado donde
  // cambia el ancho. El conteo de cada punto es el menor en un tramo de
  // ±(radius + cell) a lo largo del trazado: así una calle que cruza un
  // corredor ancho no se ensancha en el cruce. Lo que otro trazado ya dibujó
  // con el mismo ancho (misma casilla, mismo paso) no se repite.
  const drawn = new Set<string>();
  const strokes: FlowStroke[] = [];
  for (const input of inputs) {
    const pts = densify(input.points, step);
    const cells = pts.map(cellOf);
    const raw = cells.map((k) => count.get(k) ?? 0);
    const tiers = raw.map((_, i) => {
      const window = Math.ceil((radiusAt(pts[i]) + o.cell) / step);
      let n = Infinity;
      for (let j = Math.max(0, i - window); j <= Math.min(raw.length - 1, i + window); j++) n = Math.min(n, raw[j]);
      return tierOf(n);
    });
    let run: Point[] = [];
    let runTier = -1;
    const flush = () => {
      if (run.length >= 2 && runTier >= 0) strokes.push({ tier: runTier, points: o.finish ? o.finish(run) : simplifyPoints(run, 0.5) });
      run = [];
    };
    for (let i = 0; i < pts.length; i++) {
      const t = tiers[i];
      const edge = i > 0 ? `${t}:${cells[i - 1] < cells[i] ? cells[i - 1] + '|' + cells[i] : cells[i] + '|' + cells[i - 1]}` : '';
      const fresh = i > 0 && t >= 0 && t === tiers[i - 1] && (cells[i - 1] === cells[i] ? !drawn.has(`${t}:${cells[i]}`) || run.length > 0 : !drawn.has(edge));
      if (fresh) {
        if (run.length === 0) run.push(pts[i - 1]);
        run.push(pts[i]);
        drawn.add(cells[i - 1] === cells[i] ? `${t}:${cells[i]}` : edge);
        runTier = t;
      } else flush();
    }
    flush();
  }
  return strokes;
}

// --- Diagrama: red de tramos rectos -----------------------------------------

function polylineDistance(p: Point, line: readonly Point[]): number {
  let best = Infinity;
  for (let i = 1; i < line.length; i++) best = Math.min(best, segmentDistance(p, line[i - 1], line[i]));
  return best;
}

/**
 * Una línea en tramos rectos, de preferencia a 0°, 45° o 90°: de punta a punta
 * prueba un tramo en diagonal y uno derecho (en los dos órdenes); si se aleja
 * más de `tolerance` de la línea, prueba una recta; si tampoco, la corta donde
 * más se aleja y sigue con cada mitad. Las puntas no se mueven.
 */
export function octilinear(points: readonly Point[], tolerance: number): Point[] {
  const a = points[0];
  const b = points[points.length - 1];
  if (points.length < 2 || dist(a, b) < 1e-6) return points.slice(0, 1).concat(points.length > 1 ? [b] : []);
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const d = Math.min(Math.abs(dx), Math.abs(dy));
  const diag: Point = [Math.sign(dx) * d, Math.sign(dy) * d];
  const legs: Point[][] = [
    [a, [a[0] + diag[0], a[1] + diag[1]], b],
    [a, [b[0] - diag[0], b[1] - diag[1]], b],
  ];
  const deviation = (path: readonly Point[]) =>
    Math.max(
      points.reduce((m, p) => Math.max(m, polylineDistance(p, path)), 0),
      path.slice(1, -1).reduce((m, q) => Math.max(m, polylineDistance(q, points)), 0),
    );
  let best: { path: Point[]; dev: number } | null = null;
  for (const path of legs) {
    const dev = deviation(path);
    if (!best || dev < best.dev) best = { path, dev };
  }
  const clean = (path: Point[]) => path.filter((p, i) => i === 0 || dist(p, path[i - 1]) > 0.5);
  // Un tramo casi a 45° o casi derecho queda recto: con un codo corto se vería un escalón.
  const shortLeg = Math.min(dist(best!.path[0], best!.path[1]), dist(best!.path[1], best!.path[2]));
  const chord = deviation([a, b]);
  if (shortLeg < Math.max(6, dist(a, b) * 0.2) && chord <= tolerance) return [a, b];
  if (best!.dev <= tolerance) return clean(best!.path);
  if (chord <= tolerance) return [a, b];
  if (points.length < 3) return [a, b];
  let k = 1;
  let worst = -1;
  for (let i = 1; i < points.length - 1; i++) {
    const e = segmentDistance(points[i], a, b);
    if (e > worst) {
      worst = e;
      k = i;
    }
  }
  const left = octilinear(points.slice(0, k + 1), tolerance);
  const right = octilinear(points.slice(k), tolerance);
  return [...left, ...right.slice(1)];
}

/** Esquinas redondeadas con radio `r` (como mucho la mitad de cada tramo); las puntas no se mueven. */
export function filletCorners(input: readonly Point[], r: number): Point[] {
  if (input.length < 3 || r <= 0) return input.slice();
  // Un tramo cortito entre dos largos (el codo de un giro cerrado) se cambia por la
  // esquina donde se cruzan los dos largos: así la curva toma el radio entero.
  const points = input.slice();
  for (let i = 1; i + 2 < points.length; i++) {
    const [a, b, c, d] = [points[i - 1], points[i], points[i + 1], points[i + 2]];
    if (dist(b, c) >= r * 0.8 || dist(a, b) < r || dist(c, d) < r) continue;
    const [ux, uy, vx, vy] = [b[0] - a[0], b[1] - a[1], d[0] - c[0], d[1] - c[1]];
    const den = ux * vy - uy * vx;
    if (Math.abs(den) < 1e-6) continue;
    const t = ((c[0] - a[0]) * vy - (c[1] - a[1]) * vx) / den;
    const x: Point = [a[0] + ux * t, a[1] + uy * t];
    if (dist(x, [(b[0] + c[0]) / 2, (b[1] + c[1]) / 2]) > r * 2) continue;
    points.splice(i, 2, x);
  }
  const out: Point[] = [points[0]];
  for (let i = 1; i < points.length - 1; i++) {
    const [u, v, w] = [points[i - 1], points[i], points[i + 1]];
    const [l1, l2] = [dist(u, v), dist(v, w)];
    const k = Math.min(r, l1 / 2, l2 / 2);
    if (k < 0.5) {
      out.push(v);
      continue;
    }
    const p1: Point = [v[0] + ((u[0] - v[0]) / l1) * k, v[1] + ((u[1] - v[1]) / l1) * k];
    const p2: Point = [v[0] + ((w[0] - v[0]) / l2) * k, v[1] + ((w[1] - v[1]) / l2) * k];
    for (let s = 0; s <= 4; s++) {
      const t = s / 4;
      out.push([(1 - t) * (1 - t) * p1[0] + 2 * (1 - t) * t * v[0] + t * t * p2[0], (1 - t) * (1 - t) * p1[1] + 2 * (1 - t) * t * v[1] + t * t * p2[1]]);
    }
  }
  out.push(points[points.length - 1]);
  return out;
}

export interface GraphOptions {
  /** Grilla del grafo, en puntos. */
  cell: number;
  minRoutes: number;
  tiers: ReadonlyArray<{ min: number }>;
  /** Cuánto se puede alejar un tramo recto de la calle, en puntos. */
  tolerance: number;
  /** Radio de las esquinas, en puntos. */
  fillet: number;
  /** Tramo más corto con un ancho propio, en puntos: uno más corto toma el ancho del vecino. */
  minRun: number;
  /** Saca las idas y vueltas por la misma calle (un cabo sin salida que no es punta de ningún trazado) de hasta este largo, en puntos. */
  dropDetours?: number;
}

/**
 * Corredores como red: los trazados (ya juntados por corredor) pasan a una
 * grilla y forman un grafo; cada tramo entre dos cruces o bifurcaciones lleva
 * los recorridos que lo usan, y por lo tanto un solo ancho de punta a punta. Se
 * limpian las burbujas (dos caminos casi iguales entre los mismos cruces), los
 * muñones y los rulos chicos, y cada tramo se dibuja recto (octilinear) con
 * esquinas redondeadas.
 */
export function corridorGraph(inputs: readonly FlowInput[], o: GraphOptions): FlowStroke[] {
  const posSum = new Map<string, [number, number, number]>();
  // Quiénes pasan por cada paso de la grilla, según hacia dónde: del menor de sus
  // dos extremos al mayor (`up`) o al revés (`down`).
  type Use = { up: Set<string>; down: Set<string> };
  const edges = new Map<string, Use>();
  const adj = new Map<string, Set<string>>();
  const ends = new Set<string>();
  const edgeKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
  const useOf = (k: string) => {
    let use = edges.get(k);
    if (!use) edges.set(k, (use = { up: new Set(), down: new Set() }));
    return use;
  };
  const link = (a: string, b: string, code: string) => {
    useOf(edgeKey(a, b))[a < b ? 'up' : 'down'].add(code);
    for (const [x, y] of [[a, b], [b, a]]) {
      let s = adj.get(x);
      if (!s) adj.set(x, (s = new Set()));
      s.add(y);
    }
  };
  for (const input of inputs) {
    for (const [x, y] of densify(input.points, o.cell / 3)) {
      const k = keyOf(Math.round(x / o.cell), Math.round(y / o.cell));
      const acc = posSum.get(k) ?? [0, 0, 0];
      posSum.set(k, [acc[0] + x, acc[1] + y, acc[2] + 1]);
    }
    const walk: string[] = [];
    for (const [ix, iy] of cellWalk(input.points, o.cell)) {
      const k = keyOf(ix, iy);
      if (walk.length >= 2 && walk[walk.length - 2] === k) walk.pop();
      else if (walk[walk.length - 1] !== k) walk.push(k);
    }
    for (let i = 1; i < walk.length; i++) link(walk[i - 1], walk[i], input.code);
    if (walk.length) ends.add(walk[0]).add(walk[walk.length - 1]);
  }
  const pos = (k: string): Point => {
    const acc = posSum.get(k);
    if (acc) return [acc[0] / acc[2], acc[1] / acc[2]];
    const [ix, iy] = parseKey(k);
    return [ix * o.cell, iy * o.cell];
  };
  const removeEdge = (a: string, b: string) => {
    edges.delete(edgeKey(a, b));
    adj.get(a)?.delete(b);
    adj.get(b)?.delete(a);
  };
  const degree = (k: string) => adj.get(k)?.size ?? 0;
  const chainsOf = (): string[][] => {
    const seen = new Set<string>();
    const out: string[][] = [];
    const walkFrom = (start: string, next: string) => {
      const chain = [start, next];
      seen.add(edgeKey(start, next));
      let [prev, cur] = [start, next];
      while (degree(cur) === 2 && cur !== start) {
        const nxt = [...adj.get(cur)!].find((n) => n !== prev)!;
        if (seen.has(edgeKey(cur, nxt))) break;
        seen.add(edgeKey(cur, nxt));
        chain.push(nxt);
        [prev, cur] = [cur, nxt];
      }
      out.push(chain);
    };
    for (const [k, ns] of adj) if (ns.size !== 2) for (const n of ns) if (!seen.has(edgeKey(k, n))) walkFrom(k, n);
    for (const [k, ns] of adj) for (const n of ns) if (!seen.has(edgeKey(k, n))) walkFrom(k, n);
    return out;
  };
  const chainLength = (c: string[]) => c.reduce((s, k, i) => (i ? s + dist(pos(c[i - 1]), pos(k)) : 0), 0);
  // Limpieza, hasta que no cambie nada.
  for (let round = 0; round < 8; round++) {
    let changed = false;
    const chains = chainsOf();
    const byEnds = new Map<string, string[][]>();
    for (const c of chains) {
      const [a, b] = [c[0], c[c.length - 1]];
      const len = chainLength(c);
      if (a === b && len < o.cell * 8) {
        for (let i = 1; i < c.length; i++) removeEdge(c[i - 1], c[i]);
        changed = true;
        continue;
      }
      const detour = o.dropDetours && ((degree(a) === 1 && !ends.has(a)) || (degree(b) === 1 && !ends.has(b))) && len < o.dropDetours;
      if ((degree(a) === 1 || degree(b) === 1) && degree(a) + degree(b) > 2 && (len < o.cell * 2.5 || detour)) {
        for (let i = 1; i < c.length; i++) removeEdge(c[i - 1], c[i]);
        changed = true;
        continue;
      }
      const k = edgeKey(a, b);
      byEnds.set(k, [...(byEnds.get(k) ?? []), c]);
    }
    for (const group of byEnds.values()) {
      if (group.length < 2) continue;
      group.sort((x, y) => chainLength(x) - chainLength(y));
      const keep = group[0];
      // Quiénes van por un camino desde `from` hacia su otra punta, y al revés.
      const codesOf = (c: string[], from: string) => {
        const path = c[0] === from ? c : [...c].reverse();
        const along = new Set<string>();
        const back = new Set<string>();
        path.slice(1).forEach((k, i) => {
          const use = edges.get(edgeKey(path[i], k));
          if (!use) return;
          const [same, other] = path[i] < k ? [use.up, use.down] : [use.down, use.up];
          for (const code of same) along.add(code);
          for (const code of other) back.add(code);
        });
        return { along, back };
      };
      const merged = codesOf(keep, keep[0]);
      for (const c of group.slice(1)) {
        if (chainLength(c) > chainLength(keep) * 1.6 + o.cell * 4) continue;
        const more = codesOf(c, keep[0]);
        for (const code of more.along) merged.along.add(code);
        for (const code of more.back) merged.back.add(code);
        for (let i = 1; i < c.length; i++) removeEdge(c[i - 1], c[i]);
        changed = true;
      }
      for (let i = 1; i < keep.length; i++) {
        const use = edges.get(edgeKey(keep[i - 1], keep[i]));
        if (!use) continue;
        const [same, other] = keep[i - 1] < keep[i] ? [use.up, use.down] : [use.down, use.up];
        for (const code of merged.along) same.add(code);
        for (const code of merged.back) other.add(code);
      }
    }
    if (!changed) break;
  }
  // Cuántos van por un paso: los del sentido que más tiene.
  const countOf = (use: Use | undefined) => (use ? Math.max(use.up.size, use.down.size) : 0);
  const tierOf = (n: number) => (n < o.minRoutes ? -1 : o.tiers.findIndex((t) => n >= t.min));
  const strokes: FlowStroke[] = [];
  for (const chain of chainsOf()) {
    const pts = smoothAlong(chain.map(pos), 2);
    // Ancho por paso; un pedazo más corto que minRun toma el del vecino más largo.
    const tiers = chain.slice(1).map((k, i) => tierOf(countOf(edges.get(edgeKey(chain[i], k)))));
    const runs: Array<{ tier: number; from: number; to: number }> = [];
    tiers.forEach((t, i) => (runs.length && runs[runs.length - 1].tier === t ? (runs[runs.length - 1].to = i + 1) : runs.push({ tier: t, from: i, to: i + 1 })));
    const runLength = (r: { from: number; to: number }) => chainLength(chain.slice(r.from, r.to + 1));
    for (let changed = true; changed && runs.length > 1; ) {
      changed = false;
      for (let i = 0; i < runs.length; i++) {
        if (runLength(runs[i]) >= o.minRun) continue;
        const [prev, next] = [runs[i - 1], runs[i + 1]];
        const into = !prev ? next : !next ? prev : runLength(prev) >= runLength(next) ? prev : next;
        into.from = Math.min(into.from, runs[i].from);
        into.to = Math.max(into.to, runs[i].to);
        runs.splice(i, 1);
        changed = true;
        break;
      }
      for (let i = 1; i < runs.length; i++) {
        if (runs[i].tier === runs[i - 1].tier) {
          runs[i - 1].to = runs[i].to;
          runs.splice(i, 1);
          i--;
        }
      }
    }
    for (const r of runs) {
      if (r.tier < 0) continue;
      const piece = pts.slice(r.from, r.to + 1);
      if (piece.length < 2) continue;
      strokes.push({ tier: r.tier, points: filletCorners(octilinear(piece, o.tolerance), o.fillet) });
    }
  }
  return strokes;
}
