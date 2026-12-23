// Piezas para compartir en redes (manual: /wiki/sistema-grafico-piezas): la
// pieza de una línea, la de un paradero, el aviso y el desvío que ve el GPS,
// dibujadas en un lienzo de 1080 px de ancho
// con la marca, la letra y los colores del visor. Lo que toda pieza cumple, y
// prueba share-card.test.ts: el logotipo y «Visor ciudadano» arriba, la
// fuente abajo (sin fuente no se dibuja), y ningún texto bajo 34 px, unos
// 11 px cuando un teléfono la muestra a 360 px de ancho. El texto que no cabe
// se corta con «…»; nunca se achica.
//
// Sin datos GTFS: quien llama pasa el código, el color de la insignia
// (pillRouteColor en claro) y el trazado. El mapa debajo del trazado (mar,
// lagunas, ríos, límites comunales y nombres de lugares) llega aparte en
// `geography` (src/data/share-geography.generated.ts, de OpenStreetMap), con
// los colores del mapa base claro; cuando va, la fuente suma
// «mapa © OpenStreetMap».
//
// El desvío va sobre un mapa de calles: el mapa base del visor (teselas de
// OpenFreeMap con su estilo claro), que la pieza recibe ya dibujado en dos
// imágenes, el fondo y los rótulos, con la cámara de src/brand/share-map.ts
// (lo dibuja scripts/rrss/basemap.ts). Lo del desvío va entre las dos, como en
// el visor: encima de las calles y debajo de sus nombres. Sin esas imágenes
// (las pruebas, el primer paso del armado) va sobre la tierra lisa, y la pieza
// dice con qué cámara encuadró el desvío para pedir el fondo justo.

import encodeQR from 'qr';
import { readableTextOn } from '../lib/utils.ts';
import { BRAND_COLORS } from './isotipo.ts';
import { isotipoParts, logotipoLayout } from './logo.ts';
import { PICTOGRAM_GRID, PICTOGRAM_STROKE, PICTOGRAMS, type PictogramId } from './pictograms.ts';
import { fitShareMap, shareMapProjector, type ShareMapFit, type ShareMapRect, type ShareMapView } from './share-map.ts';
import { WORDMARK_CONCE } from './wordmark.ts';

export type ShareFormat = 'feed' | 'historia';

export const SHARE_WIDTH = 1080;

/** Alto y margen seguro de cada formato. Las historias tapan arriba (la cuenta) y abajo (responder). */
export const SHARE_FORMATS: Record<ShareFormat, { height: number; label: string; top: number; bottom: number }> = {
  feed: { height: 1350, label: 'Publicación 4:5', top: 72, bottom: 72 },
  historia: { height: 1920, label: 'Historia 9:16', top: 250, bottom: 320 },
};

/** Texto más chico de una pieza, en px del lienzo de 1080. */
export const SHARE_MIN_TEXT = 34;
export const SHARE_TAGLINE = 'Visor ciudadano';
/** Filas de insignias en un aviso; el resto se cuenta en «+N». */
const MAX_BADGE_ROWS = 2;

export interface ShareLine {
  code: string;
  /** Fondo de la insignia: el color de la píldora del visor en tema claro. */
  color: string;
  /**
   * El nombre de la línea como va pintado en la micro, en sus renglones
   * (routeLiveryName: «San / Pedro»): al lado del código en el bloque de la
   * pieza de una línea y de su vista previa, como la insignia del visor.
   */
  livery?: readonly string[];
}

export interface LineShareCard {
  kind: 'linea';
  line: ShareLine;
  /** Nombre del recorrido («Hualpén – Lirquén»). */
  name: string;
  /** Un renglón por sentido: código de la variante y destino. */
  directions: Array<{ code: string; headsign: string }>;
  /** Trazado de un sentido, [lat, lng]. */
  path?: ReadonlyArray<SharePoint>;
  /** De dónde sale y adónde llega ese trazado, como en los letreros. Un nombre vacío no se pone. */
  ends?: readonly [string, string];
  /** Mapa debajo del trazado. Sin él, el trazado va sobre gris. */
  geography?: ShareGeography;
  /** Hasta tres cifras. */
  facts: Array<{ label: string; value: string }>;
  link: string;
  /** De dónde sale cada dato (se antepone «Fuente:»). */
  source: string;
}

export interface NoticeShareCard {
  kind: 'aviso';
  /** Fecha del aviso para leer («5 dic 2026»). */
  date: string;
  lines: ShareLine[];
  title: string;
  /** Párrafos separados por saltos de línea. */
  body: string;
  /** Desde y hasta cuándo, en palabras. */
  when?: string;
  link?: string;
  source: string;
}

export interface StopShareLine extends ShareLine {
  /** Hacia dónde sigue desde el paradero. */
  destination?: string;
  /** El sentido termina en este paradero. */
  ends?: boolean;
  /** Nombre del recorrido, para el que no tiene sentidos (Biotrén): va sin flecha. */
  name?: string;
}

export interface StopShareCard {
  kind: 'paradero';
  /** Estación del Biotrén en vez de paradero de micros. */
  station?: boolean;
  /** Código del paradero en el GTFS («37506»); las estaciones no tienen. */
  code?: string;
  name: string;
  /** Una por línea y sentido que se detiene aquí, en el orden de la pieza. */
  lines: StopShareLine[];
  /** La ficha en el visor, sin «https://»: el QR lleva la dirección entera. */
  link: string;
  source: string;
}

/** Lo que se dibuja de un desvío en su mapa, [lat, lng], como en el mapa del visor (src/lib/detour-map.ts). */
export interface DetourShareDrawing {
  /** El recorrido de siempre de sus líneas justo antes y después del tramo: de dónde vienen y adónde vuelven. */
  route: ReadonlyArray<ReadonlyArray<SharePoint>>;
  /** El recorrido por donde no están pasando. */
  skipped: ReadonlyArray<ReadonlyArray<SharePoint>>;
  /** Por dónde van, por las calles; vacío si no se sabe. */
  streets: ReadonlyArray<ReadonlyArray<SharePoint>>;
  /** Paraderos por donde no pasan. */
  stops: ReadonlyArray<SharePoint>;
  /** Donde dejan y retoman el recorrido. */
  ends: ReadonlyArray<SharePoint>;
}

/** El mapa base del visor ya dibujado con una cámara (scripts/rrss/basemap.ts): el fondo y, aparte, los rótulos. */
export interface ShareBasemap {
  view: ShareMapView;
  base: CanvasImageSource;
  labels: CanvasImageSource;
}

export interface DetourShareCard {
  kind: 'desvio';
  /** Fecha para leer («12 dic 2026»). */
  date: string;
  /** Los sentidos desviados, con el código del letrero de la micro. */
  lines: ShareLine[];
  title: string;
  /** Desde cuándo, en palabras («Desde las 07:06»). */
  when: string;
  /**
   * Frases bajo la hora, de la más a la menos importante («Van por
   * O'Higgins.», dónde dejan y retoman el recorrido). Van enteras o no van:
   * entran las primeras que caben sin que el mapa baje de su alto mínimo.
   */
  body?: readonly string[];
  drawing: DetourShareDrawing;
  /** Si algunas micros siguen pasando por el tramo: la leyenda y el texto alternativo dicen «menos micros», no «sin micros». */
  partial?: boolean;
  /** Sin él, el mapa va sobre la tierra lisa, con la cámara que lo encuadra (ShareCardLayout.streetMap). */
  basemap?: ShareBasemap;
  link?: string;
  source: string;
}

/** Lo que se dibuja de un taco en su mapa, [lat, lng], como en el mapa del visor (src/lib/anomalies.ts, tacoDrawings). */
export interface TacoShareDrawing {
  /** El trecho de punta a punta, en el sentido en que van las micros. */
  trecho: ReadonlyArray<SharePoint>;
  /** Sus paraderos, con las dos puntas. */
  stops: ReadonlyArray<SharePoint>;
}

/** Un taco fuera de lo común (src/lib/anomalies.ts): dónde, a cuánto van las micros contra lo común a esta hora y desde cuándo. */
export interface TacoShareCard {
  kind: 'taco';
  /** Fecha para leer («12 dic 2026»). */
  date: string;
  /** Las líneas que pasan por todo el trecho, con el código del letrero de la micro. */
  lines: ShareLine[];
  /** Dónde («Avenida Paicaví, de Paredes a General Cruz»). */
  title: string;
  /** Km/h de las micros ahora en el trecho y los comunes a esta hora y en este tipo de día. */
  kmh: number;
  typicalKmh: number;
  /** Desde cuándo, en palabras («desde las 07:42»): va bajo la velocidad de ahora. */
  since: string;
  /** Frases bajo las cifras, de la más a la menos importante: van enteras o no van, como en el desvío. */
  body?: readonly string[];
  drawing: TacoShareDrawing;
  /** Sin él, el mapa va sobre la tierra lisa, con la cámara que lo encuadra (ShareCardLayout.streetMap). */
  basemap?: ShareBasemap;
  link?: string;
  source: string;
}

export type ShareCard = LineShareCard | NoticeShareCard | StopShareCard | DetourShareCard | TacoShareCard;

/** [lat, lng] */
export type SharePoint = readonly [number, number];
export type SharePlaceKind = 'city' | 'town' | 'village' | 'neighbourhood' | 'bay';

/** Geografía para el mapa de la pieza de una línea (src/data/share-geography.generated.ts). */
export interface ShareGeography {
  /** Lo que cubren los datos: [sur, oeste, norte, este]. */
  bbox: readonly [number, number, number, number];
  /** El mar, armado con la costa; las islas van encima. */
  sea: ReadonlyArray<ReadonlyArray<SharePoint>>;
  islands: ReadonlyArray<ReadonlyArray<SharePoint>>;
  /** Lagunas y ríos anchos, cada uno con sus anillos (los de adentro son islotes). */
  water: ReadonlyArray<ReadonlyArray<ReadonlyArray<SharePoint>>>;
  rivers: ReadonlyArray<{ name: string; line: ReadonlyArray<SharePoint> }>;
  /** Límites comunales. */
  borders: ReadonlyArray<ReadonlyArray<SharePoint>>;
  /** Ciudades, localidades, barrios y bahías. */
  places: ReadonlyArray<{ name: string; kind: SharePlaceKind; at: SharePoint }>;
}

/** Lo que cubrió el mapa de la pieza, [sur, oeste, norte, este], y si llevó geografía. */
export interface ShareCardLayout {
  map?: { bounds: readonly [number, number, number, number]; geography: boolean };
  /** Dónde quedó el QR de la pieza de un paradero, en px del lienzo, y sus módulos por lado. */
  qr?: { x: number; y: number; size: number; modules: number };
  /** Cómo cupieron las líneas del paradero: con destino en una o dos columnas, o solo insignias. */
  stopLines?: { mode: 'rows' | 'columns' | 'badges'; shown: number };
  /**
   * El mapa de calles del desvío: dónde quedó en el lienzo, su cámara (la que
   * tiene que tener el mapa base), el radio de sus esquinas y lo que la pieza
   * dibuja encima (la leyenda), en px del lienzo desde la esquina del mapa.
   */
  streetMap?: { x: number; y: number; w: number; h: number; view: ShareMapView; radius: number; covered: ShareMapRect[] };
}

