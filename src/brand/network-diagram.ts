// Plano esquemático de la red del Gran Concepción (/wiki/plano-red-gran-concepcion):
// Biotrén, corredores de micros urbanas e interurbanos en un afiche A2, en SVG.
//
// Nada va puesto a mano. El esqueleto (las arterias que más usan los autos,
// los corredores de micros, la vía del Biotrén, el río y la costa, en una
// grilla de 8 direcciones) sale de scripts/diagram-layout/
// (network-diagram-skeleton.generated.ts); cuántos recorridos van por cada
// tramo, por dónde van los interurbanos y el Biotrén sale del GTFS y de la vía
// (network-diagram.generated.ts, src/lib/network-diagram-data.ts). Aquí se
// dibuja: los tubos de las micros con su ancho, los interurbanos por dentro,
// el Biotrén al lado de la calle por donde va de verdad, y los rótulos donde
// no pisan nada (se prueba cada lado y se queda el primero libre).
//
// Sin colores, logos ni formas de los planos de EFE, Red, la DTPR o el MTT:
// el Biotrén y los interurbanos llevan los colores curados del visor
// (route-identity.ts) y las micros urbanas van en gris, porque un corredor
// junta decenas de líneas de colores distintos.

import { BIOBIO_BRIDGES, biobioBridge, type BiobioBridgeId } from '../data/biobio-bridges.ts';
import { BIOTREN_IDENTITY, INTERURBAN_IDENTITY } from '../data/route-identity.ts';
import { DIAGRAM_SKELETON } from '../data/network-diagram-skeleton.generated.ts';
import { BOTTOM, CITY_IDS, DIAGRAM_NODES, LANDMARKS, STATION_LABEL_TEXT, TOP, WATER_LABELS, type LabelSide } from '../data/network-diagram-layout.ts';
import { bridgeCrossingText } from '../lib/bridge-crossings.ts';
import { decodeWay, type DiagramBiotrenLine, type DiagramCorridor, type DiagramInterurbanNetwork } from '../lib/network-diagram-data.ts';
import { alongGrid, SkeletonMatcher, type EdgeStep, type GridPoint } from '../lib/network-diagram-match.ts';
import type { LensPoint } from '../lib/diagram-lens.ts';
import {
  CARD_RADIUS,
  DIAGRAM_MIN_TEXT,
  DIAGRAM_PALETTES,
  H,
  INK,
  MUTED,
  PAPER,
  PIPE_EDGE,
  PIPE_FILL,
  SANS,
  TITLE_FONT,
  U,
  W,
  WATER_COLOR,
  WATER_LABEL_COLOR,
  activeScene,
  badge,
  captureScene,
  diagramTheme,
  esc,
  fmt,
  lineColor,
  northArrow,
  offsetPolyline,
  pathOf,
  posterFooter,
  posterHeader,
  sideLabel,
  text,
  textWidth,
  withDiagramTheme,
  wrapText,
  type DiagramBox,
  type DiagramScene,
  type DiagramStroke,
  type DiagramTheme,
  type Segment,
  type TextOptions,
} from './diagram-kit.ts';
import { DIAGRAM_VIEWS, diagramFiles, type DiagramView } from './network-diagram-files.ts';

export { DIAGRAM_VIEWS, diagramFiles, type DiagramView };

export interface NetworkDiagramData {
  /** De dónde salen los recorridos: la copia fija del GTFS de Transapp (`date`, ISO). */
  source: { label: string; url: string; date: string };
  /** Recorridos urbanos del GTFS (sin interurbanos). */
  urbanRoutes: number;
  /** Tramos del esqueleto con micros urbanas: recorridos hacia el lado que más tiene (el ancho) y sus códigos. */
  corridors: readonly DiagramCorridor[];
  /** Interurbanos por red («Interurbano Tomé»): códigos, tramos y dónde termina cada código. */
  interurban: readonly DiagramInterurbanNetwork[];
  /** Combinaciones con el Biotrén: un lugar y la estación a la que se camina (network-diagram-edges.ts). */
  interchanges: ReadonlyArray<{ node: string; station: string }>;
  /** Cada línea del Biotrén: sus tramos en orden, de qué lado va la vía y sus estaciones. */
  biotren: { L1: DiagramBiotrenLine; L2: DiagramBiotrenLine };
  /** Por puente del Biobío, los recorridos que lo cruzan (src/lib/bridge-crossings.ts). */
  bridges: ReadonlyArray<{ id: BiobioBridgeId; codes: readonly string[] }>;
}

export { DIAGRAM_MIN_TEXT, type DiagramBox, type DiagramStroke };

/** Subtítulo de cada afiche, bajo el título (DIAGRAM_VIEWS). */
const SUBTITLES: Record<DiagramView, string> = {
  red: 'Plano esquemático: Biotrén, corredores de micros urbanas e interurbanos',
  biotren: 'Plano esquemático: las líneas L1 y L2 y sus estaciones',
  urbanos: 'Plano esquemático: cuántos recorridos de micros urbanas van por cada calle',
  interurbanos: 'Plano esquemático: los recorridos interurbanos que salen de Concepción',
};

/** El afiche de la red entera. */
export const NETWORK_DIAGRAM_FILES = diagramFiles('red');

/** El afiche que se está dibujando (lo fija networkDiagramSvg). */
let view: DiagramView = 'red';
const showsBiotren = () => view === 'red' || view === 'biotren';
const showsCorridors = () => view === 'red' || view === 'urbanos';
const showsInterurban = () => view === 'red' || view === 'interurbanos';

const PIPE_CASING = 1.25;
const INTERURBAN_WIDTH = 4;
const BIOTREN_WIDTH = 5.5;
/** Aire entre el tubo y el Biotrén que va a su lado. */
const RAIL_GAP = 2;

/** Ancho del tubo de un corredor según cuántos recorridos urbanos lo hacen en un mismo sentido. */
export const PIPE_TIERS: ReadonlyArray<{ min: number; width: number; label: string }> = [
  { min: 30, width: 20, label: '30 o más' },
  { min: 20, width: 15, label: '20 a 29' },
  { min: 10, width: 11, label: '10 a 19' },
  { min: 4, width: 7, label: '4 a 9' },
  { min: 1, width: 4, label: '1 a 3' },
];

/**
 * Ancho del tubo en este plano, por categoría de PIPE_TIERS (las mismas del
 * plano sobre la ciudad). Más finos que allá: en la grilla del esqueleto las
 * calles van a un cuadro de distancia.
 */
const TUBE_WIDTHS = [13, 10.5, 8, 5.5, 3];

export function pipeWidth(routes: number): number {
  const tier = PIPE_TIERS.findIndex((t) => routes >= t.min);
  return TUBE_WIDTHS[tier < 0 ? PIPE_TIERS.length - 1 : tier];
}

/** Ancho de las calles sin micros, según cuánto las usan los autos (0 a 2). */
const ROAD_WIDTHS = [1.5, 2.5, 4];

const NETWORK_ORDER = ['Interurbano Santa Juana', 'Interurbano Lota', 'Interurbano Tomé'];

/** Color de una red interurbana: el de su primer código (la familia de color dice el corredor). */
function networkColor(codes: readonly string[]): string {
  const color = INTERURBAN_IDENTITY[codes[0]];
  return color ? lineColor(color) : MUTED;
}

/** Color de un código interurbano en el tema que se dibuja. */
function interurbanColor(code: string): string {
  const color = INTERURBAN_IDENTITY[code];
  return color ? lineColor(color) : MUTED;
}

// --- La grilla en la página ------------------------------------------------------

type XY = [number, number];
const SK = DIAGRAM_SKELETON;
const [COLS, ROWS] = SK.size;
/** Esquina de la grilla en la página: centrada entre la cabecera y el pie. */
const OX = Math.round((W - (COLS - 1) * U) / 2);
const OY = Math.round(TOP * U + ((BOTTOM - TOP) * U - (ROWS - 1) * U) / 2);
const at = (p: readonly [number, number]): XY => [OX + p[0] * U, OY + p[1] * U];

const MATCHER = new SkeletonMatcher(SK);
const PLACE_BY_ID = new Map(DIAGRAM_NODES.map((n) => [n.id, n]));

function place(id: string) {
  const n = PLACE_BY_ID.get(id);
  if (!n) throw new Error(`Plano: lugar desconocido ${id}`);
  return n;
}

/** Punto de la página de un lugar clave: su nudo del esqueleto. */
function placeXY(id: string): XY {
  const node = SK.places[id];
  if (node === undefined) throw new Error(`Plano: el lugar ${id} no tiene nudo en el esqueleto (npm run diagram:layout)`);
  return at(SK.nodes[node]);
}

/** Puntos de la grilla de un tramo en el sentido en que se recorre. */
const stepPath = (s: EdgeStep): GridPoint[] => (s.forward ? [...SK.edges[s.edge].path] : [...SK.edges[s.edge].path].reverse());
const stepStart = (s: EdgeStep) => (s.forward ? SK.edges[s.edge].a : SK.edges[s.edge].b);
const stepEnd = (s: EdgeStep) => (s.forward ? SK.edges[s.edge].b : SK.edges[s.edge].a);

/**
 * Lleva un punto en km del dibujo (con la lupa) a la grilla: el mismo
 * estiramiento que el esqueleto, con un ajuste lineal y lo que se aparta cada
 * nudo cercano. Sirve para lo que no está en el esqueleto (nombres del agua,
 * referencias).
 */
