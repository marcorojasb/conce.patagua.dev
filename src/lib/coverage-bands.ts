// «Distancia al paradero» como zonas de borde curvo, una por paso de la
// escala, en vez de un cuadro por celda.
//
// La grilla trae una distancia por celda (cada ~170 × 130 m, medida en su
// centro). Pintar cada celda de un color fijo dibuja bordes rectos donde el
// dato no los tiene. Aquí la distancia se interpola entre los centros de celda
// con una superficie suave que pasa exacta por cada dato (Hermite bicúbica
// con pendientes acotadas: no inventa máximos ni mínimos entre dos celdas) y
// de ella salen las curvas de nivel de cada corte de la escala.
//
// Las celdas que la grilla no trae (sin calles a 100 m) no se inventan: fuera
// del contorno de la zona medida no hay nada, y junto al contorno la
// distancia sale solo de las celdas con dato de ese lado (una celda lejana al
// otro lado de un hueco no tiñe el borde de este). El contorno va a media
// celda de los datos, en tramos rectos (a lo largo de una fila de celdas o en
// diagonal entre dos que se tocan por la esquina) con las esquinas
// redondeadas: una celda suelta queda como una mancha de su tamaño.
//
// Sale una zona por paso, anidadas: la del paso k es todo lo medido a más de
// `cuts[k − 1]` metros (la 0, toda la zona medida), así que se pintan en
// orden, cada una sobre la anterior, y entre dos pasos nunca queda una
// rendija. Donde una zona llega al contorno lo sigue por los mismos puntos
// que la zona 0: el contorno se traza una sola vez y las demás lo copian.
//
// El cálculo recorre una malla cuatro veces más fina que la grilla. Es un
// generador para poder hacerlo por tandas sin dejar la página pegada.

import type { CoverageCell } from '@/types/transport';

/** [longitud, latitud], como en GeoJSON. */
export type BandPosition = [number, number];

export interface CoverageBand {
  /** Paso de la escala: lo medido a más de `cuts[level − 1]` metros (el 0, toda la zona medida). */
  level: number;
  /** Polígonos como en GeoJSON: cada uno con su borde primero y después sus huecos. */
  polygons: BandPosition[][][];
}

/** Puntos de malla por celda, a lo ancho y a lo alto. */
const SUB = 4;
/**
 * La zona medida llega hasta donde «hay dato» vale esto. Con 0,5 justo, dos
 * celdas que se tocan solo en una esquina quedarían unidas por un punto; con
 * un poco menos quedan unidas por un paso angosto y el borde recto de una
 * fila de celdas se corre apenas unos metros.
 */
const MASK_AT = 0.45;
/** Celdas vacías alrededor de la grilla: el contorno nunca toca el borde de la malla. */
const PAD = 2;
/** Cuánto puede apartarse el borde simplificado del calculado, en pasos de malla (unos 50 cm: una mancha del tamaño de una celda sale redonda). */
const TOLERANCE = 0.015;
/** Cuánto de cada lado toma el redondeo de una esquina del contorno, en pasos de malla (unos 50 m), sin pasar de la mitad del lado. */
const ROUND = 1.5;
/** Una esquina del contorno que gira menos que esto (8°) queda como está. */
const MIN_TURN_COS = Math.cos((8 * Math.PI) / 180);
/** Cada cuánto giro lleva un punto el arco de una esquina redondeada (22,5°). */
const ARC_STEP = Math.PI / 8;
/** Un anillo más chico que esto (en pasos de malla al cuadrado, unos 30 m²) no se dibuja. */
const MIN_AREA = 0.02;

/** Pendiente en un dato entre las de sus dos lados: cero si cambian de signo (un máximo o un mínimo), nunca mayor que el doble de la menor. */
function limited(before: number, after: number): number {
  return before * after > 0 ? (2 * before * after) / (before + after) : 0;
}

/** Un polígono convexo chico (un triángulo de la malla recortado), con de dónde viene cada lado. */
interface Piece {
  n: number;
  x: Float64Array;
  y: Float64Array;
  /** Distancia y «hay dato» en cada vértice. */
  f: Float64Array;
  m: Float64Array;
  id: Float64Array;
  /** El lado que sale de cada vértice: los dos puntos de malla de la arista que pisa (el menor primero), o −1 − línea si va por una curva de nivel. */
  p: Int32Array;
  q: Int32Array;
}

function piece(): Piece {
  const size = 8;
  return {
    n: 0,
    x: new Float64Array(size),
    y: new Float64Array(size),
    f: new Float64Array(size),
    m: new Float64Array(size),
    id: new Float64Array(size),
    p: new Int32Array(size),
    q: new Int32Array(size),
  };
}

function copyPiece(from: Piece, to: Piece): void {
  to.n = from.n;
  for (let i = 0; i < from.n; i++) {
    to.x[i] = from.x[i];
    to.y[i] = from.y[i];
    to.f[i] = from.f[i];
    to.m[i] = from.m[i];
    to.id[i] = from.id[i];
    to.p[i] = from.p[i];
    to.q[i] = from.q[i];
  }
}

/** Un anillo como x0, y0, x1, y1… en pasos de malla. */
type Ring = number[];

function ringArea(ring: Ring): number {
  let sum = 0;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    sum += ring[j] * ring[i + 1] - ring[i] * ring[j + 1];
  }
  return sum / 2;
}