const W = SHARE_WIDTH;
const PAD = 72;
const SANS = 'Inter, ui-sans-serif, system-ui, sans-serif';
/** Solo el código del paradero; el de una línea va con la letra de la insignia. */
const MONO = '"JetBrains Mono", ui-monospace, monospace';
/** La letra de la insignia del visor: el código en 700 y el nombre de la línea en 500. */
const CONDENSED = '"Roboto Condensed", Inter, ui-sans-serif, sans-serif';
/** Alto de las mayúsculas y cifras de Roboto Condensed, en em: para alinear el nombre con el código. */
const CONDENSED_CAP = 0.711;
/** La letra de las piezas, para lo que se dibuja con ella fuera de este módulo (src/brand/day-video.ts). */
export const SHARE_SANS = SANS;
const INK = BRAND_COLORS.tinta;
const PAPER = BRAND_COLORS.papel;
const MUTED = BRAND_COLORS.dominio;
/** zinc 100 y 200: fondo de la insignia «+N» y la raya sobre la fuente. */
const PANEL = '#f1f5f9';
const RULE = '#e2e8f0';

/**
 * Colores del mapa base claro (BASEMAP_PALETTE.light de src/lib/basemap-style.ts,
 * que este módulo no importa para no arrastrar MapLibre; lo prueba
 * route-share-card.test.ts): la pieza y el visor dibujan la misma tierra y la
 * misma agua.
 */
export const SHARE_MAP_COLORS = {
  land: '#efefef',
  water: '#d3dbe0',
  waterLabel: '#5f7686',
  boundary: '#b4b4b8',
  place: '#3f3f46',
  suburb: '#6b6b72',
} as const;
const MAP = SHARE_MAP_COLORS;

/**
 * Colores del desvío en el mapa del visor en tema claro (MAP_THEME.light y
 * DETOUR_STYLE de src/lib/map-theme.ts, que este módulo no importa; lo prueba
 * share-card.test.ts): por dónde van en el ámbar de los avisos, el recorrido sin
 * micros en gris discontinuo y todo sobre un borde blanco. El recorrido de
 * siempre, antes y después del tramo, va en un gris oscuro que no es de
 * ninguna línea.
 */
export const SHARE_DETOUR_COLORS = {
  street: '#b45309',
  skipped: '#64748b',
  casing: '#ffffff',
  route: '#475569',
} as const;
const DETOUR = SHARE_DETOUR_COLORS;

/**
 * Colores del taco en el mapa del visor en tema claro (el paso más oscuro de
 * SEVERITY_COLOR.light y MAP_THEME.light.casing de src/lib/map-theme.ts, que
 * este módulo no importa; lo prueba share-card.test.ts): el trecho sobre un
 * borde blanco. La velocidad de ahora va en ese mismo color.
 */
export const SHARE_TACO_COLORS = {
  taco: '#861118',
  casing: '#ffffff',
} as const;
const TACO = SHARE_TACO_COLORS;

/**
 * Px del mapa base por px CSS: sus rótulos más chicos miden 10,5 px CSS y así
 * quedan en 34 px del lienzo, el texto más chico de una pieza.
 */
export const SHARE_MAP_PIXEL_RATIO = 3.25;
/** El encuadre del desvío: lo más cerca que se mira es el zoom 16,5 (unas cuatro cuadras de ancho) y lo más lejos el 12. */
const STREET_MAP_FIT: Omit<ShareMapFit, 'padding'> = { pixelRatio: SHARE_MAP_PIXEL_RATIO, minZoom: 12, maxZoom: 16.5 };

type Ctx = CanvasRenderingContext2D;

function setFont(ctx: Ctx, size: number, weight: number, family = SANS): void {
  ctx.font = `${weight} ${size}px ${family}`;
}

function ellipsize(measure: (s: string) => number, text: string, maxWidth: number): string {
  if (measure(text) <= maxWidth) return text;
  let s = text;
  while (s.length > 0 && measure(`${s}…`) > maxWidth) s = s.slice(0, -1).trimEnd();
  return `${s}…`;
}