const warp = (() => {
  const pairs: Array<{ l: readonly [number, number]; g: GridPoint }> = [];
  const seen = new Set<number>();
  SK.edges.forEach((e) => {
    if (!e.line) return;
    for (const [n, l] of [
      [e.a, e.line[0]],
      [e.b, e.line[e.line.length - 1]],
    ] as const) {
      if (!seen.has(n)) {
        seen.add(n);
        pairs.push({ l, g: SK.nodes[n] });
      }
    }
  });
  // Mínimos cuadrados de g = A·(1, lx, ly), por coordenada.
  const m = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  const bx = [0, 0, 0];
  const by = [0, 0, 0];
  for (const { l, g } of pairs) {
    const v = [1, l[0], l[1]];
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 3; j++) m[i * 3 + j] += v[i] * v[j];
      bx[i] += v[i] * g[0];
      by[i] += v[i] * g[1];
    }
  }
  const solve = (b: number[]) => {
    const a = [...m];
    const x = [...b];
    for (let c = 0; c < 3; c++) {
      let p = c;
      for (let r = c + 1; r < 3; r++) if (Math.abs(a[r * 3 + c]) > Math.abs(a[p * 3 + c])) p = r;
      for (let k = 0; k < 3; k++) [a[c * 3 + k], a[p * 3 + k]] = [a[p * 3 + k], a[c * 3 + k]];
      [x[c], x[p]] = [x[p], x[c]];
      for (let r = 0; r < 3; r++) {
        if (r === c) continue;
        const f = a[r * 3 + c] / a[c * 3 + c];
        for (let k = 0; k < 3; k++) a[r * 3 + k] -= f * a[c * 3 + k];
        x[r] -= f * x[c];
      }
    }
    return x.map((v, i) => v / a[i * 3 + i]);
  };
  const ax = solve(bx);
  const ay = solve(by);
  const affine = (l: readonly [number, number]): XY => [ax[0] + ax[1] * l[0] + ax[2] * l[1], ay[0] + ay[1] * l[0] + ay[2] * l[1]];
  const residuals = pairs.map(({ l, g }) => {
    const f = affine(l);
    return [g[0] - f[0], g[1] - f[1]];
  });
  return (l: readonly [number, number]): XY => {
    const f = affine(l);
    const near = pairs.map((p, i) => ({ i, d: Math.hypot(p.l[0] - l[0], p.l[1] - l[1]) })).sort((a, b) => a.d - b.d).slice(0, 8);
    let wx = 0;
    let wy = 0;
    let ws = 0;
    for (const { i, d } of near) {
      const w = 1 / (d * d + 0.05);
      wx += w * residuals[i][0];
      wy += w * residuals[i][1];
      ws += w;
    }
    return [f[0] + wx / ws, f[1] + wy / ws];
  };
})();

const latLngXY = (p: readonly [number, number]): XY => at(warp(MATCHER.lens(p[0], p[1])));

// --- Lo ocupado: para poner rótulos donde no pisan nada ---------------------------------

interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

let taken: { segs: Array<[XY, XY, number]>; boxes: Box[]; discs: Array<[XY, number]> } = { segs: [], boxes: [], discs: [] };

/** El área del centro del plano que se dibuja: lo que queda debajo no se ve ni choca. */
let area: XY[] = [];

function insideArea(p: XY): boolean {
  let inside = false;
  for (let i = 0, j = area.length - 1; i < area.length; j = i++) {
    const [a, b] = [area[i], area[j]];
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}

/** Si un punto cae dentro del área del centro o a menos de `margin` de su borde. */
function nearArea(p: XY, margin: number): boolean {
  if (area.length < 3) return false;
  if (insideArea(p)) return true;
  for (let i = 0, j = area.length - 1; i < area.length; j = i++) {
    const [a, b] = [area[j], area[i]];
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    if (Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy) < margin) return true;
  }
  return false;
}

/** Los pedazos de una línea fuera del área del centro (cortados cada 2 puntos). */
function outsideArea(points: XY[]): XY[][] {
  if (area.length < 3) return [points];
  const pieces: XY[][] = [];
  let cur: XY[] = [];
  for (let i = 1; i < points.length; i++) {
    const [p, q] = [points[i - 1], points[i]];
    const steps = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 2));
    for (let k = 0; k <= steps; k++) {
      const r: XY = [p[0] + ((q[0] - p[0]) * k) / steps, p[1] + ((q[1] - p[1]) * k) / steps];
      if (insideArea(r)) {
        if (cur.length > 1) pieces.push(cur);
        cur = [];
      } else if (!cur.length || cur[cur.length - 1][0] !== r[0] || cur[cur.length - 1][1] !== r[1]) {
        cur.push(r);
      }
    }
  }
  if (cur.length > 1) pieces.push(cur);
  // Puntos seguidos en línea recta se juntan (siguen siendo segmentos rectos).
  return pieces.map((pc) => pc.filter((r, i) => i === 0 || i === pc.length - 1 || (pc[i + 1][0] - r[0]) * (r[1] - pc[i - 1][1]) !== (pc[i + 1][1] - r[1]) * (r[0] - pc[i - 1][0])));
}

function noteStroke(what: string, points: XY[], width: number, clip = true) {
  for (const piece of clip ? outsideArea(points) : [points]) {
    for (let i = 1; i < piece.length; i++) taken.segs.push([piece[i - 1], piece[i], width / 2]);
    activeScene()?.strokes.push({ what, points: piece, width });
  }
}

function noteDisc(what: string, c: XY, r: number) {
  taken.discs.push([c, r]);
  activeScene()?.discs.push({ what, at: c, r });
}

/** Distancia de un segmento a una caja (0 si se tocan). */
function segBoxDistance(a: XY, b: XY, box: Box): number {
  const inside = (p: XY) => p[0] >= box.x0 && p[0] <= box.x1 && p[1] >= box.y0 && p[1] <= box.y1;
  if (inside(a) || inside(b)) return 0;
  const corners: XY[] = [
    [box.x0, box.y0],
    [box.x1, box.y0],
    [box.x1, box.y1],
    [box.x0, box.y1],
  ];
  const cross = (o: XY, p: XY, q: XY) => (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0]);
  for (let i = 0; i < 4; i++) {
    const [c, d] = [corners[i], corners[(i + 1) % 4]];
    if (cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0) return 0;
  }
  const pointSeg = (p: XY, u: XY, v: XY) => {
    const [dx, dy] = [v[0] - u[0], v[1] - u[1]];
    const len = dx * dx + dy * dy;
    const t = len ? Math.max(0, Math.min(1, ((p[0] - u[0]) * dx + (p[1] - u[1]) * dy) / len)) : 0;
    return Math.hypot(p[0] - u[0] - t * dx, p[1] - u[1] - t * dy);
  };
  const boxPoint = (p: XY) => Math.hypot(Math.max(box.x0 - p[0], 0, p[0] - box.x1), Math.max(box.y0 - p[1], 0, p[1] - box.y1));
  return Math.min(boxPoint(a), boxPoint(b), ...corners.map((c) => pointSeg(c, a, b)));
}

const PAD = 3;
/** El rectángulo útil de la página para rótulos: entre la cabecera y el pie, con margen. */
const PAGE: Box = { x0: 2 * U, y0: TOP * U + 6, x1: W - 2 * U, y1: BOTTOM * U - 6 };

