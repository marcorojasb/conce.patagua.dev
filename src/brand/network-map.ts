// Plano de la red sobre la ciudad: la versión geográfica del plano
// esquemático (network-diagram.ts). Misma red (Biotrén, corredores de micros
// urbanas e interurbanos) dibujada sobre la forma real del Gran Concepción,
// con la costa, el Biobío y las calles principales de OpenStreetMap de fondo
// para orientarse, y con el centro de Concepción ampliado por una lupa
// (src/lib/network-map-flow.ts): la escala es la real en el centro y se
// achica hacia Tomé, Lota y Santa Juana.
//
// Los corredores siguen la calle por donde van las micros, con el ancho de
// cuántos recorridos urbanos la usan (los mismos anchos del esquemático). Es
// una pieza de la marca, en papel y en oscuro como el esquemático: sin colores,
// logos ni formas de los planos de EFE, Red, la DTPR o el MTT.

import { biobioBridge, type BiobioBridgeId } from '../data/biobio-bridges.ts';
import { BIOTREN_IDENTITY, INTERURBAN_IDENTITY } from '../data/route-identity.ts';
import { DIAGRAM_NODES } from '../data/network-diagram-layout.ts';
import {
  CENTRO_INSET,
  CENTRO_INSET_HEAD,
  CENTRO_LANDMARKS,
  CENTRO_STREET_LABELS,
  CENTRO_ZONE,
  FLOW_CELL,
  MAP_BOTTOM,
  MAP_BRIDGES,
  MAP_LANDMARKS,
  MAP_LENS,
  MAP_PANELS,
  MAP_PLACE_LABELS,
  MAP_SIZE,
  MAP_STREET_LABELS,
  MAP_TOP,
  MAP_AVENUES,
  MAP_GRAPH,
  MAP_STRAIGHTEN,
  type LabelSide,
} from '../data/network-map-layout.ts';
import { filletCorners, insetProjector, lensProjector, lensScaleAt, octilinear, offsetLine, simplifyPoints, smoothAlong, smoothPoints, type LatLng, type Point } from '../lib/network-map-flow.ts';
import { bridgeCrossingText } from '../lib/bridge-crossings.ts';
import { readableTextOn } from '../lib/utils.ts';
import { DIAGRAM_PALETTES, lineColor, textWidth, withDiagramTheme, wrapText, type DiagramPalette, type DiagramTheme } from './diagram-kit.ts';
import { isotipoParts, logotipoLayout } from './logo.ts';
import { PIPE_TIERS } from './network-diagram.ts';
import type { ShareGeography } from './share-card.ts';
import { WORDMARK_CONCE, WORDMARK_DOMAIN } from './wordmark.ts';

export interface NetworkMapRoad {
  name: string;
  ref: string;
  kind: 'motorway' | 'trunk' | 'primary' | 'secondary';
  lines: ReadonlyArray<ReadonlyArray<LatLng>>;
}

/** Una calle del centro (todas, para el recuadro). */
export interface NetworkMapStreet {
  name: string;
  kind: 'major' | 'street' | 'pedestrian';
  lines: ReadonlyArray<ReadonlyArray<LatLng>>;
}

type Tubes = ReadonlyArray<{ tier: number; points: ReadonlyArray<Point> }>;
type Interurban = ReadonlyArray<{ network: string; codes: readonly string[]; lines: ReadonlyArray<ReadonlyArray<Point>> }>;

export interface NetworkMapData {
  /** De dónde salen los recorridos: la copia fija del GTFS de Transapp (`date`, ISO), como el plano esquemático. */
  source: { label: string; url: string; date: string };
  urbanRoutes: number;
  /** Tramos de calle con micros urbanas: categoría de ancho (índice de PIPE_TIERS) y puntos del afiche. */
  tubes: Tubes;
  /** Interurbanos por red: códigos y trazados en puntos del afiche. */
  interurban: Interurban;
  /** Lo mismo en el recuadro del centro, a su escala. */
  centro: { tubes: Tubes; interurban: Interurban };
  /** Estaciones y vía del Biotrén, en lat/lng. */
  biotren: {
    L1: ReadonlyArray<{ name: string; at: LatLng }>;
    L2: ReadonlyArray<{ name: string; at: LatLng }>;
    track: { L1: ReadonlyArray<LatLng>; L2: ReadonlyArray<LatLng> };
  };
  /** Por puente del Biobío, los recorridos que lo cruzan (src/lib/bridge-crossings.ts), como el esquemático. */
  bridges: ReadonlyArray<{ id: BiobioBridgeId; codes: readonly string[] }>;
}

export interface NetworkMapSources {
  data: NetworkMapData;
  geography: ShareGeography;
  roads: readonly NetworkMapRoad[];
  centroStreets: readonly NetworkMapStreet[];
}

/** El afiche publicado (npm run map:build), rutas en public/. */
export { NETWORK_MAP_FILES, networkMapFiles } from './network-map-files.ts';

const { width: W, height: H } = MAP_SIZE;
const SANS = 'Inter, ui-sans-serif, system-ui, sans-serif';
const MONO = '"JetBrains Mono", ui-monospace, monospace';
/** Texto más chico, en puntos (el mismo del esquemático). */
export const MAP_MIN_TEXT = 16;

const PIPE_CASING = 1.25;
const INTERURBAN_WIDTH = 5;
const BIOTREN_WIDTH = 7;

const ROAD_WIDTH: Record<NetworkMapRoad['kind'], number> = { motorway: 5, trunk: 4.5, primary: 3.5, secondary: 2.5 };

/**
 * Colores de un tema del plano: los del esquemático (diagram-kit.ts: tinta,
 * papel, agua, tubos y logotipo) más la tierra y las calles de fondo. En papel
 * las calles son blancas con borde gris; en oscuro, un gris apenas más claro que
 * la tierra con borde más claro, como en el mapa base oscuro del visor, y
 * siempre por debajo de los tubos de las micros.
 */
interface MapPalette extends DiagramPalette {
  land: string;
  road: string;
  /** Borde de cada calle de fondo: la más importante, la más marcada. */
  roadCasing: Record<NetworkMapRoad['kind'], string>;
  /** Bordes de las calles del recuadro del centro. */
  centroCasing: { major: string; street: string };
  /** Nombres de las calles del recuadro. */
  streetLabel: string;
}

const MAP_PALETTES: Record<DiagramTheme, MapPalette> = {
  light: {
    ...DIAGRAM_PALETTES.light,
    land: '#f4f4f2',
    road: DIAGRAM_PALETTES.light.paper,
    roadCasing: { motorway: '#a1a1aa', trunk: '#b4b4bb', primary: '#c4c4ca', secondary: '#cfcfd4' },
    centroCasing: { major: '#b4b4bb', street: '#d0d0d5' },
    streetLabel: '#8a8a93',
  },
  dark: {
    ...DIAGRAM_PALETTES.dark,
    land: '#1c1c1f',
    road: '#2c2c31',
    roadCasing: { motorway: '#6b6b73', trunk: '#5c5c64', primary: '#4d4d55', secondary: '#424249' },
    centroCasing: { major: '#5c5c64', street: '#424249' },
    streetLabel: '#a1a1aa',
  },
};

/** Los colores del tema que se está dibujando (networkMapSvg los cambia). */
let P: MapPalette = MAP_PALETTES.light;

/** Los corredores, más angostos que en el esquemático: en la ciudad un tubo de 20 puntos tapaba barrios enteros. */
const PIPE_SCALE = 0.75;

const NETWORK_ORDER = ['Interurbano Santa Juana', 'Interurbano Lota', 'Interurbano Tomé'];
/** Corrimiento de cada red interurbana, para que dos que comparten calle vayan lado a lado. */
const NETWORK_OFFSET: Record<string, number> = { 'Interurbano Santa Juana': -3.5, 'Interurbano Lota': 3.5, 'Interurbano Tomé': 0 };

const project = lensProjector(MAP_LENS);
const projectInset = insetProjector(CENTRO_INSET);
const fmt = (n: number) => String(Math.round(n * 10) / 10);
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const pathOf = (pts: ReadonlyArray<readonly [number, number]>, close = false) =>
  pts.map(([x, y], i) => `${i ? 'L' : 'M'}${fmt(x)} ${fmt(y)}`).join('') + (close ? 'Z' : '');
/** Una línea enderezada: tramos rectos (Douglas-Peucker a `k` puntos) con las esquinas redondeadas. */
const straight = (pts: readonly Point[], k = MAP_STRAIGHTEN, closed = false) => smoothPoints(simplifyPoints(pts, k), 2, closed);
const lengthOf = (pts: readonly Point[]) => pts.reduce((sum, p, i) => (i ? sum + Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0), 0);