/** Corta `text` en renglones de `maxWidth` como mucho; si sobran, el último termina en «…». */
export function wrapLines(measure: (s: string) => number, text: string, maxWidth: number, maxLines: number): string[] {
  if (maxLines < 1) return [];
  const lines: string[] = [];
  for (const paragraph of text.split('\n')) {
    let current = '';
    // El espacio duro (U+00A0) no corta: junta las palabras de un lugar (wrapPlaces).
    for (const word of paragraph.trim().split(/[^\S\u00a0]+/).filter(Boolean)) {
      const next = current ? `${current} ${word}` : word;
      if (!current || measure(next) <= maxWidth) current = next;
      else {
        lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
  }
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    kept[maxLines - 1] = ellipsize(measure, `${kept[maxLines - 1]} ${lines[maxLines]}`, maxWidth);
    if (!kept[maxLines - 1].endsWith('…')) kept[maxLines - 1] += '…';
    return kept.map((l) => ellipsize(measure, l, maxWidth));
  }
  return lines.map((l) => ellipsize(measure, l, maxWidth));
}

const HARD_SPACE = '\u00a0';

/**
 * Como `wrapLines`, sin partir un lugar de «A ↔ B» ni de «Hacia X»:
 * «Concepción ↔» en un renglón y «Santa Juana» entera en el siguiente (no
 * «Concepción ↔ Santa / Juana»). Un lugar que no cabe solo en un renglón se
 * corta por palabras, y si así sobran renglones, el nombre entero se corta
 * como en `wrapLines`.
 */
export function wrapPlaces(measure: (s: string) => number, text: string, maxWidth: number, maxLines: number): string[] {
  const toward = /^(Hacia|a)\s+(.+)$/.exec(text);
  const places = toward ? [toward[2]] : text.split(/\s+↔\s+/);
  if (places.length > 1 || toward) {
    const plain = (s: string) => s.replaceAll(HARD_SPACE, ' ');
    const width = (s: string) => measure(plain(s));
    const pieces = places.map((place, i) => {
      const piece = i < places.length - 1 ? `${place} ↔` : place;
      return width(piece) <= maxWidth ? piece.replaceAll(' ', HARD_SPACE) : piece;
    });
    const glued = `${toward ? `${toward[1]} ` : ''}${pieces.join(' ')}`;
    const lines = wrapLines(width, glued, maxWidth, Infinity).map(plain);
    if (lines.length <= maxLines) return lines;
  }
  return wrapLines(measure, text, maxWidth, maxLines);
}

function fillLines(ctx: Ctx, lines: string[], x: number, y: number, lineHeight: number): number {
  lines.forEach((line, i) => ctx.fillText(line, x, y + i * lineHeight));
  return lines.length * lineHeight;
}

function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Logotipo corto a color sobre papel, `height` px de alto. Devuelve el ancho. */
function paintLogotipo(ctx: Ctx, x: number, y: number, height: number): number {
  const l = logotipoLayout({ tone: 'color', domain: false });
  const k = height / l.height;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(k, k);
  ctx.translate(0, -l.top);
  ctx.save();
  ctx.translate(l.iso.x, l.iso.y);
  ctx.scale(l.iso.scale, l.iso.scale);
  for (const part of isotipoParts('color', l.negative)) {
    ctx.fillStyle = part.fill;
    ctx.fill(new Path2D(part.d));
  }
  ctx.restore();
  ctx.translate(l.textX, 0);
  ctx.fillStyle = l.ink;
  ctx.fill(new Path2D(WORDMARK_CONCE.d));
  ctx.restore();
  return l.width * k;
}

function paintPictogram(ctx: Ctx, id: PictogramId, x: number, y: number, size: number, color: string): void {
  const p = PICTOGRAMS[id];
  const k = size / PICTOGRAM_GRID;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(k, k);
  if (p.fill) {
    ctx.fillStyle = color;
    ctx.fill(new Path2D(p.fill), 'evenodd');
  }
  if (p.stroke) {
    ctx.strokeStyle = color;
    ctx.lineWidth = PICTOGRAM_STROKE;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke(new Path2D(p.stroke));
  }
  ctx.restore();
}

/** Insignia de línea: el código en la letra de la insignia sobre su color, texto blanco o negro según el fondo. Devuelve el ancho. */
function paintBadge(ctx: Ctx, line: ShareLine, x: number, y: number, height: number, size: number): number {
  setFont(ctx, size, 700, CONDENSED);
  const padX = Math.round(height * 0.28);
  const width = Math.max(ctx.measureText(line.code).width + padX * 2, height * 1.6);
  ctx.fillStyle = line.color;
  roundRect(ctx, x, y, width, height, Math.round(height * 0.2));
  ctx.fill();
  ctx.fillStyle = readableTextOn(line.color);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(line.code, x + width / 2, y + height / 2);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  return width;
}

/** Logotipo a la izquierda y «Visor ciudadano» a la derecha. Devuelve dónde termina. */
export function paintShareHeader(ctx: Ctx, top: number): number {
  const h = 64;
  paintLogotipo(ctx, PAD, top, h);
  setFont(ctx, SHARE_MIN_TEXT, 500);
  ctx.fillStyle = MUTED;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillText(SHARE_TAGLINE, W - PAD, top + h / 2);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  return top + h;
}

/** Alto de cada renglón de la fuente en el pie de una pieza (paintShareFooter). */
export const SHARE_SOURCE_LH = 46;
/** Lo más alto que queda el pie de una pieza (paintShareFooter), de la raya al margen de abajo: dos renglones de fuente y, si va, el enlace. */
export const shareFooterHeight = (link: boolean) => 2 * SHARE_SOURCE_LH + (link ? 56 : 0) + 34;

/**
 * Raya, enlace y fuente, pegados al margen de abajo, en `width` px desde el
 * margen izquierdo (toda la pieza, si no se dice). Devuelve dónde empieza la
 * raya.
 */
export function paintShareFooter(ctx: Ctx, bottom: number, link: string | undefined, source: string, width = W - PAD * 2): number {
  const measure = (s: string) => ctx.measureText(s).width;
  setFont(ctx, SHARE_MIN_TEXT, 400);
  const sourceLines = wrapLines(measure, `Fuente: ${source}.`, width, 2);
  let y = bottom - sourceLines.length * SHARE_SOURCE_LH;
  ctx.fillStyle = MUTED;
  fillLines(ctx, sourceLines, PAD, y, SHARE_SOURCE_LH);
  if (link) {
    setFont(ctx, 38, 600);
    y -= 56;
    ctx.fillStyle = INK;
    ctx.fillText(ellipsize(measure, link, width), PAD, y);
  }
  y -= 32;
  ctx.fillStyle = RULE;
  ctx.fillRect(PAD, y - 2, width, 2);
  return y - 2;
}

/** Cifras en columna, las que quepan en `maxH`: rótulo en gris y valor debajo. */
function paintFacts(ctx: Ctx, facts: LineShareCard['facts'], x: number, y: number, width: number, maxH: number): void {
  const measure = (s: string) => ctx.measureText(s).width;
  let h = 0;
  for (const fact of facts.slice(0, 3)) {
    if (h + 46 + 54 > maxH) break;
    setFont(ctx, SHARE_MIN_TEXT, 400);
    ctx.fillStyle = MUTED;
    ctx.fillText(ellipsize(measure, fact.label, width), x, y + h);
    setFont(ctx, 42, 600);
    ctx.fillStyle = INK;
    ctx.fillText(ellipsize(measure, fact.value, width), x, y + h + 46);
    h += 46 + 54 + 28;
  }
}

type Box = { x: number; y: number; w: number; h: number };
type Rect = { x: number; y: number; w: number; h: number };

const overlaps = (a: Rect, b: Rect, gap: number) =>
  a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;

/** Para comparar un lugar con el nombre de un extremo: sin tildes ni mayúsculas. */
const plain = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();

function tracePath(ctx: Ctx, pts: ReadonlyArray<SharePoint>, at: (p: SharePoint) => readonly [number, number], close: boolean): void {
  pts.forEach((p, i) => (i === 0 ? ctx.moveTo(...at(p)) : ctx.lineTo(...at(p))));
  if (close) ctx.closePath();
}

/** Mar, lagunas, ríos y límites comunales, con los colores del mapa base claro. */
function paintGeography(ctx: Ctx, geo: ShareGeography, at: (p: SharePoint) => readonly [number, number]): void {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  // Los límites van primero: el agua tapa los que siguen un río o la costa.
  ctx.beginPath();
  for (const line of geo.borders) tracePath(ctx, line, at, false);
  ctx.setLineDash([12, 10]);
  ctx.strokeStyle = MAP.boundary;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = MAP.water;
  ctx.beginPath();
  for (const ring of geo.sea) tracePath(ctx, ring, at, true);
  ctx.fill();
  ctx.fillStyle = MAP.land;
  ctx.beginPath();
  for (const ring of geo.islands) tracePath(ctx, ring, at, true);
  ctx.fill();
  ctx.fillStyle = MAP.water;
  for (const rings of geo.water) {
    ctx.beginPath();
    for (const ring of rings) tracePath(ctx, ring, at, true);
    ctx.fill('evenodd');
  }
  ctx.beginPath();
  for (const river of geo.rivers) tracePath(ctx, river.line, at, false);
  ctx.strokeStyle = MAP.water;
  ctx.lineWidth = 6;
  ctx.stroke();
}

/**
 * El mapa de la pieza: el trazado entero dentro del recuadro y, si hay
 * geografía que cubra el recuadro, el mar, las aguas, los límites y algunos
 * nombres de lugares alrededor. Los nombres (los extremos primero) buscan
 * dónde no tapan la línea ni a otro nombre; el que no cabe no va.
 */
function paintMap(ctx: Ctx, card: LineShareCard, path: ReadonlyArray<SharePoint>, box: Box): NonNullable<ShareCardLayout['map']> {
  ctx.save();
  roundRect(ctx, box.x, box.y, box.w, box.h, 24);
  ctx.fillStyle = MAP.land;
  ctx.fill();
  ctx.clip();

  const cos0 = Math.cos((path.reduce((s, p) => s + p[0], 0) / path.length) * (Math.PI / 180));
  const xs = path.map((p) => p[1] * cos0);
  const ys = path.map((p) => -p[0]);
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const inner = { x: box.x + 56, y: box.y + 64, w: box.w - 112, h: box.h - 128 };
  // Una línea muy corta no se agranda más que unos 4 km de ancho de recuadro.
  const k = Math.min(inner.w / (maxX - minX || 1e-9), inner.h / (maxY - minY || 1e-9), (box.w / 4) * 111.32);
  let ox = inner.x + (inner.w - (maxX - minX) * k) / 2;
  let oy = inner.y + (inner.h - (maxY - minY) * k) / 2;
  const geo = card.geography;
  if (geo) {
    // Un recuadro más ancho que alto (la vista previa del enlace) puede salirse
    // de la geografía con el trazado al centro: se corre el encuadre hacia
    // adentro, sin sacar el trazado del recuadro.
    const slack = 28;
    const [south, west, north, east] = geo.bbox;
    const left = minX - (ox - box.x) / k;
    const right = left + box.w / k;
    const shiftX = right > east * cos0 ? right - east * cos0 : left < west * cos0 ? left - west * cos0 : 0;
    ox = Math.min(Math.max(ox + shiftX * k, box.x + slack), box.x + box.w - slack - (maxX - minX) * k);
    const topY = minY - (oy - box.y) / k;
    const bottomY = topY + box.h / k;
    const shiftY = bottomY > -south ? bottomY + south : topY < -north ? topY + north : 0;
    oy = Math.min(Math.max(oy + shiftY * k, box.y + slack), box.y + box.h - slack - (maxY - minY) * k);
  }
  const at = (p: SharePoint) => [ox + (p[1] * cos0 - minX) * k, oy + (-p[0] - minY) * k] as const;
  const latAt = (py: number) => -((py - oy) / k + minY);
  const lngAt = (px: number) => ((px - ox) / k + minX) / cos0;
  const bounds = [latAt(box.y + box.h), lngAt(box.x), latAt(box.y), lngAt(box.x + box.w)] as const;
  const covered =
    geo !== undefined && bounds[0] >= geo.bbox[0] && bounds[1] >= geo.bbox[1] && bounds[2] <= geo.bbox[2] && bounds[3] <= geo.bbox[3];
  if (covered) paintGeography(ctx, geo, at);

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const [stroke, width] of [
    [PAPER, 22],
    [card.line.color, 12],
  ] as const) {
    ctx.beginPath();
    tracePath(ctx, path, at, false);
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    ctx.stroke();
  }
  // Puntos del trazado en pantalla cada ~8 px: los nombres buscan dónde no lo tapan.
  const screen: Array<readonly [number, number]> = [];
  for (let i = 0; i < path.length; i++) {
    const [x1, y1] = at(path[i]);
    if (i > 0) {
      const [x0, y0] = at(path[i - 1]);
      const steps = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 8);
      for (let s = 1; s < steps; s++) screen.push([x0 + ((x1 - x0) * s) / steps, y0 + ((y1 - y0) * s) / steps]);
    }
    screen.push([x1, y1]);
  }
  const endPoints = [at(path[0]), at(path[path.length - 1])] as const;
  for (const [x, y] of endPoints) {
    ctx.beginPath();
    ctx.arc(x, y, 13, 0, Math.PI * 2);
    ctx.fillStyle = PAPER;
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = INK;
    ctx.stroke();
  }

  const h = SHARE_MIN_TEXT;
  const measure = (s: string) => ctx.measureText(s).width;
  const covers = (r: Rect, px: number, py: number, pad: number) => px >= r.x - pad && px <= r.x + r.w + pad && py >= r.y - pad && py <= r.y + r.h + pad;
  const lineCost = (r: Rect) =>
    screen.filter(([px, py]) => covers(r, px, py, 10)).length + endPoints.filter(([px, py]) => covers(r, px, py, 16)).length * 50;
  const placed: Rect[] = [];
  const write = (label: string, r: Rect, color: string, halo: string) => {
    ctx.lineWidth = 10;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = halo;
    ctx.strokeText(label, r.x, r.y);
    ctx.fillStyle = color;
    ctx.fillText(label, r.x, r.y);
    placed.push(r);
  };

  // Nombres de los extremos: se prueban ocho lugares para cada uno, entero o
  // cortado, y gana la pareja que menos tapa el trazado, los puntos y el otro
  // nombre. Si un nombre igual taparía la línea, no se pone (el punto queda).
  setFont(ctx, SHARE_MIN_TEXT, 600);
  const ends = card.ends ?? ['', ''];
  type Spot = Rect & { label: string; cost: number; cut: boolean };
  const options = endPoints.map(([x, y], i): Spot[] => {
    const name = ends[i];
    if (!name || (i === 0 && plain(name) === plain(ends[1]))) return [];
    // El nombre entero (hasta el ancho de la caja) o cortado a 60 %, si así tapa menos.
    const labels = [...new Set([ellipsize(measure, name, box.w - 40), ellipsize(measure, name, box.w * 0.6)])];
    const above = y - 26 - h;
    const below = y + 26;
    return labels.flatMap((label) => {
      const w = measure(label);
      const clampX = (lx: number) => Math.min(Math.max(lx, box.x + 16), box.x + box.w - 16 - w);
      const clampY = (ly: number) => Math.min(Math.max(ly, box.y + 12), box.y + box.h - 12 - h);
      return [
        [x - w / 2, above],
        [x - 20, above],
        [x + 20 - w, above],
        [x - w / 2, below],
        [x - 20, below],
        [x + 20 - w, below],
        [x + 26, y - h / 2],
        [x - 26 - w, y - h / 2],
      ].map(([lx, ly]): Spot => {
        const spot = { x: clampX(lx), y: clampY(ly), w, h, label, cost: 0, cut: label !== labels[0] };
        spot.cost = lineCost(spot);
        return spot;
      });
    });
  });
  let best: Array<Spot | null> = [null, null];
  let bestCost = Infinity;
  for (const a of options[0].length ? options[0] : [null]) {
    for (const b of options[1].length ? options[1] : [null]) {
      const cut = (a?.cut ? 2 : 0) + (b?.cut ? 2 : 0);
      const cost = (a?.cost ?? 0) + (b?.cost ?? 0) + cut + (a && b && overlaps(a, b, 6) ? 1000 : 0);
      if (cost < bestCost) {
        bestCost = cost;
        best = [a, b];
      }
    }
  }
  for (const spot of best) if (spot && spot.cost <= 3) write(spot.label, spot, INK, MAP.land);

  if (covered) {
    // Lugares alrededor: primero ciudades y localidades, los barrios solo de
    // cerca, y las bahías y un río al final. Cada uno prueba varios lugares
    // alrededor de su punto y va en el primero que no tapa nada.
    const kmWide = (box.w / k) * 111.32;
    const room = Math.round((box.w * box.h) / 60_000);
    const fits = (r: Rect) =>
      r.x >= box.x + 14 && r.y >= box.y + 12 && r.x + r.w <= box.x + box.w - 14 && r.y + r.h <= box.y + box.h - 12 &&
      lineCost(r) === 0 && !placed.some((p) => overlaps(p, r, 12));
    const taken = new Set(ends.filter(Boolean).map(plain));
    const near = (px: number, py: number) => Math.min(...screen.map(([sx, sy]) => Math.hypot(sx - px, sy - py)));
    const style: Record<SharePlaceKind, { weight: number; color: string; italic?: boolean }> = {
      city: { weight: 600, color: MAP.place },
      town: { weight: 600, color: MAP.place },
      village: { weight: 500, color: MAP.place },
      neighbourhood: { weight: 500, color: MAP.suburb },
      bay: { weight: 500, color: MAP.waterLabel, italic: true },
    };
    const rank: Record<SharePlaceKind, number> = { city: 0, town: 1, village: 2, neighbourhood: 3, bay: 4 };
    const candidates = geo.places
      .filter((p) => (p.kind === 'neighbourhood' ? kmWide <= 16 : p.kind === 'village' ? kmWide <= 50 : true))
      .filter((p) => !taken.has(plain(p.name)))
      .map((p) => ({ ...p, xy: at(p.at) }))
      .filter(({ xy: [x, y] }) => x > box.x && x < box.x + box.w && y > box.y && y < box.y + box.h)
      .map((p) => ({ ...p, d: near(...p.xy) }))
      .sort((a, b) => rank[a.kind] - rank[b.kind] || a.d - b.d);
    let count = 0;
    for (const p of candidates) {
      if (count >= room) break;
      const s = style[p.kind];
      ctx.font = `${s.italic ? 'italic ' : ''}${s.weight} ${h}px ${SANS}`;
      const w = measure(p.name);
      const [x, y] = p.xy;
      const spots: Array<[number, number]> = [
        [x - w / 2, y - h / 2],
        [x - w / 2, y - h - 10],
        [x - w / 2, y + 10],
        [x + 12, y - h / 2],
        [x - 12 - w, y - h / 2],
        [x + 8, y - h - 6],
        [x - 8 - w, y - h - 6],
        [x + 8, y + 6],
        [x - 8 - w, y + 6],
      ];
      const spot = spots.map(([lx, ly]) => ({ x: lx, y: ly, w, h })).find(fits);
      if (!spot) continue;
      write(p.name, spot, s.color, p.kind === 'bay' ? MAP.water : MAP.land);
      count++;
    }
    // Un río, el que más se ve, si queda lugar: su nombre sobre algún punto del cauce.
    if (count < room) {
      ctx.font = `italic 500 ${h}px ${SANS}`;
      const visible = new Map<string, Array<readonly [number, number]>>();
      for (const river of geo.rivers) {
        const pts = river.line.map(at).filter(([x, y]) => x > box.x + 40 && x < box.x + box.w - 40 && y > box.y + 30 && y < box.y + box.h - 30);
        visible.set(river.name, [...(visible.get(river.name) ?? []), ...pts]);
      }
      const [name, pts] = [...visible].sort((a, b) => b[1].length - a[1].length)[0] ?? ['', []];
      if (name && pts.length >= 4 && !taken.has(plain(name))) {
        const w = measure(name);
        const spot = pts.map(([x, y]) => ({ x: x - w / 2, y: y - h / 2, w, h })).find(fits);
        if (spot) write(name, spot, MAP.waterLabel, MAP.land);
      }
    }
  }
  ctx.restore();
  return { bounds, geography: covered };
}