function isFree(boxes: Box[], pad = PAD): boolean {
  for (const b of boxes) {
    if (b.x0 < PAGE.x0 || b.x1 > PAGE.x1 || b.y0 < PAGE.y0 || b.y1 > PAGE.y1) return false;
    // Nada encima del área del centro: ni tocando su borde ni adentro.
    if (area.length >= 3) {
      if (insideArea([(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2])) return false;
      for (let i = 0, j = area.length - 1; i < area.length; j = i++) if (segBoxDistance(area[j], area[i], b) < pad) return false;
    }
    for (const o of taken.boxes) if (b.x0 < o.x1 + pad && o.x0 < b.x1 + pad && b.y0 < o.y1 + pad && o.y0 < b.y1 + pad) return false;
    for (const [c, r] of taken.discs) {
      const d = Math.hypot(Math.max(b.x0 - c[0], 0, c[0] - b.x1), Math.max(b.y0 - c[1], 0, c[1] - b.y1));
      if (d < r + pad) return false;
    }
    for (const [p, q, r] of taken.segs) {
      if (Math.max(p[0], q[0]) + r + pad < b.x0 || Math.min(p[0], q[0]) - r - pad > b.x1) continue;
      if (Math.max(p[1], q[1]) + r + pad < b.y0 || Math.min(p[1], q[1]) - r - pad > b.y1) continue;
      if (segBoxDistance(p, q, b) < r + pad) return false;
    }
  }
  return true;
}

/** Cajas de un rótulo de sideLabel (las mismas que anota text() en la escena). */
function sideLabelBoxes(p: XY, side: LabelSide, content: string, gap: number, o: TextOptions): Box[] {
  const lines = content.split('\n');
  const lh = o.size * 1.15;
  const block = o.size * 0.72 + lh * (lines.length - 1);
  const dx = side.includes('e') ? gap : side.includes('w') ? -gap : 0;
  const anchor = side.includes('e') ? 'start' : side.includes('w') ? 'end' : 'middle';
  let top: number;
  if (side === 'n' || side === 'ne' || side === 'nw') top = p[1] - gap - block;
  else if (side === 's' || side === 'se' || side === 'sw') top = p[1] + gap;
  else top = p[1] - block / 2;
  const diag = side.length === 2 ? gap * 0.3 : 0;
  const x = p[0] + dx - (side.includes('w') ? diag : -diag) * (side.length === 2 ? 1 : 0);
  const y = top + o.size * 0.72;
  return lines.map((line, i) => {
    const w = textWidth(line, o.size, o.weight);
    const x0 = anchor === 'middle' ? x - w / 2 : anchor === 'end' ? x - w : x;
    const base = y + lh * i;
    return { x0, y0: base - o.size * 0.74, x1: x0 + w, y1: base + o.size * 0.22 };
  });
}

const SIDES: LabelSide[] = ['e', 'w', 'n', 's', 'ne', 'nw', 'se', 'sw'];

/** Distancias extra (en puntos) a las que se prueba un rótulo con línea guía, si no cabe al lado. */
const LEADER_STEPS = [24, 38, 54, 72];

/**
 * Rótulo junto a un punto en el primer lado libre (y si ninguno, un poco más
 * lejos). Si tampoco, más lejos con una línea guía fina hasta el punto, que no
 * cruza otro rótulo. Devuelve el SVG y sus cajas, o null si no cabe.
 */
/** Separaciones extra (en puntos) a las que se prueba un rótulo al lado, sin línea guía. */
const NEAR_STEPS = [0, 6, 14];

/** En cuántos lugares cabe un rótulo al lado de su punto, sin línea guía, con lo que ya hay. */
function freeSpots(p: XY, content: string, gap: number, o: TextOptions, sides = SIDES): number {
  let n = 0;
  for (const extra of NEAR_STEPS) for (const side of sides) if (isFree(sideLabelBoxes(p, side, content, gap + extra, o))) n++;
  return n;
}

/** Y más lejos, solo para los que no cupieron con todo lo demás ya puesto. */
const FAR_LEADER_STEPS = [96, 124, 156];

function placeLabel(p: XY, content: string, gap: number, o: TextOptions, sides = SIDES, leaders = true, steps = LEADER_STEPS): { svg: string; boxes: Box[] } | null {
  for (const extra of NEAR_STEPS) {
    for (const side of sides) {
      const boxes = sideLabelBoxes(p, side, content, gap + extra, o);
      if (!isFree(boxes)) continue;
      taken.boxes.push(...boxes);
      return { svg: sideLabel(p, side, content, gap + extra, o), boxes };
    }
  }
  if (!leaders) return null;
  for (const extra of steps) {
    for (const side of sides) {
      const boxes = sideLabelBoxes(p, side, content, gap + extra, o);
      if (!isFree(boxes)) continue;
      const all = { x0: Math.min(...boxes.map((b) => b.x0)), y0: Math.min(...boxes.map((b) => b.y0)), x1: Math.max(...boxes.map((b) => b.x1)), y1: Math.max(...boxes.map((b) => b.y1)) };
      const to: XY = [Math.max(all.x0 - 3, Math.min(p[0], all.x1 + 3)), Math.max(all.y0 - 3, Math.min(p[1], all.y1 + 3))];
      const len = Math.hypot(to[0] - p[0], to[1] - p[1]);
      const from: XY = [p[0] + ((to[0] - p[0]) * Math.min(gap * 0.7, len)) / len, p[1] + ((to[1] - p[1]) * Math.min(gap * 0.7, len)) / len];
      if (taken.boxes.some((b) => segBoxDistance(from, to, b) < 2)) continue;
      taken.boxes.push(...boxes);
      noteStroke('línea guía', [from, to], 1, false);
      return {
        svg: `<path d="M${fmt(from[0])} ${fmt(from[1])}L${fmt(to[0])} ${fmt(to[1])}" stroke="${MUTED}" stroke-width="1"/>` + sideLabel(p, side, content, gap + extra, o),
        boxes,
      };
    }
  }
  return null;
}

// --- Qué se dibuja en cada tramo ---------------------------------------------------

interface EdgeUse {
  /** Recorridos urbanos (ancho). */
  routes: number;
  /** Redes interurbanas que pasan, en el orden de NETWORK_ORDER. */
  nets: string[];
}

function edgeUses(data: NetworkDiagramData): Map<number, EdgeUse> {
  const uses = new Map<number, EdgeUse>();
  const get = (e: number) => uses.get(e) ?? (uses.set(e, { routes: 0, nets: [] }), uses.get(e)!);
  if (showsCorridors()) for (const c of data.corridors) get(c.edge).routes = c.routes;
  if (showsInterurban()) {
    for (const net of sortedNetworks(data)) for (const e of net.edges) get(e).nets.push(net.network);
  }
  return uses;
}

function sortedNetworks(data: NetworkDiagramData) {
  return [...data.interurban].sort((a, b) => NETWORK_ORDER.indexOf(a.network) - NETWORK_ORDER.indexOf(b.network));
}

/** Ancho del tubo de un tramo: el de sus micros, y al menos lo que ocupan los interurbanos que van por dentro. */
function tubeWidth(u: EdgeUse | undefined): number {
  if (!u) return 0;
  const inner = u.nets.length ? u.nets.length * (INTERURBAN_WIDTH + 1) + 1 : 0;
  return u.routes ? Math.max(pipeWidth(u.routes), inner) : 0;
}

/** Lo que ocupa un tramo a cada lado de su eje (tubo o interurbanos solos). */
function halfWidth(u: EdgeUse | undefined): number {
  if (!u) return 0;
  const tube = tubeWidth(u);
  if (tube) return tube / 2 + PIPE_CASING;
  return u.nets.length ? (u.nets.length * (INTERURBAN_WIDTH + 1)) / 2 : 0;
}

// --- Piezas ------------------------------------------------------------------------

/** Tramos de un conjunto encadenados donde no hay cruce: caminos para dibujar de corrido. */
function chainSteps(edges: Iterable<number>): EdgeStep[][] {
  const set = new Set(edges);
  const adj = new Map<number, number[]>();
  for (const e of set) {
    const { a, b } = SK.edges[e];
    adj.set(a, [...(adj.get(a) ?? []), e]);
    adj.set(b, [...(adj.get(b) ?? []), e]);
  }
  const used = new Set<number>();
  const chains: EdgeStep[][] = [];
  const walk = (start: number, first: number) => {
    const chain: EdgeStep[] = [];
    let node = start;
    let e = first;
    for (;;) {
      used.add(e);
      const forward = SK.edges[e].a === node;
      chain.push({ edge: e, forward });
      node = forward ? SK.edges[e].b : SK.edges[e].a;
      const next = (adj.get(node) ?? []).filter((x) => !used.has(x));
      if ((adj.get(node) ?? []).length !== 2 || next.length !== 1) break;
      e = next[0];
    }
    chains.push(chain);
  };
  const ends = [...adj].filter(([, es]) => es.length !== 2).map(([n]) => n);
  for (const n of ends) for (const e of adj.get(n)!) if (!used.has(e)) walk(n, e);
  for (const e of set) if (!used.has(e)) walk(SK.edges[e].a, e);
  return chains;
}

/** Segmentos de un camino de tramos con un corrimiento por tramo (a la izquierda del sentido de avance, en pantalla). */
function waySegments(steps: readonly EdgeStep[], offsetOf: (s: EdgeStep, i: number) => number): Segment[] {
  const segs: Segment[] = [];
  steps.forEach((s, i) => {
    const pts = stepPath(s).map(at);
    const offset = offsetOf(s, i);
    for (let k = 1; k < pts.length; k++) segs.push({ from: pts[k - 1], to: pts[k], offset });
  });
  return segs;
}

/**
 * El mar: la costa del esqueleto es un camino de la punta de arriba (Dichato)
 * a la de abajo (Lota), con el mar al poniente. Se recorre dejando el mar a la
 * derecha (en cada cruce, el giro más a la derecha, así sigue la orilla aunque
 * dos costas se toquen, como en el cuello de Talcahuano) y se cierra por fuera
 * de la página.
 */
function seaPolygons(): XY[][] {
  const adj = new Map<number, number[]>();
  SK.edges.forEach((e, i) => {
    if (e.kind !== 'coast') return;
    adj.set(e.a, [...(adj.get(e.a) ?? []), i]);
    adj.set(e.b, [...(adj.get(e.b) ?? []), i]);
  });
  const ends = [...adj].filter(([, es]) => es.length === 1).map(([n]) => n);
  if (ends.length !== 2) throw new Error(`Plano: la costa del esqueleto debe tener dos puntas (tiene ${ends.length})`);
  ends.sort((a, b) => SK.nodes[a][1] - SK.nodes[b][1]);
  const [first, last] = ends;
  let pts: GridPoint[] = [SK.nodes[first]];
  let node = first;
  let step: EdgeStep = { edge: adj.get(first)![0], forward: SK.edges[adj.get(first)![0]].a === first };
  const dir = (a: GridPoint, b: GridPoint) => {
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const len = Math.hypot(dx, dy);
    return [dx / len, dy / len] as const;
  };
  for (let guard = 0; guard < 4 * SK.edges.length; guard++) {
    const path = stepPath(step);
    pts = [...pts, ...path.slice(1)];
    node = stepEnd(step);
    if (node === last) break;
    const din = dir(path[path.length - 2], path[path.length - 1]);
    let best: { step: EdgeStep; turn: number } | null = null;
    for (const e of adj.get(node)!) {
      for (const forward of [true, false]) {
        const cand: EdgeStep = { edge: e, forward };
        if (stepStart(cand) !== node || (e === step.edge && forward !== step.forward)) continue;
        const cp = stepPath(cand);
        const dout = dir(cp[0], cp[1]);
        // En la pantalla (y hacia abajo), cruz positiva es giro a la derecha.
        const turn = Math.atan2(din[0] * dout[1] - din[1] * dout[0], din[0] * dout[0] + din[1] * dout[1]);
        if (!best || turn > best.turn) best = { step: cand, turn };
      }
    }
    if (!best) throw new Error('Plano: la costa del esqueleto se corta');
    step = best.step;
  }
  if (node !== last) throw new Error('Plano: la costa del esqueleto no llega de una punta a la otra');
  const far = -OX / U - 2;
  const frame: GridPoint[] = [
    [pts[pts.length - 1][0], ROWS + 20],
    [far, ROWS + 20],
    [far, -20],
    [pts[0][0], -20],
  ];
  return [[...pts, ...frame].map(at)];
}

function waterSvg(): string {
  const sea = seaPolygons()
    .map((poly) => `<path d="${pathOf(poly)}Z" fill="${WATER_COLOR}" stroke="${WATER_COLOR}" stroke-width="2" stroke-linejoin="round"/>`)
    .join('');
  const river = SK.edges.map((e, i) => ({ e, i })).filter(({ e }) => e.kind === 'river');
  const rivers = chainSteps(river.map((r) => r.i))
    .map((chain) => {
      let pts: GridPoint[] = [];
      for (const s of chain) pts = pts.length ? [...pts, ...stepPath(s).slice(1)] : stepPath(s);
      return `<path d="${pathOf(pts.map(at))}" fill="none" stroke="${WATER_COLOR}" stroke-width="${fmt(RIVER_WIDTH)}" stroke-linejoin="round" stroke-linecap="round"/>`;
    })
    .join('');
  return `<g aria-hidden="true">${sea}${rivers}</g>`;
}

const RIVER_WIDTH = 1.3 * U;

/** Calles del esqueleto sin nada que dibujar en este plano: el fondo, según cuánto las usan los autos. */
/**
 * Calles de fondo (sin micros en esta vista) que se dibujan: no las que quedan
 * colgando, sin seguir a otra calle ni llegar a un lugar clave, que no llevan
 * a ninguna parte en el plano.
 */
function backgroundRoads(uses: Map<number, EdgeUse>, railEdges: Set<number>, places: readonly string[]): Set<number> {
  const shownRail = showsBiotren() ? railEdges : new Set<number>();
  const bg = new Set(SK.edges.flatMap((e, i) => (e.kind === 'road' && !uses.has(i) && !shownRail.has(i) ? [i] : [])));
  const placeNodes = new Set(places.map((id) => SK.places[id]));
  const degree = new Map<number, number>();
  const bump = (n: number, d: number) => degree.set(n, (degree.get(n) ?? 0) + d);
  for (const [i, e] of SK.edges.entries()) {
    if (e.kind !== 'road' && e.kind !== 'rail') continue;
    if (!bg.has(i) && !uses.has(i) && !shownRail.has(i)) continue;
    bump(e.a, 1);
    bump(e.b, 1);
  }
  for (let changed = true; changed; ) {
    changed = false;
    for (const i of bg) {
      const e = SK.edges[i];
      const loose = [e.a, e.b].some((n) => degree.get(n) === 1 && !placeNodes.has(n));
      if (!loose) continue;
      bg.delete(i);
      bump(e.a, -1);
      bump(e.b, -1);
      changed = true;
    }
  }
  return bg;
}

function roadsSvg(uses: Map<number, EdgeUse>, railEdges: Set<number>, places: readonly string[]): string {
  const color = DIAGRAM_PALETTES[diagramTheme()].rule;
  const shown = backgroundRoads(uses, railEdges, places);
  return SK.edges
    .map((e, i) => {
      if (!shown.has(i)) return '';
      const w = ROAD_WIDTHS[e.level ?? 0];
      return `<path d="${pathOf(e.path.map(at))}" stroke="${color}" stroke-width="${w}"/>`;
    })
    .join('');
}

function corridorsSvg(uses: Map<number, EdgeUse>): string {
  const casing: string[] = [];
  const fill: string[] = [];
  for (const [e, u] of uses) {
    const w = tubeWidth(u);
    if (!w) continue;
    const pts = SK.edges[e].path.map(at);
    noteStroke(`tramo ${e}`, pts, w + 2 * PIPE_CASING);
    const d = pathOf(pts);
    casing.push(`<path d="${d}" stroke="${PIPE_EDGE}" stroke-width="${fmt(w + 2 * PIPE_CASING)}"/>`);
    fill.push(`<path d="${d}" stroke="${PIPE_FILL}" stroke-width="${fmt(w)}"/>`);
  }
  return casing.join('') + fill.join('');
}

function interurbanSvg(data: NetworkDiagramData, uses: Map<number, EdgeUse>): string {
  if (!showsInterurban()) return '';
  const out: string[] = [];
  for (const net of sortedNetworks(data)) {
    for (const chain of chainSteps(net.edges)) {
      const segs = waySegments(chain, (s) => {
        const nets = uses.get(s.edge)?.nets ?? [net.network];
        const slot = (nets.indexOf(net.network) - (nets.length - 1) / 2) * (INTERURBAN_WIDTH + 1);
        return s.forward ? slot : -slot;
      });
      const pts = offsetPolyline(segs, { octilinear: true });
      noteStroke(`interurbano ${net.network}`, pts, INTERURBAN_WIDTH);
      out.push(`<path d="${pathOf(pts)}" stroke="${networkColor(net.codes)}" stroke-width="${INTERURBAN_WIDTH}"/>`);
    }
  }
  return out.join('');
}

/** Tramos por donde va el Biotrén en este plano. */
function railEdgesOf(data: NetworkDiagramData): Set<number> {
  return new Set([...decodeWay(data.biotren.L1.way), ...decodeWay(data.biotren.L2.way)].map((s) => s.edge));
}

/**
 * Línea del Biotrén de corrido: al lado del tubo, del lado donde va la vía de
 * verdad (si no se sabe, del mismo lado que venía); sola, por el eje. La L2
 * va por fuera de la L1 donde comparten tramo.
 */
/** Cuántas celdas a cada lado se miran para decidir de qué lado del tubo va la vía. */
const SIDE_WINDOW = 6;

/**
 * El lado de la vía en cada tramo, suavizado: el que más largo suma a menos
 * de SIDE_WINDOW celdas antes y después (pesado por largo). Así la línea no
 * cruza el tubo de ida y vuelta por un tramo corto donde la vía real se
 * cambia de vereda un momento.
 */
function smoothSides(steps: readonly EdgeStep[], sides: readonly number[]): number[] {
  const lens = steps.map((st) => {
    const p = SK.edges[st.edge].path;
    return p.slice(1).reduce((sum, q, i) => sum + Math.hypot(q[0] - p[i][0], q[1] - p[i][1]), 0);
  });
  const mid: number[] = [];
  lens.reduce((acc, l, i) => ((mid[i] = acc + l / 2), acc + l), 0);
  return steps.map((_, i) => {
    let sum = 0;
    for (let j = 0; j < steps.length; j++) {
      const gap = Math.abs(mid[j] - mid[i]) - (lens[i] + lens[j]) / 2;
      if (gap <= SIDE_WINDOW) sum += sides[j] * lens[j];
    }
    return Math.sign(sum);
  });
}

function biotrenLine(data: NetworkDiagramData, line: 'L1' | 'L2', uses: Map<number, EdgeUse>): XY[] {
  const steps = decodeWay(data.biotren[line].way);
  const sides = smoothSides(steps, data.biotren[line].sides);
  const l1 = new Set(decodeWay(data.biotren.L1.way).map((s) => s.edge));
  let last = 1;
  return offsetPolyline(
    waySegments(steps, (s, i) => {
      const u = uses.get(s.edge);
      const outer = line === 'L2' && l1.has(s.edge) ? BIOTREN_WIDTH + 1 : 0;
      const half = halfWidth(u);
      if (!half && !outer) return 0;
      const side = sides[i] || last;
      last = side;
      const dist = (half ? half + RAIL_GAP + BIOTREN_WIDTH / 2 : 0) + outer;
      // offsetPolyline corre a la derecha en pantalla; el lado es a la izquierda del avance.
      return -side * dist;
    }),
    { octilinear: true },
  );
}

function biotrenSvg(lines: Record<'L1' | 'L2', XY[]>): string {
  if (!showsBiotren()) return '';
  return (['L1', 'L2'] as const)
    .map((line) => {
      noteStroke(`Biotrén ${line}`, lines[line], BIOTREN_WIDTH);
      return `<path d="${pathOf(lines[line])}" stroke="${lineColor(BIOTREN_IDENTITY[line])}" stroke-width="${BIOTREN_WIDTH}"/>`;
    })
    .join('');
}

/** El punto de una línea dibujada más cerca de `p`. */
function nearestOn(points: XY[], p: XY): XY {
  let best: { d: number; q: XY } = { d: Infinity, q: points[0] };
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]];
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const len = dx * dx + dy * dy;
    const t = len ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len)) : 0;
    const q: XY = [a[0] + dx * t, a[1] + dy * t];
    const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (d < best.d) best = { d, q };
  }
  return best.q;
}