/** Un borde tal como sale de la malla: sus puntos, el número de cada uno y por qué línea va el tramo que sale de él (0, el contorno de la zona medida). */
interface RawRing {
  points: Ring;
  ids: number[];
  lines: number[];
}

/** Marca los puntos entre `first` y `last` que hacen falta para que el borde no se aparte más de TOLERANCE (Douglas-Peucker). */
function simplify(xs: Float64Array, ys: Float64Array, first: number, last: number, keep: Uint8Array): void {
  const stack = [first, last];
  while (stack.length > 0) {
    const to = stack.pop()!;
    const from = stack.pop()!;
    const ax = xs[from];
    const ay = ys[from];
    const dx = xs[to] - ax;
    const dy = ys[to] - ay;
    const length = Math.hypot(dx, dy);
    let worst = 0;
    let at = -1;
    for (let i = from + 1; i < to; i++) {
      const px = xs[i] - ax;
      const py = ys[i] - ay;
      const d = length > 0 ? Math.abs(dx * py - dy * px) / length : Math.hypot(px, py);
      if (d > worst) {
        worst = d;
        at = i;
      }
    }
    if (worst > TOLERANCE) {
      keep[at] = 1;
      stack.push(from, at, at, to);
    }
  }
}

/** El punto más lejano al primero: con él de segunda ancla se simplifica un anillo cerrado. */
function farthest(xs: Float64Array, ys: Float64Array, count: number): number {
  let far = 1;
  let most = -1;
  for (let i = 1; i < count; i++) {
    const d = (xs[i] - xs[0]) * (xs[i] - xs[0]) + (ys[i] - ys[0]) * (ys[i] - ys[0]);
    if (d > most) {
      most = d;
      far = i;
    }
  }
  return far;
}

/**
 * Un tramo de curva de nivel, de `from` a `to` dando la vuelta al anillo si
 * hace falta (`from === to`: el anillo entero): cada esquina cortada a un
 * cuarto de sus dos lados (la curva sale de la malla en tramos rectos) y,
 * después, sin los puntos que no cambian su forma. Las dos puntas de un tramo
 * abierto quedan donde están y la última no se entrega: es la primera de lo
 * que sigue.
 */
function smoothCurve(points: Ring, from: number, to: number, out: Ring): void {
  const total = points.length / 2;
  const closed = from === to;
  const edges = closed ? total : (to - from + total) % total;
  const count = edges * 2 + (closed ? 0 : 1);
  const xs = new Float64Array(count + 1);
  const ys = new Float64Array(count + 1);
  let n = 0;
  for (let e = 0; e < edges; e++) {
    const i = (from + e) % total;
    const j = (i + 1) % total;
    const ax = points[i * 2];
    const ay = points[i * 2 + 1];
    const bx = points[j * 2];
    const by = points[j * 2 + 1];
    if (!closed && e === 0) {
      xs[n] = ax;
      ys[n++] = ay;
    } else {
      xs[n] = 0.75 * ax + 0.25 * bx;
      ys[n++] = 0.75 * ay + 0.25 * by;
    }
    if (!closed && e === edges - 1) {
      xs[n] = bx;
      ys[n++] = by;
    } else {
      xs[n] = 0.25 * ax + 0.75 * bx;
      ys[n++] = 0.25 * ay + 0.75 * by;
    }
  }
  const keep = new Uint8Array(n + 1);
  keep[0] = 1;
  if (closed) {
    // Cerrado: el último punto repite al primero y la segunda ancla es el más lejano a él.
    xs[n] = xs[0];
    ys[n] = ys[0];
    const far = farthest(xs, ys, n);
    keep[far] = 1;
    simplify(xs, ys, 0, far, keep);
    simplify(xs, ys, far, n, keep);
  } else simplify(xs, ys, 0, n - 1, keep);
  const last = closed ? n : n - 1;
  for (let i = 0; i < last; i++) {
    if (keep[i]) out.push(xs[i], ys[i]);
  }
}

/**
 * Un anillo del contorno de la zona medida: sale de la malla en tramos rectos
 * y aquí pierde los puntos que sobran y redondea sus esquinas. Los puntos
 * donde llega un corte de la escala se corren con la esquina que los toca, y
 * `placeOf` guarda en qué lugar del anillo quedó cada uno: de ahí copian su
 * borde las demás zonas.
 */