// --- Escena: lo dibujado, para ubicar rótulos y revisar choques ---------------

export interface MapBox {
  text: string;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface MapStroke {
  what: string;
  points: Point[];
  width: number;
}

/** Una tarjeta al margen (leyenda, puentes, título del recuadro) y lo que lleva adentro: textos, insignias y muestras. */
export interface MapPanel {
  what: string;
  box: MapBox;
  items: MapBox[];
}

interface Scene {
  labels: MapBox[];
  strokes: MapStroke[];
  discs: Array<{ what: string; at: Point; r: number }>;
  panels: MapPanel[];
}

/** Muestras de trazos y discos en una grilla, para saber rápido si un rótulo pisa algo. */
class Occupancy {
  private cells = new Map<string, Array<{ x: number; y: number; r: number; what: string }>>();
  private static C = 24;
  add(x: number, y: number, r: number, what: string) {
    const k = `${Math.floor(x / Occupancy.C)},${Math.floor(y / Occupancy.C)}`;
    let list = this.cells.get(k);
    if (!list) this.cells.set(k, (list = []));
    list.push({ x, y, r, what });
  }
  addStroke(s: MapStroke) {
    for (let i = 1; i < s.points.length; i++) {
      const [a, b] = [s.points[i - 1], s.points[i]];
      const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 3));
      for (let k = 0; k <= n; k++) this.add(a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n, s.width / 2, s.what);
    }
  }
  addBox(b: MapBox) {
    for (let x = b.x0; x <= b.x1; x += 4) for (let y = b.y0; y <= b.y1; y += 4) this.add(x, y, 0, `rótulo ${b.text}`);
    this.add(b.x1, b.y1, 0, `rótulo ${b.text}`);
  }
  /** Lo que pisa una caja, con `pad` de aire. */
  hits(b: MapBox, pad = 2, ignore?: (what: string) => boolean): string[] {
    const out = new Set<string>();
    const C = Occupancy.C;
    const R = 14;
    for (let cx = Math.floor((b.x0 - R) / C); cx <= Math.floor((b.x1 + R) / C); cx++) {
      for (let cy = Math.floor((b.y0 - R) / C); cy <= Math.floor((b.y1 + R) / C); cy++) {
        for (const s of this.cells.get(`${cx},${cy}`) ?? []) {
          if (ignore?.(s.what)) continue;
          const dx = Math.max(b.x0 - s.x, 0, s.x - b.x1);
          const dy = Math.max(b.y0 - s.y, 0, s.y - b.y1);
          if (Math.hypot(dx, dy) < s.r + pad) out.add(s.what);
        }
      }
    }
    return [...out];
  }
}

let scene: Scene | null = null;
let occupancy = new Occupancy();

function addStroke(s: MapStroke) {
  scene?.strokes.push(s);
  occupancy.addStroke(s);
}

function addDisc(what: string, at: Point, r: number) {
  scene?.discs.push({ what, at, r });
  occupancy.add(at[0], at[1], r, what);
}

// --- Texto -------------------------------------------------------------------

interface TextOptions {
  size: number;
  weight?: number;
  fill?: string;
  anchor?: 'start' | 'middle' | 'end';
  italic?: boolean;
  family?: string;
  rotate?: number;
  halo?: string;
}

function textSvg(x: number, y: number, content: string, o: TextOptions): string {
  const lines = content.split('\n');
  const lh = o.size * 1.15;
  const attrs = [
    `x="${fmt(x)}"`,
    `y="${fmt(y)}"`,
    `font-size="${o.size}"`,
    o.weight && o.weight !== 400 ? `font-weight="${o.weight}"` : '',
    o.italic ? 'font-style="italic"' : '',
    o.anchor && o.anchor !== 'start' ? `text-anchor="${o.anchor}"` : '',
    `fill="${o.fill ?? P.ink}"`,
    o.family ? `font-family='${o.family}'` : '',
    o.rotate ? `transform="rotate(${fmt(o.rotate)} ${fmt(x)} ${fmt(y)})"` : '',
    o.halo ? `stroke="${o.halo}" stroke-width="${fmt(o.size * 0.28)}" stroke-linejoin="round" paint-order="stroke"` : '',
  ]
    .filter(Boolean)
    .join(' ');
  if (lines.length === 1) return `<text ${attrs}>${esc(content)}</text>`;
  return `<text ${attrs}>${lines.map((l, i) => `<tspan x="${fmt(x)}" dy="${i === 0 ? 0 : fmt(lh)}">${esc(l)}</tspan>`).join('')}</text>`;
}

/** Cajas de un texto (una por línea) con su ancla en (x, y = línea base de la primera). */
function textBoxes(x: number, y: number, content: string, o: TextOptions): MapBox[] {
  const lh = o.size * 1.15;
  return content.split('\n').map((line, i) => {
    const w = textWidth(line, o.size, o.weight);
    const x0 = o.anchor === 'middle' ? x - w / 2 : o.anchor === 'end' ? x - w : x;
    const base = y + lh * i;
    return { text: content, x0, y0: base - o.size * 0.74, x1: x0 + w, y1: base + o.size * 0.22 };
  });
}

/** Un texto que entra a la escena (los rótulos con halo). */
function label(x: number, y: number, content: string, o: TextOptions): string {
  for (const b of textBoxes(x, y, content, o)) {
    scene?.labels.push(b);
    occupancy.addBox(b);
  }
  return textSvg(x, y, content, o);
}

/** Ancla de un rótulo junto a un punto, del lado pedido; el de varias líneas crece hacia afuera. */
function sideAnchor(p: Point, side: LabelSide, content: string, gap: number, size: number): { x: number; y: number; anchor: 'start' | 'middle' | 'end' } {
  const lines = content.split('\n').length;
  const lh = size * 1.15;
  const block = size * 0.72 + lh * (lines - 1);
  const diag = side.length === 2 ? gap * 0.7 : gap;
  const dx = side.includes('e') ? diag : side.includes('w') ? -diag : 0;
  const anchor = side.includes('e') ? 'start' : side.includes('w') ? 'end' : 'middle';
  let top: number;
  if (side.startsWith('n')) top = p[1] - (side.length === 2 ? diag : gap) - block;
  else if (side.startsWith('s')) top = p[1] + (side.length === 2 ? diag : gap);
  else top = p[1] - block / 2;
  return { x: p[0] + dx, y: top + size * 0.72, anchor };
}

const SIDES: LabelSide[] = ['e', 'w', 'n', 's', 'ne', 'se', 'nw', 'sw'];

/** Cuánto molesta pisar algo: otro rótulo o una calle con nombre mucho, una línea algo, un corredor poco. */
function hitCost(what: string): number {
  if (what.startsWith('rótulo') || what.startsWith('calle')) return 10;
  if (what.startsWith('corredor') || what === 'centro') return 1;
  return 6;
}

/**
 * Rótulo de un punto: prueba el lado pedido y después los demás, y se queda
 * con el que menos molesta (el primero que no pisa nada). Con `bounds`, un
 * lado que se sale del marco no sirve.
 */
function placeLabel(
  p: Point,
  prefer: LabelSide,
  content: string,
  gap: number,
  o: TextOptions,
  own: string[] = [],
  bounds?: { x0: number; y0: number; x1: number; y1: number },
): string {
  // Pegado al disco por el lado pedido y después los demás; si todo choca, en
  // dos líneas o un poco más lejos.
  const words = content.split(' ');
  const wrapped = !content.includes('\n') && words.length > 1 ? [words.slice(0, Math.ceil(words.length / 2)).join(' '), words.slice(Math.ceil(words.length / 2)).join(' ')].join('\n') : null;
  let best: { side: LabelSide; gap: number; text: string; cost: number } | null = null;
  search: for (const [k, far] of [1, 1.8, 2.6].entries()) {
    for (const text of wrapped ? [content, wrapped] : [content]) {
      const extra = k * 1.5 + (text === content ? 0 : 1.5);
      for (const side of [prefer, ...SIDES.filter((s) => s !== prefer)]) {
        const a = sideAnchor(p, side, text, gap * far, o.size);
        const boxes = textBoxes(a.x, a.y, text, { ...o, anchor: a.anchor });
        const out = bounds && boxes.some((b) => b.x0 < bounds.x0 || b.x1 > bounds.x1 || b.y0 < bounds.y0 || b.y1 > bounds.y1);
        const hits = new Set(boxes.flatMap((b) => occupancy.hits(b, 2, (w) => own.includes(w))));
        const cost = (out ? 1000 : 0) + [...hits].reduce((sum, w) => sum + hitCost(w), 0) + extra;
        if (!best || cost < best.cost) best = { side, gap: gap * far, text, cost };
        if (cost === extra) break search;
      }
    }
  }
  const a = sideAnchor(p, best!.side, best!.text, best!.gap, o.size);
  return label(a.x, a.y, best!.text, { ...o, anchor: a.anchor });
}

