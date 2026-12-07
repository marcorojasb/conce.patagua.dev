// Plano esquemático de la red del Gran Concepción (/wiki/plano-red-gran-concepcion):
// Biotrén, corredores de micros urbanas e interurbanos en un afiche A2, en SVG.
// El trazado (dónde va cada lugar, la costa y el río) es de
// src/data/network-diagram-layout.ts; qué tramos se dibujan, cuántos
// recorridos urbanos lleva cada uno y por dónde van los interurbanos sale del
// GTFS (network-diagram.generated.ts). El mismo SVG se publica en
// public/plano/ (con PNG y PDF) y se muestra en el wiki; es una pieza de la
// marca y va siempre en claro, en papel, como las piezas para compartir.
//
// Sin colores, logos ni formas de los planos de EFE, Red, la DTPR o el MTT:
// el Biotrén y los interurbanos llevan los colores curados del visor
// (route-identity.ts) y las micros urbanas van en gris, porque un corredor
// junta decenas de líneas de colores distintos.

import { BIOTREN_IDENTITY, INTERURBAN_IDENTITY } from '../data/route-identity.ts';
import {
  BIOTREN_BENDS,
  BIOTREN_STATIONS,
  DIAGRAM_NODES,
  DIAGRAM_SIZE,
  DIAGRAM_UNIT,
  EDGE_BENDS,
  BIOTREN_BADGES,
  BOTTOM,
  BRIDGE_KEY,
  INTERCHANGES,
  LANDMARKS,
  LEGEND,
  MIN_CORRIDOR_ROUTES,
  NORTH_ARROW,
  STATION_LABEL_TEXT,
  TOP,
  STREET_LABELS,
  WATER,
  type GridPoint,
  type LabelSide,
} from '../data/network-diagram-layout.ts';
import { readableTextOn } from '../lib/utils.ts';
import { BRAND_COLORS } from './isotipo.ts';
import { isotipoParts, logotipoLayout } from './logo.ts';
import { SHARE_MAP_COLORS } from './share-card.ts';
import { WORDMARK_CONCE, WORDMARK_DOMAIN } from './wordmark.ts';
import { DIAGRAM_VIEWS, diagramFiles, type DiagramView } from './network-diagram-files.ts';

export { DIAGRAM_VIEWS, diagramFiles, type DiagramView };

export interface NetworkDiagramData {
  /** GTFS del que salen los tramos. */
  source: { feed: string; feedVersion: string; feedStartDate: string; feedEndDate: string };
  /** Recorridos urbanos del GTFS (sin interurbanos). */
  urbanRoutes: number;
  /** Tramos de micros urbanas que se dibujan: clave de edgeKey y códigos de los recorridos. */
  corridors: ReadonlyArray<{ edge: string; codes: readonly string[] }>;
  /** Interurbanos por red («Interurbano Tomé»): códigos, lugares por donde pasan y dónde termina cada código. */
  interurban: ReadonlyArray<{
    network: string;
    codes: readonly string[];
    paths: ReadonlyArray<readonly string[]>;
    termini: ReadonlyArray<{ node: string; codes: readonly string[] }>;
  }>;
  /** Estaciones de cada línea del Biotrén, en orden (biotren.generated.ts). */
  biotren: { L1: readonly string[]; L2: readonly string[] };
}

const U = DIAGRAM_UNIT;
const { width: W, height: H } = DIAGRAM_SIZE;
const SANS = 'Inter, ui-sans-serif, system-ui, sans-serif';
const MONO = '"JetBrains Mono", ui-monospace, monospace';
const INK = BRAND_COLORS.tinta;
const PAPER = BRAND_COLORS.papel;
const MUTED = '#52525b';
/** Texto más chico del afiche, en puntos: a 820 px de ancho en pantalla son 11 px. */
export const DIAGRAM_MIN_TEXT = 16;

/** Subtítulo de cada afiche, bajo el título (DIAGRAM_VIEWS). */
const SUBTITLES: Record<DiagramView, string> = {
  red: 'Plano esquemático: Biotrén, corredores de micros urbanas e interurbanos',
  biotren: 'Plano esquemático: las líneas L1 y L2 y sus estaciones',
  urbanos: `Plano esquemático: los tramos con ${MIN_CORRIDOR_ROUTES} recorridos o más entre lugares clave`,
  interurbanos: 'Plano esquemático: los recorridos interurbanos que salen de Concepción',
};

/** El afiche de la red entera. */
export const NETWORK_DIAGRAM_FILES = diagramFiles('red');

/** El afiche que se está dibujando (lo fija networkDiagramSvg). */
let view: DiagramView = 'red';
const showsBiotren = () => view === 'red' || view === 'biotren';
const showsCorridors = () => view === 'red' || view === 'urbanos';
const showsInterurban = () => view === 'red' || view === 'interurbanos';

/** Los datos que dibuja el afiche actual: sin los medios que no muestra. */
function viewData(data: NetworkDiagramData): NetworkDiagramData {
  return {
    ...data,
    corridors: showsCorridors() ? data.corridors : [],
    interurban: showsInterurban() ? data.interurban : [],
    biotren: showsBiotren() ? data.biotren : { L1: [], L2: [] },
  };
}

/** Lugares clave que se dibujan: todos en la red; en un medio, solo los que toca. */
function visibleNodes(data: NetworkDiagramData): Set<string> {
  if (view === 'red') return new Set(DIAGRAM_NODES.map((n) => n.id));
  const ids = new Set<string>();
  for (const c of data.corridors) for (const id of c.edge.split('|')) ids.add(id);
  for (const net of data.interurban) for (const places of net.paths) for (const id of places) ids.add(id);
  return ids;
}

/** Tramos (clave alfabética «a|b») que se dibujan en el afiche actual. */
function visibleEdges(data: NetworkDiagramData): Set<string> {
  const edges = new Set(data.corridors.map((c) => c.edge));
  for (const net of data.interurban) {
    for (const places of net.paths) for (let i = 1; i < places.length; i++) edges.add([places[i - 1], places[i]].sort().join('|'));
  }
  return edges;
}

const PIPE_FILL = '#d4d4d8';
const PIPE_EDGE = '#71717a';
const PIPE_CASING = 1.25;
const INTERURBAN_WIDTH = 5;
const BIOTREN_WIDTH = 7;