function outlineRing(raw: RawRing, placeOf: Map<number, number>): Ring {
  const total = raw.ids.length;
  let start = 0;
  while (raw.ids[start] < 0) start++;
  // Solo los puntos del contorno; de cada punto de encuentro, después de cuál va.
  const xs = new Float64Array(total + 1);
  const ys = new Float64Array(total + 1);
  const joints: number[] = [];
  const jointAfter: number[] = [];
  let count = 0;
  for (let i = 0; i < total; i++) {
    const j = (start + i) % total;
    if (raw.ids[j] < 0) {
      joints.push(j);
      jointAfter.push(count - 1);
    } else {
      xs[count] = raw.points[j * 2];
      ys[count++] = raw.points[j * 2 + 1];
    }
  }
  xs[count] = xs[0];
  ys[count] = ys[0];
  const keep = new Uint8Array(count + 1);
  const far = farthest(xs, ys, count);
  keep[0] = 1;
  keep[far] = 1;
  simplify(xs, ys, 0, far, keep);
  simplify(xs, ys, far, count, keep);
  // Las esquinas que quedan y, de cada punto, en qué lado cae (el que sale de esa esquina).
  const cornerX: number[] = [];
  const cornerY: number[] = [];
  const sideOf = new Int32Array(count);
  for (let i = 0; i < count; i++) {
    if (keep[i]) {
      cornerX.push(xs[i]);
      cornerY.push(ys[i]);
    }
    sideOf[i] = cornerX.length - 1;
  }
  const corners = cornerX.length;
  const sideLength = new Float64Array(corners);
  for (let c = 0; c < corners; c++) {
    const next = (c + 1) % corners;
    sideLength[c] = Math.hypot(cornerX[next] - cornerX[c], cornerY[next] - cornerY[c]);
  }
  // Cada esquina redondeada es un arco que toma `reach` de sus dos lados: a lo
  // más la mitad de cada uno, la otra mitad es de la esquina vecina.
  const reach = new Float64Array(corners);
  const fromX = new Float64Array(corners);
  const fromY = new Float64Array(corners);
  const toX = new Float64Array(corners);
  const toY = new Float64Array(corners);
  const keys: number[] = [];
  const px: number[] = [];
  const py: number[] = [];
  const ids: number[] = [];
  const arc = (c: number, t: number, id: number): void => {
    const u = 1 - t;
    keys.push(c * 4 + t);
    px.push(u * u * fromX[c] + 2 * u * t * cornerX[c] + t * t * toX[c]);
    py.push(u * u * fromY[c] + 2 * u * t * cornerY[c] + t * t * toY[c]);
    ids.push(id);
  };
  for (let c = 0; c < corners; c++) {
    const before = (c + corners - 1) % corners;
    const next = (c + 1) % corners;
    const la = sideLength[before];
    const lb = sideLength[c];
    const ax = cornerX[before] - cornerX[c];
    const ay = cornerY[before] - cornerY[c];
    const bx = cornerX[next] - cornerX[c];
    const by = cornerY[next] - cornerY[c];
    const cos = la > 0 && lb > 0 ? -(ax * bx + ay * by) / (la * lb) : 1;
    const r = Math.min(ROUND, la / 2, lb / 2);
    if (!(r > 1e-6) || cos > MIN_TURN_COS) {
      keys.push(c * 4 + 0.5);
      px.push(cornerX[c]);
      py.push(cornerY[c]);
      ids.push(0);
      continue;
    }
    reach[c] = r;
    fromX[c] = cornerX[c] + (ax / la) * r;
    fromY[c] = cornerY[c] + (ay / la) * r;
    toX[c] = cornerX[c] + (bx / lb) * r;
    toY[c] = cornerY[c] + (by / lb) * r;
    const parts = Math.ceil(Math.acos(Math.max(-1, cos)) / ARC_STEP);
    for (let part = 0; part <= parts; part++) arc(c, part / parts, 0);
  }
  for (let n = 0; n < joints.length; n++) {
    const j = joints[n];
    const c = sideOf[(jointAfter[n] + count) % count];
    const next = (c + 1) % corners;
    const length = sideLength[c];
    const x = raw.points[j * 2];
    const y = raw.points[j * 2 + 1];
    // Cuánto del lado lleva andado el punto.
    const along =
      length > 0
        ? Math.min(length, Math.max(0, ((x - cornerX[c]) * (cornerX[next] - cornerX[c]) + (y - cornerY[c]) * (cornerY[next] - cornerY[c])) / length))
        : 0;
    if (along < reach[c]) arc(c, 0.5 + (0.5 * along) / reach[c], raw.ids[j]);
    else if (length - along < reach[next]) arc(next, 0.5 - (0.5 * (length - along)) / reach[next], raw.ids[j]);
    else {
      keys.push(c * 4 + 1 + (length > 0 ? along / length : 0));
      px.push(x);
      py.push(y);
      ids.push(raw.ids[j]);
    }
  }
  const order = keys.map((_, i) => i).sort((i, j) => keys[i] - keys[j]);
  const out: Ring = [];
  for (const i of order) {
    if (ids[i] !== 0) placeOf.set(ids[i], out.length / 2);
    out.push(px[i], py[i]);
  }
  return out;
}

/**
 * Un anillo de la zona de un paso de la escala. Donde va por el contorno de
 * la zona medida copia los puntos ya trazados de la zona 0 (`outlines`); donde
 * va por su corte, la curva de nivel suavizada.
 */