/**
 * Rótulo sin disco (una bahía, una referencia): va donde está o se corre de a
 * poco hasta donde no pise nada; se queda con lo que menos moleste.
 */
function freeLabel(x: number, y: number, content: string, o: TextOptions): string {
  let best: { x: number; y: number; cost: number } | null = null;
  for (let ring = 0; ring <= 5; ring++) {
    for (let i = 0; i < Math.max(1, ring * 8); i++) {
      const t = (i / Math.max(1, ring * 8)) * Math.PI * 2;
      const [cx, cy] = [x + Math.cos(t) * ring * 12, y + Math.sin(t) * ring * 9];
      const boxes = textBoxes(cx, cy, content, o);
      const hits = new Set(boxes.flatMap((b) => occupancy.hits(b, 2)));
      const cost = [...hits].reduce((sum, w) => sum + hitCost(w), 0) + ring * 0.8;
      if (!best || cost < best.cost) best = { x: cx, y: cy, cost };
    }
    if (best && best.cost <= ring * 0.8) break;
  }
  return label(best!.x, best!.y, content, o);
}

// --- Tarjetas al margen ------------------------------------------------------

const PANEL_INNER = MAP_PANELS.x1 - MAP_PANELS.x0 - 2 * MAP_PANELS.pad;

/**
 * Una tarjeta de la columna de la derecha (leyenda, puentes): junta lo que
 * lleva con sus cajas, para que la escena pueda probar que nada se pisa ni se
 * sale, y al cerrarla dibuja el fondo con el alto de lo que llevó.
 */
class Card {
  private parts: string[] = [];
  private items: MapBox[] = [];
  text(x: number, y: number, content: string, o: TextOptions) {
    this.items.push(...textBoxes(x, y, content, o));
    this.parts.push(textSvg(x, y, content, o));
  }
  mark(what: string, svg: string, box: { x0: number; y0: number; x1: number; y1: number }) {
    this.items.push({ text: what, ...box });
    this.parts.push(svg);
  }
  close(what: string, top: number, bottom: number): string {
    const box = { text: what, x0: MAP_PANELS.x0, y0: top, x1: MAP_PANELS.x1, y1: bottom };
    scene?.labels.push(box);
    scene?.panels.push({ what, box, items: this.items });
    occupancy.addBox(box);
    return `<rect x="${fmt(box.x0)}" y="${fmt(box.y0)}" width="${fmt(box.x1 - box.x0)}" height="${fmt(box.y1 - box.y0)}" rx="10" fill="${P.paper}" fill-opacity="0.94"/>` + this.parts.join('');
  }
}

/** Dónde termina la tarjeta del recuadro del centro (y empieza, con aire, la de los puentes). */
const CENTRO_CARD = {
  y0: CENTRO_INSET.at[1] - CENTRO_INSET_HEAD,
  y1: CENTRO_INSET.at[1] + CENTRO_INSET.size[1] + 12,
};

// --- Fondo -------------------------------------------------------------------

function clipDef(): string {
  return `<clipPath id="mapa"><rect x="0" y="${MAP_TOP}" width="${W}" height="${MAP_BOTTOM - MAP_TOP}"/></clipPath>`;
}

function waterSvg(g: ShareGeography): string {
  // La costa y el río también enderezados: la forma de la bahía, sin cada roca.
  const ring = (r: ReadonlyArray<LatLng>, minArea = 0) => {
    const raw = r.map(project);
    if (Math.abs(raw.reduce((a, p, i) => a + p[0] * raw[(i + 1) % raw.length][1] - raw[(i + 1) % raw.length][0] * p[1], 0) / 2) < minArea) return '';
    const pts = straight(raw, MAP_STRAIGHTEN * 0.8, true);
    return pts.length > 2 ? pathOf(pts, true) : '';
  };
  const sea = g.sea.map((r) => ring(r)).join('');
  const islands = g.islands.map((r) => ring(r)).join('');
  // Sin lagunas ni humedales chicos: quedan el Biobío, el Andalién y las lagunas grandes.
  const water = g.water
    .map((rings) => (ring(rings[0], 120) ? rings.map((r, i) => ring(r, i === 0 ? 120 : 40)).join('') : ''))
    .filter(Boolean)
    .map((d) => `<path d="${d}" fill-rule="evenodd"/>`)
    .join('');
  return `<g fill="${P.water}"><path d="${sea}"/>${water}</g><path d="${islands}" fill="${P.land}"/>`;
}

function roadsSvg(roads: readonly NetworkMapRoad[]): string {
  const order: NetworkMapRoad['kind'][] = ['secondary', 'primary', 'trunk', 'motorway'];
  const casing: string[] = [];
  const fill: string[] = [];
  for (const kind of order) {
    const width = ROAD_WIDTH[kind];
    const d = roads
      .filter((r) => r.kind === kind && (kind === 'motorway' || kind === 'trunk' || MAP_AVENUES.has(r.name)))
      .flatMap((r) => r.lines.map((l) => l.map(project)).filter((l) => lengthOf(l) > 25))
      .map((l) => pathOf(straight(l)))
      .join('');
    casing.push(`<path d="${d}" stroke="${P.roadCasing[kind]}" stroke-width="${width + 2}"/>`);
    fill.push(`<path d="${d}" stroke="${P.road}" stroke-width="${width}"/>`);
  }
  return `<g fill="none" stroke-linecap="round" stroke-linejoin="round">${casing.join('')}${fill.join('')}</g>`;
}

// --- Red ---------------------------------------------------------------------

function tubesSvg(tubes: Tubes): string {
  const byTier = [...tubes].sort((a, b) => b.tier - a.tier);
  const casing: string[] = [];
  const fill: string[] = [];
  for (const t of byTier) {
    const w = PIPE_TIERS[t.tier].width * PIPE_SCALE;
    const d = pathOf(t.points);
    addStroke({ what: `corredor ${PIPE_TIERS[t.tier].label}`, points: t.points.slice(), width: w + 2 * PIPE_CASING });
    casing.push(`<path d="${d}" stroke-width="${fmt(w + 2 * PIPE_CASING)}"/>`);
    fill.push(`<path d="${d}" stroke-width="${w}"/>`);
  }
  return (
    `<g fill="none" stroke="${P.pipeEdge}" stroke-linecap="round" stroke-linejoin="round">${casing.join('')}</g>` +
    `<g fill="none" stroke="${P.pipeFill}" stroke-linecap="round" stroke-linejoin="round">${fill.join('')}</g>`
  );
}

function sortedNetworks(interurban: Interurban) {
  return [...interurban].sort((x, y) => NETWORK_ORDER.indexOf(x.network) - NETWORK_ORDER.indexOf(y.network));
}

function networkColor(codes: readonly string[]): string {
  const color = INTERURBAN_IDENTITY[codes[0]];
  return color ? lineColor(color) : P.muted;
}

function interurbanSvg(interurban: Interurban): string {
  const groups: string[] = [];
  for (const net of sortedNetworks(interurban)) {
    const paths = net.lines.map((l) => {
      const line = offsetLine(l, NETWORK_OFFSET[net.network] ?? 0);
      addStroke({ what: `interurbano ${net.codes.join(' ')}`, points: line, width: INTERURBAN_WIDTH });
      return pathOf(line);
    });
    groups.push(`<path d="${paths.join('')}" stroke="${networkColor(net.codes)}"/>`);
  }
  const casing = groups.join('').replace(/stroke="#[0-9a-f]+"/g, '');
  return (
    `<g fill="none" stroke="${P.paper}" stroke-width="${INTERURBAN_WIDTH + 2.5}" stroke-linecap="round" stroke-linejoin="round">${casing}</g>` +
    `<g fill="none" stroke-width="${INTERURBAN_WIDTH}" stroke-linecap="round" stroke-linejoin="round">${groups.join('')}</g>`
  );
}

/**
 * La vía enderezada con las estaciones encima: se corta en cada estación y
 * cada tramo se endereza aparte, así la estación queda sobre la línea.
 */
