// El encuadre del mapa de calles de una pieza (src/brand/share-card.ts) sobre
// el mapa base del visor: la proyección de MapLibre (Web Mercator con teselas
// de 512 px, sin giro ni inclinación), la misma con que scripts/rrss/basemap.ts
// dibuja el fondo. Con el mismo centro, zoom y tamaño, lo que pinta la pieza
// cae sobre las calles de la imagen.

import type { SharePoint } from './share-card.ts';

/** La cámara del mapa base: centro [lng, lat] como en MapLibre, zoom y tamaño en px CSS, y px de la imagen por px CSS. */
export interface ShareMapView {
  center: readonly [number, number];
  zoom: number;
  width: number;
  height: number;
  pixelRatio: number;
}

/** Ancho del mundo a zoom 0, en px CSS (MapLibre). */
const WORLD = 512;
/** Latitud máxima de Web Mercator. */
const MAX_LAT = 85.051129;

const worldX = (lng: number) => (lng + 180) / 360;
function worldY(lat: number): number {
  const s = Math.sin((Math.max(-MAX_LAT, Math.min(MAX_LAT, lat)) * Math.PI) / 180);
  return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI);
}
const lngOf = (x: number) => x * 360 - 180;
const latOf = (y: number) => (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI;

/** De [lat, lng] a px de la imagen del mapa (su esquina de arriba a la izquierda es 0, 0). */
export function shareMapProjector(view: ShareMapView): (p: SharePoint) => [number, number] {
  const scale = WORLD * 2 ** view.zoom * view.pixelRatio;
  const cx = worldX(view.center[0]) * scale - (view.width * view.pixelRatio) / 2;
  const cy = worldY(view.center[1]) * scale - (view.height * view.pixelRatio) / 2;
  return ([lat, lng]) => [worldX(lng) * scale - cx, worldY(lat) * scale - cy];
}

/** De px de la imagen del mapa a [lat, lng]: lo contrario de shareMapProjector. */
export function shareMapUnprojector(view: ShareMapView): (xy: readonly [number, number]) => SharePoint {
  const scale = WORLD * 2 ** view.zoom * view.pixelRatio;
  const cx = worldX(view.center[0]) * scale - (view.width * view.pixelRatio) / 2;
  const cy = worldY(view.center[1]) * scale - (view.height * view.pixelRatio) / 2;
  return ([x, y]) => [latOf((y + cy) / scale), lngOf((x + cx) / scale)];
}

/** Lo que cubre la imagen: [sur, oeste, norte, este]. */
export function shareMapBounds(view: ShareMapView): [number, number, number, number] {
  const scale = WORLD * 2 ** view.zoom;
  const x = worldX(view.center[0]);
  const y = worldY(view.center[1]);
  const dx = view.width / 2 / scale;
  const dy = view.height / 2 / scale;
  return [latOf(y + dy), lngOf(x - dx), latOf(y - dy), lngOf(x + dx)];
}

/** Margen de cada lado, en px de la imagen. */
export interface ShareMapPadding {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface ShareMapFit {
  /** Px de la imagen por px CSS: con 3,25, el rótulo más chico del mapa base (10,5 px) mide 34 px. */
  pixelRatio: number;
  /** Margen mínimo entre lo que se encuadra y el borde, en px de la imagen: igual por lado o uno por lado. */
  padding: number | ShareMapPadding;
  minZoom: number;
  maxZoom: number;
  /**
   * Lo que la pieza dibuja encima del mapa (la leyenda), en px de la imagen:
   * ningún punto queda debajo ni a menos de `avoidMargin`. Se corre el
   * encuadre si se puede y, si no, se aleja.
   */
  avoid?: ShareMapRect;
  avoidMargin?: number;
}

/** Cuánto se aleja el encuadre en cada intento para dejar libre lo que cubre la pieza. */
const AVOID_ZOOM_STEP = 0.05;

/**
 * La cámara que muestra todos los puntos en una imagen de `width` × `height`
 * px, centrados en lo que queda dentro de los márgenes, con el zoom más
 * cercano que los deja dentro (entre minZoom y maxZoom). Con `avoid`, el más
 * cercano que además los deja fuera de ese rectángulo, corridos hacia arriba
 * o hacia la derecha si hace falta. El tamaño en px CSS sale entero, como lo
 * pide un contenedor de MapLibre, y la densidad se ajusta para que la imagen
 * mida eso de ancho.
 */
export function fitShareMap(points: readonly SharePoint[], width: number, height: number, fit: ShareMapFit): ShareMapView {
  if (points.length === 0) throw new Error('Un mapa sin nada que encuadrar');
  const pad = typeof fit.padding === 'number' ? { top: fit.padding, right: fit.padding, bottom: fit.padding, left: fit.padding } : fit.padding;
  const cssWidth = Math.max(1, Math.floor(width / fit.pixelRatio));
  const pixelRatio = width / cssWidth;
  const cssHeight = Math.max(1, Math.round(height / pixelRatio));
  const xs = points.map(([, lng]) => worldX(lng));
  const ys = points.map(([lat]) => worldY(lat));
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  // Lo que queda dentro de los márgenes, en px CSS.
  const left = pad.left / pixelRatio;
  const top = pad.top / pixelRatio;
  const right = cssWidth - pad.right / pixelRatio;
  const bottom = cssHeight - pad.bottom / pixelRatio;
  const roomX = Math.max(1, right - left);
  const roomY = Math.max(1, bottom - top);
  const span = (room: number, d: number) => (d > 0 ? Math.log2(room / (d * WORLD)) : Infinity);
  const closest = Math.max(fit.minZoom, Math.min(fit.maxZoom, span(roomX, maxX - minX), span(roomY, maxY - minY)));
  // El centro de los puntos va al centro de lo que queda dentro de los márgenes; `shift`, en px CSS, lo corre.
  const camera = (zoom: number, shift: readonly [number, number] = [0, 0]): ShareMapView => {
    const scale = WORLD * 2 ** zoom;
    const centerX = (minX + maxX) / 2 - (left + roomX / 2 - cssWidth / 2 + shift[0]) / scale;
    const centerY = (minY + maxY) / 2 - (top + roomY / 2 - cssHeight / 2 + shift[1]) / scale;
    return { center: [lngOf(centerX), latOf(centerY)], zoom, width: cssWidth, height: cssHeight, pixelRatio };
  };
  if (!fit.avoid) return camera(closest);

  const margin = (fit.avoidMargin ?? 0) / pixelRatio;
  const rect = {
    x0: fit.avoid.x / pixelRatio - margin,
    y0: fit.avoid.y / pixelRatio - margin,
    x1: (fit.avoid.x + fit.avoid.w) / pixelRatio + margin,
    y1: (fit.avoid.y + fit.avoid.h) / pixelRatio + margin,
  };
  for (let zoom = closest; zoom >= fit.minZoom - 1e-9; zoom -= AVOID_ZOOM_STEP) {
    const scale = WORLD * 2 ** zoom;
    // Los puntos en px CSS con el encuadre centrado, y cuánto se pueden correr sin salir de los márgenes.
    const px = xs.map((x, i): [number, number] => [left + roomX / 2 + (x - (minX + maxX) / 2) * scale, top + roomY / 2 + (ys[i] - (minY + maxY) / 2) * scale]);
    const lo = (k: 0 | 1) => Math.min(...px.map((p) => p[k]));
    const hi = (k: 0 | 1) => Math.max(...px.map((p) => p[k]));
    const room = { x: [left - lo(0), right - hi(0)], y: [top - lo(1), bottom - hi(1)] };
    const under = (dx: number, dy: number) => px.filter(([x, y]) => x + dx > rect.x0 && x + dx < rect.x1 && y + dy > rect.y0 && y + dy < rect.y1);
    // Tal cual, o corridos hacia arriba lo justo para pasar sobre el rectángulo, o hacia la derecha para pasar a su lado.
    const inSpanX = px.filter(([x]) => x > rect.x0 && x < rect.x1);
    const inSpanY = px.filter(([, y]) => y > rect.y0 && y < rect.y1);
    const shifts: Array<[number, number]> = [
      [0, 0],
      [0, inSpanX.length > 0 ? Math.min(0, rect.y0 - Math.max(...inSpanX.map((p) => p[1]))) : 0],
      [inSpanY.length > 0 ? Math.max(0, rect.x1 - Math.min(...inSpanY.map((p) => p[0]))) : 0, 0],
    ];
    for (const [dx, dy] of shifts) {
      if (dx < room.x[0] - 1e-9 || dx > room.x[1] + 1e-9 || dy < room.y[0] - 1e-9 || dy > room.y[1] + 1e-9) continue;
      if (under(dx, dy).length === 0) return camera(zoom, [dx, dy]);
    }
  }
  // Ni así: sobre el rectángulo, con todo el ancho.
  return fitShareMap(points, width, height, { ...fit, avoid: undefined, padding: { ...pad, bottom: Math.max(pad.bottom, height - fit.avoid.y + (fit.avoidMargin ?? 0)) } });
}

/** Cada cuántos px de la imagen se prueba dónde poner el nombre de una calle. */
const LABEL_STEP_PX = 4;
/** Lo más corta que puede ser la calle bajo su nombre, en partes del largo del nombre. */
const MIN_RUN_SHARE = 0.75;

export interface LabelAnchorOptions {
  /** Largo y alto del nombre, en px de la imagen (aproximados: el ancho medio de sus letras). */
  textLength: number;
  textHeight: number;
  /** Cuánto se separa el centro del nombre de la línea, hacia arriba del texto, en px de la imagen. */
  offset: number;
  /** Distancia mínima del nombre al borde de la imagen, en px de la imagen. */
  margin: number;
  /** Lo que la pieza dibuja encima del mapa (la leyenda), en px de la imagen: el nombre no lo toca. */
  covered?: readonly ShareMapRect[];
  /** Cuánto se puede apartar la línea de una recta bajo el nombre, en px de la imagen. */
  maxBend?: number;
  /** Otros nombres ya puestos (LabelAnchor.box): no se montan. */
  avoid?: ReadonlyArray<ReadonlyArray<readonly [number, number]>>;
  /** Lo que dibuja el mapa de la pieza: el nombre no lo tapa. */
  drawn?: ShareMapDrawing;
}

/** Lo que dibuja el mapa de la pieza sobre el mapa base: líneas con su ancho y puntos con su radio, en px de la imagen. */
export interface ShareMapDrawing {
  lines: ReadonlyArray<ReadonlyArray<SharePoint>>;
  lineWidth: number;
  dots: readonly SharePoint[];
  dotRadius: number;
}

/**
 * Dónde va el nombre de una calle: el punto de la línea bajo su centro, el
 * giro del texto (grados, a la derecha, siempre legible) y la caja que ocupa
 * en la imagen (sus cuatro esquinas, para que otro nombre no se le monte).
 */
export interface LabelAnchor {
  at: SharePoint;
  angle: number;
  /** De qué lado de la línea va: 1 arriba del texto, -1 abajo. */
  side: 1 | -1;
  box: Array<readonly [number, number]>;
  /** Cuántas líneas dibujadas cruza. */
  crossings: number;
}

/**
 * Dónde poner el nombre de una calle a lo largo de `path` en la imagen de
 * `view`: en un trecho casi recto, girado como la calle y a un lado de la
 * línea (arriba o abajo del texto), con el nombre entero dentro de la imagen,
 * fuera de lo cubierto, sin montarse en otro nombre ni tapar un punto. De los
 * lugares que sirven, los que cruzan menos líneas dibujadas; de ellos, el del
 * medio del trecho seguido más largo, y arriba antes que abajo. Null si no hay.
 */
export function labelAnchor(path: readonly SharePoint[], view: ShareMapView, options: LabelAnchorOptions): LabelAnchor | null {
  const project = shareMapProjector(view);
  const w = view.width * view.pixelRatio;
  const h = view.height * view.pixelRatio;
  // La línea en pasos cortos, con su largo desde el inicio.
  const points: Array<{ p: SharePoint; x: number; y: number; s: number }> = [];
  for (let i = 0; i < path.length; i++) {
    const b = path[i];
    if (i === 0) {
      const [x, y] = project(b);
      points.push({ p: b, x, y, s: 0 });
      continue;
    }
    const a = path[i - 1];
    const [bx, by] = project(b);
    const prev = points[points.length - 1];
    const steps = Math.max(1, Math.ceil(Math.hypot(bx - prev.x, by - prev.y) / LABEL_STEP_PX));
    for (let k = 1; k <= steps; k++) {
      const p: SharePoint = [a[0] + ((b[0] - a[0]) * k) / steps, a[1] + ((b[1] - a[1]) * k) / steps];
      const [x, y] = project(p);
      const last = points[points.length - 1];
      points.push({ p, x, y, s: last.s + Math.hypot(x - last.x, y - last.y) });
    }
  }
  const total = points.length > 0 ? points[points.length - 1].s : 0;
  const half = options.textLength / 2;
  const hh = options.textHeight / 2;
  // Un nombre puede pasarse un poco de su calle (una cuadra corta), no mucho.
  if (total < options.textLength * MIN_RUN_SHARE) return null;
  const maxBend = options.maxBend ?? options.textHeight * 0.25;
  const m = options.margin;
  const covered = options.covered ?? [];
  const inside = (x: number, y: number) =>
    x >= m && x <= w - m && y >= m && y <= h - m && !covered.some((r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h);
  // Lo dibujado, ya en px de la imagen: los trazos de cada línea y los puntos.
  const lines = (options.drawn?.lines ?? []).map((line) => {
    const xy = line.map(project);
    return xy.slice(1).map((b, i) => [...xy[i], ...b] as const);
  });
  const dots = (options.drawn?.dots ?? []).map(project);
  const lineHalf = (options.drawn?.lineWidth ?? 0) / 2;
  const dotRadius = options.drawn?.dotRadius ?? 0;
  const at = (s: number) => {
    const j = Math.max(1, points.findIndex((q) => q.s >= s));
    const a = points[j - 1];
    const b = points[j] ?? a;
    const t = b.s > a.s ? (s - a.s) / (b.s - a.s) : 0;
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, p: [a.p[0] + (b.p[0] - a.p[0]) * t, a.p[1] + (b.p[1] - a.p[1]) * t] as SharePoint };
  };

  let chosen: { s: number; side: 1 | -1; angle: number; p: SharePoint; frame: LabelFrame; cost: number; length: number } | null = null;
  for (const side of [1, -1] as const) {
    // Cada lugar posible, con cuántas líneas dibujadas cruza; null si no sirve.
    const fits: Array<{ s: number; angle: number; p: SharePoint; frame: LabelFrame; cost: number } | null> = [];
    // Sobre una calle más corta que el nombre, el nombre va centrado en ella.
    const first = Math.min(half, total / 2);
    const last = Math.max(total - half, total / 2);
    for (let s = first; s <= last; s += LABEL_STEP_PX) {
      const start = at(Math.max(0, s - half));
      const end = at(Math.min(total, s + half));
      const dx = end.x - start.x;
      const dy = end.y - start.y;
      const chord = Math.hypot(dx, dy) || 1;
      const bent = points.some((q) => q.s > s - half && q.s < s + half && Math.abs((q.x - start.x) * dy - (q.y - start.y) * dx) / chord > maxBend);
      let angle = (Math.atan2(dy, dx) * 180) / Math.PI;
      if (angle > 90) angle -= 180;
      if (angle < -90) angle += 180;
      const r = (angle * Math.PI) / 180;
      const ux = Math.cos(r);
      const uy = Math.sin(r);
      // Hacia arriba del texto (side 1) o hacia abajo (-1), perpendicular a su renglón.
      const nx = uy * side;
      const ny = -ux * side;
      const center = at(s);
      const frame: LabelFrame = { cx: center.x + nx * options.offset, cy: center.y + ny * options.offset, ux, uy, nx, ny, hl: half, hh };
      // Las esquinas y los puntos medios de los lados de la caja del nombre.
      const box = [-1, 0, 1].flatMap((i) => [-1, 0, 1].map((j) => [frame.cx + ux * half * i + nx * hh * j, frame.cy + uy * half * i + ny * hh * j] as const));
      const ok =
        !bent &&
        box.every(([x, y]) => inside(x, y)) &&
        !(options.avoid ?? []).some((other) => boxesOverlap(frame, other)) &&
        !dots.some(([x, y]) => pointNearBox(frame, x, y, dotRadius));
      const cost = ok ? lines.filter((segments) => segments.some((seg) => segmentHitsBox(frame, seg, lineHalf))).length : 0;
      fits.push(ok ? { s, angle, p: center.p, frame, cost } : null);
    }
    // Los trechos seguidos de lugares que sirven con el mismo costo, y el medio de cada uno.
    let from = 0;
    for (let i = 1; i <= fits.length; i++) {
      const a = fits[from];
      const b = fits[i];
      if (i < fits.length && a && b && b.cost === a.cost) continue;
      if (a) {
        const length = i - from;
        const middle = fits[from + Math.floor((length - 1) / 2)]!;
        if (!chosen || a.cost < chosen.cost || (a.cost === chosen.cost && length > chosen.length)) chosen = { ...middle, side, length };
      }
      from = i;
    }
  }
  if (!chosen) return null;
  const f = chosen.frame;
  const box = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ].map(([i, j]) => [f.cx + f.ux * f.hl * i + f.nx * f.hh * j, f.cy + f.uy * f.hl * i + f.ny * f.hh * j] as const);
  return { at: chosen.p, angle: chosen.angle, side: chosen.side, box, crossings: chosen.cost };
}

/**
 * Los nombres de varias calles a la vez (labelAnchor), sin montarse: prueba
 * cada orden (hasta cuatro nombres) y se queda con el que pone más, los
 * primeros antes que los últimos si no caben todos, y con menos cruces.
 */
export function labelAnchors(
  items: ReadonlyArray<{ path: readonly SharePoint[]; textLength: number }>,
  view: ShareMapView,
  options: Omit<LabelAnchorOptions, 'textLength' | 'avoid'>,
): Array<LabelAnchor | null> {
  const indexes = items.map((_, i) => i);
  const orders = items.length <= 4 ? permutations(indexes) : [indexes];
  let best: { anchors: Array<LabelAnchor | null>; score: number; crossings: number } | null = null;
  for (const order of orders) {
    const anchors: Array<LabelAnchor | null> = items.map(() => null);
    const avoid: Array<ReadonlyArray<readonly [number, number]>> = [];
    for (const i of order) {
      const anchor = labelAnchor(items[i].path, view, { ...options, textLength: items[i].textLength, avoid });
      anchors[i] = anchor;
      if (anchor) avoid.push(anchor.box);
    }
    // Cada nombre puesto vale 1, un poco más los primeros (el de los paraderos antes que los de por dónde van).
    const score = anchors.reduce((sum, a, i) => sum + (a ? 1 + (items.length - i) / 100 : 0), 0);
    const crossings = anchors.reduce((sum, a) => sum + (a?.crossings ?? 0), 0);
    if (!best || score > best.score + 1e-9 || (Math.abs(score - best.score) < 1e-9 && crossings < best.crossings)) best = { anchors, score, crossings };
  }
  return best?.anchors ?? [];
}

function permutations(items: readonly number[]): number[][] {
  if (items.length <= 1) return [[...items]];
  return items.flatMap((item, i) => permutations([...items.slice(0, i), ...items.slice(i + 1)]).map((rest) => [item, ...rest]));
}

/** La caja de un nombre: su centro, sus ejes (a lo largo y hacia arriba del texto) y sus medios largos. */
interface LabelFrame {
  cx: number;
  cy: number;
  ux: number;
  uy: number;
  nx: number;
  ny: number;
  hl: number;
  hh: number;
}

/** Un punto en los ejes de la caja. */
function local(frame: LabelFrame, x: number, y: number): [number, number] {
  const dx = x - frame.cx;
  const dy = y - frame.cy;
  return [dx * frame.ux + dy * frame.uy, dx * frame.nx + dy * frame.ny];
}

/** Si el punto está a `radius` o menos de la caja. */
function pointNearBox(frame: LabelFrame, x: number, y: number, radius: number): boolean {
  const [u, v] = local(frame, x, y);
  const du = Math.max(0, Math.abs(u) - frame.hl);
  const dv = Math.max(0, Math.abs(v) - frame.hh);
  return Math.hypot(du, dv) <= radius;
}

/** Si el trazo de `seg` ([x1, y1, x2, y2]), con `half` de medio ancho, toca la caja (Liang–Barsky sobre la caja agrandada). */
function segmentHitsBox(frame: LabelFrame, seg: readonly [number, number, number, number], half: number): boolean {
  const [u1, v1] = local(frame, seg[0], seg[1]);
  const [u2, v2] = local(frame, seg[2], seg[3]);
  const hu = frame.hl + half;
  const hv = frame.hh + half;
  let t0 = 0;
  let t1 = 1;
  const du = u2 - u1;
  const dv = v2 - v1;
  for (const [p, q] of [
    [-du, u1 + hu],
    [du, hu - u1],
    [-dv, v1 + hv],
    [dv, hv - v1],
  ] as const) {
    if (p === 0) {
      if (q < 0) return false;
      continue;
    }
    const t = q / p;
    if (p < 0) t0 = Math.max(t0, t);
    else t1 = Math.min(t1, t);
    if (t0 > t1) return false;
  }
  return true;
}

/** Si la caja se monta sobre un polígono convexo (ejes separadores). */
function boxesOverlap(frame: LabelFrame, polygon: ReadonlyArray<readonly [number, number]>): boolean {
  const corners = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ].map(([i, j]) => [frame.cx + frame.ux * frame.hl * i + frame.nx * frame.hh * j, frame.cy + frame.uy * frame.hl * i + frame.ny * frame.hh * j] as const);
  const axes: Array<readonly [number, number]> = [
    [frame.ux, frame.uy],
    [frame.nx, frame.ny],
  ];
  for (let i = 0; i < polygon.length; i++) {
    const [ax, ay] = polygon[i];
    const [bx, by] = polygon[(i + 1) % polygon.length];
    axes.push([by - ay, ax - bx]);
  }
  for (const [ax, ay] of axes) {
    const project = (points: ReadonlyArray<readonly [number, number]>) => points.map(([x, y]) => x * ax + y * ay);
    const a = project(corners);
    const b = project(polygon);
    if (Math.max(...a) < Math.min(...b) || Math.max(...b) < Math.min(...a)) return false;
  }
  return true;
}