/** Hasta tres cifras en una fila, para el mapa a todo el ancho de la historia. Devuelve el alto. */
function paintFactsRow(ctx: Ctx, facts: LineShareCard['facts'], x: number, y: number, width: number): number {
  const measure = (s: string) => ctx.measureText(s).width;
  const shown = facts.slice(0, 3);
  if (shown.length === 0) return 0;
  const gap = 32;
  const colW = (width - gap * 2) / 3;
  shown.forEach((fact, i) => {
    const cx = x + i * (colW + gap);
    setFont(ctx, SHARE_MIN_TEXT, 400);
    ctx.fillStyle = MUTED;
    ctx.fillText(ellipsize(measure, fact.label, colW), cx, y);
    setFont(ctx, 42, 600);
    ctx.fillStyle = INK;
    ctx.fillText(ellipsize(measure, fact.value, colW), cx, y + 46);
  });
  return 46 + 54;
}

/**
 * El código de la línea en Roboto Condensed 700 y, a su lado, el nombre como
 * va pintado en la micro, en 500 y en sus renglones, centrado en la altura de
 * las cifras: la insignia «como en la micro» del visor. Mide primero y dibuja
 * con `paint` (arriba a la izquierda) en el color de texto que esté puesto.
 * Cada parte se corta con «…» si no cabe en `maxWidth`; ninguna se achica.
 */
function paintLiveryBadge(
  ctx: Ctx,
  line: ShareLine,
  maxWidth: number,
  sizes: { code: number; name: number; lh: number; gap: number },
): { width: number; height: number; paint: (x: number, y: number) => void } {
  const measure = (s: string) => ctx.measureText(s).width;
  const livery = line.livery?.filter(Boolean) ?? [];
  // El código va entero y el nombre se acomoda en lo que queda.
  setFont(ctx, sizes.code, 700, CONDENSED);
  const code = ellipsize(measure, line.code, maxWidth);
  const codeW = measure(code);
  setFont(ctx, sizes.name, 500, CONDENSED);
  const names = livery.map((l) => ellipsize(measure, l, maxWidth - codeW - sizes.gap));
  const width = codeW + (names.length ? sizes.gap + Math.max(...names.map(measure)) : 0);
  // Alto de las cifras del código y del bloque del nombre (de la primera mayúscula a la última línea de base).
  const codeCap = sizes.code * CONDENSED_CAP;
  const namesH = names.length ? (names.length - 1) * sizes.lh + sizes.name * CONDENSED_CAP : 0;
  const height = Math.max(codeCap, namesH);
  return {
    width,
    height,
    paint(x, y) {
      ctx.textBaseline = 'alphabetic';
      const middle = y + height / 2;
      setFont(ctx, sizes.code, 700, CONDENSED);
      ctx.fillText(code, x, middle + codeCap / 2);
      setFont(ctx, sizes.name, 500, CONDENSED);
      const first = middle - namesH / 2 + sizes.name * CONDENSED_CAP;
      names.forEach((name, i) => ctx.fillText(name, x + codeW + sizes.gap, first + i * sizes.lh));
      ctx.textBaseline = 'top';
    },
  };
}

function paintLineBody(ctx: Ctx, card: LineShareCard, top: number, bottom: number): ShareCardLayout {
  const measure = (s: string) => ctx.measureText(s).width;
  const inner = W - PAD * 2 - 88;
  // Bloque de la línea: arriba el código grande con el nombre de la línea al
  // lado, en los renglones con que va pintado («22 | San / Pedro»), como la
  // insignia del visor; debajo, el nombre del recorrido.
  const badge = paintLiveryBadge(ctx, card.line, inner, { code: 120, name: 52, lh: 58, gap: 28 });
  setFont(ctx, 48, 600);
  const nameLines = wrapPlaces(measure, card.name, inner, 2);
  // 44 px sobre las cifras, 36 hasta el nombre y lo justo bajo su último
  // renglón: el bloque mide lo mismo que antes y las tres cifras siguen cabiendo.
  const nameTop = top + 44 + badge.height + 36;
  const blockH = nameTop - top + nameLines.length * 58 + 30;
  ctx.fillStyle = card.line.color;
  roundRect(ctx, PAD, top, W - PAD * 2, blockH, 24);
  ctx.fill();
  ctx.fillStyle = readableTextOn(card.line.color);
  badge.paint(PAD + 44, top + 44);
  setFont(ctx, 48, 600);
  fillLines(ctx, nameLines, PAD + 44, nameTop, 58);

  let y = top + blockH + 36;
  for (const d of card.directions.slice(0, 2)) {
    const bw = paintBadge(ctx, { code: d.code, color: card.line.color }, PAD, y, 64, 38);
    ctx.textBaseline = 'middle';
    paintToDestination(ctx, d.headsign, PAD + bw + 24, y + 32, 44, W - PAD * 2 - bw - 24);
    ctx.textBaseline = 'top';
    y += 64 + 16;
  }

  // Mapa a la izquierda y cifras a la derecha. En la historia, si el trazado
  // no es alto y angosto, cifras en una fila y el mapa a todo el ancho. Sin
  // trazado, las cifras usan todo el ancho.
  const areaTop = y + 24;
  const areaBottom = bottom - 40;
  const path = card.path && card.path.length > 1 ? card.path : null;
  if (!path || areaBottom - areaTop < 240) {
    paintFacts(ctx, card.facts, PAD, areaTop, W - PAD * 2, areaBottom - areaTop);
    return {};
  }
  const cos0 = Math.cos((path.reduce((sum, p) => sum + p[0], 0) / path.length) * (Math.PI / 180));
  const span = (i: 0 | 1, f: number) => (Math.max(...path.map((p) => p[i])) - Math.min(...path.map((p) => p[i]))) * f;
  const tall = span(0, 1) > span(1, cos0) * 1.2;
  if (areaBottom - areaTop >= 560 && !tall) {
    const rowH = paintFactsRow(ctx, card.facts, PAD, areaTop, W - PAD * 2);
    const mapTop = areaTop + (rowH ? rowH + 36 : 0);
    return { map: paintMap(ctx, card, path, { x: PAD, y: mapTop, w: W - PAD * 2, h: areaBottom - mapTop }) };
  }
  const mapW = 600;
  const factsX = PAD + mapW + 40;
  paintFacts(ctx, card.facts, factsX, areaTop + 20, W - PAD - factsX, areaBottom - areaTop - 20);
  return { map: paintMap(ctx, card, path, { x: PAD, y: areaTop, w: mapW, h: areaBottom - areaTop }) };
}

/** Ancho de una insignia de las filas (paintBadgeRows), con su letra ya puesta. */
function rowBadgeWidth(ctx: Ctx, code: string): number {
  return Math.max(ctx.measureText(code).width + 44, 128);
}

/** Ancho de las insignias en una sola fila, con su separación. */
function badgeRowWidth(ctx: Ctx, lines: readonly ShareLine[]): number {
  setFont(ctx, 52, 700, CONDENSED);
  return lines.reduce((sum, l, i) => sum + rowBadgeWidth(ctx, l.code) + (i > 0 ? 16 : 0), 0);
}

const BADGE_ROW_H = 80 + 16;

/** Cuánto ocupan las insignias de paintBadgeRows, con su aire debajo: 0 sin líneas. */
function badgeRowsHeight(ctx: Ctx, lines: readonly ShareLine[], maxRows: number, right = W - PAD): number {
  if (lines.length === 0) return 0;
  const rows = Math.max(...placeBadges(ctx, lines, maxRows, right).map((p) => p.row)) + 1;
  return rows * BADGE_ROW_H + 24;
}

/**
 * Insignias de 80 px en filas desde `y`, `maxRows` como mucho, hasta `right`;
 * las que no caben van en «+N» al final. Devuelve dónde terminan, con su aire
 * debajo.
 */
function paintBadgeRows(ctx: Ctx, lines: readonly ShareLine[], y: number, maxRows: number, right = W - PAD): number {
  if (lines.length === 0) return y;
  const placed = placeBadges(ctx, lines, maxRows, right);
  for (const p of placed) paintBadge(ctx, p.line, p.x, y + p.row * BADGE_ROW_H, 80, 52);
  return y + badgeRowsHeight(ctx, lines, maxRows, right);
}

/** Dónde va cada insignia de paintBadgeRows (x y fila), con «+N» al final si no caben todas. */
function placeBadges(ctx: Ctx, lines: readonly ShareLine[], maxRows: number, right: number): Array<{ line: ShareLine; x: number; row: number }> {
  setFont(ctx, 52, 700, CONDENSED);
  const badgeW = (code: string) => rowBadgeWidth(ctx, code);
  const placed: Array<{ line: ShareLine; x: number; row: number }> = [];
  let x = PAD;
  let row = 0;
  for (const line of lines) {
    const w = badgeW(line.code);
    if (x > PAD && x + w > right) {
      row += 1;
      x = PAD;
    }
    if (row >= maxRows) break;
    placed.push({ line, x, row });
    x += w + 16;
  }
  let rest = lines.length - placed.length;
  if (rest > 0) {
    const endOf = (p: (typeof placed)[number]) => p.x + badgeW(p.line.code) + 16;
    let last = placed.at(-1);
    while (last && last.row === maxRows - 1 && endOf(last) + badgeW(`+${rest + 1}`) > right) {
      placed.pop();
      rest += 1;
      last = placed.at(-1);
    }
    const moreX = last && last.row === maxRows - 1 ? endOf(last) : PAD;
    placed.push({ line: { code: `+${rest}`, color: PANEL }, x: moreX, row: maxRows - 1 });
  }
  return placed;
}