const trackCache = new WeakMap<NetworkMapData, Partial<Record<'L1' | 'L2', { points: Point[]; at: Map<string, Point> }>>>();

function stationTrack(data: NetworkMapData, line: 'L1' | 'L2'): { points: Point[]; at: Map<string, Point> } {
  const cache = trackCache.get(data) ?? {};
  trackCache.set(data, cache);
  return (cache[line] ??= buildStationTrack(data, line));
}

function buildStationTrack(data: NetworkMapData, line: 'L1' | 'L2'): { points: Point[]; at: Map<string, Point> } {
  const track = densifyPts(data.biotren.track[line].map(project), 2);
  const cuts = data.biotren[line]
    .map((s) => {
      const p = project(s.at);
      let best = 0;
      for (let i = 1; i < track.length; i++) if (Math.hypot(track[i][0] - p[0], track[i][1] - p[1]) < Math.hypot(track[best][0] - p[0], track[best][1] - p[1])) best = i;
      return { name: s.name, i: best };
    })
    .sort((a, b) => a.i - b.i);
  const at = new Map<string, Point>();
  const points: Point[] = [];
  let from = 0;
  for (const c of [...cuts, { name: '', i: track.length - 1 }]) {
    if (c.i <= from && points.length) {
      if (c.name) at.set(c.name, track[from]);
      continue;
    }
    const piece = filletCorners(octilinear(smoothAlong(track.slice(from, c.i + 1), 20), MAP_GRAPH.tolerance * 0.8), MAP_GRAPH.fillet);
    points.push(...(points.length ? piece.slice(1) : piece));
    if (c.name) at.set(c.name, track[c.i]);
    from = c.i;
  }
  return { points, at };
}

function densifyPts(points: readonly Point[], step: number): Point[] {
  const out: Point[] = points.length ? [points[0]] : [];
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]];
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    for (let k = 1; k <= n; k++) out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  }
  return out;
}

/** Dónde va cada estación: sobre su vía enderezada (la de la L1 si está en las dos). */
function stationPoint(data: NetworkMapData, name: string, fallback: LatLng): Point {
  return stationTrack(data, 'L1').at.get(name) ?? stationTrack(data, 'L2').at.get(name) ?? project(fallback);
}

function biotrenSvg(data: NetworkMapData): string {
  return (['L1', 'L2'] as const)
    .map((line) => {
      const points = stationTrack(data, line).points;
      addStroke({ what: `Biotrén ${line}`, points, width: BIOTREN_WIDTH });
      const d = pathOf(points);
      return (
        `<path d="${d}" fill="none" stroke="${P.paper}" stroke-width="${BIOTREN_WIDTH + 3}" stroke-linecap="round" stroke-linejoin="round"/>` +
        `<path d="${d}" fill="none" stroke="${lineColor(BIOTREN_IDENTITY[line])}" stroke-width="${BIOTREN_WIDTH}" stroke-linecap="round" stroke-linejoin="round"/>`
      );
    })
    .join('');
}

const STATION_LABEL_TEXT: Record<string, string> = {
  'Cardenal Raúl Silva Henríquez': 'Cardenal Raúl\nSilva Henríquez',
  'Mercado de Talcahuano': 'Mercado de\nTalcahuano',
  'UTF Santa María': 'UTF Santa María',
  // Junto al lugar «Concepción centro»: que se lea que es la estación.
  Concepción: 'Estación Concepción',
};

function stationsDiscs(data: NetworkMapData): string {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const line of ['L1', 'L2'] as const) {
    for (const s of data.biotren[line]) {
      if (seen.has(s.name)) continue;
      seen.add(s.name);
      const p = stationPoint(data, s.name, s.at);
      const shared = data.biotren.L1.some((x) => x.name === s.name) && data.biotren.L2.some((x) => x.name === s.name);
      addDisc(s.name, p, shared ? 10 : 6.25);
      out.push(
        shared
          ? `<circle cx="${fmt(p[0])}" cy="${fmt(p[1])}" r="8.5" fill="${P.paper}" stroke="${P.ink}" stroke-width="3"/>`
          : `<circle cx="${fmt(p[0])}" cy="${fmt(p[1])}" r="5" fill="${P.paper}" stroke="${lineColor(BIOTREN_IDENTITY[line])}" stroke-width="2.5"/>`,
      );
    }
  }
  return out.join('');
}

const STATION_SIDE: Record<string, LabelSide> = {
  'Mercado de Talcahuano': 'w',
  'El Arenal': 'w',
  Higueras: 'w',
  'Los Cóndores': 'w',
  'UTF Santa María': 'e',
  'Lorenzo Arenas': 'w',
  Concepción: 'w',
  Chiguayante: 'w',
  'Pedro Medina': 'w',
  Manquimávida: 'w',
  'La Leonera': 'w',
  Hualqui: 'n',
  'Juan Pablo II': 'nw',
  'Diagonal Bío-Bío': 'n',
};

const sameName = (a: string, b: string) => a.replace(/\n/g, ' ').toLowerCase() === b.toLowerCase();

/** Estaciones con el mismo nombre que un lugar clave: el rótulo va una sola vez, el del lugar. */
const MERGED_STATIONS = {
  has: (station: string) => DIAGRAM_NODES.some((n) => !n.junction && sameName(n.name, station)),
};

function stationLabels(data: NetworkMapData): string {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const line of ['L1', 'L2'] as const) {
    for (const s of data.biotren[line]) {
      if (seen.has(s.name) || MERGED_STATIONS.has(s.name)) continue;
      seen.add(s.name);
      const p = stationPoint(data, s.name, s.at);
      out.push(placeLabel(p, STATION_SIDE[s.name] ?? 'w', STATION_LABEL_TEXT[s.name] ?? s.name, 10, { size: MAP_MIN_TEXT, halo: P.paper }, [s.name]));
    }
  }
  return out.join('');
}

const CITY_IDS = new Set(['centro', 'talcahuano', 'colon-hualpen', 'penco', 'tome', 'chiguayante', 'hualqui', 'san-pedro', 'coronel', 'lota', 'santa-juana']);

const placeStyle = (id: string): TextOptions =>
  CITY_IDS.has(id) ? { size: 22, weight: 700, halo: P.paper } : { size: 17, weight: 600, halo: P.paper };

const visibleNodes = () => DIAGRAM_NODES.filter((n) => !n.junction && !MAP_PLACE_LABELS[n.id]?.hidden);

function placeDiscs(): string {
  return visibleNodes()
    .map((n) => {
      const p = project(n.at);
      addDisc(n.id, p, 7.75);
      return `<circle cx="${fmt(p[0])}" cy="${fmt(p[1])}" r="6.5" fill="${P.paper}" stroke="${P.ink}" stroke-width="2.5"/>`;
    })
    .join('');
}

function placeLabels(): string {
  return visibleNodes()
    .map((n) => {
      const l = MAP_PLACE_LABELS[n.id] ?? { side: 'e' as LabelSide };
      const p = project(n.at);
      return placeLabel([p[0] + (l.dx ?? 0), p[1] + (l.dy ?? 0)], l.side, n.name, 13, placeStyle(n.id), [n.id]);
    })
    .join('');
}

/** Punto de una calle más cerca de `near` y la dirección de la calle ahí, en un largo `len`. */
function alongLines(lines: readonly Point[][], target: Point, len: number): { mid: Point; angle: number } | null {
  let best: { line: Point[]; i: number; t: number; d: number } | null = null;
  for (const line of lines) {
    for (let i = 1; i < line.length; i++) {
      const [a, b] = [line[i - 1], line[i]];
      const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
      const L2 = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((target[0] - a[0]) * dx + (target[1] - a[1]) * dy) / L2));
      const d = Math.hypot(a[0] + dx * t - target[0], a[1] + dy * t - target[1]);
      if (!best || d < best.d) best = { line, i, t, d };
    }
  }
  if (!best) return null;
  // Distancia a lo largo de la calle hasta el punto elegido, y de ahí ±len/2.
  const cum = [0];
  for (let i = 1; i < best.line.length; i++) cum.push(cum[i - 1] + Math.hypot(best.line[i][0] - best.line[i - 1][0], best.line[i][1] - best.line[i - 1][1]));
  const s = cum[best.i - 1] + (cum[best.i] - cum[best.i - 1]) * best.t;
  const at = (u: number): Point => {
    const v = Math.max(0, Math.min(cum[cum.length - 1], u));
    let i = 1;
    while (i < cum.length - 1 && cum[i] < v) i++;
    const k = (v - cum[i - 1]) / (cum[i] - cum[i - 1] || 1);
    return [best!.line[i - 1][0] + (best!.line[i][0] - best!.line[i - 1][0]) * k, best!.line[i - 1][1] + (best!.line[i][1] - best!.line[i - 1][1]) * k];
  };
  const [p, q] = [at(s - len / 2), at(s + len / 2)];
  let angle = (Math.atan2(q[1] - p[1], q[0] - p[0]) * 180) / Math.PI;
  if (angle > 90) angle -= 180;
  if (angle <= -90) angle += 180;
  return { mid: [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], angle };
}