/** Un cuadrado donde no va ningún rótulo del mapa base: su centro [lat, lng] y su lado, en px CSS. */
export interface ShareMapObstacle {
  at: SharePoint;
  size: number;
}

/**
 * Cada cuánto va un cuadrado a lo largo de una línea dibujada, en partes de
 * su ancho. En una línea en diagonal los cuadrados quedan girados respecto de
 * ella y entre dos cubren menos: con un tercio, siguen cubriendo todo su ancho.
 */
const OBSTACLE_STEP = 1 / 3;

/**
 * Lo que la pieza pinta sobre el mapa base, en cuadrados para MapLibre
 * (scripts/rrss/basemap.ts): uno del ancho de cada línea cada tercio de ancho
 * a lo largo de ella, uno por punto y los que llenan cada rectángulo cubierto
 * (la leyenda). Como símbolos invisibles que se ubican antes que los rótulos,
 * MapLibre pone cada rótulo en otro lugar de su calle, o no lo pone: ninguno
 * queda encima del dibujo, con su halo blanco cortando la línea o tapando un
 * paradero. Solo los que caen en la imagen.
 */
export function drawingObstacles(view: ShareMapView, drawn?: ShareMapDrawing, covered: readonly ShareMapRect[] = []): ShareMapObstacle[] {
  const project = shareMapProjector(view);
  const unproject = shareMapUnprojector(view);
  const w = view.width * view.pixelRatio;
  const h = view.height * view.pixelRatio;
  const out: ShareMapObstacle[] = [];
  const add = (x: number, y: number, side: number) => {
    if (side <= 0 || x + side / 2 < 0 || y + side / 2 < 0 || x - side / 2 > w || y - side / 2 > h) return;
    out.push({ at: unproject([x, y]), size: side / view.pixelRatio });
  };
  if (drawn) {
    const side = drawn.lineWidth;
    for (const line of drawn.lines) {
      const points = line.map(project);
      if (points.length === 1) add(points[0][0], points[0][1], side);
      for (let i = 1; i < points.length; i++) {
        const [x1, y1] = points[i - 1];
        const [x2, y2] = points[i];
        const n = Math.max(1, Math.ceil(Math.hypot(x2 - x1, y2 - y1) / (side * OBSTACLE_STEP)));
        for (let k = i === 1 ? 0 : 1; k <= n; k++) add(x1 + ((x2 - x1) * k) / n, y1 + ((y2 - y1) * k) / n, side);
      }
    }
    for (const dot of drawn.dots) {
      const [x, y] = project(dot);
      add(x, y, drawn.dotRadius * 2);
    }
  }
  for (const rect of covered) {
    // Cuadrados del lado corto del rectángulo, de punta a punta, montados donde hace falta.
    const side = Math.min(rect.w, rect.h);
    if (side <= 0) continue;
    const nx = Math.ceil(rect.w / side);
    const ny = Math.ceil(rect.h / side);
    for (let i = 0; i < nx; i++) {
      for (let j = 0; j < ny; j++) {
        const x = rect.x + side / 2 + (nx > 1 ? ((rect.w - side) * i) / (nx - 1) : 0);
        const y = rect.y + side / 2 + (ny > 1 ? ((rect.h - side) * j) / (ny - 1) : 0);
        add(x, y, side);
      }
    }
  }
  return out;
}