function paintNoticeBody(ctx: Ctx, card: NoticeShareCard, top: number, bottom: number): void {
  const measure = (s: string) => ctx.measureText(s).width;
  setFont(ctx, 36, 600);
  ctx.fillStyle = MUTED;
  ctx.fillText(ellipsize(measure, `Aviso · ${card.date}`, W - PAD * 2), PAD, top);
  // Líneas afectadas: dos filas de insignias como mucho; las que no caben van en «+N».
  let y = paintBadgeRows(ctx, card.lines, top + 36 + 36, MAX_BADGE_ROWS);

  setFont(ctx, 76, 700);
  ctx.fillStyle = INK;
  y += fillLines(ctx, wrapLines(measure, card.title, W - PAD * 2, 4), PAD, y, 88) + 32;

  let whenTop = bottom - 40;
  if (card.when?.trim()) {
    setFont(ctx, 40, 600);
    const whenLines = wrapLines(measure, card.when.trim(), W - PAD * 2 - 72, 2);
    whenTop -= whenLines.length * 52;
    paintPictogram(ctx, 'horario', PAD, whenTop + 2, 48, INK);
    ctx.fillStyle = INK;
    fillLines(ctx, whenLines, PAD + 72, whenTop + 4, 52);
    whenTop -= 40;
  }

  // Cuerpo: párrafos con aire entre ellos; si uno no cabe, el anterior termina en «…».
  setFont(ctx, 42, 400);
  ctx.fillStyle = INK;
  const blocks: string[][] = [];
  let avail = whenTop - y;
  for (const paragraph of card.body.split('\n').map((p) => p.trim()).filter(Boolean)) {
    const max = Math.floor(avail / 58);
    if (max < 1) {
      const last = blocks.at(-1);
      if (last && !last[last.length - 1].endsWith('…')) last[last.length - 1] = ellipsize(measure, `${last[last.length - 1]}…`, W - PAD * 2);
      break;
    }
    const lines = wrapLines(measure, paragraph, W - PAD * 2, max);
    blocks.push(lines);
    avail -= lines.length * 58 + 18;
  }
  for (const lines of blocks) y += fillLines(ctx, lines, PAD, y, 58) + 18;
}

// ── Avisos con mapa de calles: desvío y taco ───────────────────────────────
// Para avisar en redes lo que ve el GPS (src/lib/social-posts.ts): arriba
// «Desvío · fecha» o «Taco · fecha» con las insignias de las líneas y el
// título; después, en el desvío, desde cuándo y, en el taco, la velocidad de
// ahora contra la común a esta hora. Abajo, el mapa de calles con lo que
// dibuja el mapa del visor, que se lleva todo el alto que queda. La historia,
// más alta, suma frases. La leyenda va dentro del mapa, abajo a la izquierda,
// y el encuadre le deja su lugar. Nada se corta con «…»: el título va entero,
// las frases van enteras o no van y, si falta lugar, primero se quitan frases
// y filas de insignias; solo después el mapa queda bajo su alto mínimo.

type MapNoticeCard = DetourShareCard | TacoShareCard;

/**
 * El alto mínimo del mapa: antes se quitan las frases del cuerpo y las filas
 * de insignias de más. En la historia, que se mira de pasada, el mapa pide
 * más: es lo que cuenta el desvío de un vistazo. El del taco pide menos: es un
 * solo trecho, y lo que cuenta lo dicen sus cifras.
 */
const MIN_STREET_MAP_H: Record<MapNoticeCard['kind'], Record<ShareFormat, number>> = {
  desvio: { feed: 440, historia: 540 },
  taco: { feed: 400, historia: 480 },
};
const STREET_MAP_RADIUS = 24;
const TITLE_SIZE = 64;
const TITLE_LH = 74;
/** Lo más que ocupa el título; quien arma la pieza lo da corto, y uno más largo terminaría en «…». */
const TITLE_MAX_LINES = 4;
const BODY_SIZE = 42;
const BODY_LH = 56;
/** Renglones del cuerpo en cada formato: en la publicación, una frase corta; en la historia, más. */
const BODY_MAX_LINES: Record<ShareFormat, number> = { feed: 2, historia: 4 };
const WHEN_H = 52;

type LegendKind = 'route' | 'skipped' | 'street' | 'taco' | 'stop';
type LegendItem = { kind: LegendKind; label: string };

/** Las claves de la leyenda que van: lo que el mapa dibuja. */
function mapLegend(card: MapNoticeCard): LegendItem[] {
  const out: LegendItem[] = [];
  if (card.kind === 'taco') {
    out.push({ kind: 'taco', label: 'Taco fuera de lo común' });
    if (card.drawing.stops.length > 0) out.push({ kind: 'stop', label: 'Paraderos' });
    return out;
  }
  if (card.drawing.route.length > 0) out.push({ kind: 'route', label: 'Recorrido' });
  out.push({ kind: 'skipped', label: card.partial ? 'Menos micros' : 'Sin micros' });
  if (card.drawing.streets.length > 0) out.push({ kind: 'street', label: 'Por dónde van' });
  return out;
}

const LEGEND_SWATCH = 56;
const LEGEND_GAP = 36;
const LEGEND_PAD_X = 20;
const LEGEND_PAD_Y = 18;
const LEGEND_ROW_GAP = 16;

/** Filas de la leyenda en un ancho: cada clave entera en una fila. */
function legendRows(ctx: Ctx, items: readonly LegendItem[], maxWidth: number): Array<Array<{ item: LegendItem; w: number }>> {
  setFont(ctx, SHARE_MIN_TEXT, 500);
  const rows: Array<Array<{ item: LegendItem; w: number }>> = [];
  let row: Array<{ item: LegendItem; w: number }> = [];
  let x = 0;
  for (const item of items) {
    const w = LEGEND_SWATCH + 14 + ctx.measureText(item.label).width;
    if (row.length > 0 && x + LEGEND_GAP + w > maxWidth) {
      rows.push(row);
      row = [];
      x = 0;
    }
    x += (row.length > 0 ? LEGEND_GAP : 0) + w;
    row.push({ item, w });
  }
  if (row.length > 0) rows.push(row);
  return rows;
}

type At = (p: SharePoint) => readonly [number, number];

function strokePaths(ctx: Ctx, paths: DetourShareDrawing['route'], at: At, color: string, width: number, dash: number[] = []): void {
  ctx.beginPath();
  for (const path of paths) if (path.length > 1) tracePath(ctx, path, at, false);
  ctx.setLineDash(dash);
  ctx.lineCap = dash.length > 0 ? 'butt' : 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
  ctx.setLineDash([]);
}

function paintDots(ctx: Ctx, points: DetourShareDrawing['stops'], at: At, fill: string, radius: number): void {
  for (const p of points) {
    const [x, y] = at(p);
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.lineWidth = 6.5;
    ctx.strokeStyle = DETOUR.casing;
    ctx.stroke();
  }
}

/** Los paraderos del trecho: anillos blancos con el borde del color del taco, como los de una línea en el visor. */
function paintRings(ctx: Ctx, points: TacoShareDrawing['stops'], at: At, radius: number): void {
  for (const p of points) {
    const [x, y] = at(p);
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fillStyle = TACO.casing;
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = TACO.taco;
    ctx.stroke();
  }
}

/** Ancho del trecho del taco y de su borde, en px del lienzo: los del visor (TACO_STYLE) a la densidad del mapa. */
const TACO_LINE = { width: 20, casing: 34 };
/** Una flecha del sentido cada tanto del trecho, en px del lienzo, y su medio largo y medio ancho. */
const CHEVRON_STEP = 110;
const CHEVRON = { length: 6, half: 6.5 };
const RING_RADIUS = 13;

/**
 * Flechas blancas sobre el trecho en el sentido en que van las micros (el del
 * trazado): en cada tramo entre paraderos (`stops`, en px del lienzo, ya
 * sobre el trecho), una cada CHEVRON_STEP más o menos, sin tocar sus anillos.
 */
function paintChevrons(ctx: Ctx, path: ReadonlyArray<SharePoint>, at: At, stops: ReadonlyArray<readonly [number, number]> = []): void {
  const pts = path.map(at);
  const lengths = pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]));
  const total = lengths.reduce((sum, l) => sum + l, 0);
  // Dónde cae cada paradero a lo largo del trecho, en px.
  const alongOf = ([x, y]: readonly [number, number]) => {
    let best = { d: Infinity, s: 0 };
    let walked = 0;
    lengths.forEach((l, i) => {
      const [ax, ay] = pts[i];
      const [bx, by] = pts[i + 1];
      const t = l > 0 ? Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / (l * l))) : 0;
      const d = Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay));
      if (d < best.d) best = { d, s: walked + t * l };
      walked += l;
    });
    return best.s;
  };
  const marks = [0, ...stops.map(alongOf).sort((a, b) => a - b), total];
  const clear = RING_RADIUS + CHEVRON.length + 6;
  const spots: number[] = [];
  for (let i = 1; i < marks.length; i++) {
    // En las puntas del trecho no hay anillo si no hay paradero: basta medio largo de flecha.
    const from = marks[i - 1] + (i === 1 && stops.length === 0 ? CHEVRON.length : clear);
    const to = marks[i] - (i === marks.length - 1 && stops.length === 0 ? CHEVRON.length : clear);
    if (to < from) continue;
    const n = 1 + Math.floor((to - from) / CHEVRON_STEP);
    for (let k = 0; k < n; k++) spots.push(from + ((to - from) * (k + 0.5)) / n);
  }
  ctx.save();
  ctx.strokeStyle = TACO.casing;
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const s of spots) {
    let walked = 0;
    let i = 0;
    while (i < lengths.length - 1 && walked + lengths[i] < s) walked += lengths[i++];
    if (!(lengths[i] > 0)) continue;
    const [ax, ay] = pts[i];
    const [bx, by] = pts[i + 1];
    const ux = (bx - ax) / lengths[i];
    const uy = (by - ay) / lengths[i];
    const x = ax + ux * (s - walked);
    const y = ay + uy * (s - walked);
    const { length: l, half: h } = CHEVRON;
    ctx.beginPath();
    ctx.moveTo(x - ux * l - uy * h, y - uy * l + ux * h);
    ctx.lineTo(x + ux * l, y + uy * l);
    ctx.lineTo(x - ux * l + uy * h, y - uy * l - ux * h);
    ctx.stroke();
  }
  ctx.restore();
}

/** El desvío como en el mapa del visor: el recorrido de siempre, el tramo sin micros, por dónde van, los paraderos y las puntas. */
function paintDetourDrawing(ctx: Ctx, d: DetourShareDrawing, at: At): void {
  strokePaths(ctx, d.route, at, DETOUR.casing, 20);
  strokePaths(ctx, d.route, at, DETOUR.route, 10);
  strokePaths(ctx, d.skipped, at, DETOUR.casing, 32);
  strokePaths(ctx, d.skipped, at, DETOUR.skipped, 13, [16, 23]);
  strokePaths(ctx, d.streets, at, DETOUR.casing, 30);
  strokePaths(ctx, d.streets, at, DETOUR.street, 16);
  paintDots(ctx, d.stops, at, DETOUR.skipped, 14);
  paintDots(ctx, d.ends, at, DETOUR.street, 16);
}

/** El taco como en el mapa del visor, con las flechas del sentido y sus paraderos. */
function paintTacoDrawing(ctx: Ctx, d: TacoShareDrawing, at: At): void {
  strokePaths(ctx, [d.trecho], at, TACO.casing, TACO_LINE.casing);
  strokePaths(ctx, [d.trecho], at, TACO.taco, TACO_LINE.width);
  paintChevrons(ctx, d.trecho, at, d.stops.map(at));
  paintRings(ctx, d.stops, at, RING_RADIUS);
}