/**
 * Rótulo de una calle: sobre su eje o, si por ahí va una línea, a su lado y
 * paralelo. Parte cerca de `near` y se corre a lo largo de la calle (de a 16
 * puntos, hasta `reach` pasos por lado) al tramo que menos moleste. Un nombre
 * de calle es fondo: si en todo ese largo pisa una línea, una estación u otro
 * rótulo, no va.
 */
function roadLabel(lines: readonly Point[][], near: Point, text: string, reach: number, bounds: { x0: number; y0: number; x1: number; y1: number }, own = ''): string {
  const size = MAP_MIN_TEXT;
  const len = textWidth(text, size, 500);
  const first = alongLines(lines, near, len);
  if (!first) return '';
  const r0 = (first.angle * Math.PI) / 180;
  let best: { at: { mid: Point; angle: number }; cost: number; blocked: boolean } | null = null;
  for (let step = 0; step <= 2 * reach; step++) {
    const k = step % 2 ? (step + 1) / 2 : -step / 2;
    const target: Point = [first.mid[0] + Math.cos(r0) * k * 16, first.mid[1] + Math.sin(r0) * k * 16];
    const on = k === 0 ? first : alongLines(lines, target, len);
    if (!on) continue;
    const r = (on.angle * Math.PI) / 180;
    for (const side of [0, 1, -1, 1.5, -1.5]) {
      // De lado: lo justo para que la letra no toque una línea de 7 puntos sobre la calle.
      const shift = side * (size * 0.5 + 8);
      const at = { mid: [on.mid[0] - Math.sin(r) * shift, on.mid[1] + Math.cos(r) * shift] as Point, angle: on.angle };
      const { cost, blocked } = streetLabelCost(at, len, size, bounds);
      const total = cost + Math.abs(k) * 0.3 + Math.abs(side) * 2;
      if (!best || (best.blocked && !blocked) || (best.blocked === blocked && total < best.cost)) best = { at, cost: total, blocked };
    }
  }
  if (!best || best.blocked) return '';
  const at = best.at;
  const r = (at.angle * Math.PI) / 180;
  // La línea base corrida para que la letra quede centrada en `at`.
  const [x, y] = [at.mid[0] - Math.sin(r) * size * 0.35, at.mid[1] + Math.cos(r) * size * 0.35];
  const [ux, uy] = [Math.cos(r), Math.sin(r)];
  addStroke({ what: `calle ${text}${own}`, points: [[at.mid[0] - (ux * len) / 2, at.mid[1] - (uy * len) / 2], [at.mid[0] + (ux * len) / 2, at.mid[1] + (uy * len) / 2]], width: size });
  return textSvg(x, y, text, { size, italic: true, weight: 500, fill: P.muted, anchor: 'middle', rotate: at.angle, halo: P.paper });
}

function streetLabelsSvg(roads: readonly NetworkMapRoad[]): string {
  const bounds = { x0: 0, y0: MAP_TOP, x1: W, y1: MAP_BOTTOM };
  return MAP_STREET_LABELS.map(({ road, text, near }) => {
    const found = roads.find((r) => r.name === road);
    if (!found) throw new Error(`Plano sobre la ciudad: no está la calle ${road}`);
    return roadLabel(
      found.lines.map((l) => l.map(project)),
      project(near),
      text,
      12,
      bounds,
    );
  }).join('');
}

function waterLabelsSvg(g: ShareGeography): string {
  const WANTED: Record<string, string> = {
    'Bahía de Concepción': 'Bahía de\nConcepción',
    'Bahía de San Vicente': 'Bahía de\nSan Vicente',
    'Bahía de Coronel': 'Bahía de\nCoronel',
  };
  const out: string[] = [];
  for (const p of g.places) {
    if (p.kind !== 'bay' || !WANTED[p.name]) continue;
    const [x, y] = project(p.at);
    out.push(freeLabel(x, y, WANTED[p.name], { size: 20, italic: true, weight: 500, fill: P.waterLabel, anchor: 'middle' }));
  }
  const [ox, oy] = project([-36.95, -73.25]);
  out.push(textSvg(ox, oy, 'Océano Pacífico', { size: 22, italic: true, weight: 500, fill: P.waterLabel, anchor: 'middle', rotate: -90 }));
  const [rx, ry] = project([-36.885, -73.066]);
  out.push(textSvg(rx, ry, 'Río Biobío', { size: 18, italic: true, weight: 500, fill: P.waterLabel, anchor: 'middle', rotate: -62 }));
  return out.join('');
}

/** Barrios de OSM, en gris claro: ayudan a ubicarse y no compiten con la red. */
function neighbourhoodsSvg(g: ShareGeography): string {
  const SHOW = new Set([
    'Agüita de la Perdiz',
    'Barrio Norte',
    'Pedro de Valdivia',
    'Lomas de San Andrés',
    'Las Salinas',
    'Candelaria',
    'Boca Sur',
    'Andalué',
    'Lonco',
    'Los Cerros',
    'Gaete',
    'Cosmito',
    'La Greda',
    'Chillancito',
    'Santa Sabina',
    'Los Fresnos',
    'Lomas Verdes',
    'Centinela',
  ]);
  const out: string[] = [];
  for (const p of g.places) {
    if (p.kind !== 'neighbourhood' || !SHOW.has(p.name)) continue;
    const [x, y] = project(p.at);
    const o: TextOptions = { size: MAP_MIN_TEXT, fill: P.streetLabel, anchor: 'middle', halo: P.land };
    const boxes = textBoxes(x, y, p.name, o);
    if (boxes.some((b) => occupancy.hits(b, 3).length > 0)) continue;
    out.push(label(x, y, p.name, o));
  }
  return out.join('');
}

function landmarksSvg(): string {
  return MAP_LANDMARKS.map((l) => {
    const [x, y] = project(l.at);
    return freeLabel(x, y, l.text, { size: MAP_MIN_TEXT, italic: true, fill: P.muted, anchor: 'middle', halo: P.paper });
  }).join('');
}

const BRIDGE_MARKER_R = 10;

function bridgeMarker(x: number, y: number, n: number): string {
  return (
    `<circle cx="${fmt(x)}" cy="${fmt(y)}" r="${BRIDGE_MARKER_R}" fill="${P.waterLabel}" stroke="${P.paper}" stroke-width="1.5"/>` +
    textSvg(x, y + MAP_MIN_TEXT * 0.36, String(n), { size: MAP_MIN_TEXT, weight: 700, fill: P.paper, anchor: 'middle' })
  );
}

function bridgeMarkersSvg(): string {
  return MAP_BRIDGES.map((b, i) => {
    const [x, y] = project(b.at);
    // Con aire alrededor: un rótulo pegado al número se lee como parte de él («4 Concepción»).
    addDisc(`puente ${biobioBridge(b.id).name}`, [x, y], BRIDGE_MARKER_R + 6);
    return bridgeMarker(x, y, i + 1);
  }).join('');
}

/** Quiénes cruzan un puente, como lo dice su clave. */
export function bridgeCrossing(data: NetworkMapData, id: BiobioBridgeId): string {
  return bridgeCrossingText(data.bridges.find((b) => b.id === id)?.codes ?? [], biobioBridge(id).otherwise);
}

function bridgeKeySvg(data: NetworkMapData): string {
  const card = new Card();
  const top = CENTRO_CARD.y1 + MAP_PANELS.gap;
  const x0 = MAP_PANELS.x0 + MAP_PANELS.pad;
  const lh = MAP_MIN_TEXT * 1.15;
  const textX = x0 + 2 * BRIDGE_MARKER_R + 12;
  card.text(x0, top + 40, 'Puentes del Biobío', { size: 20, weight: 700 });
  let y = top + 74;
  MAP_BRIDGES.forEach((b, i) => {
    const [cx, cy] = [x0 + BRIDGE_MARKER_R + 2, y - 6];
    card.mark(`puente ${i + 1}`, bridgeMarker(cx, cy, i + 1), { x0: cx - BRIDGE_MARKER_R, y0: cy - BRIDGE_MARKER_R, x1: cx + BRIDGE_MARKER_R, y1: cy + BRIDGE_MARKER_R });
    card.text(textX, y, biobioBridge(b.id).name, { size: MAP_MIN_TEXT, weight: 700 });
    const crossing = wrapText(bridgeCrossing(data, b.id), MAP_MIN_TEXT, x0 + PANEL_INNER - textX);
    card.text(textX, y + lh, crossing, { size: MAP_MIN_TEXT, fill: P.muted });
    y += lh * (1 + crossing.split('\n').length) + 10;
  });
  return card.close('puentes', top, y - 10);
}