/** Estaciones en la línea dibujada: nombre, punto y si es de las dos líneas. */
function stationPoints(data: NetworkDiagramData, lines: Record<'L1' | 'L2', XY[]>) {
  const out = new Map<string, { xy: XY; line: 'L1' | 'L2'; shared: boolean }>();
  for (const line of ['L1', 'L2'] as const) {
    for (const s of data.biotren[line].stations) {
      const prev = out.get(s.name);
      if (prev) {
        // De las dos líneas (Concepción): entre las dos.
        const q = nearestOn(lines[line], at(s.xy));
        out.set(s.name, { xy: [(prev.xy[0] + q[0]) / 2, (prev.xy[1] + q[1]) / 2], line: prev.line, shared: true });
        continue;
      }
      out.set(s.name, { xy: nearestOn(lines[line], at(s.xy)), line, shared: false });
    }
  }
  return out;
}

const STATION_R = 5;
const SHARED_STATION_R = 8.5;
const PLACE_R = 6.5;

function stationDiscsSvg(stations: ReturnType<typeof stationPoints>): string {
  if (!showsBiotren()) return '';
  return [...stations]
    .map(([name, s]) => {
      const r = s.shared ? SHARED_STATION_R : STATION_R;
      noteDisc(name, s.xy, r + 1.25);
      return s.shared
        ? `<circle cx="${fmt(s.xy[0])}" cy="${fmt(s.xy[1])}" r="${r}" fill="${PAPER}" stroke="${INK}" stroke-width="3"/>`
        : `<circle cx="${fmt(s.xy[0])}" cy="${fmt(s.xy[1])}" r="${r}" fill="${PAPER}" stroke="${lineColor(BIOTREN_IDENTITY[s.line])}" stroke-width="2.5"/>`;
    })
    .join('');
}

/** Lugares clave que se dibujan: todos en la red; en un medio, solo los que toca. */
function visiblePlaces(data: NetworkDiagramData, uses: Map<number, EdgeUse>): string[] {
  // Solo los lugares que el esqueleto trae como nudo (los demás no tienen dónde ir).
  const ids = DIAGRAM_NODES.filter((n) => !n.junction && n.id !== 'centro' && n.id in SK.places).map((n) => n.id);
  if (view === 'red') return ids;
  if (view === 'biotren') return [];
  const nodes = new Set<number>();
  for (const e of uses.keys()) nodes.add(SK.edges[e].a).add(SK.edges[e].b);
  const termini = new Set(data.interurban.flatMap((n) => n.termini.map((t) => t.node)));
  return ids.filter((id) => nodes.has(SK.places[id]) || (showsInterurban() && termini.has(id)));
}

function placeDiscsSvg(ids: string[]): string {
  return ids
    .map((id) => {
      const p = placeXY(id);
      noteDisc(id, p, PLACE_R + 1.25);
      return `<circle cx="${fmt(p[0])}" cy="${fmt(p[1])}" r="${PLACE_R}" fill="${PAPER}" stroke="${INK}" stroke-width="2.5"/>`;
    })
    .join('');
}

/** Envolvente convexa (cadena monótona), en el sentido de las agujas en la pantalla. */
function convexHull(points: XY[]): XY[] {
  const pts = [...new Map(points.map((p) => [`${p[0]},${p[1]}`, p])).values()].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (pts.length < 3) return pts;
  const cross = (o: XY, a: XY, b: XY) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list: XY[]) => {
    const out: XY[] = [];
    for (const p of list) {
      while (out.length >= 2 && cross(out[out.length - 2], out[out.length - 1], p) <= 0) out.pop();
      out.push(p);
    }
    out.pop();
    return out;
  };
  return [...half(pts), ...half([...pts].reverse())];
}

/** Dónde quedó cada nudo antes del esquema (coordenadas de la lupa): las puntas de sus tramos. */
const NODE_LENS = (() => {
  const out = new Map<number, Readonly<LensPoint>>();
  for (const e of SK.edges) {
    if (e.kind !== 'road' && e.kind !== 'rail') continue;
    if (!e.line?.length) continue;
    out.set(e.a, e.line[0]);
    out.set(e.b, e.line[e.line.length - 1]);
  }
  return out;
})();