function zoneRing(
  raw: RawRing,
  outlines: (Ring | null)[],
  outlineOf: Map<number, number>,
  placeOf: Map<number, number>,
): Ring | null {
  const total = raw.ids.length;
  let onOutline = 0;
  let start = -1;
  for (let i = 0; i < total; i++) {
    if (raw.lines[i] !== 0) continue;
    onOutline++;
    if (start < 0 && raw.lines[(i + total - 1) % total] !== 0) start = i;
  }
  if (onOutline === total) {
    const outline = outlineOf.get(raw.ids[0]);
    return outline === undefined ? null : outlines[outline];
  }
  const out: Ring = [];
  if (onOutline === 0) {
    smoothCurve(raw.points, 0, 0, out);
    return out;
  }
  // Los puntos de encuentro con el contorno van donde los dejó la zona 0.
  for (let i = 0; i < total; i++) {
    if (raw.ids[i] >= 0) continue;
    const outline = outlineOf.get(raw.ids[i]);
    const place = placeOf.get(raw.ids[i]);
    const source = outline === undefined ? null : outlines[outline];
    if (!source || place === undefined) return null;
    raw.points[i * 2] = source[place * 2];
    raw.points[i * 2 + 1] = source[place * 2 + 1];
  }
  for (let done = 0; done < total; ) {
    const from = (start + done) % total;
    const line = raw.lines[from];
    let length = 1;
    while (done + length < total && raw.lines[(start + done + length) % total] === line) length++;
    const to = (start + done + length) % total;
    done += length;
    if (line !== 0) {
      smoothCurve(raw.points, from, to, out);
      continue;
    }
    const outline = outlineOf.get(raw.ids[from]);
    const first = placeOf.get(raw.ids[from]);
    const last = placeOf.get(raw.ids[to]);
    const source = outline === undefined ? null : outlines[outline];
    if (!source || first === undefined || last === undefined) return null;
    const count = source.length / 2;
    for (let i = first; i !== last; i = (i + 1) % count) out.push(source[i * 2], source[i * 2 + 1]);
  }
  return out;
}

function contains(ring: Ring, x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const yi = ring[i + 1];
    const yj = ring[j + 1];
    if (yi > y !== yj > y && x < ((ring[j] - ring[i]) * (y - yi)) / (yj - yi) + ring[i]) inside = !inside;
  }
  return inside;
}

interface Shape {
  ring: Ring;
  area: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  holes: Ring[];
}

function shapeOf(ring: Ring, area: number): Shape {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < ring.length; i += 2) {
    if (ring[i] < minX) minX = ring[i];
    if (ring[i] > maxX) maxX = ring[i];
    if (ring[i + 1] < minY) minY = ring[i + 1];
    if (ring[i + 1] > maxY) maxY = ring[i + 1];
  }
  return { ring, area, minX, maxX, minY, maxY, holes: [] };
}

/**
 * Las zonas de cada paso de la escala, por tandas: cada `next()` avanza un
 * poco y el último entrega el resultado.
 *
 * @param cells la grilla, [lat, lng, metros] en los centros de celda.
 * @param step paso de la grilla en grados (igual en latitud y longitud).
 * @param cuts los cortes de la escala en metros, de menor a mayor.
 */