// --- Centro ------------------------------------------------------------------

/** El damero en el plano general: una mancha del color de los corredores, con el borde del recuadro. */
function centroZoneSvg(): string {
  const pts = CENTRO_ZONE.map(project);
  addStroke({ what: 'centro', points: [...pts, pts[0]], width: 4 });
  for (const p of pts) occupancy.add(p[0], p[1], 2, 'centro');
  const c: Point = [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length];
  for (let k = 0.2; k < 1; k += 0.2) for (const p of pts) occupancy.add(c[0] + (p[0] - c[0]) * k, c[1] + (p[1] - c[1]) * k, 4, 'centro');
  return `<path d="${pathOf(pts, true)}" fill="${P.pipeFill}" stroke="${P.pipeEdge}" stroke-width="${PIPE_CASING * 2}" stroke-linejoin="round"/>`;
}

/**
 * Cuánto molesta un rótulo de calle (girado, sobre su eje): lo que pisa y si
 * se sale del marco. `blocked`: pisa algo que no es un corredor (los nombres
 * van sobre la calle, y por la calle van las micros).
 */
function streetLabelCost(at: { mid: Point; angle: number }, len: number, size: number, bounds: { x0: number; y0: number; x1: number; y1: number }): { cost: number; blocked: boolean } {
  const r = (at.angle * Math.PI) / 180;
  const [ux, uy] = [Math.cos(r), Math.sin(r)];
  const hits = new Set<string>();
  let out = false;
  for (let t = -len / 2; t <= len / 2 + 0.1; t += 4) {
    const [x, y] = [at.mid[0] + ux * t, at.mid[1] + uy * t];
    const h = size * 0.45;
    if (x - h < bounds.x0 || x + h > bounds.x1 || y - h < bounds.y0 || y + h > bounds.y1) out = true;
    for (const w of occupancy.hits({ text: '', x0: x - h, y0: y - h, x1: x + h, y1: y + h }, 1)) hits.add(w);
  }
  return { cost: (out ? 1000 : 0) + [...hits].reduce((sum, w) => sum + hitCost(w), 0), blocked: out || [...hits].some((w) => hitCost(w) > 1) };
}

function insetSvg(data: NetworkMapData, g: ShareGeography, streets: readonly NetworkMapStreet[]): string {
  const [x0, y0] = CENTRO_INSET.at;
  const [w, h] = CENTRO_INSET.size;
  const pathI = (pts: ReadonlyArray<LatLng>, close = false) => pathOf(pts.map(projectInset), close);
  const water = g.water.map((rings) => `<path d="${rings.map((r) => pathI(r, true)).join('')}" fill-rule="evenodd"/>`).join('');
  const STYLE: Record<NetworkMapStreet['kind'], { width: number; casing: string; dash?: string }> = {
    major: { width: 7, casing: P.centroCasing.major },
    street: { width: 3.5, casing: P.centroCasing.street },
    pedestrian: { width: 3.5, casing: P.centroCasing.street, dash: '2 3' },
  };
  const casing: string[] = [];
  const fill: string[] = [];
  for (const kind of ['street', 'pedestrian', 'major'] as const) {
    const d = streets.filter((s) => s.kind === kind).flatMap((s) => s.lines.map((l) => pathI(l))).join('');
    casing.push(`<path d="${d}" stroke="${STYLE[kind].casing}" stroke-width="${STYLE[kind].width + 2}"/>`);
    fill.push(`<path d="${d}" stroke="${P.road}" stroke-width="${STYLE[kind].width}"${STYLE[kind].dash ? ` stroke-dasharray="${STYLE[kind].dash}"` : ''}/>`);
  }
  const box = { text: 'recuadro', x0, y0, x1: x0 + w, y1: y0 + h };
  // Lo de adentro esquiva lo de adentro: la caja entra a la escena al final.
  const tubes = tubesSvg(data.centro.tubes);
  const inter = interurbanSvg(data.centro.interurban);
  const rail = (['L1', 'L2'] as const)
    .map((line) => {
      const points = data.biotren.track[line].map(projectInset);
      // La vía sigue fuera del marco (recortada al dibujar): a la escena entra solo lo de adentro.
      const within = ([x, y]: Point) => x >= x0 - 20 && x <= x0 + w + 20 && y >= y0 - 20 && y <= y0 + h + 20;
      let run: Point[] = [];
      for (const p of [...points, null]) {
        if (p && within(p)) run.push(p);
        else {
          if (run.length > 1) addStroke({ what: `Biotrén ${line} (centro)`, points: run, width: BIOTREN_WIDTH + 2 });
          run = [];
        }
      }
      const d = pathOf(points);
      return (
        `<path d="${d}" fill="none" stroke="${P.paper}" stroke-width="${BIOTREN_WIDTH + 5}" stroke-linecap="round" stroke-linejoin="round"/>` +
        `<path d="${d}" fill="none" stroke="${lineColor(BIOTREN_IDENTITY[line])}" stroke-width="${BIOTREN_WIDTH + 2}" stroke-linecap="round" stroke-linejoin="round"/>`
      );
    })
    .join('');
  const conce = data.biotren.L1.find((s) => s.name === 'Concepción');
  const discs: string[] = [];
  if (conce) {
    const p = projectInset(conce.at);
    addDisc('Concepción (centro)', p, 11);
    discs.push(`<circle cx="${fmt(p[0])}" cy="${fmt(p[1])}" r="9.5" fill="${P.paper}" stroke="${P.ink}" stroke-width="3"/>`);
  }
  const labels: string[] = [];
  const frame = { x0: x0 + 6, y0: y0 + 6, x1: x0 + w - 6, y1: y0 + h - 40 };
  // Primero los lugares (la plaza es el lugar clave «Concepción centro»; la estación, la
  // combinación de las dos líneas) y las referencias; las calles los esquivan después.
  const plaza = DIAGRAM_NODES.find((n) => n.id === 'centro');
  if (plaza) {
    const p = projectInset(plaza.at);
    addDisc('plaza (centro)', p, 8);
    discs.push(`<circle cx="${fmt(p[0])}" cy="${fmt(p[1])}" r="6.5" fill="${P.paper}" stroke="${P.ink}" stroke-width="2.5"/>`);
    labels.push(placeLabel(p, 'w', 'Plaza de la\nIndependencia', 12, { size: 17, weight: 600, halo: P.paper }, ['plaza (centro)'], frame));
  }
  if (conce) labels.push(placeLabel(projectInset(conce.at), 'e', 'Estación\nConcepción', 13, { size: 17, weight: 600, halo: P.paper }, ['Concepción (centro)'], frame));
  for (const l of CENTRO_LANDMARKS) {
    const [x, y] = projectInset(l.at);
    labels.push(label(x, y, l.text, { size: MAP_MIN_TEXT, italic: true, fill: P.muted, anchor: 'middle', halo: P.paper }));
  }
  // La escala, abajo a la derecha, también se esquiva; las calles pueden llegar hasta el borde de abajo.
  const bar = CENTRO_INSET.ptPerKm * 0.2;
  occupancy.addBox({ text: 'escala del recuadro', x0: x0 + w - 24 - bar, y0: y0 + h - 46, x1: x0 + w - 8, y1: y0 + h - 8 });
  const streetFrame = { ...frame, y1: y0 + h - 6 };
  for (const { road, text, near } of CENTRO_STREET_LABELS) {
    const lines = streets.filter((st) => st.name === road).flatMap((st) => st.lines.map((l) => l.map(projectInset)));
    if (!lines.length) throw new Error(`Plano sobre la ciudad: no está la calle ${road} en el centro`);
    labels.push(roadLabel(lines, projectInset(near), text, 6, streetFrame, ' (centro)'));
  }
  const [rx, ry] = projectInset([-36.8384, -73.0612]);
  labels.push(textSvg(rx, ry, 'Río Biobío', { size: 18, italic: true, weight: 500, fill: P.waterLabel, anchor: 'middle', rotate: -35 }));
  scene?.labels.push(box);
  occupancy.addBox(box);
  // La tarjeta: el título arriba y el mapa con su marco; a la escena entra la franja del título.
  const head = { text: 'Centro de Concepción', x0: MAP_PANELS.x0, y0: CENTRO_CARD.y0, x1: MAP_PANELS.x1, y1: y0 - 2 };
  const title = { x: MAP_PANELS.x0 + MAP_PANELS.pad, y: y0 - 14 };
  scene?.labels.push(head);
  scene?.panels.push({ what: 'centro', box: { text: 'centro', x0: MAP_PANELS.x0, y0: CENTRO_CARD.y0, x1: MAP_PANELS.x1, y1: CENTRO_CARD.y1 }, items: textBoxes(title.x, title.y, head.text, { size: 20, weight: 700 }) });
  occupancy.addBox({ text: 'centro', x0: MAP_PANELS.x0, y0: CENTRO_CARD.y0, x1: MAP_PANELS.x1, y1: CENTRO_CARD.y1 });
  return (
    `<rect x="${MAP_PANELS.x0}" y="${fmt(CENTRO_CARD.y0)}" width="${MAP_PANELS.x1 - MAP_PANELS.x0}" height="${fmt(CENTRO_CARD.y1 - CENTRO_CARD.y0)}" rx="10" fill="${P.paper}" fill-opacity="0.94"/>` +
    textSvg(title.x, title.y, head.text, { size: 20, weight: 700 }) +
    `<clipPath id="centro"><rect x="${x0}" y="${y0}" width="${w}" height="${h}" rx="10"/></clipPath>` +
    `<g clip-path="url(#centro)"><rect x="${x0}" y="${y0}" width="${w}" height="${h}" fill="${P.land}"/>` +
    `<g fill="${P.water}">${water}</g>` +
    `<g fill="none" stroke-linecap="round" stroke-linejoin="round">${casing.join('')}${fill.join('')}</g>` +
    tubes +
    inter +
    rail +
    discs.join('') +
    labels.join('') +
    '</g>' +
    `<rect x="${x0}" y="${y0}" width="${w}" height="${h}" rx="10" fill="none" stroke="${P.ink}" stroke-width="2"/>` +
    `<path d="M${fmt(x0 + w - 16 - bar)} ${fmt(y0 + h - 18)}h${fmt(bar)}" stroke="${P.ink}" stroke-width="4"/>` +
    textSvg(x0 + w - 16 - bar / 2, y0 + h - 28, '200 m', { size: MAP_MIN_TEXT, anchor: 'middle', halo: P.paper })
  );
}