/** Largo acumulado de una línea, punto por punto. */
function cumulative(pts: ReadonlyArray<readonly [number, number]>): number[] {
  const out = [0];
  for (let i = 1; i < pts.length; i++) out.push(out[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  return out;
}

/** El punto de una línea a cierto largo desde su comienzo. */
function pointAt(pts: ReadonlyArray<readonly [number, number]>, cum: number[], d: number): GridPoint {
  let i = 1;
  while (i < pts.length - 1 && cum[i] < d) i++;
  const seg = cum[i] - cum[i - 1] || 1;
  const t = Math.max(0, Math.min(1, (d - cum[i - 1]) / seg));
  return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t];
}

/** Margen del área del centro alrededor de sus nudos, en celdas. */
const CENTRO_MARGIN = 0.75;

/**
 * El centro como área: los nudos del esqueleto que caen dentro del damero
 * (Los Carrera, Prat, Chacabuco y Paicaví) y los tramos entre ellos, con un
 * margen. Así su forma sale del esquema y no de las esquinas reales.
 */
function centroPolygon(): XY[] {
  const centro = place('centro');
  const outline = (centro.outline ?? []).map(([lat, lng]) => MATCHER.lens(lat, lng));
  const inside = (p: Readonly<LensPoint>) => {
    let hit = false;
    for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
      const [a, b] = [outline[i], outline[j]];
      if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) hit = !hit;
    }
    return hit;
  };
  let nodes = [...NODE_LENS].filter(([, p]) => inside(p)).map(([n]) => n);
  if (!nodes.length) {
    const c = MATCHER.lens(centro.at[0], centro.at[1]);
    nodes = [[...NODE_LENS].sort(([, p], [, q]) => Math.hypot(p[0] - c[0], p[1] - c[1]) - Math.hypot(q[0] - c[0], q[1] - c[1]))[0][0]];
  }
  const grid: GridPoint[] = nodes.map((n) => SK.nodes[n]);
  // También el pedazo de cada calle que va por dentro del damero, aunque sus
  // cruces queden afuera: el punto del esquema a la misma fracción del largo.
  for (const e of SK.edges) {
    if ((e.kind !== 'road' && e.kind !== 'rail') || !e.line?.length || e.path.length < 2) continue;
    const lens = cumulative(e.line);
    const path = cumulative(e.path);
    for (let i = 0; i < e.line.length; i++) {
      if (!inside(e.line[i])) continue;
      grid.push(pointAt(e.path, path, (lens[i] / (lens[lens.length - 1] || 1)) * path[path.length - 1]));
    }
  }
  // Octágono de lados a 0, 45 y 90 grados que encierra todo, con margen: el área
  // tiene la forma del resto del esquema.
  const m = CENTRO_MARGIN;
  const ext = (f: (g: GridPoint) => number) => [Math.min(...grid.map(f)), Math.max(...grid.map(f))];
  const [x0, x1] = ext((g) => g[0]).map((v, i) => v + (i ? m : -m));
  const [y0, y1] = ext((g) => g[1]).map((v, i) => v + (i ? m : -m));
  const r2 = Math.SQRT2 * m;
  const [s0, s1] = ext((g) => g[0] + g[1]).map((v, i) => v + (i ? r2 : -r2));
  const [d0, d1] = ext((g) => g[0] - g[1]).map((v, i) => v + (i ? r2 : -r2));
  const corners: GridPoint[] = [
    [s0 - y0, y0], [d1 + y0, y0], // arriba
    [x1, x1 - d1], [x1, s1 - x1], // derecha
    [s1 - y1, y1], [d0 + y1, y1], // abajo
    [x0, x0 - d0], [x0, s0 - x0], // izquierda
  ];
  return convexHull(corners.map((g) => at([Math.max(x0, Math.min(x1, g[0])), Math.max(y0, Math.min(y1, g[1]))])));
}

function centroSvg(): { svg: string; poly: XY[] } {
  if (view === 'biotren') return { svg: '', poly: [] };
  const poly = area;
  noteStroke('borde centro', [...poly, poly[0]], 2.5, false);
  return {
    svg: `<path d="${pathOf(poly)}Z" fill="${PAPER}" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round"/>`,
    poly,
  };
}

const placeStyle = (id: string): TextOptions =>
  CITY_IDS.has(id) ? { size: 21, weight: 700, halo: PAPER } : { size: 17, weight: 600, halo: PAPER };

const sameName = (a: string, b: string) => a.replace(/\n/g, ' ').toLowerCase() === b.replace(/\n/g, ' ').toLowerCase();

/** Separación del rótulo de un punto: más si le llega un tubo ancho. */
function labelGap(p: XY): number {
  let widest = 0;
  for (const [a, b, r] of taken.segs) {
    if (Math.hypot(a[0] - p[0], a[1] - p[1]) < 1 || Math.hypot(b[0] - p[0], b[1] - p[1]) < 1) widest = Math.max(widest, r);
  }
  return Math.max(11, widest + 5);
}

/** Puentes: nudos donde una calle o la vía cruza el río, con el puente que es. */
/**
 * Dónde cruza cada puente el río en el esqueleto: los nudos del río donde
 * llega una calle (o la vía, para el ferroviario, que no tiene eje). Cada
 * puente toma el cruce más cerca de su tablero (el eje entero, no su mitad: el
 * río del esqueleto va por el cauce y el puente es largo), de a pares, los más
 * cercanos primero.
 */
function bridgeCrossings(): Array<{ id: BiobioBridgeId; node: number }> {
  const river = new Set<number>();
  const kinds = new Map<number, Set<string>>();
  SK.edges.forEach((e) => {
    if (e.kind === 'river') {
      river.add(e.a).add(e.b);
    } else if (e.kind === 'road' || e.kind === 'rail') {
      for (const n of [e.a, e.b]) kinds.set(n, (kinds.get(n) ?? new Set()).add(e.kind));
    }
  });
  const crossings = [...river].filter((n) => kinds.has(n) && NODE_LENS.has(n));
  const segDist = (p: Readonly<LensPoint>, a: Readonly<LensPoint>, b: Readonly<LensPoint>) => {
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
  };
  const pairs: Array<{ id: BiobioBridgeId; node: number; d: number }> = [];
  for (const b of BIOBIO_BRIDGES) {
    for (const n of crossings) {
      const p = NODE_LENS.get(n)!;
      if (b.axis) {
        if (!kinds.get(n)!.has('road')) continue;
        pairs.push({ id: b.id, node: n, d: segDist(p, MATCHER.lens(...b.axis[0]), MATCHER.lens(...b.axis[1])) });
      } else if (kinds.get(n)!.has('rail')) {
        pairs.push({ id: b.id, node: n, d: 0 });
      }
    }
  }
  const out: Array<{ id: BiobioBridgeId; node: number }> = [];
  const done = new Set<string | number>();
  for (const pair of pairs.sort((a, b) => a.d - b.d)) {
    if (pair.d > 1.5 || done.has(pair.id) || done.has(pair.node)) continue;
    done.add(pair.id).add(pair.node);
    out.push(pair);
  }
  return out;
}

const BRIDGE_MARKER_R = 10;

/** Número de un puente: un disco del color de los rótulos del agua. */
function bridgeMarker(x: number, y: number, n: number): string {
  return (
    `<circle cx="${fmt(x)}" cy="${fmt(y)}" r="${BRIDGE_MARKER_R}" fill="${WATER_LABEL_COLOR}" stroke="${PAPER}" stroke-width="1.5"/>` +
    text(x, y + DIAGRAM_MIN_TEXT * 0.36, String(n), { size: DIAGRAM_MIN_TEXT, weight: 700, fill: PAPER, anchor: 'middle' })
  );
}

/** Los números de los puentes, en el río junto a cada cruce, donde no pisan nada. */
function bridgeMarkersSvg(): string {
  const order = BIOBIO_BRIDGES.map((b) => b.id);
  return bridgeCrossings()
    .map(({ id, node }) => {
      const c = at(SK.nodes[node]);
      // Por el río, a uno a tres cuadros del cruce, hacia un lado o el otro.
      const rivers = SK.edges.filter((x) => x.kind === 'river' && (x.a === node || x.b === node));
      const paths = rivers.map((x) => (x.a === node ? [...x.path] : [...x.path].reverse()));
      for (const dist of [1.4, 2.2, 3]) {
        for (const path of paths) {
          const len = path.slice(1).reduce((sum, q, i) => sum + Math.hypot(q[0] - path[i][0], q[1] - path[i][1]), 0);
          if (len < dist) continue;
          const m = at(alongGrid(path, dist / len));
          const box = { x0: m[0] - BRIDGE_MARKER_R, y0: m[1] - BRIDGE_MARKER_R, x1: m[0] + BRIDGE_MARKER_R, y1: m[1] + BRIDGE_MARKER_R };
          if (!isFree([box], 1)) continue;
          noteDisc(`puente ${biobioBridge(id).name}`, m, BRIDGE_MARKER_R);
          return bridgeMarker(m[0], m[1], order.indexOf(id) + 1);
        }
      }
      noteDisc(`puente ${biobioBridge(id).name}`, c, BRIDGE_MARKER_R);
      return bridgeMarker(c[0], c[1], order.indexOf(id) + 1);
    })
    .join('');
}

/** Ancho de la parte de los puentes en la leyenda, y de su texto. */
const BRIDGE_KEY_WIDTH = 240;
const BRIDGE_KEY_TEXT_WIDTH = BRIDGE_KEY_WIDTH - 2 * BRIDGE_MARKER_R - 6;

/** Quiénes cruzan un puente, como lo dice su clave (en renglones que caben). */
export function bridgeCrossingLines(data: NetworkDiagramData, id: BiobioBridgeId): string {
  const codes = data.bridges.find((b) => b.id === id)?.codes ?? [];
  return wrapText(bridgeCrossingText(codes, biobioBridge(id).otherwise), DIAGRAM_MIN_TEXT, BRIDGE_KEY_TEXT_WIDTH);
}

/** Combinaciones con el Biotrén: del disco del lugar al de la estación. */
function interchangesSvg(data: NetworkDiagramData, stations: ReturnType<typeof stationPoints>, places: Set<string>): string {
  if (view !== 'red') return '';
  return data.interchanges
    .map(({ node: id, station: name }) => {
      const s = stations.get(name);
      if (!s || !places.has(id)) return '';
      const p = placeXY(id);
      if (Math.hypot(p[0] - s.xy[0], p[1] - s.xy[1]) < PLACE_R + STATION_R) return '';
      const points = [p, s.xy];
      noteStroke(`combinación ${id}`, points, 10);
      const d = pathOf(points);
      return `<path d="${d}" stroke="${INK}" stroke-width="10"/><path d="${d}" stroke="${PAPER}" stroke-width="5"/>`;
    })
    .join('');
}