/** La muestra de una clave de la leyenda, centrada en `cy`. */
function paintLegendSwatch(ctx: Ctx, kind: LegendKind, x: number, cy: number): void {
  const line: SharePoint[] = [
    [0, 0],
    [0, LEGEND_SWATCH],
  ];
  const at = (p: SharePoint) => [x + p[1], cy] as const;
  if (kind === 'route') strokePaths(ctx, [line], at, DETOUR.route, 10);
  if (kind === 'street') strokePaths(ctx, [line], at, DETOUR.street, 16);
  if (kind === 'skipped') {
    strokePaths(ctx, [line], at, DETOUR.skipped, 13, [16, 12]);
    paintDots(ctx, [[0, LEGEND_SWATCH / 2]], at, DETOUR.skipped, 14);
  }
  if (kind === 'taco') {
    strokePaths(ctx, [line], at, TACO.taco, TACO_LINE.width);
    paintChevrons(ctx, line, at);
  }
  if (kind === 'stop') paintRings(ctx, [[0, LEGEND_SWATCH / 2]], at, RING_RADIUS);
}

/**
 * El mapa de calles del aviso en `box`: la tierra, el fondo del mapa base, lo
 * que dibuja el aviso, los rótulos del mapa base y la leyenda. Sin mapa base,
 * encuadra lo dibujado con el margen de la leyenda; con él, usa su cámara.
 */
function paintStreetMap(ctx: Ctx, card: MapNoticeCard, box: Box): { view: ShareMapView; legend: ShareMapRect } {
  // La leyenda en una fila o con una clave por fila: la que deja mirar más de cerca y, si da lo mismo,
  // la que deja lo dibujado más al medio (o en una fila). Lo dibujado queda fuera de ella: el encuadre
  // se corre o se aleja lo justo.
  const items = mapLegend(card);
  const points = framedPoints(card);
  const options = [legendRows(ctx, items, box.w - 48 - LEGEND_PAD_X * 2), legendRows(ctx, items, 0)].map((rows) => {
    const w = Math.max(...rows.map((row) => row.reduce((sum, r, i) => sum + r.w + (i > 0 ? LEGEND_GAP : 0), 0))) + LEGEND_PAD_X * 2;
    const h = LEGEND_PAD_Y * 2 + rows.length * SHARE_MIN_TEXT + (rows.length - 1) * LEGEND_ROW_GAP;
    const rect = { x: 24, y: box.h - 24 - h, w, h };
    const fit = fitShareMap(points, box.w, box.h, { ...STREET_MAP_FIT, padding: card.kind === 'taco' ? 56 : 72, avoid: rect, avoidMargin: 40 });
    const xs = points.map((p) => shareMapProjector(fit)(p)[0]);
    const offset = Math.abs((Math.min(...xs) + Math.max(...xs)) / 2 - box.w / 2);
    return { rows, rect, fit, offset };
  });
  const best = options.reduce((a, b) => (b.fit.zoom > a.fit.zoom + 0.05 || (b.fit.zoom > a.fit.zoom - 0.05 && b.offset < a.offset - 24) ? b : a));
  const rows = best.rows;
  const legendBox = { x: box.x + best.rect.x, y: box.y + best.rect.y, w: best.rect.w, h: best.rect.h };
  const view = card.basemap?.view ?? best.fit;
  const project = shareMapProjector(view);
  const sx = box.w / (view.width * view.pixelRatio);
  const sy = box.h / (view.height * view.pixelRatio);
  const at = (p: SharePoint) => {
    const [x, y] = project(p);
    return [box.x + x * sx, box.y + y * sy] as const;
  };

  ctx.save();
  roundRect(ctx, box.x, box.y, box.w, box.h, STREET_MAP_RADIUS);
  ctx.fillStyle = MAP.land;
  ctx.fill();
  ctx.clip();
  if (card.basemap) ctx.drawImage(card.basemap.base, box.x, box.y, box.w, box.h);
  if (card.kind === 'taco') paintTacoDrawing(ctx, card.drawing, at);
  else paintDetourDrawing(ctx, card.drawing, at);
  if (card.basemap) ctx.drawImage(card.basemap.labels, box.x, box.y, box.w, box.h);

  // La leyenda: papel con un borde fino, una clave por muestra.
  roundRect(ctx, legendBox.x, legendBox.y, legendBox.w, legendBox.h, 16);
  ctx.fillStyle = PAPER;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = RULE;
  ctx.stroke();
  setFont(ctx, SHARE_MIN_TEXT, 500);
  ctx.textBaseline = 'middle';
  rows.forEach((row, r) => {
    const cy = legendBox.y + LEGEND_PAD_Y + r * (SHARE_MIN_TEXT + LEGEND_ROW_GAP) + SHARE_MIN_TEXT / 2;
    let x = legendBox.x + LEGEND_PAD_X;
    for (const { item, w } of row) {
      paintLegendSwatch(ctx, item.kind, x, cy);
      setFont(ctx, SHARE_MIN_TEXT, 500);
      ctx.fillStyle = INK;
      ctx.fillText(item.label, x + LEGEND_SWATCH + 14, cy);
      x += w + LEGEND_GAP;
    }
  });
  ctx.textBaseline = 'top';
  ctx.restore();
  return { view, legend: { x: legendBox.x - box.x, y: legendBox.y - box.y, w: legendBox.w, h: legendBox.h } };
}

/**
 * Lo que el encuadre tiene que mostrar: el desvío sin el recorrido de siempre
 * (si no hay otra cosa, ese) o el trecho del taco, con puntos cada tanto en
 * cada tramo para que ninguno pase bajo la leyenda.
 */
function framedPoints(card: MapNoticeCard): SharePoint[] {
  if (card.kind === 'taco') return [...densify(card.drawing.trecho), ...card.drawing.stops];
  const d = card.drawing;
  const points = [...d.skipped.flatMap(densify), ...d.streets.flatMap(densify), ...d.stops, ...d.ends];
  return points.length > 0 ? points : d.route.flatMap(densify);
}

/** Un punto cada FRAME_STEP_DEG grados (unos 20 m) en cada tramo, con sus puntas. */
const FRAME_STEP_DEG = 0.0002;
function densify(path: ReadonlyArray<SharePoint>): SharePoint[] {
  const out: SharePoint[] = [];
  path.forEach((p, i) => {
    if (i > 0) {
      const q = path[i - 1];
      const steps = Math.ceil(Math.hypot(p[0] - q[0], p[1] - q[1]) / FRAME_STEP_DEG);
      for (let k = 1; k < steps; k++) out.push([q[0] + ((p[0] - q[0]) * k) / steps, q[1] + ((p[1] - q[1]) * k) / steps]);
    }
    out.push(p);
  });
  return out;
}

/** Alto de la fila de cifras del taco: la velocidad de ahora y la común, cada una con su rótulo debajo. */
const SPEED_ROW_H = 140;
const SPEED_SIZE = 112;
const SPEED_UNIT_SIZE = 44;
/** Dónde va la línea de base de las cifras y dónde empiezan sus rótulos, desde arriba de la fila. */
const SPEED_BASELINE = 84;
const SPEED_CAPTION_Y = 100;

/** «7»: los km/h enteros, al menos 1, como los dice el visor (kmhLabel). */
const kmhValue = (kmh: number) => String(Math.max(1, Math.round(kmh)));

/**
 * Las cifras del taco en dos columnas: la velocidad de ahora en el color del
 * taco, con desde cuándo debajo, y la común a esta hora en tinta, separadas
 * por una raya.
 */
function paintSpeedRow(ctx: Ctx, card: TacoShareCard, y: number): void {
  const half = (W - PAD * 2) / 2;
  const columns = [
    { x: PAD, value: kmhValue(card.kmh), color: TACO.taco, caption: card.since },
    { x: PAD + half + 36, value: kmhValue(card.typicalKmh), color: INK, caption: 'lo común a esta hora' },
  ];
  const measure = (s: string) => ctx.measureText(s).width;
  for (const column of columns) {
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = column.color;
    setFont(ctx, SPEED_SIZE, 700);
    ctx.fillText(column.value, column.x, y + SPEED_BASELINE);
    const valueW = measure(column.value);
    setFont(ctx, SPEED_UNIT_SIZE, 600);
    ctx.fillText('km/h', column.x + valueW + 12, y + SPEED_BASELINE);
    ctx.textBaseline = 'top';
    setFont(ctx, SHARE_MIN_TEXT, 500);
    ctx.fillStyle = MUTED;
    ctx.fillText(column.caption, column.x, y + SPEED_CAPTION_Y);
  }
  ctx.fillStyle = RULE;
  ctx.fillRect(PAD + half - 1, y + 6, 2, SPEED_ROW_H - 12);
}

function paintMapNoticeBody(ctx: Ctx, card: MapNoticeCard, top: number, bottom: number, format: ShareFormat): ShareCardLayout {
  const measure = (s: string) => ctx.measureText(s).width;
  const width = W - PAD * 2;
  // «Desvío · fecha» a la derecha de las insignias, en su misma fila: deja más alto al mapa. En la
  // publicación va siempre así (las que no caben, en «+N»); en la historia, si no caben todas, arriba
  // y con dos filas de insignias, mientras así el mapa no quede bajo su mínimo.
  const kicker = `${card.kind === 'taco' ? 'Taco' : 'Desvío'} · ${card.date}`;
  setFont(ctx, 36, 600);
  const kickerW = measure(kicker);
  const inlineRight = W - PAD - kickerW - 48;
  const badgeRows = format === 'historia' ? MAX_BADGE_ROWS : 1;
  type Mode = 'inline' | 'above';
  const modes: Mode[] =
    card.lines.length === 0 ? ['above'] : format === 'feed' || badgeRowWidth(ctx, card.lines) + 48 + kickerW <= width ? ['inline'] : ['above', 'inline'];
  const badgesEnd = (mode: Mode) =>
    mode === 'inline' ? top + badgeRowsHeight(ctx, card.lines, 1, inlineRight) : top + 72 + badgeRowsHeight(ctx, card.lines, badgeRows);

  // El título va entero; quien arma la pieza lo da corto.
  setFont(ctx, TITLE_SIZE, 700);
  const titleLines = wrapLines(measure, card.title, width, TITLE_MAX_LINES);
  const rowH = card.kind === 'taco' ? SPEED_ROW_H : WHEN_H;

  // El cuerpo: las primeras frases que caben enteras en sus renglones, de una en una.
  setFont(ctx, BODY_SIZE, 400);
  const sentences = (card.body ?? []).map((t) => t.trim()).filter(Boolean);
  const bodies: string[][] = [[]];
  for (let k = 1; k <= sentences.length; k++) {
    const lines = wrapWhole(measure, sentences.slice(0, k).join(' '), width, BODY_MAX_LINES[format]);
    if (!lines) break;
    bodies.push(lines);
  }
  // Lo que va arriba del mapa: todas las insignias y las frases que quepan sin bajar el mapa de su
  // mínimo; si ni sin frases, una sola fila de insignias. Si tampoco, el mapa queda más bajo.
  const mapBottom = bottom - 40;
  const mapH = (mode: Mode, bodyN: number) =>
    mapBottom - (badgesEnd(mode) + titleLines.length * TITLE_LH + 16 + rowH + (bodyN > 0 ? 24 + bodyN * BODY_LH : 0) + 36);
  const minMapH = MIN_STREET_MAP_H[card.kind][format];
  let pick: { mode: Mode; body: number } = { mode: modes[modes.length - 1], body: 0 };
  search: for (const mode of modes) {
    for (let b = bodies.length - 1; b >= 0; b--) {
      if (mapH(mode, bodies[b].length) >= minMapH) {
        pick = { mode, body: b };
        break search;
      }
    }
  }

  setFont(ctx, 36, 600);
  ctx.fillStyle = MUTED;
  let y: number;
  if (pick.mode === 'inline') {
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(kicker, W - PAD, top + 40);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    y = paintBadgeRows(ctx, card.lines, top, 1, inlineRight);
  } else {
    ctx.fillText(ellipsize(measure, kicker, width), PAD, top);
    y = paintBadgeRows(ctx, card.lines, top + 72, badgeRows);
  }

  setFont(ctx, TITLE_SIZE, 700);
  ctx.fillStyle = INK;
  y += fillLines(ctx, titleLines, PAD, y, TITLE_LH) + 16;

  if (card.kind === 'taco') paintSpeedRow(ctx, card, y);
  else {
    // Desde cuándo, con el reloj.
    setFont(ctx, 40, 600);
    paintPictogram(ctx, 'horario', PAD, y + 2, 48, INK);
    ctx.fillStyle = INK;
    ctx.fillText(ellipsize(measure, card.when, width - 72), PAD + 72, y + 6);
  }
  y += rowH;

  if (pick.body > 0) {
    setFont(ctx, BODY_SIZE, 400);
    ctx.fillStyle = INK;
    y += 24 + fillLines(ctx, bodies[pick.body], PAD, y + 24, BODY_LH);
  }

  const box = { x: PAD, y: y + 36, w: width, h: mapBottom - (y + 36) };
  const { view, legend } = paintStreetMap(ctx, card, box);
  return { streetMap: { ...box, view, radius: STREET_MAP_RADIUS, covered: [legend] } };
}