// --- Marco -------------------------------------------------------------------

function header(): string {
  const x0 = 48;
  const l = logotipoLayout({ tone: P.logo, domain: true });
  const h = 38;
  const sc = h / l.height;
  const lx = W - x0 - l.width * sc;
  const ly = 44;
  const iso = isotipoParts(P.logo)
    .map((p) => `<path fill="${p.fill}" d="${p.d}"/>`)
    .join('');
  const logo =
    `<g transform="translate(${fmt(lx)} ${fmt(ly - l.top * sc)}) scale(${fmt(sc)})">` +
    `<g transform="translate(${fmt(l.iso.x)} ${fmt(l.iso.y)}) scale(${fmt(l.iso.scale)})">${iso}</g>` +
    `<path fill="${l.ink}" transform="translate(${fmt(l.textX)} 0)" d="${WORDMARK_CONCE.d}"/>` +
    `<path fill="${l.muted}" transform="translate(${fmt(l.textX + WORDMARK_CONCE.width)} 0)" d="${WORDMARK_DOMAIN.d}"/>` +
    '</g>';
  return (
    `<rect width="${W}" height="${MAP_TOP}" fill="${P.paper}"/>` +
    textSvg(x0, 84, 'Red de transporte público del Gran Concepción', { size: 48, weight: 700 }) +
    textSvg(x0, 130, 'Plano sobre la ciudad: Biotrén, micros urbanas por las calles que recorren e interurbanos', { size: 22, fill: P.muted }) +
    logo +
    textSvg(W - x0, ly + h + 30, 'Visor ciudadano', { size: 20, fill: P.muted, anchor: 'end' })
  );
}

function badge(x: number, y: number, code: string, color: string, size = MAP_MIN_TEXT): { svg: string; width: number; box: { x0: number; y0: number; x1: number; y1: number } } {
  const w = badgeWidth(code, size);
  const h = size * 1.45;
  return {
    width: w,
    box: { x0: x, y0: y - h / 2, x1: x + w, y1: y + h / 2 },
    svg:
      `<rect x="${fmt(x)}" y="${fmt(y - h / 2)}" width="${fmt(w)}" height="${fmt(h)}" rx="${fmt(h * 0.28)}" fill="${color}"/>` +
      textSvg(x + w / 2, y + size * 0.36, code, { size, weight: 500, fill: readableTextOn(color), anchor: 'middle', family: MONO }),
  };
}

const badgeWidth = (code: string, size = MAP_MIN_TEXT) => code.length * size * 0.6 + size * 0.9;

function pipeSample(x: number, y: number, len: number, width: number): string {
  return (
    `<path d="M${fmt(x)} ${fmt(y)}h${len}" stroke="${P.pipeEdge}" stroke-width="${fmt(width + 2 * PIPE_CASING)}" stroke-linecap="round"/>` +
    `<path d="M${fmt(x)} ${fmt(y)}h${len}" stroke="${P.pipeFill}" stroke-width="${width}" stroke-linecap="round"/>`
  );
}

const NETWORK_DESTINATION: Record<string, string> = {
  'Interurbano Santa Juana': 'a Patagual y Santa Juana',
  'Interurbano Lota': 'a Coronel y Lota',
  'Interurbano Tomé': 'a Penco, Lirquén, Tomé y Dichato',
};

/**
 * La leyenda: el Biotrén a lo ancho (sus líneas se nombran de punta a punta),
 * debajo dos columnas (micros urbanas e interurbanos) y al final las calles,
 * a lo ancho. Los textos se parten por su ancho medido, nunca a mano.
 */