/** Rótulos de lugares (primero las ciudades), estaciones, términos de interurbanos y el centro. */
function labelsSvg(data: NetworkDiagramData, ids: string[], stations: ReturnType<typeof stationPoints>, centro: XY[]): string {
  const out: string[] = [];
  // El centro: adentro de su área si cabe; si no, al lado.
  if (centro.length && view !== 'biotren') {
    const name = place('centro').name;
    const o = { ...placeStyle('centro'), anchor: 'middle' as const };
    const cx = centro.reduce((s, p) => s + p[0], 0) / centro.length;
    const cy = centro.reduce((s, p) => s + p[1], 0) / centro.length;
    const label = placeLabel([cx, cy], name, 0, o, ['n', 's']) ?? placeLabel([cx, cy], name, 24, o);
    if (label) out.push(label.svg);
  }
  // En la red, el lugar que comparte nombre con su estación lo nombra la estación.
  const merged = new Map<string, string>();
  if (view === 'red') for (const { node, station } of data.interchanges) if (sameName(place(node).name, station)) merged.set(station, node);
  interface Pending {
    p: XY;
    texts: string[];
    style: TextOptions;
    city: boolean;
    badges?: string;
    room: number;
    /** 2 si es estación y lugar clave, 1 si es estación, 0 si es lugar. */
    rank: number;
  }
  const pending: Pending[] = [];
  for (const id of ids) {
    if ([...merged.values()].includes(id)) continue;
    pending.push({ p: placeXY(id), texts: [place(id).name], style: placeStyle(id), city: CITY_IDS.has(id), badges: id, room: 0, rank: 0 });
  }
  if (showsBiotren()) {
    for (const [name, s] of stations) {
      const placeId = merged.get(name);
      const style = placeId ? placeStyle(placeId) : { size: DIAGRAM_MIN_TEXT, halo: PAPER };
      const texts = [...new Set([STATION_LABEL_TEXT[name] ?? name, name])];
      pending.push({ p: s.xy, texts, style, city: !!placeId && CITY_IDS.has(placeId), badges: placeId, room: 0, rank: placeId ? 2 : 1 });
    }
  }
  // Primero las ciudades; después el que tiene menos lugares libres a su lado:
  // el que tiene muchos se acomoda igual después. Así un rótulo con línea guía
  // no le quita a un vecino su único lugar al lado de su punto. Entre iguales,
  // primero la estación que también es lugar clave, después las estaciones.
  for (const item of pending) item.room = Math.max(...item.texts.map((t) => freeSpots(item.p, t, labelGap(item.p), item.style)));
  pending.sort((a, b) => Number(b.city) - Number(a.city) || a.room - b.room || b.rank - a.rank);
  const put = (item: Pending, leaders: boolean, steps = LEADER_STEPS) => {
    for (const t of item.texts) {
      const label = placeLabel(item.p, t, labelGap(item.p), item.style, SIDES, leaders, steps);
      if (!label) continue;
      out.push(label.svg);
      if (item.badges && showsInterurban()) out.push(terminiBadges(data, item.badges, label.boxes));
      return true;
    }
    return false;
  };
  const left = pending.filter((item) => !put(item, true));
  for (const item of left) put(item, true, FAR_LEADER_STEPS);
  return out.join('');
}

/** Insignias de los interurbanos que terminan en un lugar, bajo (o sobre) su rótulo. */
function terminiBadges(data: NetworkDiagramData, id: string, label: Box[]): string {
  const codes = data.interurban.flatMap((n) => n.termini.filter((t) => t.node === id).flatMap((t) => t.codes));
  if (!codes.length) return '';
  const size = DIAGRAM_MIN_TEXT;
  const widths = codes.map((c) => c.length * size * 0.6 + size * 0.9);
  const total = widths.reduce((a, b) => a + b, 0) + 5 * (codes.length - 1);
  const x0 = Math.min(...label.map((b) => b.x0));
  const x1 = Math.max(...label.map((b) => b.x1));
  const y0 = Math.min(...label.map((b) => b.y0));
  const y1 = Math.max(...label.map((b) => b.y1));
  const h = size * 1.45;
  for (const [x, y] of [
    [x0, y1 + 6 + h / 2],
    [x1 - total, y1 + 6 + h / 2],
    [x0, y0 - 6 - h / 2],
    [x1 - total, y0 - 6 - h / 2],
    [x1 + 8, (y0 + y1) / 2],
    [x0 - 8 - total, (y0 + y1) / 2],
  ] as const) {
    const box = { x0: x, y0: y - h / 2, x1: x + total, y1: y + h / 2 };
    if (!isFree([box])) continue;
    taken.boxes.push(box);
    let bx = x;
    return codes
      .map((code, i) => {
        const b = badge(bx, y, code, interurbanColor(code), size);
        activeScene()?.labels.push({ text: code, x0: bx, y0: y - h / 2, x1: bx + b.width, y1: y + h / 2 });
        bx += widths[i] + 5;
        return b.svg;
      })
      .join('');
  }
  return '';
}

/**
 * Nombres de calle: en el tramo recto más largo de cada calle con micros (o
 * con interurbanos), al costado del tubo, donde no pisan nada. Primero las que
 * llevan más recorridos.
 */
/**
 * Nombre de una calle como va en el plano: sin «Avenida» ni «Calle» delante y
 * las autopistas por su nombre corto. Los puentes no llevan nombre (los
 * numera la clave de Puentes).
 */
export function streetLabel(name: string): string | null {
  if (/^Puente\b/.test(name)) return null;
  const autopista = /^Autopista\s+Concepción\s*-\s*(.+)$/.exec(name);
  if (autopista) return autopista[1] === 'Talcahuano' ? 'Autopista' : `Autopista a ${autopista[1]}`;
  return name.replace(/^(Avenida|Calle)\s+(?=\p{L}|\d)/u, '');
}

function streetLabelsSvg(uses: Map<number, EdgeUse>): string {
  const byName = new Map<string, { weight: number; edges: number[] }>();
  for (const [e, u] of uses) {
    const name = SK.edges[e].name ? streetLabel(SK.edges[e].name!) : null;
    if (!name) continue;
    const g = byName.get(name) ?? { weight: 0, edges: [] };
    g.weight = Math.max(g.weight, u.routes + 10 * u.nets.length);
    g.edges.push(e);
    byName.set(name, g);
  }
  const size = DIAGRAM_MIN_TEXT;
  const out: string[] = [];
  for (const [name, g] of [...byName].sort((a, b) => b[1].weight - a[1].weight)) {
    const w = textWidth(name, size);
    // Tramos rectos de la calle, juntos si siguen en línea de un tramo del esqueleto al otro.
    let segs: Array<{ a: XY; b: XY; half: number }> = [];
    for (const e of g.edges) {
      const pts = SK.edges[e].path.map(at);
      for (let i = 1; i < pts.length; i++) segs.push({ a: pts[i - 1], b: pts[i], half: halfWidth(uses.get(e)) });
    }
    const dirOf = (x: { a: XY; b: XY }) => {
      const [dx, dy] = [x.b[0] - x.a[0], x.b[1] - x.a[1]];
      const l = Math.hypot(dx, dy);
      return [Math.round((dx / l) * 100), Math.round((dy / l) * 100)];
    };
    const same = (p: XY, q: XY) => Math.abs(p[0] - q[0]) < 0.5 && Math.abs(p[1] - q[1]) < 0.5;
    for (let joined = true; joined; ) {
      joined = false;
      outer: for (let i = 0; i < segs.length; i++) {
        for (let j = 0; j < segs.length; j++) {
          if (i === j) continue;
          const [x, y] = [segs[i], segs[j]];
          const [dx, dy] = [dirOf(x), dirOf(y)];
          const parallel = (dx[0] === dy[0] && dx[1] === dy[1]) || (dx[0] === -dy[0] && dx[1] === -dy[1]);
          if (!parallel) continue;
          const yy = dx[0] === dy[0] && dx[1] === dy[1] ? y : { a: y.b, b: y.a, half: y.half };
          if (!same(x.b, yy.a)) continue;
          segs = segs.filter((_, k) => k !== i && k !== j);
          segs.push({ a: x.a, b: yy.b, half: Math.max(x.half, yy.half) });
          joined = true;
          break outer;
        }
      }
    }
    const runs = segs
      .map((x) => ({ ...x, len: Math.hypot(x.b[0] - x.a[0], x.b[1] - x.a[1]) }))
      // El nombre puede pasarse un poco de las puntas del tramo recto (no más de un quinto a cada lado).
      .filter((x) => x.len >= w * 0.6);
    runs.sort((x, y) => y.len - x.len);
    let done = false;
    for (const run of runs) {
      let angle = (Math.atan2(run.b[1] - run.a[1], run.b[0] - run.a[0]) * 180) / Math.PI;
      if (angle > 90) angle -= 180;
      if (angle <= -90) angle += 180;
      const r = (angle * Math.PI) / 180;
      const [ux, uy] = [Math.cos(r), Math.sin(r)];
      // Del medio hacia las puntas, cada medio módulo, a uno y otro lado del tubo.
      const room = Math.max(0, (run.len - w * 0.6) / 2);
      const shifts = [0];
      for (let k = U / 2; k <= room + 0.01; k += U / 2) shifts.push(k, -k);
      for (const [shift, side, extra] of shifts.flatMap((d) => [1, -1].flatMap((sd) => [0, 4].map((ex) => [d, sd, ex] as const)))) {
        const t = 0.5 + shift / run.len;
        const mx = run.a[0] + (run.b[0] - run.a[0]) * t;
        const my = run.a[1] + (run.b[1] - run.a[1]) * t;
        {
          // Línea base: arriba del tubo (side 1) o debajo, a lo largo de la calle.
          const away = side === 1 ? run.half + 5 + extra : -(run.half + 5 + extra + size * 0.72);
          const bx = mx + Math.sin(r) * away;
          const by = my - Math.cos(r) * away;
          // Caja del texto girado: cuadritos a lo largo de su línea, del alto de la letra.
          const [cx, cy] = [bx + Math.sin(r) * size * 0.3, by - Math.cos(r) * size * 0.3];
          const h = size * 0.45;
          const samples: Box[] = [];
          // Hasta media letra más allá de cada punta: el rótulo cuenta como un trazo de puntas redondas.
          const reach = w / 2 + size / 2 - h;
          const n = Math.max(1, Math.ceil((2 * reach) / h));
          for (let k = 0; k <= n; k++) {
            const d = -reach + (2 * reach * k) / n;
            const [px, py] = [cx + ux * d, cy + uy * d];
            samples.push({ x0: px - h, y0: py - h, x1: px + h, y1: py + h });
          }
          if (!isFree(samples, 1)) continue;
          taken.segs.push([
            [cx - (ux * w) / 2, cy - (uy * w) / 2],
            [cx + (ux * w) / 2, cy + (uy * w) / 2],
            h,
          ]);
          out.push(text(bx, by, name, { size, italic: true, fill: MUTED, anchor: 'middle', rotate: angle, halo: PAPER }));
          done = true;
        }
        if (done) break;
      }
      if (done) break;
    }
  }
  return out.join('');
}

