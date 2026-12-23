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

import { biobioBridge, type BiobioBridgeId } from '../data/biobio-bridges.ts';
import { BIOTREN_IDENTITY, INTERURBAN_IDENTITY } from '../data/route-identity.ts';
import { bridgeCrossingText } from '../lib/bridge-crossings.ts';
import {
  BIOTREN_BENDS,
  BIOTREN_STATIONS,
  DIAGRAM_NODES,
  EDGE_BENDS,
  BIOTREN_BADGES,
  INTERURBAN_BYPASSES,
  BRIDGE_KEY,
  LANDMARKS,
  LEGEND,
  NORTH_ARROW,
  STATION_LABEL_TEXT,
  STREET_LABELS,
  WATER,
  type GridPoint,
} from '../data/network-diagram-layout.ts';
import {
  DIAGRAM_MIN_TEXT,
  H,
  INK,
  MUTED,
  PAPER,
  PIPE_EDGE,
  PIPE_FILL,
  CARD_RADIUS,
  SANS,
  TITLE_FONT,
  U,
  W,
  WATER_COLOR,
  WATER_LABEL_COLOR,
  activeScene,
  badge,
  captureScene,
  esc,
  lineColor,
  fmt,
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
  /** GTFS del que salen los tramos. */
  /** De dónde salen los recorridos: la copia fija del GTFS de Transapp (`date`, ISO). */
  source: { label: string; url: string; date: string };
  /** Recorridos urbanos del GTFS (sin interurbanos). */
  urbanRoutes: number;
  /**
   * Tramos de micros urbanas: clave de edgeKey, recorridos que lo hacen en el
   * sentido que más tiene (el ancho) y códigos de los que lo hacen.
   */
  corridors: ReadonlyArray<{ edge: string; routes: number; codes: readonly string[] }>;
  /** Interurbanos por red («Interurbano Tomé»): códigos, lugares por donde pasan y dónde termina cada código. */
  interurban: ReadonlyArray<{
    network: string;
    codes: readonly string[];
    paths: ReadonlyArray<readonly string[]>;
    termini: ReadonlyArray<{ node: string; codes: readonly string[] }>;
  }>;
  /** Combinaciones con el Biotrén: un lugar y la estación a la que se camina (network-diagram-edges.ts). */
  interchanges: ReadonlyArray<{ node: string; station: string }>;
  /** Estaciones de cada línea del Biotrén, en orden (biotren.generated.ts). */
  biotren: { L1: readonly string[]; L2: readonly string[] };
  /** Por puente del Biobío, los recorridos que lo cruzan (src/lib/bridge-crossings.ts). */
  bridges: ReadonlyArray<{ id: BiobioBridgeId; codes: readonly string[] }>;
}

export { DIAGRAM_MIN_TEXT, type DiagramBox, type DiagramStroke };

/** Subtítulo de cada afiche, bajo el título (DIAGRAM_VIEWS). */
const SUBTITLES: Record<DiagramView, string> = {
  red: 'Plano esquemático: Biotrén, corredores de micros urbanas e interurbanos',
  biotren: 'Plano esquemático: las líneas L1 y L2 y sus estaciones',
  urbanos: 'Plano esquemático: los tramos de las micros urbanas entre lugares clave',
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
  for (const net of data.interurban) for (const places of net.paths) for (const id of drawnPlaces(places)) ids.add(id);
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
  const color = INTERURBAN_IDENTITY[codes[0]];
  return color ? lineColor(color) : MUTED;
}

/** Color de un código interurbano en el tema que se dibuja. */
function interurbanColor(code: string): string {
  const color = INTERURBAN_IDENTITY[code];
  return color ? lineColor(color) : MUTED;
}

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

/** Borde de abajo de la leyenda, para la prueba que revisa que el pie no la tape. */
function setLegendBottom(y: number) {
  const scene = activeScene();
  if (scene) scene.legendBottom = y;
}