function legendSvg(data: NetworkMapData): string {
  const card = new Card();
  const top = MAP_PANELS.top;
  const left = MAP_PANELS.x0 + MAP_PANELS.pad;
  const colGap = 20;
  const colW = (PANEL_INNER - colGap) / 2;
  const right = left + colW + colGap;
  const row = 30;
  const lh = MAP_MIN_TEXT * 1.15;
  const section = row * 1.5;
  /** Las muestras van centradas en una franja de este ancho; el texto, después. */
  const SAMPLE = 44;
  const TEXT_AT = SAMPLE + 8;
  const body = { size: MAP_MIN_TEXT };
  const lines = (t: string) => t.split('\n').length;
  const heading = (x: number, y: number, t: string) => card.text(x, y, t, { size: 20, weight: 700 });
  const ring = (what: string, cx: number, cy: number, r: number, stroke: string, width: number) =>
    card.mark(what, `<circle cx="${fmt(cx)}" cy="${fmt(cy)}" r="${r}" fill="${P.paper}" stroke="${stroke}" stroke-width="${width}"/>`, {
      x0: cx - r - width / 2,
      y0: cy - r - width / 2,
      x1: cx + r + width / 2,
      y1: cy + r + width / 2,
    });
  const roadSample = (x: number, y: number, kind: NetworkMapRoad['kind']) =>
    card.mark(
      `calle ${kind}`,
      `<rect x="${fmt(x)}" y="${fmt(y - 18)}" width="${SAMPLE}" height="24" rx="4" fill="${P.land}"/>` +
        `<path d="M${fmt(x + 6)} ${fmt(y - 6)}h${SAMPLE - 12}" stroke="${P.roadCasing[kind]}" stroke-width="${ROAD_WIDTH[kind] + 2}" stroke-linecap="round"/>` +
        `<path d="M${fmt(x + 6)} ${fmt(y - 6)}h${SAMPLE - 12}" stroke="${P.road}" stroke-width="${ROAD_WIDTH[kind]}" stroke-linecap="round"/>`,
      { x0: x, y0: y - 18, x1: x + SAMPLE, y1: y + 6 },
    );

  // Biotrén, a lo ancho.
  let y = top + 40;
  heading(left, y, 'Biotrén');
  y += row + 4;
  for (const line of ['L1', 'L2'] as const) {
    const st = data.biotren[line];
    const b = badge(left + (SAMPLE - badgeWidth(line)) / 2, y - 6, line, lineColor(BIOTREN_IDENTITY[line]));
    card.mark(line, b.svg, b.box);
    const t = wrapText(`${st[0].name} a ${st[st.length - 1].name}`, MAP_MIN_TEXT, PANEL_INNER - TEXT_AT);
    card.text(left + TEXT_AT, y, t, body);
    y += row + lh * (lines(t) - 1);
  }
  ring('estación', left + SAMPLE / 2, y - 6, 5, lineColor(BIOTREN_IDENTITY.L1), 2.5);
  card.text(left + TEXT_AT, y, 'Estación', body);
  // En el mismo renglón: el disco de los lugares clave, que usan micros, Biotrén e interurbanos.
  ring('lugar clave', right + SAMPLE / 2, y - 6, 6.5, P.ink, 2.5);
  card.text(right + TEXT_AT, y, 'Lugar clave', body);
  y += section;
  const columnsTop = y;

  // Columna izquierda: micros urbanas.
  heading(left, y, 'Micros urbanas');
  y += row - 2;
  const note = wrapText('Recorridos por sentido', MAP_MIN_TEXT, colW);
  card.text(left, y, note, { size: MAP_MIN_TEXT, fill: P.muted });
  y += row + 2 + lh * (lines(note) - 1);
  for (const t of PIPE_TIERS) {
    const width = t.width * PIPE_SCALE;
    const r = width / 2 + PIPE_CASING;
    const len = SAMPLE - 2 * r;
    card.mark(`corredor ${t.label}`, pipeSample(left + r, y - 6, len, width), { x0: left, y0: y - 6 - r, x1: left + SAMPLE, y1: y - 6 + r });
    card.text(left + TEXT_AT, y, t.label, body);
    y += row;
  }
  const leftLast = y - row;

  // Columna derecha: interurbanos, con las insignias de cada red y adónde va.
  y = columnsTop;
  heading(right, y, 'Interurbanos');
  let last = y;
  y += row + 4;
  for (const net of sortedNetworks(data.interurban)) {
    let bx = right;
    for (const code of net.codes) {
      if (bx > right && bx + badgeWidth(code) > right + colW) {
        bx = right;
        y += row - 4;
      }
      const b = badge(bx, y - 6, code, networkColor([code]));
      card.mark(code, b.svg, b.box);
      bx += b.width + 5;
    }
    y += row - 4;
    const dest = wrapText(NETWORK_DESTINATION[net.network] ?? net.network, MAP_MIN_TEXT, colW);
    card.text(right, y, dest, body);
    last = y + lh * (lines(dest) - 1);
    y = last + row + 4;
  }

  // Calles, a lo ancho: las dos muestras en un renglón.
  y = Math.max(leftLast, last) + section;
  heading(left, y, 'Calles y rutas');
  y += row + 4;
  roadSample(left, y, 'motorway');
  card.text(left + TEXT_AT, y, 'Autopista o ruta', body);
  roadSample(right, y, 'primary');
  card.text(right + TEXT_AT, y, 'Avenida', body);
  return card.close('leyenda', top, y + 22);
}

/** Dos escalas: en el centro y a 20 km, para que se vea que la lupa achica hacia afuera. */
function scaleSvg(): string {
  const x0 = 48;
  let y = MAP_BOTTOM - 70;
  const out: string[] = [];
  for (const [km, text] of [
    [0, '1 km en el centro de Concepción'],
    [20, '1 km a 20 km del centro (Coronel, Tomé)'],
  ] as const) {
    const s = lensScaleAt(MAP_LENS, km);
    const len = (s.radial + s.across) / 2;
    out.push(
      `<path d="M${x0} ${fmt(y)}h${fmt(len)}" stroke="${P.ink}" stroke-width="4"/>`,
      `<path d="M${x0} ${fmt(y - 6)}v12M${fmt(x0 + len)} ${fmt(y - 6)}v12" stroke="${P.ink}" stroke-width="2"/>`,
      textSvg(x0 + Math.max(len, 70) + 12, y + 6, text, { size: MAP_MIN_TEXT, halo: P.paper }),
    );
    y += 32;
  }
  return out.join('');
}

function footer(data: NetworkMapData): string {
  const [year, month, day] = data.source.date.split('-');
  const y = MAP_BOTTOM + 40;
  return (
    `<rect y="${MAP_BOTTOM}" width="${W}" height="${H - MAP_BOTTOM}" fill="${P.paper}"/>` +
    `<path d="M48 ${MAP_BOTTOM + 6}H${W - 48}" stroke="${P.rule}" stroke-width="1.5"/>` +
    textSvg(
      48,
      y,
      `Fuente: ${data.source.label} (copia del ${Number(day)}-${month}-${year}; ${data.urbanRoutes} recorridos urbanos). Costa, río, calles y estaciones del Biotrén de OpenStreetMap (© colaboradores de OpenStreetMap).\n` +
        'Plano sobre la ciudad con el centro ampliado: la escala es la real en el centro de Concepción y se achica hacia afuera. Cada calle con micros urbanas, más ancha cuantas más la usan en un mismo sentido.\n' +
        'Detalle de cada línea, horarios y llegadas en conce.patagua.dev',
      { size: MAP_MIN_TEXT, fill: P.muted },
    )
  );
}

function northArrow(): string {
  const [x, y] = [64, MAP_TOP + 70];
  const h = 26;
  return (
    `<path d="M${x} ${y - h / 2}L${x + 8} ${y + h / 2}L${x} ${y + h / 2 - 7}L${x - 8} ${y + h / 2}Z" fill="${P.muted}"/>` +
    textSvg(x, y - h / 2 - 8, 'N', { size: MAP_MIN_TEXT, weight: 700, fill: P.muted, anchor: 'middle' })
  );
}

export function networkMapAlt(data: NetworkMapData): string {
  return `Plano de la red de transporte público del Gran Concepción sobre la ciudad: Biotrén (L1 y L2), las calles por donde van micros urbanas, con su ancho según cuántos recorridos las hacen en un mismo sentido, e interurbanos a Tomé, Lota y Santa Juana, con las calles principales y los ${MAP_BRIDGES.length} puentes del Biobío de fondo. ${data.urbanRoutes} recorridos urbanos.`;
}

export function networkMapScene(sources: NetworkMapSources, theme: DiagramTheme = 'light'): Scene {
  scene = { labels: [], strokes: [], discs: [], panels: [] };
  try {
    networkMapSvg(sources, theme);
    return scene;
  } finally {
    scene = null;
  }
}

/** El afiche en papel (`light`) o sobre tinta (`dark`): mismo dibujo, otros colores. */
export function networkMapSvg(sources: NetworkMapSources, theme: DiagramTheme = 'light'): string {
  const before = P;
  P = MAP_PALETTES[theme];
  try {
    return withDiagramTheme(theme, () => drawNetworkMap(sources));
  } finally {
    P = before;
  }
}

function drawNetworkMap({ data, geography, roads, centroStreets }: NetworkMapSources): string {
  occupancy = new Occupancy();
  // Primero lo que ocupa lugar (trazos y discos); después los rótulos, que lo esquivan.
  const map =
    `<g clip-path="url(#mapa)">` +
    `<rect y="${MAP_TOP}" width="${W}" height="${MAP_BOTTOM - MAP_TOP}" fill="${P.land}"/>` +
    waterSvg(geography) +
    roadsSvg(roads) +
    tubesSvg(data.tubes) +
    interurbanSvg(data.interurban) +
    centroZoneSvg() +
    biotrenSvg(data) +
    bridgeMarkersSvg() +
    stationsDiscs(data) +
    placeDiscs() +
    '</g>';
  const legend = legendSvg(data) + bridgeKeySvg(data) + insetSvg(data, geography, centroStreets);
  // Primero lo que tiene lugar fijo (calles) y lo que nombra un disco; después lo que se puede correr.
  const labels = streetLabelsSvg(roads) + placeLabels() + stationLabels(data) + landmarksSvg() + waterLabelsSvg(geography) + neighbourhoodsSvg(geography);
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(networkMapAlt(data))}" font-family='${SANS}'>` +
    `<defs>${clipDef()}</defs>` +
    `<rect width="${W}" height="${H}" fill="${P.paper}"/>` +
    map +
    `<g clip-path="url(#mapa)">${labels}</g>` +
    legend +
    scaleSvg() +
    northArrow() +
    header() +
    footer(data) +
    '</svg>'
  );
}

/** Para el build y las pruebas: el ancho de la grilla de corredores, en puntos. */
export const NETWORK_MAP_CELL = FLOW_CELL;