export function* coverageBandSteps(
  cells: readonly CoverageCell[],
  step: number,
  cuts: readonly number[],
): Generator<undefined, CoverageBand[], undefined> {
  const levels = cuts.length + 1;
  if (cells.length === 0) return Array.from({ length: levels }, (_, level) => ({ level, polygons: [] }));

  // ── La grilla en una matriz, con un margen vacío ──────────────────────────
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLng = Infinity;
  let maxLng = -Infinity;
  for (const [lat, lng] of cells) {
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
    if (lng < minLng) minLng = lng;
    if (lng > maxLng) maxLng = lng;
  }
  const cols = Math.round((maxLng - minLng) / step) + 1 + 2 * PAD;
  const rows = Math.round((maxLat - minLat) / step) + 1 + 2 * PAD;
  const value = new Float32Array(cols * rows);
  const has = new Uint8Array(cols * rows);
  for (const [lat, lng, dist] of cells) {
    const i = (Math.round((lat - minLat) / step) + PAD) * cols + Math.round((lng - minLng) / step) + PAD;
    value[i] = dist;
    has[i] = 1;
  }
  // Pendiente de la superficie en cada dato, hacia el este y hacia el norte
  // (por celda). Sin dato a uno de los lados queda en cero: hacia un hueco la
  // superficie sigue plana.
  const slopeX = new Float32Array(cols * rows);
  const slopeY = new Float32Array(cols * rows);
  for (let i = 0; i < has.length; i++) {
    if (!has[i]) continue;
    if (has[i - 1] && has[i + 1]) slopeX[i] = limited(value[i] - value[i - 1], value[i + 1] - value[i]);
    if (has[i - cols] && has[i + cols]) slopeY[i] = limited(value[i] - value[i - cols], value[i + cols] - value[i]);
  }

  // ── La superficie ─────────────────────────────────────────────────────────
  // Un cuadro va de un centro de celda al siguiente. Dentro, la distancia es
  // la de Hermite con el peso de cada esquina, contando solo las esquinas con
  // dato, y «hay dato» es la suma de esos pesos: 1 entre cuatro celdas con
  // dato, 0 lejos de todas.
  const quadCols = cols - 1;
  const active = new Uint8Array(quadCols * (rows - 1));
  let quad = -1;
  let v00 = 0;
  let v10 = 0;
  let v01 = 0;
  let v11 = 0;
  let m00 = 0;
  let m10 = 0;
  let m01 = 0;
  let m11 = 0;
  let sx00 = 0;
  let sx10 = 0;
  let sx01 = 0;
  let sx11 = 0;
  let sy00 = 0;
  let sy10 = 0;
  let sy01 = 0;
  let sy11 = 0;
  let low = 0;
  let high = 0;
  function loadQuad(index: number): void {
    if (index === quad) return;
    quad = index;
    const r = (index / quadCols) | 0;
    const i00 = r * cols + (index - r * quadCols);
    const i10 = i00 + 1;
    const i01 = i00 + cols;
    const i11 = i01 + 1;
    v00 = value[i00];
    v10 = value[i10];
    v01 = value[i01];
    v11 = value[i11];
    m00 = has[i00];
    m10 = has[i10];
    m01 = has[i01];
    m11 = has[i11];
    sx00 = slopeX[i00];
    sx10 = slopeX[i10];
    sx01 = slopeX[i01];
    sx11 = slopeX[i11];
    sy00 = slopeY[i00];
    sy10 = slopeY[i10];
    sy01 = slopeY[i01];
    sy11 = slopeY[i11];
    low = Infinity;
    high = -Infinity;
    if (m00) {
      low = Math.min(low, v00);
      high = Math.max(high, v00);
    }
    if (m10) {
      low = Math.min(low, v10);
      high = Math.max(high, v10);
    }
    if (m01) {
      low = Math.min(low, v01);
      high = Math.max(high, v01);
    }
    if (m11) {
      low = Math.min(low, v11);
      high = Math.max(high, v11);
    }
  }
  let outF = 0;
  let outM = 0;
  /** Distancia y «hay dato» en un punto del cuadro cargado (u hacia el este, v hacia el norte, de 0 a 1). */
  function surface(u: number, v: number): void {
    const h1u = u * u * (3 - 2 * u);
    const h0u = 1 - h1u;
    const h1v = v * v * (3 - 2 * v);
    const h0v = 1 - h1v;
    const w00 = m00 * h0u * h0v;
    const w10 = m10 * h1u * h0v;
    const w01 = m01 * h0u * h1v;
    const w11 = m11 * h1u * h1v;
    const weight = w00 + w10 + w01 + w11;
    const count = m00 + m10 + m01 + m11;
    if (count === 4) outM = 1;
    else if (count === 3) outM = Math.min(1, !m00 ? u + v : !m10 ? 1 - u + v : !m01 ? u + 1 - v : 2 - u - v);
    else if (count === 1) outM = Math.max(0, m00 ? 1 - u - v : m10 ? u - v : m01 ? v - u : u + v - 1);
    else if (count === 2) {
      if (m00 && m10) outM = 1 - v;
      else if (m01 && m11) outM = v;
      else if (m00 && m01) outM = 1 - u;
      else if (m10 && m11) outM = u;
      else if (m00 && m11) outM = 1 - Math.abs(u - v);
      else outM = 1 - Math.abs(1 - u - v);
    } else outM = 0;
    if (weight <= 0) {
      outF = 0;
      return;
    }
    const g0u = u * (1 - u) * (1 - u);
    const g1u = u * u * (u - 1);
    const g0v = v * (1 - v) * (1 - v);
    const g1v = v * v * (v - 1);
    const f =
      (v00 * w00 +
        v10 * w10 +
        v01 * w01 +
        v11 * w11 +
        (sx00 * g0u + sx10 * g1u) * h0v +
        (sx01 * g0u + sx11 * g1u) * h1v +
        (sy00 * g0v + sy01 * g1v) * h0u +
        (sy10 * g0v + sy11 * g1v) * h1u) /
      weight;
    // Nunca fuera de lo que traen las celdas del cuadro: un paso de la escala que no está en el dato no aparece.
    outF = f < low ? low : f > high ? high : f;
  }

  // La superficie en cada punto de la malla fina; solo cuentan los cuadros con un dato en alguna esquina.
  const meshW = (cols - 1) * SUB + 1;
  const meshH = (rows - 1) * SUB + 1;
  const F = new Float32Array(meshW * meshH);
  const M = new Float32Array(meshW * meshH);
  /** Cuántos cortes deja atrás la distancia del punto: su paso de la escala. */
  const band = new Int8Array(meshW * meshH);
  const measured = new Uint8Array(meshW * meshH);
  const seen = new Uint8Array(meshW * meshH);
  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < quadCols; c++) {
      const i00 = r * cols + c;
      if (!has[i00] && !has[i00 + 1] && !has[i00 + cols] && !has[i00 + cols + 1]) continue;
      active[r * quadCols + c] = 1;
      loadQuad(r * quadCols + c);
      for (let j = 0; j <= SUB; j++) {
        const row = (r * SUB + j) * meshW + c * SUB;
        for (let i = 0; i <= SUB; i++) {
          const n = row + i;
          // Los puntos del borde de un cuadro son también del vecino: valen lo mismo, se calculan una vez.
          if (seen[n]) continue;
          seen[n] = 1;
          surface(i / SUB, j / SUB);
          F[n] = outF;
          M[n] = outM;
          measured[n] = M[n] >= MASK_AT ? 1 : 0;
          let b = 0;
          while (b < cuts.length && F[n] > cuts[b]) b++;
          band[n] = b;
        }
      }
    }
    if (r % 16 === 15) yield;
  }

  // ── Curvas de nivel: tramos por triángulo de la malla ─────────────────────
  // Cada cuadro de la malla son dos triángulos. En cada uno, la parte que
  // queda dentro de una zona es un polígono convexo, y sus lados que van por
  // una curva de nivel (línea 0: el contorno de la zona medida; línea k: el
  // corte k − 1) son tramos del borde, con la zona a su izquierda.
  //
  // Un punto donde una curva cruza una arista de la malla se busca sobre la
  // superficie misma (no sobre la recta entre los dos puntos de la arista) y
  // siempre con la misma cuenta, así el triángulo vecino llega exactamente al
  // mismo punto; lleva un número propio y los tramos se encadenan por ese
  // número, sin comparar coordenadas.
  const segFrom: number[][] = [];
  const segTo: number[][] = [];
  const segX: number[][] = [];
  const segY: number[][] = [];
  /** Por qué línea va cada tramo: 0 el contorno de la zona medida, k el corte k − 1. */
  const segLine: number[][] = [];
  for (let k = 0; k < levels; k++) {
    segFrom.push([]);
    segTo.push([]);
    segX.push([]);
    segY.push([]);
    segLine.push([]);
  }
  let corners = 0;
  let current = piece();
  let spare = piece();
  const masked = piece();

  function corner(i: number, node: number, next: number): void {
    const y = (node / meshW) | 0;
    current.x[i] = node - y * meshW;
    current.y[i] = y;
    current.f[i] = F[node];
    current.m[i] = M[node];
    current.id[i] = 0;
    current.p[i] = node < next ? node : next;
    current.q[i] = node < next ? next : node;
  }
  function start(a: number, b: number, c: number): void {
    corner(0, a, b);
    corner(1, b, c);
    corner(2, c, a);
    current.n = 3;
  }

  /** Carga el cuadro de la grilla al que pertenece una arista de la malla; si es de dos, siempre el mismo. */
  function loadQuadOf(xp: number, yp: number, xq: number, yq: number): void {
    let c = ((xp + xq) / 2 / SUB) | 0;
    let r = ((yp + yq) / 2 / SUB) | 0;
    if (yp === yq && yp % SUB === 0 && r > 0 && active[(r - 1) * quadCols + c]) r -= 1;
    else if (xp === xq && xp % SUB === 0 && c > 0 && active[r * quadCols + c - 1]) c -= 1;
    loadQuad(r * quadCols + c);
  }

  /** Deja en `current` la parte del polígono que queda del lado de adentro de la línea. */
  function clip(line: number): void {
    const src = current;
    const dst = spare;
    const level = line === 0 ? MASK_AT : cuts[line - 1];
    let n = 0;
    for (let i = 0; i < src.n; i++) {
      const j = i + 1 === src.n ? 0 : i + 1;
      const gi = line === 0 ? src.m[i] : src.f[i];
      const gj = line === 0 ? src.m[j] : src.f[j];
      const inI = line === 0 ? gi >= level : gi > level;
      const inJ = line === 0 ? gj >= level : gj > level;
      if (inI) {
        dst.x[n] = src.x[i];
        dst.y[n] = src.y[i];
        dst.f[n] = src.f[i];
        dst.m[n] = src.m[i];
        dst.id[n] = src.id[i];
        dst.p[n] = src.p[i];
        dst.q[n] = src.q[i];
        n++;
      }
      if (inI === inJ) continue;
      const p = src.p[i];
      if (p >= 0) {
        // Sobre una arista de la malla, de su punto p a su punto q.
        const q = src.q[i];
        const yp = (p / meshW) | 0;
        const xp = p - yp * meshW;
        const yq = (q / meshW) | 0;
        const xq = q - yq * meshW;
        const ti = xq !== xp ? (src.x[i] - xp) / (xq - xp) : (src.y[i] - yp) / (yq - yp);
        const tj = xq !== xp ? (src.x[j] - xp) / (xq - xp) : (src.y[j] - yp) / (yq - yp);
        // Siempre del extremo más cercano a p al más lejano: los dos triángulos de la arista hacen la misma cuenta.
        const ta = ti < tj ? ti : tj;
        const tb = ti < tj ? tj : ti;
        const da = (ti < tj ? gi : gj) - level;
        const db = (ti < tj ? gj : gi) - level;
        loadQuadOf(xp, yp, xq, yq);
        const c0 = (quad - ((quad / quadCols) | 0) * quadCols) * SUB;
        const r0 = ((quad / quadCols) | 0) * SUB;
        // Primero donde cruzaría una recta; después se corrige con lo que vale la superficie ahí.
        const t0 = ta + (-da / (db - da)) * (tb - ta);
        surface((xp + t0 * (xq - xp) - c0) / SUB, (yp + t0 * (yq - yp) - r0) / SUB);
        const d0 = (line === 0 ? outM : outF) - level;
        // El otro valor (la distancia sobre el contorno, o «hay dato» sobre un corte) en el punto medido…
        let other = line === 0 ? outF : outM;
        let t = t0;
        if (d0 !== 0) {
          // …y en el extremo hacia el que queda el cruce: entre los dos, el cruce.
          const toB = d0 < 0 === da < 0;
          const tEnd = toB ? tb : ta;
          const dEnd = toB ? db : da;
          const end = ti < tj === toB ? j : i;
          const otherEnd = line === 0 ? src.f[end] : src.m[end];
          const part = -d0 / (dEnd - d0);
          t = t0 + part * (tEnd - t0);
          other += part * (otherEnd - other);
        }
        dst.x[n] = xp + t * (xq - xp);
        dst.y[n] = yp + t * (yq - yp);
        dst.f[n] = line === 0 ? other : level;
        dst.m[n] = line === 0 ? level : other;
        const span = q - p;
        const edge = span === 1 ? 0 : span === meshW ? 1 : span === meshW + 1 ? 2 : 3;
        dst.id[n] = (p * 4 + edge) * levels + line + 1;
      } else {
        // Sobre otra curva de nivel: una esquina del borde, propia de este triángulo.
        const t = (level - gi) / (gj - gi);
        dst.x[n] = src.x[i] + t * (src.x[j] - src.x[i]);
        dst.y[n] = src.y[i] + t * (src.y[j] - src.y[i]);
        dst.f[n] = line === 0 ? src.f[i] + t * (src.f[j] - src.f[i]) : level;
        dst.m[n] = line === 0 ? level : src.m[i] + t * (src.m[j] - src.m[i]);
        corners++;
        dst.id[n] = -corners;
      }
      if (inI) {
        // Sale: desde aquí el borde sigue por la línea hasta donde vuelve a entrar.
        dst.p[n] = -1 - line;
        dst.q[n] = 0;
      } else {
        dst.p[n] = src.p[i];
        dst.q[n] = src.q[i];
      }
      n++;
    }
    dst.n = n;
    current = dst;
    spare = src;
  }

  /** Los lados de `current` que van por una curva de nivel pasan a ser tramos del borde de la zona k. */
  function emit(k: number): void {
    const from = segFrom[k];
    const to = segTo[k];
    const xs = segX[k];
    const ys = segY[k];
    const lines = segLine[k];
    for (let i = 0; i < current.n; i++) {
      if (current.p[i] >= 0) continue;
      const j = i + 1 === current.n ? 0 : i + 1;
      from.push(current.id[i]);
      to.push(current.id[j]);
      xs.push(current.x[i]);
      ys.push(current.y[i]);
      lines.push(-1 - current.p[i]);
    }
  }

  // Donde un corte llega al contorno, ese punto pasa a ser también un punto
  // del contorno de la zona 0: así las dos zonas tienen ahí el mismo punto.
  const jointId = new Float64Array(levels);
  const jointX = new Float64Array(levels);
  const jointY = new Float64Array(levels);
  const jointAt = new Float64Array(levels);

  function triangle(a: number, b: number, c: number): void {
    const count = measured[a] + measured[b] + measured[c];
    if (count === 0) return;
    if (count === 3) {
      // Todo medido: solo pasan por aquí los cortes que separan a sus tres puntos.
      const from = Math.min(band[a], band[b], band[c]);
      const to = Math.max(band[a], band[b], band[c]);
      for (let k = from + 1; k <= to; k++) {
        start(a, b, c);
        clip(k);
        emit(k);
      }
      return;
    }
    // Por aquí pasa el contorno de la zona medida: es borde de todas las zonas que lleguen hasta él.
    start(a, b, c);
    clip(0);
    if (current.n === 0) return;
    copyPiece(current, masked);
    // El único lado del pedazo que va por el contorno, de su punto `side` al siguiente.
    let side = 0;
    while (masked.p[side] >= 0) side++;
    const sx = masked.x[side];
    const sy = masked.y[side];
    let joints = 0;
    for (let k = 1; k < levels; k++) {
      let over = 0;
      for (let i = 0; i < masked.n; i++) {
        if (masked.f[i] > cuts[k - 1]) over++;
      }
      if (over === 0) break;
      copyPiece(masked, current);
      if (over < masked.n) {
        clip(k);
        for (let i = 0; i < current.n; i++) {
          if (current.id[i] >= 0) continue;
          // En orden desde el comienzo del lado.
          const at = Math.abs(current.x[i] - sx) + Math.abs(current.y[i] - sy);
          let slot = joints++;
          for (; slot > 0 && jointAt[slot - 1] > at; slot--) {
            jointId[slot] = jointId[slot - 1];
            jointX[slot] = jointX[slot - 1];
            jointY[slot] = jointY[slot - 1];
            jointAt[slot] = jointAt[slot - 1];
          }
          jointId[slot] = current.id[i];
          jointX[slot] = current.x[i];
          jointY[slot] = current.y[i];
          jointAt[slot] = at;
        }
      }
      emit(k);
    }
    let id = masked.id[side];
    let x = sx;
    let y = sy;
    for (let j = 0; j <= joints; j++) {
      const next = j < joints ? jointId[j] : masked.id[side + 1 === masked.n ? 0 : side + 1];
      segFrom[0].push(id);
      segTo[0].push(next);
      segX[0].push(x);
      segY[0].push(y);
      segLine[0].push(0);
      id = next;
      x = jointX[j];
      y = jointY[j];
    }
  }

  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < quadCols; c++) {
      if (!active[r * quadCols + c]) continue;
      for (let j = 0; j < SUB; j++) {
        for (let i = 0; i < SUB; i++) {
          const x = c * SUB + i;
          const y = r * SUB + j;
          const a = y * meshW + x;
          const b = a + 1;
          const d = a + meshW;
          const e = d + 1;
          const count = measured[a] + measured[b] + measured[d] + measured[e];
          if (count === 0) continue;
          // Todo medido y en un mismo paso: por aquí no pasa ningún borde.
          if (count === 4 && band[a] === band[b] && band[a] === band[d] && band[a] === band[e]) continue;
          // La diagonal alterna de un cuadro al siguiente, para que el borde no tire hacia un lado.
          if ((x + y) % 2 === 0) {
            triangle(a, b, e);
            triangle(a, e, d);
          } else {
            triangle(a, b, d);
            triangle(b, e, d);
          }
        }
      }
    }
    if (r % 8 === 7) yield;
  }

  // ── De tramos a anillos, y de anillos a polígonos con sus huecos ──────────
  const lngOf = (x: number) => Math.round((minLng + (x / SUB - PAD) * step) * 1e6) / 1e6;
  const latOf = (y: number) => Math.round((minLat + (y / SUB - PAD) * step) * 1e6) / 1e6;
  /** El contorno ya trazado: cada anillo de la zona 0, de qué anillo es cada punto suyo y dónde quedó cada punto de encuentro con un corte. */
  const outlines: (Ring | null)[] = [];
  const outlineOf = new Map<number, number>();
  const placeOf = new Map<number, number>();
  const bands: CoverageBand[] = [];
  for (let k = 0; k < levels; k++) {
    const from = segFrom[k];
    const to = segTo[k];
    const xs = segX[k];
    const ys = segY[k];
    const lines = segLine[k];
    // De cada punto sale un solo tramo: una tabla de punto → tramo (los números caben en 32 bits y ninguno es 0).
    let bits = 4;
    while (1 << bits < from.length * 2) bits++;
    const shift = 32 - bits;
    const mask = (1 << bits) - 1;
    const keys = new Int32Array(1 << bits);
    const slots = new Int32Array(1 << bits);
    for (let s = 0; s < from.length; s++) {
      let h = Math.imul(from[s], 0x9e3779b1) >>> shift;
      while (keys[h] !== 0) h = (h + 1) & mask;
      keys[h] = from[s];
      slots[h] = s;
    }
    const after = (s: number): number => {
      const id = to[s];
      let h = Math.imul(id, 0x9e3779b1) >>> shift;
      while (keys[h] !== 0) {
        if (keys[h] === id) return slots[h];
        h = (h + 1) & mask;
      }
      return -1;
    };
    const used = new Uint8Array(from.length);
    const outers: Shape[] = [];
    const holes: Shape[] = [];
    let walked = 0;
    for (let first = 0; first < from.length; first++) {
      if (used[first]) continue;
      const raw: RawRing = { points: [], ids: [], lines: [] };
      let s = first;
      while (s >= 0 && !used[s]) {
        used[s] = 1;
        raw.points.push(xs[s], ys[s]);
        raw.ids.push(from[s]);
        raw.lines.push(lines[s]);
        s = after(s);
      }
      walked += raw.ids.length;
      if (k === 0) outlines.push(null);
      // Un borde siempre cierra; si no cerró, algo vino mal y ese pedazo no se dibuja.
      if (s !== first || raw.ids.length < 3) continue;
      let ring: Ring | null;
      if (k === 0) {
        for (const id of raw.ids) outlineOf.set(id, outlines.length - 1);
        ring = outlineRing(raw, placeOf);
      } else ring = zoneRing(raw, outlines, outlineOf, placeOf);
      if (!ring || ring.length < 6) continue;
      const area = ringArea(ring);
      if (Math.abs(area) < MIN_AREA) continue;
      if (k === 0) outlines[outlines.length - 1] = ring;
      (area > 0 ? outers : holes).push(shapeOf(ring, area));
      if (walked > 8000) {
        walked = 0;
        yield;
      }
    }
    yield;
    // Cada hueco es del borde más chico que lo contiene.
    outers.sort((a, b) => a.area - b.area);
    let tested = 0;
    for (const hole of holes) {
      const x = hole.ring[0];
      const y = hole.ring[1];
      for (const outer of outers) {
        if (-hole.area > outer.area || x < outer.minX || x > outer.maxX || y < outer.minY || y > outer.maxY) continue;
        tested += outer.ring.length;
        if (contains(outer.ring, x, y)) {
          outer.holes.push(hole.ring);
          break;
        }
      }
      if (tested > 400_000) {
        tested = 0;
        yield;
      }
    }
    const toPositions = (ring: Ring): BandPosition[] => {
      const out: BandPosition[] = [];
      for (let i = 0; i < ring.length; i += 2) {
        const lng = lngOf(ring[i]);
        const lat = latOf(ring[i + 1]);
        // Dos puntos seguidos pueden caer en el mismo lugar (una curva que pasa justo por un punto de la malla): se deja uno.
        const last = out[out.length - 1];
        if (!last || last[0] !== lng || last[1] !== lat) out.push([lng, lat]);
      }
      // GeoJSON cierra cada anillo repitiendo el primer punto.
      const last = out[out.length - 1];
      if (last[0] !== out[0][0] || last[1] !== out[0][1]) out.push([out[0][0], out[0][1]]);
      return out;
    };
    bands.push({
      level: k,
      polygons: outers.map((outer) => [toPositions(outer.ring), ...outer.holes.map(toPositions)]),
    });
    yield;
  }
  return bands;
}

/** Las zonas de cada paso de la escala, de una vez. */
export function coverageBands(cells: readonly CoverageCell[], step: number, cuts: readonly number[]): CoverageBand[] {
  const steps = coverageBandSteps(cells, step, cuts);
  for (;;) {
    const result = steps.next();
    if (result.done) return result.value;
  }
}