/** Referencias en cursiva gris (sin disco) y nombres del agua, donde están, corridos si pisan algo. */
function referencesSvg(places: Set<string>): string {
  const out: string[] = [];
  const spots = (p: XY): XY[] => [p, ...[1, 2, 3].flatMap((k) => SIDES.map((s) => [p[0] + (s.includes('e') ? k * U : s.includes('w') ? -k * U : 0), p[1] + (s.includes('s') ? k * U : s.includes('n') ? -k * U : 0)] as XY))];
  for (const l of LANDMARKS) {
    if (l.near && !places.has(l.near)) continue;
    const o: TextOptions = { size: DIAGRAM_MIN_TEXT, italic: true, fill: MUTED, anchor: 'middle', halo: PAPER };
    for (const p of spots(latLngXY(l.at))) {
      const boxes = sideLabelBoxes(p, 's', l.text, 0, o);
      if (!isFree(boxes)) continue;
      taken.boxes.push(...boxes);
      out.push(sideLabel(p, 's', l.text, 0, o));
      break;
    }
  }
  for (const l of WATER_LABELS) {
    const o: TextOptions = { size: 18, italic: true, weight: 500, fill: WATER_LABEL_COLOR, anchor: 'middle' };
    for (const p of spots(latLngXY(l.at))) {
      const lines = l.text.split('\n');
      const wd = Math.max(...lines.map((t) => textWidth(t, o.size, o.weight)));
      const ht = o.size * 1.15 * lines.length;
      const box = l.rotate ? { x0: p[0] - ht / 2, y0: p[1] - wd / 2, x1: p[0] + ht / 2, y1: p[1] + wd / 2 } : { x0: p[0] - wd / 2, y0: p[1] - o.size, x1: p[0] + wd / 2, y1: p[1] - o.size + ht };
      if (!isFree([box])) continue;
      taken.boxes.push(box);
      out.push(text(p[0], p[1], l.text, { ...o, rotate: l.rotate }));
      break;
    }
  }
  return out.join('');
}

function header(): string {
  return posterHeader(DIAGRAM_VIEWS[view].title, SUBTITLES[view]);
}

/** Muestra de un tubo de corredor, de `len` puntos. */
function pipeSample(x: number, y: number, len: number, width: number): string {
  return (
    `<path d="M${fmt(x)} ${fmt(y)}h${len}" stroke="${PIPE_EDGE}" stroke-width="${fmt(width + 2 * PIPE_CASING)}" stroke-linecap="round"/>` +
    `<path d="M${fmt(x)} ${fmt(y)}h${len}" stroke="${PIPE_FILL}" stroke-width="${width}" stroke-linecap="round"/>`
  );
}

/** Destino de cada red interurbana en la leyenda: los términos de sus recorridos. */
function networkDestination(net: DiagramInterurbanNetwork): string {
  const names = net.termini.map((t) => place(t.node).name.replace(/\n/g, ' '));
  return `a ${names.length > 1 ? `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}` : names[0]}`;
}

interface LegendSection {
  /** Ancho del contenido. */
  width: number;
  /** Dibuja la parte con su título en (x0, y0), la línea base del título; devuelve el SVG y el alto. */
  draw: (x0: number, y0: number) => { svg: string; height: number };
}

const LEGEND_ROW = 30;

/** Las partes de la leyenda de la vista, cada una con su título. */
function legendSections(data: NetworkDiagramData): LegendSection[] {
  const row = LEGEND_ROW;
  const sampleX = (x0: number) => x0 + 46;
  let width = 0;
  const right = (x0: number) => x0 + width;
  const section = (w: number, title: string, body: (x0: number, y: number, parts: string[]) => number): LegendSection => ({
    width: w,
    draw: (x0, y0) => {
      width = w;
      const parts = [text(x0, y0, title, { size: 18, ...TITLE_FONT })];
      const y = body(x0, y0 + row, parts);
      return { svg: parts.join(''), height: y - y0 - row + DIAGRAM_MIN_TEXT * 0.3 };
    },
  });
  const out: LegendSection[] = [];

  if (showsBiotren()) {
    out.push(
      section(300, 'Biotrén', (x0, y, parts) => {
        for (const line of ['L1', 'L2'] as const) {
          const st = data.biotren[line].stations;
          const b = badge(x0, y - 6, line, lineColor(BIOTREN_IDENTITY[line]));
          const ends = wrapText(`${st[0].name} a ${st[st.length - 1].name}`, DIAGRAM_MIN_TEXT, right(x0) - sampleX(x0));
          parts.push(b.svg, text(sampleX(x0), y, ends, { size: DIAGRAM_MIN_TEXT }));
          y += row + DIAGRAM_MIN_TEXT * 1.15 * (ends.split('\n').length - 1);
        }
        parts.push(
          `<circle cx="${fmt(x0 + 18)}" cy="${fmt(y - 6)}" r="5" fill="${PAPER}" stroke="${lineColor(BIOTREN_IDENTITY.L1)}" stroke-width="2.5"/>`,
          text(sampleX(x0), y, 'Estación', { size: DIAGRAM_MIN_TEXT }),
        );
        y += row;
        if (view === 'red') {
          parts.push(
            `<path d="M${fmt(x0 + 4)} ${fmt(y - 6)}h28" stroke="${INK}" stroke-width="10" stroke-linecap="round"/>`,
            `<path d="M${fmt(x0 + 4)} ${fmt(y - 6)}h28" stroke="${PAPER}" stroke-width="5" stroke-linecap="round"/>`,
            `<circle cx="${fmt(x0 + 4)}" cy="${fmt(y - 6)}" r="5" fill="${PAPER}" stroke="${lineColor(BIOTREN_IDENTITY.L1)}" stroke-width="2.5"/>`,
            `<circle cx="${fmt(x0 + 32)}" cy="${fmt(y - 6)}" r="6.5" fill="${PAPER}" stroke="${INK}" stroke-width="2.5"/>`,
            text(sampleX(x0), y, 'Combinación con micros', { size: DIAGRAM_MIN_TEXT }),
          );
          y += row;
        }
        return y;
      }),
    );
  }

  out.push(
    section(232, showsCorridors() ? 'Micros urbanas' : 'Calles y lugares', (x0, y, parts) => {
      if (showsCorridors()) {
        const note = wrapText('Recorridos por sentido en la calle', DIAGRAM_MIN_TEXT, width);
        parts.push(text(x0, y - 4, note, { size: DIAGRAM_MIN_TEXT, fill: MUTED }));
        y += row * 0.9 + DIAGRAM_MIN_TEXT * 1.15 * (note.split('\n').length - 1);
        for (const t of PIPE_TIERS) {
          parts.push(pipeSample(x0 + 6, y - 6, 26, pipeWidth(t.min)), text(sampleX(x0), y, t.label, { size: DIAGRAM_MIN_TEXT }));
          y += row * 0.8;
        }
        y += row * 0.2;
      }
      if (view !== 'biotren') {
        parts.push(
          `<circle cx="${fmt(x0 + 18)}" cy="${fmt(y - 6)}" r="6.5" fill="${PAPER}" stroke="${INK}" stroke-width="2.5"/>`,
          text(sampleX(x0), y, 'Lugar clave', { size: DIAGRAM_MIN_TEXT }),
        );
        y += row;
      }
      const road = wrapText(showsCorridors() ? 'Avenida o ruta principal sin micros urbanas' : 'Avenida o ruta principal', DIAGRAM_MIN_TEXT, right(x0) - sampleX(x0));
      parts.push(
        `<path d="M${fmt(x0 + 4)} ${fmt(y - 6)}h28" stroke="${DIAGRAM_PALETTES[diagramTheme()].rule}" stroke-width="${ROAD_WIDTHS[2]}" stroke-linecap="round"/>`,
        text(sampleX(x0), y, road, { size: DIAGRAM_MIN_TEXT }),
      );
      return y + row + DIAGRAM_MIN_TEXT * 1.15 * (road.split('\n').length - 1);
    }),
  );

  if (showsInterurban()) {
    out.push(
      section(250, 'Interurbanos', (x0, y, parts) => {
        for (const net of sortedNetworks(data)) {
          let x = x0;
          for (const code of net.codes) {
            const b = badge(x, y - 6, code, interurbanColor(code));
            parts.push(b.svg);
            x += b.width + 6;
          }
          // El destino va al lado de las insignias si cabe; si no, debajo.
          const destination = networkDestination(net);
          if (x + 6 + textWidth(destination, DIAGRAM_MIN_TEXT) > right(x0)) {
            x = x0;
            y += row;
          }
          parts.push(text(x + 6 * Number(x > x0), y, destination, { size: DIAGRAM_MIN_TEXT }));
          y += row * 1.2;
        }
        return y - row * 0.2;
      }),
    );
  }

  if (view !== 'biotren') {
    out.push(
      section(BRIDGE_KEY_WIDTH, 'Puentes', (x0, y, parts) => {
        const lh = DIAGRAM_MIN_TEXT * 1.15;
        BIOBIO_BRIDGES.forEach((b, i) => {
          const crossing = bridgeCrossingLines(data, b.id);
          parts.push(
            bridgeMarker(x0 + BRIDGE_MARKER_R, y - 6, i + 1),
            text(x0 + 2 * BRIDGE_MARKER_R + 6, y, b.name, { size: DIAGRAM_MIN_TEXT, weight: 700 }),
            text(x0 + 2 * BRIDGE_MARKER_R + 6, y + lh, crossing, { size: DIAGRAM_MIN_TEXT, fill: MUTED }),
          );
          y += lh * (1 + crossing.split('\n').length) + 5;
        });
        return y - 5 - lh + row;
      }),
    );
  }
  return out;
}