/** El texto en renglones de `maxWidth`, o null si no cabe entero en `maxLines`: nunca se corta con «…». */
export function wrapWhole(measure: (s: string) => number, text: string, maxWidth: number, maxLines: number): string[] | null {
  // Una palabra más ancha que el renglón tendría que cortarse.
  if (text.split(/[^\S ]+/).some((word) => measure(word) > maxWidth)) return null;
  // Con un renglón de más: si los usa, no cupo.
  const lines = wrapLines(measure, text, maxWidth, maxLines + 1);
  return lines.length <= maxLines ? lines : null;
}

// ── Pieza de un paradero ───────────────────────────────────────────────────
// Para compartir o imprimir: el nombre, las líneas que se detienen y un QR a
// la ficha del paradero en el visor, que es la que dice cuándo pasan. Nada que
// cambie con el día (horas, frecuencias) ni que salga del programa
// (accesibilidad, eléctricas). No imita el letrero de paradero: papel blanco,
// la marca del visor arriba, el código chico en mono y ninguna placa de color.

/** Lado del QR, en px del lienzo: el módulo se redondea a px enteros. */
const QR_TARGET = 252;

/** Módulos del QR, `true` el oscuro, sin el margen (que pone la pieza). Corrección media (15 %). */
export function shareQrModules(url: string): boolean[][] {
  return encodeQR(url, 'raw', { ecc: 'medium', border: 1 })
    .slice(1, -1)
    .map((row) => row.slice(1, -1));
}

/** QR en tinta sobre el papel, un rectángulo por tramo de módulos oscuros seguidos. */
function paintQr(ctx: Ctx, modules: boolean[][], x: number, y: number, unit: number): void {
  ctx.fillStyle = INK;
  modules.forEach((row, r) => {
    let c = 0;
    while (c < row.length) {
      if (!row[c]) {
        c++;
        continue;
      }
      const start = c;
      while (c < row.length && row[c]) c++;
      ctx.fillRect(x + start * unit, y + r * unit, (c - start) * unit, unit);
    }
  });
}

/**
 * «a Santa Juana» desde `x`, como en el visor (ToDestination): la «a» en 400 y
 * gris, el destino en 600 y tinta, cortado a `maxWidth` en total.
 */
function paintToDestination(ctx: Ctx, destination: string, x: number, y: number, size: number, maxWidth: number): void {
  const measure = (s: string) => ctx.measureText(s).width;
  setFont(ctx, size, 400);
  ctx.fillStyle = MUTED;
  ctx.fillText('a', x, y);
  const lead = measure('a ');
  setFont(ctx, size, 600);
  ctx.fillStyle = INK;
  ctx.fillText(ellipsize(measure, destination, maxWidth - lead), x + lead, y);
}

function badgeWidth(ctx: Ctx, code: string, height: number, size: number): number {
  setFont(ctx, size, 700, CONDENSED);
  return Math.max(ctx.measureText(code).width + Math.round(height * 0.28) * 2, height * 1.6);
}

/** Insignia y, a su derecha desde `textX`, «a destino» o «termina aquí». */
function paintStopRow(ctx: Ctx, line: StopShareLine, x: number, textX: number, right: number, y: number, h: number, badge: number, text: number): void {
  const measure = (s: string) => ctx.measureText(s).width;
  paintBadge(ctx, line, x, y, h, badge);
  const cy = y + h / 2;
  ctx.textBaseline = 'middle';
  if (line.ends) {
    setFont(ctx, text, 400);
    ctx.fillStyle = MUTED;
    ctx.fillText(ellipsize(measure, 'termina aquí', right - textX), textX, cy);
  } else if (line.destination) {
    paintToDestination(ctx, line.destination, textX, cy, text, right - textX);
  } else if (line.name) {
    setFont(ctx, text, 600);
    ctx.fillStyle = INK;
    ctx.fillText(ellipsize(measure, line.name, right - textX), textX, cy);
  }
  ctx.textBaseline = 'top';
}

/**
 * Las líneas en el alto que queda: con su destino en una columna si caben,
 * en dos si no, y si tampoco, solo las insignias en filas, con «+N» para las
 * que no entran.
 */
function paintStopLines(ctx: Ctx, lines: StopShareLine[], top: number, height: number): NonNullable<ShareCardLayout['stopLines']> {
  const left = PAD;
  const right = W - PAD;
  const fit = (row: number, gap: number) => Math.max(0, Math.floor((height + gap) / (row + gap)));

  const rows = fit(64, 16);
  if (lines.length <= rows) {
    const textX = left + Math.max(...lines.map((l) => badgeWidth(ctx, l.code, 64, 38))) + 24;
    lines.forEach((line, i) => paintStopRow(ctx, line, left, textX, right, top + i * 80, 64, 38, 42));
    return { mode: 'rows', shown: lines.length };
  }

  const perColumn = fit(56, 14);
  if (lines.length <= perColumn * 2) {
    const gap = 40;
    const colW = (right - left - gap) / 2;
    const textX = Math.max(...lines.map((l) => badgeWidth(ctx, l.code, 56, 34))) + 16;
    const inFirst = Math.ceil(lines.length / 2);
    lines.forEach((line, i) => {
      const col = i < inFirst ? 0 : 1;
      const x = left + col * (colW + gap);
      paintStopRow(ctx, line, x, x + textX, x + colW, top + (i - col * inFirst) * 70, 56, 34, 36);
    });
    return { mode: 'columns', shown: lines.length };
  }

  // Solo insignias: las que caben en las filas que hay; si sobran, «+N» al final.
  const h = 64;
  const gap = 14;
  const maxRows = fit(h, gap);
  const codes = [...new Map(lines.map((l) => [l.code, l])).values()];
  const placed: Array<{ line: ShareLine; x: number; row: number; w: number }> = [];
  let x = left;
  let row = 0;
  for (const line of codes) {
    const w = badgeWidth(ctx, line.code, h, 38);
    if (x > left && x + w > right) {
      row += 1;
      x = left;
    }
    if (row >= maxRows) break;
    placed.push({ line, x, row, w });
    x += w + gap;
  }
  let rest = codes.length - placed.length;
  if (rest > 0) {
    const moreW = (n: number) => badgeWidth(ctx, `+${n}`, h, 38);
    while (placed.length > 0 && placed[placed.length - 1].x + placed[placed.length - 1].w + gap + moreW(rest + 1) > right) {
      placed.pop();
      rest += 1;
    }
    const last = placed.at(-1);
    const sameRow = last && last.row === maxRows - 1;
    placed.push({ line: { code: `+${rest}`, color: PANEL }, x: sameRow ? last.x + last.w + gap : left, row: maxRows - 1, w: moreW(rest) });
  }
  for (const p of placed) paintBadge(ctx, p.line, p.x, top + p.row * (h + gap), h, 38);
  return { mode: 'badges', shown: codes.length - rest };
}

function paintStopBody(ctx: Ctx, card: StopShareCard, top: number, bottom: number): ShareCardLayout {
  const measure = (s: string) => ctx.measureText(s).width;
  // El QR arriba a la derecha, al ras del margen: el papel alrededor es su margen blanco.
  const modules = shareQrModules(`https://${card.link}`);
  const unit = Math.floor(QR_TARGET / modules.length);
  const qrSize = unit * modules.length;
  const qrX = W - PAD - qrSize;
  paintQr(ctx, modules, qrX, top, unit);
  const colW = qrX - 4 * unit - 24 - PAD;

  // A la izquierda: el pictograma, «Paradero» y su código; el nombre, y qué hacer con el QR.
  paintPictogram(ctx, card.station ? 'biotren' : 'paradero', PAD - 4, top - 2, 48, INK);
  const kind = card.station ? 'Estación Biotrén' : 'Paradero';
  setFont(ctx, 36, 600);
  ctx.fillStyle = MUTED;
  ctx.textBaseline = 'middle';
  ctx.fillText(kind, PAD + 60, top + 22);
  if (card.code) {
    const kindW = measure(kind);
    setFont(ctx, 36, 500, MONO);
    ctx.fillStyle = INK;
    ctx.fillText(ellipsize(measure, card.code, colW - 60 - kindW - 16), PAD + 60 + kindW + 16, top + 22);
  }
  ctx.textBaseline = 'top';
  let y = top + 44 + 32;
  setFont(ctx, 60, 700);
  ctx.fillStyle = INK;
  y += fillLines(ctx, wrapLines(measure, card.name, colW, 3), PAD, y, 70) + 20;
  setFont(ctx, SHARE_MIN_TEXT, 400);
  ctx.fillStyle = MUTED;
  const scan = card.station ? 'Escanea para ver los próximos trenes.' : 'Escanea para ver las próximas micros.';
  y += fillLines(ctx, wrapLines(measure, scan, colW, 2), PAD, y, 44);

  const layout: ShareCardLayout = { qr: { x: qrX, y: top, size: qrSize, modules: modules.length } };
  if (card.lines.length === 0) return layout;
  y = Math.max(y, top + qrSize) + 56;
  setFont(ctx, SHARE_MIN_TEXT, 600);
  ctx.fillStyle = MUTED;
  ctx.fillText(card.station ? 'Líneas que pasan' : 'Recorridos que pasan', PAD, y);
  y += SHARE_MIN_TEXT + 24;
  return { ...layout, stopLines: paintStopLines(ctx, card.lines, y, bottom - 40 - y) };
}

export function shareCardSize(format: ShareFormat): { width: number; height: number } {
  return { width: W, height: SHARE_FORMATS[format].height };
}

/** Lo que se cita del mapa base del visor (el mismo pie del mapa del visor). */
export const SHARE_BASEMAP_CREDIT = 'mapa OpenFreeMap © OpenMapTiles © OpenStreetMap';

/**
 * La fuente de la pieza, sin punto final; con mapa suma el del mapa: «mapa ©
 * OpenStreetMap» la geografía de la pieza de una línea y SHARE_BASEMAP_CREDIT
 * el mapa de calles del desvío o el taco, que siempre va sobre el mapa base
 * (también su texto alternativo, que se escribe antes de dibujarla).
 */