/** Ancho del tubo de un corredor según cuántos recorridos urbanos lo hacen. */
export const PIPE_TIERS: ReadonlyArray<{ min: number; width: number; label: string }> = [
  { min: 30, width: 20, label: '30 o más' },
  { min: 20, width: 15, label: '20 a 29' },
  { min: 10, width: 11, label: '10 a 19' },
  { min: 4, width: 7, label: '4 a 9' },
  { min: 1, width: 4, label: '1 a 3' },
];

export function pipeWidth(routes: number): number {
  return (PIPE_TIERS.find((t) => routes >= t.min) ?? PIPE_TIERS[PIPE_TIERS.length - 1]).width;
}

const NETWORK_ORDER = ['Interurbano Santa Juana', 'Interurbano Lota', 'Interurbano Tomé'];

/** Color de una red interurbana: el de su primer código (la familia de color dice el corredor). */
function networkColor(codes: readonly string[]): string {
  return INTERURBAN_IDENTITY[codes[0]] ?? MUTED;
}

const fmt = (n: number) => String(Math.round(n * 100) / 100);
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const at = (p: GridPoint): [number, number] => [p[0] * U, p[1] * U];

const NODE_BY_ID = new Map(DIAGRAM_NODES.map((n) => [n.id, n]));

function node(id: string) {
  const n = NODE_BY_ID.get(id);
  if (!n) throw new Error(`Plano: lugar desconocido ${id}`);
  return n;
}

function station(name: string) {
  const s = BIOTREN_STATIONS[name];
  if (!s) throw new Error(`Plano: estación sin lugar en el trazado: ${name}`);
  return s;
}

/** Puntos de grilla de un tramo entre dos lugares, del primero al segundo. */
export function edgeGridPoints(a: string, b: string): GridPoint[] {
  const forward = a < b;
  const key = forward ? `${a}|${b}` : `${b}|${a}`;
  const pa = endpoint(a, b);
  const pb = endpoint(b, a);
  const bends = EDGE_BENDS[key];
  if (bends) return [pa, ...(forward ? bends : [...bends].reverse()), pb];
  return autoBend(pa, pb);
}

/** Recto si el tramo ya va a 0, 45 o 90 grados; si no, en diagonal y después recto. */
function autoBend(pa: GridPoint, pb: GridPoint): GridPoint[] {
  const dx = pb[0] - pa[0];
  const dy = pb[1] - pa[1];
  if (dx === 0 || dy === 0 || Math.abs(dx) === Math.abs(dy)) return [pa, pb];
  const d = Math.min(Math.abs(dx), Math.abs(dy));
  return [pa, [pa[0] + Math.sign(dx) * d, pa[1] + Math.sign(dy) * d], pb];
}

/** Dónde llega a un lugar el tramo que viene de `other`: su disco o, en un área, la entrada de ese tramo. */
function endpoint(id: string, other: string): GridPoint {
  const n = node(id);
  return n.area?.ports[other] ?? n.xy;
}

/** Puntos de grilla de una línea del Biotrén, de la primera estación a la última. */
export function biotrenGridPoints(stations: readonly string[]): GridPoint[] {
  const points: GridPoint[] = [];
  stations.forEach((name, i) => {
    if (i > 0) points.push(...(BIOTREN_BENDS[`${stations[i - 1]}>${name}`] ?? []));
    points.push(station(name).xy);
  });
  return points;
}