/** Un rectángulo en px de la imagen del mapa. */
export interface ShareMapRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface WholeLabelsOptions {
  /** Lo que la pieza dibuja encima del mapa (la leyenda): un rótulo que queda debajo, aunque sea en parte, sale entero. */
  covered?: readonly ShareMapRect[];
  /** Radio de las esquinas redondeadas del mapa en la pieza. */
  radius?: number;
  /** Ancho del borde, en px: un rótulo con un píxel ahí está cortado. */
  border?: number;
  /** Píxeles a esta distancia o menos son del mismo rótulo: las letras y las palabras de un nombre, con su halo. */
  gap?: number;
}

/**
 * Deja en la imagen de los rótulos del mapa base (RGBA, transparente donde no
 * hay nada) solo los que se leen enteros. MapLibre pone un nombre aunque el
 * borde del mapa lo corte, y en una pieza un «ncepción» se ve descuidado: se
 * borra cada rótulo que toca el borde, que sale de las esquinas redondeadas o
 * que queda, aunque sea en parte, debajo de algo que la pieza dibuja encima.
 * Un rótulo es una mancha de píxeles pintados, juntos o a `gap` px o menos.
 * Cambia `rgba` y devuelve cuántos rótulos borró.
 */
export function keepWholeLabels(rgba: Uint8ClampedArray, width: number, height: number, options: WholeLabelsOptions = {}): number {
  const { covered = [], radius = 0, border = 2, gap = 12 } = options;
  const n = width * height;
  if (rgba.length < n * 4) throw new Error('La imagen no tiene width × height píxeles RGBA');
  const ink = new Uint8Array(n);
  for (let i = 0; i < n; i++) ink[i] = rgba[i * 4 + 3] > 0 ? 1 : 0;

  // Ensanchar lo pintado gap/2 por lado (primero a lo ancho, después a lo alto) junta las letras de un rótulo.
  const reach = Math.ceil(gap / 2);
  const wide = new Uint8Array(n);
  for (let y = 0; y < height; y++) {
    let last = -Infinity;
    // Primero de izquierda a derecha (lo pintado a la izquierda), después al revés (a la derecha).
    for (let x = 0; x < width; x++) {
      if (ink[y * width + x]) last = x;
      if (x - last <= reach) wide[y * width + x] = 1;
    }
    last = Infinity;
    for (let x = width - 1; x >= 0; x--) {
      if (ink[y * width + x]) last = x;
      if (last - x <= reach) wide[y * width + x] = 1;
    }
  }
  const grown = new Uint8Array(n);
  for (let x = 0; x < width; x++) {
    let last = -Infinity;
    for (let y = 0; y < height; y++) {
      if (wide[y * width + x]) last = y;
      if (y - last <= reach) grown[y * width + x] = 1;
    }
    last = Infinity;
    for (let y = height - 1; y >= 0; y--) {
      if (wide[y * width + x]) last = y;
      if (last - y <= reach) grown[y * width + x] = 1;
    }
  }

  // Cada mancha ensanchada es un rótulo (vecinos de lado).
  const label = new Int32Array(n).fill(-1);
  const stack = new Int32Array(n);
  let count = 0;
  for (let start = 0; start < n; start++) {
    if (!grown[start] || label[start] >= 0) continue;
    let top = 0;
    stack[top++] = start;
    label[start] = count;
    const visit = (j: number) => {
      if (!grown[j] || label[j] >= 0) return;
      label[j] = count;
      stack[top++] = j;
    };
    while (top > 0) {
      const i = stack[--top];
      const x = i % width;
      if (x > 0) visit(i - 1);
      if (x < width - 1) visit(i + 1);
      if (i >= width) visit(i - width);
      if (i < n - width) visit(i + width);
    }
    count++;
  }

  const outside = (x: number, y: number) => {
    if (x < border || y < border || x >= width - border || y >= height - border) return true;
    for (const r of covered) if (x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h) return true;
    if (radius > 0) {
      // Fuera del arco de una esquina, con el borde hacia adentro.
      const cx = x < radius ? radius : x >= width - radius ? width - radius : null;
      const cy = y < radius ? radius : y >= height - radius ? height - radius : null;
      if (cx != null && cy != null && Math.hypot(x + 0.5 - cx, y + 0.5 - cy) > radius - border) return true;
    }
    return false;
  };
  const cut = new Uint8Array(count);
  for (let i = 0; i < n; i++) if (ink[i] && !cut[label[i]] && outside(i % width, Math.floor(i / width))) cut[label[i]] = 1;
  let erased = 0;
  for (let c = 0; c < count; c++) erased += cut[c];
  if (erased === 0) return 0;
  for (let i = 0; i < n; i++) {
    if (ink[i] && cut[label[i]]) rgba.fill(0, i * 4, i * 4 + 4);
  }
  return erased;
}