function pushStroke(what: string, points: Array<[number, number]>, width: number) {
  const scene = activeScene();
  if (!scene) return;
  for (const piece of outsideAreas(points)) scene.strokes.push({ what, points: piece, width });
}


// --- Piezas ------------------------------------------------------------------

function waterSvg(): string {
  const sea = WATER.sea.map((poly) => `<path d="${pathOf(poly.map(at))}Z" fill="${WATER_COLOR}"/>`).join('');
  const river = `<path d="${pathOf(WATER.river.line.map(at))}" fill="none" stroke="${WATER_COLOR}" stroke-width="${fmt(WATER.river.width * U)}" stroke-linejoin="round"/>`;
  const labels = WATER.labels
    .map((l) => {
      const [x, y] = at(l.xy);
      return text(x, y, l.text, { size: 18, italic: true, weight: 500, fill: WATER_LABEL_COLOR, anchor: 'middle', rotate: l.rotate });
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
      activeScene()?.strokes.push({ what: `borde ${n.id}`, points: corners, width: 2.5 });
      const streets = n.area!.streets.map((st) => {
        const [x, y] = at(st.xy);
        return text(x, y, st.text, { size: DIAGRAM_MIN_TEXT, italic: true, fill: MUTED, anchor: 'middle', halo: PAPER });
      });
      return `<rect x="${fmt(x0)}" y="${fmt(y0)}" width="${fmt(x1 - x0)}" height="${fmt(y1 - y0)}" rx="${CARD_RADIUS}" fill="${PAPER}" stroke="${INK}" stroke-width="2.5"/>${streets.join('')}`;
    })
    .join('');
}

/** Número de un puente: un disco del color de los rótulos del agua. */
function bridgeMarker(x: number, y: number, n: number): string {
  return (
    `<circle cx="${fmt(x)}" cy="${fmt(y)}" r="${BRIDGE_MARKER_R}" fill="${WATER_LABEL_COLOR}" stroke="${PAPER}" stroke-width="1.5"/>` +
    text(x, y + DIAGRAM_MIN_TEXT * 0.36, String(n), { size: DIAGRAM_MIN_TEXT, weight: 700, fill: PAPER, anchor: 'middle' })
  );
}

/** Los números de los puentes, en el agua junto a cada cruce, encima de las líneas. */
function bridgeMarkersSvg(): string {
  return WATER.bridges
    .map((b, i) => {
      const [x, y] = at(b.marker);
      activeScene()?.discs.push({ what: `puente ${biobioBridge(b.id).name}`, at: [x, y], r: BRIDGE_MARKER_R });
      return bridgeMarker(x, y, i + 1);
    })
    .join('');
}

/** Ancho de la clave de los puentes: hasta la leyenda, a su derecha. */
const BRIDGE_KEY_TEXT_WIDTH = (LEGEND[0] - BRIDGE_KEY[0]) * U - 2 * BRIDGE_MARKER_R - 6 - 18;

/** Quiénes cruzan un puente, como lo dice su clave (en renglones que caben). */
export function bridgeCrossingLines(data: NetworkDiagramData, id: BiobioBridgeId): string {
  const codes = data.bridges.find((b) => b.id === id)?.codes ?? [];
  return wrapText(bridgeCrossingText(codes, biobioBridge(id).otherwise), DIAGRAM_MIN_TEXT, BRIDGE_KEY_TEXT_WIDTH);
}