function cardSource(card: ShareCard): string {
  const source = card.source.trim().replace(/\.$/, '');
  if (card.kind === 'desvio' || card.kind === 'taco') return `${source}; ${SHARE_BASEMAP_CREDIT}`;
  const hasMap = card.kind === 'linea' && card.geography !== undefined && (card.path?.length ?? 0) > 1;
  return hasMap ? `${source}; mapa © OpenStreetMap` : source;
}

/**
 * Dibuja la pieza en un lienzo de shareCardSize(format). Sin fuente no hay
 * pieza. Devuelve lo que cubrió el mapa, para las pruebas.
 */
export function paintShareCard(ctx: Ctx, card: ShareCard, format: ShareFormat = 'feed'): ShareCardLayout {
  if (!card.source.trim()) throw new Error('Una pieza para compartir siempre lleva su fuente.');
  const { height, top, bottom } = SHARE_FORMATS[format];
  ctx.save();
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, W, height);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  const contentTop = paintShareHeader(ctx, top) + 56;
  const footerTop = paintShareFooter(ctx, height - bottom, card.link, cardSource(card));
  let layout: ShareCardLayout = {};
  if (card.kind === 'linea') layout = paintLineBody(ctx, card, contentTop, footerTop);
  if (card.kind === 'paradero') layout = paintStopBody(ctx, card, contentTop, footerTop);
  if (card.kind === 'aviso') paintNoticeBody(ctx, card, contentTop, footerTop);
  if (card.kind === 'desvio' || card.kind === 'taco') layout = paintMapNoticeBody(ctx, card, contentTop, footerTop, format);
  ctx.restore();
  return layout;
}

/**
 * Vista previa del enlace de un recorrido (og:image): la imagen que muestran
 * WhatsApp, Telegram, Facebook o X al pegar `conce.patagua.dev/?route=…`. Es
 * la pieza de la línea apaisada, 1,91:1: arriba la marca, a la izquierda el
 * bloque de la línea con su nombre, a la derecha el mapa y abajo la fuente.
 * Los sentidos y las cifras van en el texto de la vista previa, y el enlace
 * no va: la vista previa ya es el enlace. Se dibuja con las medidas del
 * lienzo de 1080 (el mismo texto mínimo) y sale a 1200 × 630, el tamaño que
 * piden esas redes. La rasteriza en el build scripts/build-link-previews.ts.
 */
export const LINK_PREVIEW_SIZE = { width: 1200, height: 630 } as const;
/** Alto del lienzo de 1080 que sale a LINK_PREVIEW_SIZE (567). */
export const LINK_PREVIEW_HEIGHT = Math.round((W * LINK_PREVIEW_SIZE.height) / LINK_PREVIEW_SIZE.width);
export const LINK_PREVIEW_MARGIN = 44;
/** Ancho de la columna de la marca y el bloque de la línea; el mapa usa el resto, casi cuadrado. */
const PREVIEW_COL = 548;

export function paintLinkPreview(ctx: Ctx, card: LineShareCard): ShareCardLayout {
  if (!card.source.trim()) throw new Error('Una pieza para compartir siempre lleva su fuente.');
  const H = LINK_PREVIEW_HEIGHT;
  const M = LINK_PREVIEW_MARGIN;
  const measure = (s: string) => ctx.measureText(s).width;
  ctx.save();
  ctx.scale(LINK_PREVIEW_SIZE.width / W, LINK_PREVIEW_SIZE.height / H);
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';

  // La fuente, a todo el ancho y pegada al margen de abajo (el último renglón deja lugar a la «p» y la «g»).
  setFont(ctx, SHARE_MIN_TEXT, 400);
  const sourceLines = wrapLines(measure, `Fuente: ${cardSource(card)}.`, W - M * 2, 2);
  const sourceLh = 44;
  const sourceTop = H - M - 40 - (sourceLines.length - 1) * sourceLh;
  ctx.fillStyle = MUTED;
  fillLines(ctx, sourceLines, M, sourceTop, sourceLh);
  const ruleY = sourceTop - 24;
  ctx.fillStyle = RULE;
  ctx.fillRect(M, ruleY - 2, W - M * 2, 2);
  const bottom = ruleY - 26;

  // Columna izquierda: la marca y, debajo, el bloque de la línea con la insignia arriba y el nombre abajo.
  const logoH = 48;
  paintLogotipo(ctx, M, M, logoH);
  setFont(ctx, SHARE_MIN_TEXT, 500);
  ctx.fillStyle = MUTED;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillText(SHARE_TAGLINE, M + PREVIEW_COL, M + logoH / 2);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';

  const top = M + logoH + 28;
  const pad = 32;
  // Arriba el código con el nombre de la línea al lado, como la insignia del
  // visor; abajo el nombre del recorrido, en los renglones que quepan.
  const routeSize = 40;
  const nameLh = 46;
  ctx.fillStyle = card.line.color;
  roundRect(ctx, M, top, PREVIEW_COL, bottom - top, 24);
  ctx.fill();
  ctx.fillStyle = readableTextOn(card.line.color);
  const badge = paintLiveryBadge(ctx, card.line, PREVIEW_COL - pad * 2, { code: 96, name: 40, lh: 44, gap: 20 });
  badge.paint(M + pad, top + pad);
  const below = top + pad + badge.height + 24;
  setFont(ctx, routeSize, 600);
  const nameRoom = bottom - pad - below;
  const nameLines = wrapPlaces(measure, card.name, PREVIEW_COL - pad * 2, Math.max(1, Math.floor((nameRoom + nameLh - routeSize) / nameLh)));
  fillLines(ctx, nameLines, M + pad, bottom - pad - routeSize - (nameLines.length - 1) * nameLh, nameLh);

  // A la derecha, el mapa desde el margen de arriba hasta la raya.
  const x = M + PREVIEW_COL + 28;
  const box = { x, y: M, w: W - M - x, h: bottom - M };
  const path = card.path && card.path.length > 1 ? card.path : null;
  let layout: ShareCardLayout = {};
  if (path) layout = { map: paintMap(ctx, card, path, box) };
  else paintFacts(ctx, card.facts, box.x, box.y, box.w, box.h);
  ctx.restore();
  return layout;
}

/** Texto alternativo para pegar al publicar la imagen. */
export function shareCardAlt(card: ShareCard): string {
  const parts: string[] = [];
  if (card.kind === 'linea') {
    const livery = card.line.livery?.join(' ');
    parts.push(`Línea ${card.line.code}${livery ? ` (${livery})` : ''}, ${card.name}.`);
    if (card.directions.length) parts.push(`${card.directions.map((d) => `${d.code} a ${d.headsign}`).join('; ')}.`);
    for (const f of card.facts.slice(0, 3)) parts.push(`${f.label}: ${f.value}.`);
  } else if (card.kind === 'paradero') {
    parts.push(`${card.station ? 'Estación Biotrén' : 'Paradero'}${card.code ? ` ${card.code}` : ''}, ${card.name}.`);
    // Con muchas líneas, solo los códigos: el destino de cada una está en la ficha.
    const lines =
      card.lines.length <= 12
        ? card.lines
            .map((l) => (l.ends ? `${l.code} termina aquí` : l.destination ? `${l.code} a ${l.destination}` : l.name ? `${l.code}, ${l.name}` : l.code))
            .join('; ')
        : card.lines.map((l) => l.code).join(', ');
    if (lines) parts.push(`${card.station ? 'Líneas' : 'Recorridos'} que pasan: ${lines}.`);
    parts.push(`Código QR a ${card.link}.`);
  } else if (card.kind === 'desvio') {
    const codes = card.lines.map((l) => l.code);
    const listed = codes.length > 1 ? `${codes.slice(0, -1).join(', ')} y ${codes[codes.length - 1]}` : codes.join('');
    parts.push(`Desvío que ve el GPS, ${card.date}.`);
    if (codes.length > 0) parts.push(`${codes.length > 1 ? 'Líneas' : 'Línea'} ${listed}.`);
    parts.push(`${card.title}.`, `${card.when}.`);
    for (const sentence of card.body ?? []) if (sentence.trim()) parts.push(sentence.trim());
    // Lo que dibuja el mapa, con las palabras de su leyenda.
    const drawn = [
      card.drawing.route.length > 0 ? 'el recorrido de siempre en gris oscuro' : '',
      `el tramo ${card.partial ? 'con menos micros' : 'sin micros'} en gris discontinuo con sus paraderos`,
      card.drawing.streets.length > 0 ? 'por dónde van en ámbar' : '',
    ].filter(Boolean);
    parts.push(`Mapa de calles con ${drawn.length > 1 ? `${drawn.slice(0, -1).join(', ')} y ${drawn[drawn.length - 1]}` : drawn[0]}.`);
  } else if (card.kind === 'taco') {
    const codes = card.lines.map((l) => l.code);
    const listed = codes.length > 1 ? `${codes.slice(0, -1).join(', ')} y ${codes[codes.length - 1]}` : codes.join('');
    parts.push(`Taco fuera de lo común, ${card.date}.`);
    if (codes.length > 0) parts.push(`${codes.length > 1 ? 'Líneas' : 'Línea'} ${listed}.`);
    parts.push(`${card.title}.`);
    parts.push(`Las micros van a ${kmhValue(card.kmh)} km/h ${card.since}; lo común a esta hora, ${kmhValue(card.typicalKmh)} km/h.`);
    for (const sentence of card.body ?? []) if (sentence.trim()) parts.push(sentence.trim());
    parts.push(`Mapa de calles con el trecho en rojo oscuro, con flechas en el sentido en que van${card.drawing.stops.length > 0 ? ', y sus paraderos' : ''}.`);
  } else {
    const codes = card.lines.map((l) => l.code).join(', ');
    parts.push(`Aviso del ${card.date}${codes ? ` para ${card.lines.length > 1 ? 'las líneas' : 'la línea'} ${codes}` : ''}: ${card.title}.`);
    if (card.body.trim()) parts.push(card.body.trim().replace(/\s*\n\s*/g, ' '));
    if (card.when?.trim()) parts.push(`${card.when.trim()}.`);
  }
  parts.push(`Fuente: ${cardSource(card)}.`, `conce.patagua.dev, ${SHARE_TAGLINE.toLowerCase()}.`);
  return parts.join(' ').replace(/\.\./g, '.');
}

/** Espera a que estén las letras que usa la pieza (el lienzo no las pide solo). */
export async function loadShareFonts(): Promise<void> {
  if (typeof document === 'undefined' || !document.fonts) return;
  await Promise.all(
    ['400 42px Inter', '500 34px Inter', '600 44px Inter', '700 76px Inter', '500 52px "JetBrains Mono"', '500 52px "Roboto Condensed"', '700 52px "Roboto Condensed"'].map((f) =>
      document.fonts.load(f).catch(() => []),
    ),
  );
}

/** Lienzo con la pieza dibujada, a tamaño real. */
export async function renderShareCard(card: ShareCard, format: ShareFormat = 'feed'): Promise<HTMLCanvasElement> {
  await loadShareFonts();
  const { width, height } = shareCardSize(format);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Sin lienzo 2D');
  paintShareCard(ctx, card, format);
  return canvas;
}

export function shareCardFileName(card: ShareCard, format: ShareFormat): string {
  const slug = (
    card.kind === 'linea'
      ? `linea-${card.line.code}`
      : card.kind === 'paradero'
        ? `${card.station ? 'estacion' : 'paradero'}-${card.code ?? card.name}`
        : card.kind === 'desvio' || card.kind === 'taco'
          ? `${card.kind}-${card.title}`
          : `aviso-${card.title}`
  )
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);
  return `conce-${slug}-${format}.png`;
}