const pathOf = (points: ReadonlyArray<readonly [number, number]>) =>
  points.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${fmt(x)} ${fmt(y)}`).join('');

interface Segment {
  from: [number, number];
  to: [number, number];
  offset: number;
}

/**
 * Línea paralela a una serie de segmentos, cada uno corrido `offset` puntos a
 * su izquierda: las esquinas se juntan en la intersección; si dos segmentos
 * seguidos van en la misma dirección con distinto corrimiento, la línea da un
 * salto que tapa el disco del lugar.
 */
function offsetPolyline(segments: Segment[]): Array<[number, number]> {
  const shifted = segments.map(({ from, to, offset }) => {
    const len = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1;
    const nx = -(to[1] - from[1]) / len;
    const ny = (to[0] - from[0]) / len;
    return {
      a: [from[0] + nx * offset, from[1] + ny * offset] as [number, number],
      b: [to[0] + nx * offset, to[1] + ny * offset] as [number, number],
      d: [(to[0] - from[0]) / len, (to[1] - from[1]) / len] as [number, number],
    };
  });
  const out: Array<[number, number]> = [shifted[0].a];
  for (let i = 1; i < shifted.length; i++) {
    const p = shifted[i - 1];
    const q = shifted[i];
    const cross = p.d[0] * q.d[1] - p.d[1] * q.d[0];
    if (Math.abs(cross) < 1e-9) {
      if (Math.hypot(p.b[0] - q.a[0], p.b[1] - q.a[1]) > 0.01) out.push(p.b, q.a);
      continue;
    }
    const t = ((q.a[0] - p.a[0]) * q.d[1] - (q.a[1] - p.a[1]) * q.d[0]) / cross;
    out.push([p.a[0] + p.d[0] * t, p.a[1] + p.d[1] * t]);
  }
  out.push(shifted[shifted.length - 1].b);
  return out;
}

// --- Escena: lo que se dibuja, para revisar choques (network-diagram.test.ts) ---

export interface DiagramBox {
  text: string;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface DiagramStroke {
  what: string;
  points: Array<[number, number]>;
  width: number;
}

interface Scene {
  labels: DiagramBox[];
  strokes: DiagramStroke[];
  discs: Array<{ what: string; at: [number, number]; r: number }>;
  /** Borde de abajo de la leyenda: el pie no la puede tapar. */
  legendBottom: number;
}

let scene: Scene | null = null;

const AREAS = DIAGRAM_NODES.filter((n) => n.area).map((n) => n.area!.rect.map((v) => v * U) as [number, number, number, number]);

/** Lo que queda de un trazo fuera de las áreas (que lo tapan), en pedazos. */
function outsideAreas(points: Array<[number, number]>): Array<Array<[number, number]>> {
  let pieces: Array<Array<[number, number]>> = [points];
  for (const [x0, y0, x1, y1] of AREAS) {
    const next: Array<Array<[number, number]>> = [];
    const flush = (piece: Array<[number, number]>) => {
      if (piece.length > 1) next.push(piece);
    };
    for (const piece of pieces) {
      let current: Array<[number, number]> = [];
      for (let i = 1; i < piece.length; i++) {
        const [p, q] = [piece[i - 1], piece[i]];
        const d = [q[0] - p[0], q[1] - p[1]];
        // Liang–Barsky: la parte de pq dentro del rectángulo va de tIn a tOut.
        let [tIn, tOut] = [0, 1];
        for (const [pk, qk] of [[-d[0], p[0] - x0], [d[0], x1 - p[0]], [-d[1], p[1] - y0], [d[1], y1 - p[1]]]) {
          if (pk === 0) {
            if (qk <= 0) [tIn, tOut] = [1, 0];
          } else if (pk < 0) tIn = Math.max(tIn, qk / pk);
          else tOut = Math.min(tOut, qk / pk);
        }
        const point = (t: number): [number, number] => [p[0] + d[0] * t, p[1] + d[1] * t];
        if (tIn >= tOut) {
          if (current.length === 0) current.push(p);
          current.push(q);
          continue;
        }
        if (tIn > 0) {
          if (current.length === 0) current.push(p);
          current.push(point(tIn));
        }
        flush(current);
        current = tOut < 1 ? [point(tOut), q] : [];
      }
      flush(current);
    }
    pieces = next;
  }
  return pieces;
}

function pushStroke(what: string, points: Array<[number, number]>, width: number) {
  if (!scene) return;
  for (const piece of outsideAreas(points)) scene.strokes.push({ what, points: piece, width });
}

// --- Texto -------------------------------------------------------------------

/** Ancho aproximado de un texto en Inter (sin medir: el SVG se arma sin DOM). */
function textWidth(text: string, size: number, weight = 400): number {
  let em = 0;
  for (const ch of text) {
    if (ch === ' ') em += 0.26;
    else if ('iljíI.,:;\'|!'.includes(ch)) em += 0.27;
    else if ('mwMWÑ'.includes(ch)) em += 0.84;
    else if (ch >= 'A' && ch <= 'Z') em += 0.68;
    else if (/\d/.test(ch)) em += 0.6;
    else em += 0.56;
  }
  return em * size * (weight >= 600 ? 1.05 : 1);
}

interface TextOptions {
  size: number;
  weight?: number;
  fill?: string;
  anchor?: 'start' | 'middle' | 'end';
  italic?: boolean;
  family?: string;
  rotate?: number;
  /** Halo del color del fondo detrás de las letras. */
  halo?: string;
}

function text(x: number, y: number, content: string, o: TextOptions): string {
  const lines = content.split('\n');
  const lh = o.size * 1.15;
  const attrs = [
    `x="${fmt(x)}"`,
    `y="${fmt(y)}"`,
    `font-size="${o.size}"`,
    o.weight && o.weight !== 400 ? `font-weight="${o.weight}"` : '',
    o.italic ? 'font-style="italic"' : '',
    o.anchor && o.anchor !== 'start' ? `text-anchor="${o.anchor}"` : '',
    `fill="${o.fill ?? INK}"`,
    o.family ? `font-family='${o.family}'` : '',
    o.rotate ? `transform="rotate(${o.rotate} ${fmt(x)} ${fmt(y)})"` : '',
    o.halo ? `stroke="${o.halo}" stroke-width="${fmt(o.size * 0.28)}" stroke-linejoin="round" paint-order="stroke"` : '',
  ]
    .filter(Boolean)
    .join(' ');
  if (scene && o.halo && !o.rotate) {
    // Una caja por línea: un rótulo de dos líneas desiguales no ocupa el rectángulo entero.
    lines.forEach((line, i) => {
      const w = textWidth(line, o.size, o.weight);
      const x0 = o.anchor === 'middle' ? x - w / 2 : o.anchor === 'end' ? x - w : x;
      const base = y + lh * i;
      scene?.labels.push({ text: content, x0, y0: base - o.size * 0.74, x1: x0 + w, y1: base + o.size * 0.22 });
    });
  }
  if (scene && o.halo && o.rotate) {
    // Un rótulo girado (nombre de calle) entra como un trazo del ancho de la letra, a lo largo de su línea.
    const w = textWidth(content, o.size, o.weight);
    const r = (o.rotate * Math.PI) / 180;
    const [ux, uy] = [Math.cos(r), Math.sin(r)];
    const start = o.anchor === 'middle' ? -w / 2 : o.anchor === 'end' ? -w : 0;
    const [cx, cy] = [x + Math.sin(r) * o.size * 0.26, y - Math.cos(r) * o.size * 0.26];
    const points: Array<[number, number]> = [start, start + w].map((d) => [cx + ux * d, cy + uy * d]);
    scene.strokes.push({ what: `rótulo ${content}`, points, width: o.size });
  }
  if (lines.length === 1) return `<text ${attrs}>${esc(content)}</text>`;
  return `<text ${attrs}>${lines.map((l, i) => `<tspan x="${fmt(x)}" dy="${i === 0 ? 0 : fmt(lh)}">${esc(l)}</tspan>`).join('')}</text>`;
}

/** Rótulo junto a un punto, del lado pedido; el texto de varias líneas crece hacia afuera. */
function sideLabel(p: [number, number], side: LabelSide, content: string, gap: number, o: TextOptions): string {
  const lines = content.split('\n').length;
  const lh = o.size * 1.15;
  const block = o.size * 0.72 + lh * (lines - 1);
  const dx = side.includes('e') ? gap : side.includes('w') ? -gap : 0;
  const anchor = side.includes('e') ? 'start' : side.includes('w') ? 'end' : 'middle';
  let top: number;
  if (side === 'n' || side === 'ne' || side === 'nw') top = p[1] - gap - block;
  else if (side === 's' || side === 'se' || side === 'sw') top = p[1] + gap;
  else top = p[1] - block / 2;
  const diag = side.length === 2 ? gap * 0.3 : 0;
  return text(p[0] + dx - (side.includes('w') ? diag : -diag) * (side.length === 2 ? 1 : 0), top + o.size * 0.72, content, { ...o, anchor });
}

// --- Piezas ------------------------------------------------------------------

function waterSvg(): string {
  const sea = WATER.sea.map((poly) => `<path d="${pathOf(poly.map(at))}Z" fill="${SHARE_MAP_COLORS.water}"/>`).join('');
  const river = `<path d="${pathOf(WATER.river.line.map(at))}" fill="none" stroke="${SHARE_MAP_COLORS.water}" stroke-width="${fmt(WATER.river.width * U)}" stroke-linejoin="round"/>`;
  const labels = WATER.labels
    .map((l) => {
      const [x, y] = at(l.xy);
      return text(x, y, l.text, { size: 18, italic: true, weight: 500, fill: SHARE_MAP_COLORS.waterLabel, anchor: 'middle', rotate: l.rotate });
    })
    .join('');
  // Tablero de cada puente: de orilla a orilla, atravesado al río y debajo de las líneas que lo cruzan.
  const span = WATER.river.width * U + 2 * BRIDGE_DECK_OVERHANG;
  const decks = WATER.bridges
    .map((b) => {
      const [x, y] = at(b.xy);
      const [w, h] = b.river === 'h' ? [BRIDGE_DECK, span] : [span, BRIDGE_DECK];
      return `<rect x="${fmt(x - w / 2)}" y="${fmt(y - h / 2)}" width="${fmt(w)}" height="${fmt(h)}" fill="${PAPER}" stroke="${PIPE_EDGE}" stroke-width="${PIPE_CASING}"/>`;
    })
    .join('');
  return `<g aria-hidden="true">${sea}${river}${labels}${decks}</g>`;
}

const BRIDGE_DECK = 6;
const BRIDGE_DECK_OVERHANG = 4;
const BRIDGE_MARKER_R = 10;

/**
 * Lugares que son un área (el centro): un rectángulo de papel con borde de
 * lugar clave, encima de las puntas de los tramos que llegan, con las calles
 * de sus bordes por dentro. El nombre va con los demás lugares (nodesSvg).
 */
function areasSvg(nodes: Set<string>): string {
  return DIAGRAM_NODES.filter((n) => n.area && nodes.has(n.id))
    .map((n) => {
      const [x0, y0, x1, y1] = n.area!.rect.map((v) => v * U);
      const corners: Array<[number, number]> = [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]];
      scene?.strokes.push({ what: `borde ${n.id}`, points: corners, width: 2.5 });
      const streets = n.area!.streets.map((st) => {
        const [x, y] = at(st.xy);
        return text(x, y, st.text, { size: DIAGRAM_MIN_TEXT, italic: true, fill: MUTED, anchor: 'middle', halo: PAPER });
      });
      return `<rect x="${fmt(x0)}" y="${fmt(y0)}" width="${fmt(x1 - x0)}" height="${fmt(y1 - y0)}" rx="8" fill="${PAPER}" stroke="${INK}" stroke-width="2.5"/>${streets.join('')}`;
    })
    .join('');
}

/** Número de un puente: un disco del color de los rótulos del agua. */
function bridgeMarker(x: number, y: number, n: number): string {
  return (
    `<circle cx="${fmt(x)}" cy="${fmt(y)}" r="${BRIDGE_MARKER_R}" fill="${SHARE_MAP_COLORS.waterLabel}" stroke="${PAPER}" stroke-width="1.5"/>` +
    text(x, y + DIAGRAM_MIN_TEXT * 0.36, String(n), { size: DIAGRAM_MIN_TEXT, weight: 700, fill: PAPER, anchor: 'middle' })
  );
}

/** Los números de los puentes, en el agua junto a cada cruce, encima de las líneas. */
function bridgeMarkersSvg(): string {
  return WATER.bridges
    .map((b, i) => {
      const [x, y] = at(b.marker);
      scene?.discs.push({ what: `puente ${b.name}`, at: [x, y], r: BRIDGE_MARKER_R });
      return bridgeMarker(x, y, i + 1);
    })
    .join('');
}

/** Clave de los puentes: número, nombre y quiénes lo cruzan. */
function bridgeKeySvg(): string {
  const [x0, y0] = at(BRIDGE_KEY);
  const lh = DIAGRAM_MIN_TEXT * 1.15;
  // Mismo título y ritmo que la leyenda.
  const parts = [text(x0, y0, 'Puentes', { size: 18, weight: 700, halo: PAPER })];
  let y = y0 + 30;
  WATER.bridges.forEach((b, i) => {
    parts.push(
      bridgeMarker(x0 + BRIDGE_MARKER_R, y - 6, i + 1),
      text(x0 + 2 * BRIDGE_MARKER_R + 6, y, b.name, { size: DIAGRAM_MIN_TEXT, weight: 700, halo: PAPER }),
      text(x0 + 2 * BRIDGE_MARKER_R + 6, y + lh, b.crossing, { size: DIAGRAM_MIN_TEXT, fill: MUTED, halo: PAPER }),
    );
    y += lh * (1 + b.crossing.split('\n').length) + 6;
  });
  return `<g>${parts.join('')}</g>`;
}

function corridorsSvg(data: NetworkDiagramData): string {
  const items = data.corridors.map((c) => {
    const [a, b] = c.edge.split('|');
    const points = edgeGridPoints(a, b).map(at);
    const w = pipeWidth(c.codes.length);
    pushStroke(`tramo ${c.edge}`, points, w + 2 * PIPE_CASING);
    return { d: pathOf(points), w };
  });
  const casing = items.map((i) => `<path d="${i.d}" stroke-width="${fmt(i.w + 2 * PIPE_CASING)}"/>`).join('');
  const fill = items.map((i) => `<path d="${i.d}" stroke-width="${fmt(i.w)}"/>`).join('');
  return (
    `<g fill="none" stroke="${PIPE_EDGE}" stroke-linecap="round" stroke-linejoin="round">${casing}</g>` +
    `<g fill="none" stroke="${PIPE_FILL}" stroke-linecap="round" stroke-linejoin="round">${fill}</g>`
  );
}

const segKey = (p: GridPoint, q: GridPoint) => {
  const a = `${p[0]},${p[1]}`;
  const b = `${q[0]},${q[1]}`;
  return a < b ? `${a}|${b}` : `${b}|${a}`;
};

/** Puntos de grilla de un recorrido interurbano por sus lugares, sin repetir las esquinas. */
function pathGridPoints(places: readonly string[]): GridPoint[] {
  const points: GridPoint[] = [];
  for (let i = 1; i < places.length; i++) {
    const edge = edgeGridPoints(places[i - 1], places[i]);
    const last = points[points.length - 1];
    // Al cruzar un área se llega por una entrada y se sale por otra: se unen por adentro (queda tapado).
    if (last && (last[0] !== edge[0][0] || last[1] !== edge[0][1])) points.push(...autoBend(last, edge[0]).slice(1));
    points.push(...(i === 1 ? edge : edge.slice(1)));
  }
  return points;
}

function sortedNetworks(data: NetworkDiagramData) {
  return [...data.interurban].sort((x, y) => NETWORK_ORDER.indexOf(x.network) - NETWORK_ORDER.indexOf(y.network));
}

function interurbanSvg(data: NetworkDiagramData): string {
  // Por segmento de grilla, qué redes pasan: si van dos, se corren a cada lado del eje.
  const networks = sortedNetworks(data);
  const bySegment = new Map<string, string[]>();
  for (const net of networks) {
    for (const places of net.paths) {
      const pts = pathGridPoints(places);
      for (let i = 1; i < pts.length; i++) {
        const key = segKey(pts[i - 1], pts[i]);
        const list = bySegment.get(key) ?? [];
        if (!list.includes(net.network)) list.push(net.network);
        bySegment.set(key, list);
      }
    }
  }
  const step = INTERURBAN_WIDTH + 2.5;
  const groups: string[] = [];
  for (const net of networks) {
    const paths: string[] = [];
    for (const places of net.paths) {
      const pts = pathGridPoints(places);
      const segments: Segment[] = [];
      for (let i = 1; i < pts.length; i++) {
        const key = segKey(pts[i - 1], pts[i]);
        const list = bySegment.get(key)!;
        const canonical = (list.indexOf(net.network) - (list.length - 1) / 2) * step;
        const forward = key.startsWith(`${pts[i - 1][0]},${pts[i - 1][1]}|`);
        segments.push({ from: at(pts[i - 1]), to: at(pts[i]), offset: forward ? canonical : -canonical });
      }
      const line = offsetPolyline(segments);
      pushStroke(`interurbano ${net.codes.join(' ')}`, line, INTERURBAN_WIDTH);
      paths.push(`<path d="${pathOf(line)}"/>`);
    }
    groups.push(`<g stroke="${networkColor(net.codes)}">${paths.join('')}</g>`);
  }
  // Un filete de papel debajo separa dos interurbanos que van juntos (y del gris del tubo).
  const casing = groups.join('').replace(/<g stroke="[^"]+">/g, '<g>');
  return (
    `<g fill="none" stroke="${PAPER}" stroke-width="${INTERURBAN_WIDTH + 2.5}" stroke-linecap="round" stroke-linejoin="round">${casing}</g>` +
    `<g fill="none" stroke-width="${INTERURBAN_WIDTH}" stroke-linecap="round" stroke-linejoin="round">${groups.join('')}</g>`
  );
}

function biotrenSvg(data: NetworkDiagramData): string {
  if (!showsBiotren()) return '';
  return (['L1', 'L2'] as const)
    .map((line) => {
      const points = biotrenGridPoints(data.biotren[line]).map(at);
      scene?.strokes.push({ what: `Biotrén ${line}`, points, width: BIOTREN_WIDTH });
      return `<path d="${pathOf(points)}" fill="none" stroke="${BIOTREN_IDENTITY[line]}" stroke-width="${BIOTREN_WIDTH}" stroke-linecap="round" stroke-linejoin="round"/>`;
    })
    .join('');
}

function interchangesSvg(): string {
  if (view !== 'red') return '';
  return INTERCHANGES.map(({ node: id, station: name }) => {
    const points = [at(endpoint(id, name)), at(station(name).xy)];
    pushStroke(`combinación ${id}`, points, 10);
    const d = pathOf(points);
    return `<path d="${d}" stroke="${INK}" stroke-width="10"/><path d="${d}" stroke="${PAPER}" stroke-width="5"/>`;
  }).join('');
}

const CITY_IDS = new Set(['centro', 'talcahuano', 'colon-hualpen', 'penco', 'tome', 'chiguayante', 'hualqui', 'san-pedro', 'coronel', 'lota', 'santa-juana']);

const sameName = (a: string, b: string) => a.replace(/\n/g, ' ').toLowerCase() === b.toLowerCase();

/** Lugares clave que comparten nombre con su estación: el rótulo va una sola vez, del lado de la estación. */
function mergedLabels(): Map<string, string> {
  const merged = new Map<string, string>();
  for (const { node: id, station: name } of INTERCHANGES) if (sameName(node(id).name, name)) merged.set(name, id);
  return merged;
}

const placeStyle = (id: string): TextOptions =>
  CITY_IDS.has(id) ? { size: 21, weight: 700, halo: PAPER } : { size: 17, weight: 600, halo: PAPER };

/** Separación del rótulo de un lugar: más si le llega un tubo ancho. */
function labelGap(data: NetworkDiagramData, id: string): number {
  let widest = 0;
  for (const c of data.corridors) if (c.edge.split('|').includes(id)) widest = Math.max(widest, pipeWidth(c.codes.length));
  return Math.max(12, widest / 2 + PIPE_CASING + 4);
}

function nodesSvg(data: NetworkDiagramData, nodes: Set<string>): string {
  const discs: string[] = [];
  const labels: string[] = [];
  // En la red, el lugar que comparte nombre con su estación lo nombra la estación.
  const merged = new Set(view === 'red' ? mergedLabels().values() : []);
  for (const n of DIAGRAM_NODES) {
    if (n.junction || !nodes.has(n.id)) continue;
    const p = at(n.xy);
    if (n.area) {
      // El área ya está dibujada (centroAreaSvg): solo el nombre, adentro.
      const [x, y] = at(n.labelAt ?? n.xy);
      labels.push(text(x, y, n.name, { ...placeStyle(n.id), anchor: 'middle' }));
      continue;
    }
    scene?.discs.push({ what: n.id, at: p, r: 7.75 });
    discs.push(`<circle cx="${fmt(p[0])}" cy="${fmt(p[1])}" r="6.5" fill="${PAPER}" stroke="${INK}" stroke-width="2.5"/>`);
    if (merged.has(n.id)) continue;
    if (n.labelAt) {
      const [x, y] = at(n.labelAt);
      labels.push(text(x, y, n.name, { ...placeStyle(n.id), anchor: 'middle' }));
    } else {
      const q: [number, number] = n.labelOffset ? [p[0] + n.labelOffset[0] * U, p[1] + n.labelOffset[1] * U] : p;
      const side = (view !== 'red' && n.labelIn?.[view]) || n.label;
      labels.push(sideLabel(q, side, n.name, labelGap(data, n.id), placeStyle(n.id)));
    }
  }
  return discs.join('') + labels.join('');
}

function stationsSvg(data: NetworkDiagramData): string {
  const discs: string[] = [];
  const labels: string[] = [];
  const merged = mergedLabels();
  const seen = new Set<string>();
  for (const line of ['L1', 'L2'] as const) {
    for (const name of data.biotren[line]) {
      if (seen.has(name)) continue;
      seen.add(name);
      const s = station(name);
      const p = at(s.xy);
      const shared = data.biotren.L1.includes(name) && data.biotren.L2.includes(name);
      scene?.discs.push({ what: name, at: p, r: shared ? 10 : 6.25 });
      discs.push(
        shared
          ? `<circle cx="${fmt(p[0])}" cy="${fmt(p[1])}" r="8.5" fill="${PAPER}" stroke="${INK}" stroke-width="3"/>`
          : `<circle cx="${fmt(p[0])}" cy="${fmt(p[1])}" r="5" fill="${PAPER}" stroke="${BIOTREN_IDENTITY[line]}" stroke-width="2.5"/>`,
      );
      // En la red, la estación de un área (Concepción) la nombra el área; solo, va como ciudad.
      const area = INTERCHANGES.find((c) => c.station === name && node(c.node).area);
      if (area && view === 'red') continue;
      const place = merged.get(name) ?? area?.node;
      const content = STATION_LABEL_TEXT[name] ?? name;
      labels.push(sideLabel(p, s.label, content, 10, place ? placeStyle(place) : { size: DIAGRAM_MIN_TEXT, halo: PAPER }));
    }
  }
  return discs.join('') + labels.join('');
}

function streetLabelsSvg(data: NetworkDiagramData): string {
  const edges = visibleEdges(data);
  return STREET_LABELS.filter((l) => edges.has(l.edge)).map(({ edge, text: content, t = 0.5, right = false }) => {
    const [a, b] = edge.split('|');
    const pts = edgeGridPoints(a, b).map(at);
    // El segmento más largo del tramo lleva el nombre.
    let best = 1;
    for (let i = 2; i < pts.length; i++) {
      if (Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]) > Math.hypot(pts[best][0] - pts[best - 1][0], pts[best][1] - pts[best - 1][1])) best = i;
    }
    const [p, q] = [pts[best - 1], pts[best]];
    let angle = (Math.atan2(q[1] - p[1], q[0] - p[0]) * 180) / Math.PI;
    if (angle > 90) angle -= 180;
    if (angle <= -90) angle += 180;
    const x = p[0] + (q[0] - p[0]) * t;
    const y = p[1] + (q[1] - p[1]) * t;
    const r = (angle * Math.PI) / 180;
    // Al costado del tubo: la línea base a 18 puntos a la izquierda del sentido de lectura; a la
    // derecha, la letra entera queda del otro lado, así que la línea base va más lejos.
    const away = right ? -(18 + DIAGRAM_MIN_TEXT * 0.72) : 18;
    const ox = Math.sin(r) * away;
    const oy = -Math.cos(r) * away;
    return text(x + ox, y + oy + 5, content, { size: DIAGRAM_MIN_TEXT, italic: true, fill: MUTED, anchor: 'middle', rotate: angle, halo: PAPER });
  }).join('');
}

/** Insignia de un código, como la del visor: color de la línea y texto en mono. */
function badge(x: number, y: number, code: string, color: string, size = DIAGRAM_MIN_TEXT): { svg: string; width: number } {
  const w = code.length * size * 0.6 + size * 0.9;
  const h = size * 1.45;
  return {
    width: w,
    svg:
      `<rect x="${fmt(x)}" y="${fmt(y - h / 2)}" width="${fmt(w)}" height="${fmt(h)}" rx="${fmt(h * 0.28)}" fill="${color}"/>` +
      text(x + w / 2, y + size * 0.36, code, { size, weight: 500, fill: readableTextOn(color), anchor: 'middle', family: MONO }),
  };
}

function header(): string {
  const x0 = 3 * U;
  const l = logotipoLayout({ tone: 'positivo', domain: true });
  const h = 30;
  const sc = h / l.height;
  const lx = W - x0 - l.width * sc;
  const ly = 30;
  const iso = isotipoParts('positivo')
    .map((p) => `<path fill="${p.fill}" d="${p.d}"/>`)
    .join('');
  const logo =
    `<g transform="translate(${fmt(lx)} ${fmt(ly - l.top * sc)}) scale(${fmt(sc)})">` +
    `<g transform="translate(${fmt(l.iso.x)} ${fmt(l.iso.y)}) scale(${fmt(l.iso.scale)})">${iso}</g>` +
    `<path fill="${l.ink}" transform="translate(${fmt(l.textX)} 0)" d="${WORDMARK_CONCE.d}"/>` +
    `<path fill="${l.muted}" transform="translate(${fmt(l.textX + WORDMARK_CONCE.width)} 0)" d="${WORDMARK_DOMAIN.d}"/>` +
    '</g>';
  return (
    `<rect width="${W}" height="${fmt(TOP * U)}" fill="${PAPER}"/>` +
    text(x0, 54, DIAGRAM_VIEWS[view].title, { size: 36, weight: 700 }) +
    text(x0, 128, SUBTITLES[view], { size: 19, fill: MUTED }) +
    logo +
    text(W - x0, ly + h + 26, 'Visor ciudadano', { size: 18, fill: MUTED, anchor: 'end' })
  );
}

/** Muestra de un tubo de corredor, de `len` puntos. */
function pipeSample(x: number, y: number, len: number, width: number): string {
  return (
    `<path d="M${fmt(x)} ${fmt(y)}h${len}" stroke="${PIPE_EDGE}" stroke-width="${fmt(width + 2 * PIPE_CASING)}" stroke-linecap="round"/>` +
    `<path d="M${fmt(x)} ${fmt(y)}h${len}" stroke="${PIPE_FILL}" stroke-width="${width}" stroke-linecap="round"/>`
  );
}

/** Destino de cada red interurbana en la leyenda: los términos de sus recorridos. */
function networkDestination(net: NetworkDiagramData['interurban'][number]): string {
  const names = net.termini.map((t) => node(t.node).name.replace(/\n/g, ' '));
  return `a ${names.length > 1 ? `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}` : names[0]}`;
}

function legendSvg(data: NetworkDiagramData): string {
  const x0 = LEGEND[0] * U;
  const parts: string[] = [];
  let y = LEGEND[1] * U;
  const row = 30;
  const heading = (t: string) => {
    parts.push(text(x0, y, t, { size: 18, weight: 700 }));
    y += row;
  };
  const sampleX = x0 + 50;

  if (showsBiotren()) {
    heading('Biotrén');
    for (const line of ['L1', 'L2'] as const) {
      const stations = data.biotren[line];
      const b = badge(x0, y - 6, line, BIOTREN_IDENTITY[line]);
      parts.push(b.svg, text(x0 + 50, y, `${stations[0]} a\n${stations[stations.length - 1]}`, { size: DIAGRAM_MIN_TEXT }));
      y += row + DIAGRAM_MIN_TEXT * 1.15;
    }
    parts.push(
      `<circle cx="${fmt(x0 + 18)}" cy="${fmt(y - 6)}" r="5" fill="${PAPER}" stroke="${BIOTREN_IDENTITY.L1}" stroke-width="2.5"/>`,
      text(sampleX, y, 'Estación', { size: DIAGRAM_MIN_TEXT }),
    );
    y += row;
    if (view === 'red') {
      parts.push(
        `<path d="M${fmt(x0 + 4)} ${fmt(y - 6)}h28" stroke="${INK}" stroke-width="10" stroke-linecap="round"/>`,
        `<path d="M${fmt(x0 + 4)} ${fmt(y - 6)}h28" stroke="${PAPER}" stroke-width="5" stroke-linecap="round"/>`,
        `<circle cx="${fmt(x0 + 4)}" cy="${fmt(y - 6)}" r="5" fill="${PAPER}" stroke="${BIOTREN_IDENTITY.L1}" stroke-width="2.5"/>`,
        `<circle cx="${fmt(x0 + 32)}" cy="${fmt(y - 6)}" r="6.5" fill="${PAPER}" stroke="${INK}" stroke-width="2.5"/>`,
        text(sampleX, y, 'Combinación con micros', { size: DIAGRAM_MIN_TEXT }),
      );
      y += row;
    }
    y += row * 0.6;
  }

  if (showsCorridors()) {
    heading('Micros urbanas');
    parts.push(text(x0, y - 4, 'Recorridos que pasan por el tramo', { size: DIAGRAM_MIN_TEXT, fill: MUTED }));
    y += row;
    for (const t of PIPE_TIERS.filter((tier) => tier.min >= 4)) {
      parts.push(pipeSample(x0 + 6, y - 6, 30, t.width), text(sampleX, y, t.label, { size: DIAGRAM_MIN_TEXT }));
      y += row;
    }
  }
  const place = () => {
    parts.push(
      `<circle cx="${fmt(x0 + 18)}" cy="${fmt(y - 6)}" r="6.5" fill="${PAPER}" stroke="${INK}" stroke-width="2.5"/>`,
      text(sampleX, y, 'Lugar clave', { size: DIAGRAM_MIN_TEXT }),
    );
  };
  if (showsCorridors()) {
    place();
    y += row * 1.6;
  }

  if (!showsInterurban()) {
    if (scene) scene.legendBottom = y - row * 1.6 + DIAGRAM_MIN_TEXT * 0.3;
    return parts.join('');
  }
  heading('Interurbanos');
  const right = W - 3 * U;
  for (const net of sortedNetworks(data)) {
    let x = x0;
    for (const code of net.codes) {
      const b = badge(x, y - 6, code, INTERURBAN_IDENTITY[code] ?? MUTED);
      parts.push(b.svg);
      x += b.width + 6;
    }
    // El destino va al lado de las insignias si cabe; si no, debajo.
    const destination = networkDestination(net);
    if (x + 6 + textWidth(destination, DIAGRAM_MIN_TEXT) > right) {
      x = x0;
      y += row;
    }
    parts.push(text(x + 6 * Number(x > x0), y, destination, { size: DIAGRAM_MIN_TEXT }));
    y += row * 1.25;
  }
  if (!showsCorridors()) {
    // Sin micros urbanas, el lugar clave va al final, después de los interurbanos.
    place();
    y += row * 1.25;
  }
  if (scene) scene.legendBottom = y - row * 1.25 + DIAGRAM_MIN_TEXT * 0.3;
  return parts.join('');
}

function footerText(data: NetworkDiagramData, version: string): string {
  const osm = '(© colaboradores de OpenStreetMap)';
  if (view === 'biotren') {
    return (
      `Fuente: estaciones del Biotrén, costa y río de OpenStreetMap ${osm}. Plano esquemático, sin escala:\n` +
      'el trazado de las líneas es aproximado. Horarios y llegadas de cada estación en conce.patagua.dev'
    );
  }
  if (view === 'interurbanos') {
    return (
      `Fuente: GTFS oficial de la DTPR (versión del ${version}), costa y río de OpenStreetMap ${osm}.\n` +
      'Plano esquemático, sin escala: cada línea une los lugares clave por donde pasan sus recorridos.\n' +
      'Detalle de cada recorrido, horarios y llegadas en conce.patagua.dev'
    );
  }
  const what = view === 'red' ? 'estaciones del Biotrén y costa\nde OpenStreetMap' : 'costa y río\nde OpenStreetMap';
  return (
    `Fuente: GTFS oficial de la DTPR (versión del ${version}; ${data.urbanRoutes} recorridos urbanos), ${what} ${osm}. Plano esquemático, sin escala: muestra los tramos con ${MIN_CORRIDOR_ROUTES} recorridos\n` +
    'urbanos o más entre lugares clave. Detalle de cada línea, horarios y llegadas en conce.patagua.dev'
  );
}

function footer(data: NetworkDiagramData): string {
  const s = data.source;
  const version = s.feedVersion.replace(/\D+/g, '').replace(/(\d{4})(\d{2})(\d{2})/, '$3-$2-$1');
  const y = (BOTTOM + 2) * U;
  return (
    `<rect y="${fmt(BOTTOM * U)}" width="${W}" height="${fmt(H - BOTTOM * U)}" fill="${PAPER}"/>` +
    `<path d="M${3 * U} ${fmt(BOTTOM * U + 4)}H${W - 3 * U}" stroke="#e4e4e7" stroke-width="1.5"/>` +
    text(3 * U, y, footerText(data, version), { size: DIAGRAM_MIN_TEXT, fill: MUTED })
  );
}

function landmarksSvg(nodes: Set<string>): string {
  return LANDMARKS.filter((l) => !l.near || nodes.has(l.near)).map((l) => {
    const [x, y] = at(l.xy);
    return text(x, y, l.text, { size: DIAGRAM_MIN_TEXT, italic: true, fill: MUTED, anchor: l.anchor ?? 'middle', halo: PAPER });
  }).join('');
}

/** Flecha del norte: el plano es esquemático, pero el norte va arriba. */
function northArrowSvg(): string {
  const [x, y] = at(NORTH_ARROW);
  const h = 1.6 * U;
  return (
    `<g aria-hidden="true"><path d="M${fmt(x)} ${fmt(y - h / 2)}L${fmt(x + 7)} ${fmt(y + h / 2)}L${fmt(x)} ${fmt(y + h / 2 - 6)}L${fmt(x - 7)} ${fmt(y + h / 2)}Z" fill="${MUTED}"/>` +
    text(x, y - h / 2 - 6, 'N', { size: DIAGRAM_MIN_TEXT, weight: 700, fill: MUTED, anchor: 'middle' }) +
    '</g>'
  );
}

/** Insignias de los códigos que terminan en cada lugar, bajo su rótulo. */
function terminiSvg(data: NetworkDiagramData): string {
  const out: string[] = [];
  for (const net of data.interurban) {
    for (const t of net.termini) {
      const n = node(t.node);
      const p = at(n.xy);
      const widths = t.codes.map((c) => c.length * DIAGRAM_MIN_TEXT * 0.6 + DIAGRAM_MIN_TEXT * 0.9);
      const total = widths.reduce((a, b) => a + b, 0) + 5 * (t.codes.length - 1);
      const lines = n.name.split('\n').length;
      const below = n.label.startsWith('s') ? 12 + lines * 25 + 14 : 30;
      let x = n.label.includes('w') ? p[0] - 12 - total : n.label.includes('e') ? p[0] + 12 : p[0] - total / 2;
      const y = p[1] + below;
      t.codes.forEach((code, i) => {
        const b = badge(x, y, code, INTERURBAN_IDENTITY[code] ?? MUTED);
        out.push(b.svg);
        scene?.labels.push({ text: code, x0: x, y0: y - 12, x1: x + b.width, y1: y + 12 });
        x += widths[i] + 5;
      });
    }
  }
  return out.join('');
}

/** Insignias L1 y L2 sobre la línea, donde no hay estaciones cerca. */
function biotrenBadgesSvg(): string {
  if (!showsBiotren()) return '';
  return BIOTREN_BADGES.map(({ line, xy }) => {
    const [x, y] = at(xy);
    const w = 2 * DIAGRAM_MIN_TEXT * 0.6 + DIAGRAM_MIN_TEXT * 0.9;
    return badge(x - w / 2, y, line, BIOTREN_IDENTITY[line]).svg;
  }).join('');
}

/** Texto alternativo del afiche. */
export function networkDiagramAlt(data: NetworkDiagramData, v: DiagramView = 'red'): string {
  const n = data.biotren;
  if (v === 'biotren') {
    return `Plano esquemático del Biotrén del Gran Concepción: L1 ${n.L1[0]} – ${n.L1[n.L1.length - 1]} (${n.L1.length} estaciones) y L2 ${n.L2[0]} – ${n.L2[n.L2.length - 1]} (${n.L2.length} estaciones).`;
  }
  if (v === 'urbanos') return `Plano esquemático de las micros urbanas del Gran Concepción: ${data.corridors.length} tramos con ${MIN_CORRIDOR_ROUTES} recorridos o más entre lugares clave.`;
  if (v === 'interurbanos') {
    return `Plano esquemático de los interurbanos del Gran Concepción: ${sortedNetworks(data)
      .map((net) => `${net.codes.join(', ')} ${networkDestination(net)}`)
      .join('; ')}.`;
  }
  return `Plano esquemático de la red de transporte público del Gran Concepción: Biotrén (L1 ${data.biotren.L1[0]} – ${data.biotren.L1[data.biotren.L1.length - 1]}, L2 ${data.biotren.L2[0]} – ${data.biotren.L2[data.biotren.L2.length - 1]}), ${data.corridors.length} tramos de micros urbanas e interurbanos a Tomé, Lota y Santa Juana.`;
}

/** Lo dibujado con su geometría: rótulos, trazos y discos (para las pruebas). */
export function networkDiagramScene(data: NetworkDiagramData, v: DiagramView = 'red'): Scene {
  scene = { labels: [], strokes: [], discs: [], legendBottom: 0 };
  try {
    networkDiagramSvg(data, v);
    return scene;
  } finally {
    scene = null;
  }
}

export function networkDiagramSvg(all: NetworkDiagramData, v: DiagramView = 'red'): string {
  view = v;
  try {
    const data = viewData(all);
    const nodes = visibleNodes(data);
    return (
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(networkDiagramAlt(all, v))}" font-family='${SANS}'>` +
      `<rect width="${W}" height="${H}" fill="${PAPER}"/>` +
      waterSvg() +
      corridorsSvg(data) +
      interurbanSvg(data) +
      biotrenSvg(data) +
      `<g fill="none" stroke-linecap="round">${interchangesSvg()}</g>` +
      areasSvg(nodes) +
      biotrenBadgesSvg() +
      bridgeMarkersSvg() +
      streetLabelsSvg(data) +
      landmarksSvg(nodes) +
      bridgeKeySvg() +
      northArrowSvg() +
      stationsSvg(data) +
      nodesSvg(data, nodes) +
      terminiSvg(data) +
      header() +
      legendSvg(data) +
      footer(data) +
      '</svg>'
    );
  } finally {
    view = 'red';
  }
}