/** Clave de los puentes: número, nombre y quiénes lo cruzan. */
function bridgeKeySvg(data: NetworkDiagramData): string {
  const [x0, y0] = at(BRIDGE_KEY);
  const lh = DIAGRAM_MIN_TEXT * 1.15;
  // Mismo título y ritmo que la leyenda.
  const parts = [text(x0, y0, 'Puentes', { size: 18, ...TITLE_FONT, halo: PAPER })];
  let y = y0 + 30;
  WATER.bridges.forEach((b, i) => {
    const crossing = bridgeCrossingLines(data, b.id);
    parts.push(
      bridgeMarker(x0 + BRIDGE_MARKER_R, y - 6, i + 1),
      text(x0 + 2 * BRIDGE_MARKER_R + 6, y, biobioBridge(b.id).name, { size: DIAGRAM_MIN_TEXT, weight: 700, halo: PAPER }),
      text(x0 + 2 * BRIDGE_MARKER_R + 6, y + lh, crossing, { size: DIAGRAM_MIN_TEXT, fill: MUTED, halo: PAPER }),
    );
    y += lh * (1 + crossing.split('\n').length) + 6;
  });
  return `<g>${parts.join('')}</g>`;
}

/** Cuántas redes interurbanas van por un segmento de grilla (sobre la misma recta, traslapadas). */
function interurbanCounter(data: NetworkDiagramData): (p: GridPoint, q: GridPoint) => number {
  const nets = data.interurban.map((net) => net.paths.map((places) => pathGridPoints(places)));
  const EPS = 1e-6;
  const along = (p: GridPoint, q: GridPoint, c: GridPoint, d: GridPoint) => {
    const [dx, dy] = [q[0] - p[0], q[1] - p[1]];
    const cross = (v: GridPoint) => (v[0] - p[0]) * dy - (v[1] - p[1]) * dx;
    if (Math.abs(cross(c)) > EPS || Math.abs(cross(d)) > EPS) return false;
    const len2 = dx * dx + dy * dy;
    const t = (v: GridPoint) => ((v[0] - p[0]) * dx + (v[1] - p[1]) * dy) / len2;
    return Math.min(Math.max(t(c), t(d)), 1) - Math.max(Math.min(t(c), t(d)), 0) > EPS;
  };
  return (p, q) => nets.filter((paths) => paths.some((pts) => pts.slice(1).some((d, i) => along(p, q, pts[i], d)))).length;
}

/**
 * Tubos de los corredores. Dos tramos que el trazado lleva por los mismos
 * puntos (la misma calle) van en un solo tubo con la suma de sus recorridos:
 * cada tramo se parte en cada punto de otro que cae sobre él y se dibuja por
 * pedazos del mismo ancho. Donde van interurbanos por dentro, el tubo es al
 * menos tan ancho como ellos, para que se vea que también pasan micros.
 */
function corridorRuns(data: NetworkDiagramData): Array<{ edge: string; points: GridPoint[]; routes: number; width: number }> {
  const lines = data.corridors.map((c) => {
    const [a, b] = c.edge.split('|');
    return { c, points: edgeGridPoints(a, b) };
  });
  const vertices = lines.flatMap((l) => l.points);
  const EPS = 1e-6;
  const split = (points: readonly GridPoint[]): GridPoint[] => {
    const out: GridPoint[] = [points[0]];
    for (let i = 1; i < points.length; i++) {
      const [p, q] = [points[i - 1], points[i]];
      const d = [q[0] - p[0], q[1] - p[1]];
      const len2 = d[0] * d[0] + d[1] * d[1];
      const inner = vertices
        .map((v) => ({ v, t: ((v[0] - p[0]) * d[0] + (v[1] - p[1]) * d[1]) / len2 }))
        .filter(({ v, t }) => t > EPS && t < 1 - EPS && Math.abs((v[0] - p[0]) * d[1] - (v[1] - p[1]) * d[0]) < EPS)
        .sort((x, y) => x.t - y.t);
      for (const { v } of inner) if (!samePoint(out[out.length - 1], v)) out.push(v);
      out.push(q);
    }
    return out;
  };
  const pieces = lines.map((l) => ({ c: l.c, points: split(l.points) }));
  const total = new Map<string, number>();
  for (const { c, points } of pieces) {
    const seen = new Set<string>();
    for (let i = 1; i < points.length; i++) {
      const key = segKey(points[i - 1], points[i]);
      if (seen.has(key)) continue;
      seen.add(key);
      total.set(key, (total.get(key) ?? 0) + c.routes);
    }
  }
  const interurban = interurbanCounter(data);
  const widthOf = (p: GridPoint, q: GridPoint) => {
    const k = interurban(p, q);
    return Math.max(pipeWidth(total.get(segKey(p, q))!), k ? k * (INTERURBAN_WIDTH + 2.5) - 0.5 : 0);
  };
  const runs: Array<{ edge: string; points: GridPoint[]; routes: number; width: number }> = [];
  for (const { c, points } of pieces) {
    let run: GridPoint[] = [points[0]];
    let routes = total.get(segKey(points[0], points[1]))!;
    let width = widthOf(points[0], points[1]);
    for (let i = 1; i < points.length; i++) {
      const here = total.get(segKey(points[i - 1], points[i]))!;
      const w = widthOf(points[i - 1], points[i]);
      if (w !== width) {
        runs.push({ edge: c.edge, points: run, routes, width });
        run = [points[i - 1]];
        routes = here;
        width = w;
      }
      routes = Math.max(routes, here);
      run.push(points[i]);
    }
    runs.push({ edge: c.edge, points: run, routes, width });
  }
  return runs;
}