/** Cuántas cosas ya puestas pisa una caja (para elegir el lugar menos malo). */
function collisions(box: Box, pad: number): number {
  let n = 0;
  for (const o of taken.boxes) if (box.x0 < o.x1 + pad && o.x0 < box.x1 + pad && box.y0 < o.y1 + pad && o.y0 < box.y1 + pad) n += 4;
  for (const [c, r] of taken.discs) if (Math.hypot(Math.max(box.x0 - c[0], 0, c[0] - box.x1), Math.max(box.y0 - c[1], 0, c[1] - box.y1)) < r + pad) n += 2;
  for (const [p, q, r] of taken.segs) if (segBoxDistance(p, q, box) < r + pad) n += 1;
  return n;
}

const LEGEND_PAD = 16;
const LEGEND_GAP = 12;

/** Tarjeta de leyenda con estas partes, una bajo otra. */
function legendCard(sections: LegendSection[]) {
  const sizes = sections.map((sec) => sec.draw(0, 0).height);
  const w = Math.max(...sections.map((sec) => sec.width)) + 2 * LEGEND_PAD;
  const h = sizes.reduce((a, b) => a + b, 0) + LEGEND_ROW * 0.6 * (sections.length - 1) + 2 * LEGEND_PAD + 18;
  return {
    w,
    h,
    svg: (box: Box) => {
      let y = box.y0 + LEGEND_PAD + 18;
      const parts = [
        `<rect x="${fmt(box.x0)}" y="${fmt(box.y0)}" width="${fmt(w)}" height="${fmt(h)}" rx="${CARD_RADIUS}" fill="${PAPER}" stroke="${DIAGRAM_PALETTES[diagramTheme()].rule}" stroke-width="1.5"/>`,
      ];
      sections.forEach((sec, i) => {
        parts.push(sec.draw(box.x0 + LEGEND_PAD, y).svg);
        y += sizes[i] + LEGEND_ROW * 0.6;
      });
      return parts.join('');
    },
  };
}

/**
 * La leyenda en el primer lugar libre que deja el plano (de preferencia cerca
 * de una esquina, sobre el mar o el campo). Si no cabe entera, va en
 * tarjetas, cada parte en el lugar libre más cerca de la anterior; si una no
 * cabe en ninguna parte, donde menos pisa.
 */
function legendSvg(data: NetworkDiagramData): string {
  const sections = legendSections(data);
  const spots = (w: number, h: number) => {
    const out: Box[] = [];
    for (let x = PAGE.x0; x + w <= PAGE.x1; x += U / 2) for (let y = PAGE.y0; y + h <= PAGE.y1; y += U / 2) out.push({ x0: x, y0: y, x1: x + w, y1: y + h });
    return out;
  };
  const corner = (b: Box) =>
    Math.min(Math.hypot(b.x0 - PAGE.x0, b.y0 - PAGE.y0), Math.hypot(PAGE.x1 - b.x1, b.y0 - PAGE.y0), Math.hypot(b.x0 - PAGE.x0, PAGE.y1 - b.y1), Math.hypot(PAGE.x1 - b.x1, PAGE.y1 - b.y1));
  const free = (b: Box) => isFree([b], LEGEND_GAP);
  const groups: LegendSection[][] = [sections];
  const whole = legendCard(sections);
  if (!spots(whole.w, whole.h).some(free)) {
    groups.length = 0;
    // Partes juntas mientras quepan en un lugar libre; si no, una tarjeta nueva.
    let cur: LegendSection[] = [];
    for (const sec of sections) {
      const card = legendCard([...cur, sec]);
      if (cur.length && !spots(card.w, card.h).some(free)) {
        groups.push(cur);
        cur = [sec];
      } else cur.push(sec);
    }
    groups.push(cur);
  }
  const parts: string[] = [];
  let prev: Box | null = null;
  for (const group of groups) {
    const card = legendCard(group);
    const all = spots(card.w, card.h);
    const near = (b: Box) => (prev ? Math.min(Math.hypot(b.x0 - prev.x0, b.y0 - prev.y1 - LEGEND_GAP), Math.hypot(b.x0 - prev.x0, prev.y0 - LEGEND_GAP - b.y1), Math.hypot(b.x0 - prev.x1 - LEGEND_GAP, b.y0 - prev.y0)) : corner(b));
    const box = all.filter(free).sort((a, b) => near(a) - near(b))[0] ?? all.map((b) => ({ b, n: collisions(b, LEGEND_GAP) })).sort((a, b) => a.n - b.n || near(a.b) - near(b.b))[0].b;
    taken.boxes.push(box);
    parts.push(card.svg(box));
    prev = box;
  }
  const scene = activeScene();
  if (scene && prev) scene.legendBottom = prev.y1;
  return parts.join('');
}

function northArrowSvg(): string {
  const w = 30;
  const h = 2.6 * U;
  for (let y = PAGE.y0 + 10; y + h < PAGE.y1; y += U) {
    for (const x of [PAGE.x1 - w, PAGE.x0 + w]) {
      const box = { x0: x - w / 2, y0: y, x1: x + w / 2, y1: y + h };
      if (!isFree([box])) continue;
      taken.boxes.push(box);
      return northArrow(x, y + h / 2 + 8);
    }
  }
  return '';
}

function footerText(data: NetworkDiagramData, date: string): string {
  const osm = '(© colaboradores de OpenStreetMap)';
  if (view === 'biotren') {
    return (
      `Fuente: estaciones y vía del Biotrén, calles, costa y río de OpenStreetMap ${osm}. Plano esquemático, sin escala:\n` +
      'el centro va agrandado. Horarios y llegadas de cada estación en conce.patagua.dev'
    );
  }
  if (view === 'interurbanos') {
    return (
      `Fuente: ${data.source.label} (copia del ${date}), calles, costa y río de OpenStreetMap ${osm}.\n` +
      'Plano esquemático, sin escala: cada línea va por las calles principales por donde pasan sus recorridos.\n' +
      'Detalle de cada recorrido, horarios y llegadas en conce.patagua.dev'
    );
  }
  return (
    `Fuente: ${data.source.label} (copia del ${date}; ${data.urbanRoutes} recorridos urbanos); calles, costa y río de OpenStreetMap ${osm}; población de WorldPop. ` +
    'Plano esquemático, sin escala y con el centro agrandado: las calles son las que más usan los autos y las micros, ' +
    'y el tubo es más ancho cuantos más recorridos van por la calle en un mismo sentido.\nDetalle de cada línea, horarios y llegadas en conce.patagua.dev'
  );
}

function footer(data: NetworkDiagramData): string {
  const [y, m, d] = data.source.date.split('-');
  const content = footerText(data, `${Number(d)}-${m}-${y}`)
    .split('\n')
    .map((p) => wrapText(p, DIAGRAM_MIN_TEXT, W - 6 * U))
    .join('\n');
  return posterFooter(content);
}

/** Texto alternativo del afiche. */
export function networkDiagramAlt(data: NetworkDiagramData, v: DiagramView = 'red'): string {
  const ends = (line: 'L1' | 'L2') => {
    const st = data.biotren[line].stations;
    return `${st[0].name} – ${st[st.length - 1].name}`;
  };
  if (v === 'biotren') {
    return `Plano esquemático del Biotrén del Gran Concepción: L1 ${ends('L1')} (${data.biotren.L1.stations.length} estaciones) y L2 ${ends('L2')} (${data.biotren.L2.stations.length} estaciones).`;
  }
  if (v === 'urbanos') return `Plano esquemático de las micros urbanas del Gran Concepción: las ${data.corridors.length} calles por donde van, con su ancho según los recorridos por sentido.`;
  if (v === 'interurbanos') {
    return `Plano esquemático de los interurbanos del Gran Concepción: ${sortedNetworks(data)
      .map((net) => `${net.codes.join(', ')} ${networkDestination(net)}`)
      .join('; ')}.`;
  }
  return `Plano esquemático de la red de transporte público del Gran Concepción: Biotrén (L1 ${ends('L1')}, L2 ${ends('L2')}), micros urbanas por ${data.corridors.length} calles e interurbanos a Tomé, Lota y Santa Juana.`;
}

/** Lo dibujado con su geometría: rótulos, trazos y discos (para las pruebas). */
export function networkDiagramScene(data: NetworkDiagramData, v: DiagramView = 'red'): DiagramScene {
  return captureScene(() => networkDiagramSvg(data, v));
}

/** El afiche de una vista, en papel (`light`) o sobre tinta (`dark`). */
export function networkDiagramSvg(all: NetworkDiagramData, v: DiagramView = 'red', theme: DiagramTheme = 'light'): string {
  return withDiagramTheme(theme, () => drawNetworkDiagram(all, v));
}

function drawNetworkDiagram(data: NetworkDiagramData, v: DiagramView): string {
  view = v;
  taken = { segs: [], boxes: [], discs: [] };
  area = v === 'biotren' ? [] : centroPolygon();
  try {
    const uses = edgeUses(data);
    const railEdges = railEdgesOf(data);
    const lines = { L1: biotrenLine(data, 'L1', uses), L2: biotrenLine(data, 'L2', uses) };
    const places = visiblePlaces(data, uses);
    const placeSet = new Set(places);
    // Primero lo que no se mueve (agua, calles, tubos, líneas, discos); después los rótulos donde quepan.
    const water = waterSvg();
    const roads = roadsSvg(uses, railEdges, places);
    const tubes = corridorsSvg(uses);
    const inter = interurbanSvg(data, uses);
    const rail = biotrenSvg(lines);
    // Una estación dentro del área del centro (Concepción) la nombra el área.
    const stations = new Map([...stationPoints(data, lines)].filter(([, st]) => !nearArea(st.xy, SHARED_STATION_R + 2)));
    const centro = centroSvg();
    const links = interchangesSvg(data, stations, placeSet);
    const stationDiscs = stationDiscsSvg(stations);
    const placeDiscs = placeDiscsSvg(places);
    const bridges = view === 'biotren' ? '' : bridgeMarkersSvg();
    const legendCards = legendSvg(data);
    const labels = labelsSvg(data, places, stations, centro.poly);
    const streets = streetLabelsSvg(uses);
    const references = referencesSvg(placeSet);
    const north = northArrowSvg();
    return (
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(networkDiagramAlt(data, v))}" font-family='${SANS}'>` +
      `<rect width="${W}" height="${H}" fill="${PAPER}"/>` +
      water +
      `<g fill="none" stroke-linecap="round" stroke-linejoin="round">${roads}${tubes}${inter}${rail}${links}</g>` +
      centro.svg +
      bridges +
      stationDiscs +
      placeDiscs +
      references +
      streets +
      labels +
      north +
      header() +
      legendCards +
      footer(data) +
      '</svg>'
    );
  } finally {
    view = 'red';
    taken = { segs: [], boxes: [], discs: [] };
    area = [];
  }
}