function corridorsSvg(data: NetworkDiagramData): string {
  const items = corridorRuns(data).map((r) => {
    const points = r.points.map(at);
    const w = r.width;
    pushStroke(`tramo ${r.edge}`, points, w + 2 * PIPE_CASING);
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

/** El paso de largo (INTERURBAN_BYPASSES) que empieza en `places[start]`, si hay uno: sus puntos en ese sentido y cuántos lugares cubre. */
function bypassAt(places: readonly string[], start: number): { points: readonly GridPoint[]; length: number } | null {
  for (const b of INTERURBAN_BYPASSES) {
    const run = places.slice(start, start + b.places.length).join('>');
    if (run === b.places.join('>')) return { points: b.points, length: b.places.length };
    if (run === [...b.places].reverse().join('>')) return { points: [...b.points].reverse(), length: b.places.length };
  }
  return null;
}

/** Lugares que se dibujan en el camino de un interurbano: sin los que pasa de largo. */
function drawnPlaces(places: readonly string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < places.length; ) {
    const bypass = bypassAt(places, i);
    out.push(places[i]);
    i += bypass ? bypass.length - 1 : 1;
  }
  return out;
}

/** Puntos de grilla de un recorrido interurbano por sus lugares, sin repetir las esquinas. */
function pathGridPoints(places: readonly string[]): GridPoint[] {
  const points: GridPoint[] = [];
  const add = (run: readonly GridPoint[]) => {
    const last = points[points.length - 1];
    if (!last) {
      points.push(...run);
      return;
    }
    // Al cruzar un área se llega por una entrada y se sale por otra: se unen por adentro (queda tapado).
    if (last[0] !== run[0][0] || last[1] !== run[0][1]) points.push(...autoBend(last, run[0]).slice(1));
    points.push(...run.slice(1));
  };
  for (let i = 0; i < places.length - 1; ) {
    const bypass = bypassAt(places, i);
    if (bypass) {
      add(bypass.points);
      i += bypass.length - 1;
    } else {
      add(edgeGridPoints(places[i], places[i + 1]));
      i += 1;
    }
  }
  return points;
}

function sortedNetworks(data: NetworkDiagramData) {
  return [...data.interurban].sort((x, y) => NETWORK_ORDER.indexOf(x.network) - NETWORK_ORDER.indexOf(y.network));
}

type GridPath = readonly GridPoint[];

const samePoint = (p: GridPoint | undefined, q: GridPoint | undefined) => !!p && !!q && p[0] === q[0] && p[1] === q[1];

/** Ángulo con signo de `v` respecto de `d`, en radianes: positivo si gira a la derecha en el afiche (y hacia abajo). */
function turn(d: readonly [number, number], v: readonly [number, number]): number {
  return Math.atan2(d[0] * v[1] - d[1] * v[0], d[0] * v[0] + d[1] * v[1]);
}

/**
 * Cuánto a la derecha (positivo) o a la izquierda va un camino respecto del
 * otro en un tramo que comparten, del punto `a` al `b`: donde se separan,
 * hacia adelante o, si van juntos hasta el final, hacia atrás. Así, dos
 * interurbanos que van juntos se ordenan para no cruzarse donde se abren.
 */
function sideAgainst(mine: GridPath, other: GridPath, a: GridPoint, b: GridPoint): number {
  const along = (path: GridPath): GridPath | null => {
    for (let i = 1; i < path.length; i++) {
      if (samePoint(path[i - 1], a) && samePoint(path[i], b)) return path;
      if (samePoint(path[i - 1], b) && samePoint(path[i], a)) return [...path].reverse();
    }
    return null;
  };
  const p = along(mine);
  const q = along(other);
  if (!p || !q) return 0;
  const i = p.findIndex((pt, k) => samePoint(pt, a) && samePoint(p[k + 1], b));
  const j = q.findIndex((pt, k) => samePoint(pt, a) && samePoint(q[k + 1], b));
  const dir = (from: GridPoint, to: GridPoint): [number, number] => [to[0] - from[0], to[1] - from[1]];
  // Hacia adelante: el primer punto donde dejan de coincidir.
  for (let k = 1; ; k++) {
    const pn = p[i + 1 + k];
    const qn = q[j + 1 + k];
    if (!pn || !qn) break;
    if (!samePoint(pn, qn)) {
      const at = p[i + k];
      const d = dir(p[i + k - 1], at);
      return Math.sign(turn(d, dir(at, pn)) - turn(d, dir(at, qn)));
    }
  }
  // Hacia atrás: de dónde viene cada uno.
  for (let k = 1; ; k++) {
    const pp = p[i - k];
    const qp = q[j - k];
    if (!pp || !qp) return 0;
    if (!samePoint(pp, qp)) {
      const at = p[i - k + 1];
      const back = dir(p[i - k + 2], at);
      // Visto hacia atrás, el que se va a la derecha viene por la izquierda.
      return -Math.sign(turn(back, dir(at, pp)) - turn(back, dir(at, qp)));
    }
  }
}

function interurbanSvg(data: NetworkDiagramData): string {
  const networks = sortedNetworks(data);
  const drawn = networks.map((net) => ({ net, paths: net.paths.map((places) => pathGridPoints(places)) }));
  // Por segmento de grilla, qué redes pasan y en qué sentido se mide su lado:
  // el del primer camino que lo recorre. Si van dos o más, se ordenan de
  // izquierda a derecha según hacia dónde se abren y se corren a cada lado del eje.
  const bySegment = new Map<string, { a: GridPoint; b: GridPoint; users: Array<{ network: string; path: GridPath }> }>();
  for (const { net, paths } of drawn) {
    for (const pts of paths) {
      for (let i = 1; i < pts.length; i++) {
        const key = segKey(pts[i - 1], pts[i]);
        const seg = bySegment.get(key) ?? { a: pts[i - 1], b: pts[i], users: [] };
        if (!seg.users.some((u) => u.network === net.network)) seg.users.push({ network: net.network, path: pts });
        bySegment.set(key, seg);
      }
    }
  }
  const order = new Map<string, string[]>();
  for (const [key, seg] of bySegment) {
    const sorted = [...seg.users].sort((x, y) => sideAgainst(x.path, y.path, seg.a, seg.b));
    order.set(key, sorted.map((u) => u.network));
  }
  const step = INTERURBAN_WIDTH + 2.5;
  const groups: string[] = [];
  for (const { net, paths: netPaths } of drawn) {
    const paths: string[] = [];
    for (const pts of netPaths) {
      const segments: Segment[] = [];
      for (let i = 1; i < pts.length; i++) {
        const key = segKey(pts[i - 1], pts[i]);
        const list = order.get(key)!;
        const seg = bySegment.get(key)!;
        // Corrimiento a la derecha del sentido del segmento (offsetPolyline corre a la derecha en el afiche).
        const right = (list.indexOf(net.network) - (list.length - 1) / 2) * step;
        const forward = samePoint(seg.a, pts[i - 1]);
        segments.push({ from: at(pts[i - 1]), to: at(pts[i]), offset: forward ? right : -right });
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
      activeScene()?.strokes.push({ what: `Biotrén ${line}`, points, width: BIOTREN_WIDTH });
      return `<path d="${pathOf(points)}" fill="none" stroke="${lineColor(BIOTREN_IDENTITY[line])}" stroke-width="${BIOTREN_WIDTH}" stroke-linecap="round" stroke-linejoin="round"/>`;
    })
    .join('');
}

function interchangesSvg(data: NetworkDiagramData): string {
  if (view !== 'red') return '';
  return data.interchanges.map(({ node: id, station: name }) => {
    const points = [at(endpoint(id, name)), at(station(name).xy)];
    pushStroke(`combinación ${id}`, points, 10);
    const d = pathOf(points);
    return `<path d="${d}" stroke="${INK}" stroke-width="10"/><path d="${d}" stroke="${PAPER}" stroke-width="5"/>`;
  }).join('');
}

const CITY_IDS = new Set(['centro', 'talcahuano', 'colon-hualpen', 'penco', 'tome', 'chiguayante', 'hualqui', 'san-pedro', 'coronel', 'lota', 'santa-juana']);

const sameName = (a: string, b: string) => a.replace(/\n/g, ' ').toLowerCase() === b.toLowerCase();

/** Lugares clave que comparten nombre con su estación: el rótulo va una sola vez, del lado de la estación. */
function mergedLabels(data: NetworkDiagramData): Map<string, string> {
  const merged = new Map<string, string>();
  for (const { node: id, station: name } of data.interchanges) if (sameName(node(id).name, name)) merged.set(name, id);
  return merged;
}

const placeStyle = (id: string): TextOptions =>
  CITY_IDS.has(id) ? { size: 21, weight: 700, halo: PAPER } : { size: 17, weight: 600, halo: PAPER };

/** Separación del rótulo de un lugar: más si le llega un tubo ancho. */
function labelGap(data: NetworkDiagramData, id: string): number {
  let widest = 0;
  const xy = node(id).xy;
  for (const r of corridorRuns(data)) {
    if (samePoint(r.points[0], xy) || samePoint(r.points[r.points.length - 1], xy)) widest = Math.max(widest, r.width);
  }
  return Math.max(12, widest / 2 + PIPE_CASING + 4);
}

function nodesSvg(data: NetworkDiagramData, nodes: Set<string>): string {
  const discs: string[] = [];
  const labels: string[] = [];
  // En la red, el lugar que comparte nombre con su estación lo nombra la estación.
  const merged = new Set(view === 'red' ? mergedLabels(data).values() : []);
  for (const n of DIAGRAM_NODES) {
    if (n.junction || !nodes.has(n.id)) continue;
    const p = at(n.xy);
    if (n.area) {
      // El área ya está dibujada (centroAreaSvg): solo el nombre, adentro.
      const [x, y] = at(n.labelAt ?? n.xy);
      labels.push(text(x, y, n.name, { ...placeStyle(n.id), anchor: 'middle' }));
      continue;
    }
    activeScene()?.discs.push({ what: n.id, at: p, r: 7.75 });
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
  const merged = mergedLabels(data);
  const seen = new Set<string>();
  for (const line of ['L1', 'L2'] as const) {
    for (const name of data.biotren[line]) {
      if (seen.has(name)) continue;
      seen.add(name);
      const s = station(name);
      const p = at(s.xy);
      const shared = data.biotren.L1.includes(name) && data.biotren.L2.includes(name);
      activeScene()?.discs.push({ what: name, at: p, r: shared ? 10 : 6.25 });
      discs.push(
        shared
          ? `<circle cx="${fmt(p[0])}" cy="${fmt(p[1])}" r="8.5" fill="${PAPER}" stroke="${INK}" stroke-width="3"/>`
          : `<circle cx="${fmt(p[0])}" cy="${fmt(p[1])}" r="5" fill="${PAPER}" stroke="${lineColor(BIOTREN_IDENTITY[line])}" stroke-width="2.5"/>`,
      );
      // En la red, la estación de un área (Concepción) la nombra el área; solo, va como ciudad.
      const area = data.interchanges.find((c) => c.station === name && node(c.node).area);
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
    parts.push(text(x0, y, t, { size: 18, ...TITLE_FONT }));
    y += row;
  };
  const sampleX = x0 + 50;
  const right = W - 3 * U;

  if (showsBiotren()) {
    heading('Biotrén');
    for (const line of ['L1', 'L2'] as const) {
      const stations = data.biotren[line];
      const b = badge(x0, y - 6, line, lineColor(BIOTREN_IDENTITY[line]));
      // De punta a punta, partido por su ancho medido.
      const ends = wrapText(`${stations[0]} a ${stations[stations.length - 1]}`, DIAGRAM_MIN_TEXT, right - sampleX);
      parts.push(b.svg, text(sampleX, y, ends, { size: DIAGRAM_MIN_TEXT }));
      y += row + DIAGRAM_MIN_TEXT * 1.15 * (ends.split('\n').length - 1);
    }
    parts.push(
      `<circle cx="${fmt(x0 + 18)}" cy="${fmt(y - 6)}" r="5" fill="${PAPER}" stroke="${lineColor(BIOTREN_IDENTITY.L1)}" stroke-width="2.5"/>`,
      text(sampleX, y, 'Estación', { size: DIAGRAM_MIN_TEXT }),
    );
    y += row;
    if (view === 'red') {
      parts.push(
        `<path d="M${fmt(x0 + 4)} ${fmt(y - 6)}h28" stroke="${INK}" stroke-width="10" stroke-linecap="round"/>`,
        `<path d="M${fmt(x0 + 4)} ${fmt(y - 6)}h28" stroke="${PAPER}" stroke-width="5" stroke-linecap="round"/>`,
        `<circle cx="${fmt(x0 + 4)}" cy="${fmt(y - 6)}" r="5" fill="${PAPER}" stroke="${lineColor(BIOTREN_IDENTITY.L1)}" stroke-width="2.5"/>`,
        `<circle cx="${fmt(x0 + 32)}" cy="${fmt(y - 6)}" r="6.5" fill="${PAPER}" stroke="${INK}" stroke-width="2.5"/>`,
        text(sampleX, y, 'Combinación con micros', { size: DIAGRAM_MIN_TEXT }),
      );
      y += row;
    }
    y += row * 0.6;
  }

  if (showsCorridors()) {
    heading('Micros urbanas');
    parts.push(text(x0, y - 4, 'Recorridos por sentido en el tramo', { size: DIAGRAM_MIN_TEXT, fill: MUTED }));
    y += row;
    for (const t of PIPE_TIERS) {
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
    setLegendBottom(y - row * 1.6 + DIAGRAM_MIN_TEXT * 0.3);
    return parts.join('');
  }
  heading('Interurbanos');
  for (const net of sortedNetworks(data)) {
    let x = x0;
    for (const code of net.codes) {
      const b = badge(x, y - 6, code, interurbanColor(code));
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
  setLegendBottom(y - row * 1.25 + DIAGRAM_MIN_TEXT * 0.3);
  return parts.join('');
}

function footerText(data: NetworkDiagramData, date: string): string {
  const osm = '(© colaboradores de OpenStreetMap)';
  if (view === 'biotren') {
    return (
      `Fuente: estaciones del Biotrén, costa y río de OpenStreetMap ${osm}. Plano esquemático, sin escala:\n` +
      'el trazado de las líneas es aproximado. Horarios y llegadas de cada estación en conce.patagua.dev'
    );
  }
  if (view === 'interurbanos') {
    return (
      `Fuente: ${data.source.label} (copia del ${date}), costa y río de OpenStreetMap ${osm}.\n` +
      'Plano esquemático, sin escala: cada línea une los lugares clave por donde pasan sus recorridos.\n' +
      'Detalle de cada recorrido, horarios y llegadas en conce.patagua.dev'
    );
  }
  const what = view === 'red' ? 'estaciones del Biotrén y costa\nde OpenStreetMap' : 'costa y río\nde OpenStreetMap';
  return (
    `Fuente: ${data.source.label} (copia del ${date}; ${data.urbanRoutes} recorridos urbanos), ${what} ${osm}. Plano esquemático, sin escala: cada tramo entre lugares\n` +
    'clave que hace algún recorrido urbano, más ancho cuantos más lo hacen en un mismo sentido. Detalle de cada línea,\nhorarios y llegadas en conce.patagua.dev'
  );
}

function footer(data: NetworkDiagramData): string {
  const s = data.source;
  const [y, m, d] = s.date.split('-');
  return posterFooter(footerText(data, `${Number(d)}-${m}-${y}`));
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
  return northArrow(x, y);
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
        const b = badge(x, y, code, interurbanColor(code));
        out.push(b.svg);
        activeScene()?.labels.push({ text: code, x0: x, y0: y - 12, x1: x + b.width, y1: y + 12 });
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
    return badge(x - w / 2, y, line, lineColor(BIOTREN_IDENTITY[line])).svg;
  }).join('');
}

/** Texto alternativo del afiche. */
export function networkDiagramAlt(data: NetworkDiagramData, v: DiagramView = 'red'): string {
  const n = data.biotren;
  if (v === 'biotren') {
    return `Plano esquemático del Biotrén del Gran Concepción: L1 ${n.L1[0]} – ${n.L1[n.L1.length - 1]} (${n.L1.length} estaciones) y L2 ${n.L2[0]} – ${n.L2[n.L2.length - 1]} (${n.L2.length} estaciones).`;
  }
  if (v === 'urbanos') return `Plano esquemático de las micros urbanas del Gran Concepción: ${data.corridors.length} tramos entre lugares clave, con su ancho según los recorridos por sentido.`;
  if (v === 'interurbanos') {
    return `Plano esquemático de los interurbanos del Gran Concepción: ${sortedNetworks(data)
      .map((net) => `${net.codes.join(', ')} ${networkDestination(net)}`)
      .join('; ')}.`;
  }
  return `Plano esquemático de la red de transporte público del Gran Concepción: Biotrén (L1 ${data.biotren.L1[0]} – ${data.biotren.L1[data.biotren.L1.length - 1]}, L2 ${data.biotren.L2[0]} – ${data.biotren.L2[data.biotren.L2.length - 1]}), ${data.corridors.length} tramos de micros urbanas e interurbanos a Tomé, Lota y Santa Juana.`;
}

/** Lo dibujado con su geometría: rótulos, trazos y discos (para las pruebas). */
export function networkDiagramScene(data: NetworkDiagramData, v: DiagramView = 'red'): DiagramScene {
  return captureScene(() => networkDiagramSvg(data, v));
}

/** El afiche de una vista, en papel (`light`) o sobre tinta (`dark`). */
export function networkDiagramSvg(all: NetworkDiagramData, v: DiagramView = 'red', theme: DiagramTheme = 'light'): string {
  return withDiagramTheme(theme, () => drawNetworkDiagram(all, v));
}

function drawNetworkDiagram(all: NetworkDiagramData, v: DiagramView): string {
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
      `<g fill="none" stroke-linecap="round">${interchangesSvg(data)}</g>` +
      areasSvg(nodes) +
      biotrenBadgesSvg() +
      bridgeMarkersSvg() +
      streetLabelsSvg(data) +
      landmarksSvg(nodes) +
      bridgeKeySvg(all) +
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
