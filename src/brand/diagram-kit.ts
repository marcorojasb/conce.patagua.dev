// Piezas comunes de los afiches esquemáticos (src/brand/network-diagram.ts y
// src/brand/rural-diagram.ts): tamaño A2, letra, cabecera con la marca, pie,
// flecha del norte, insignias y la escena con la geometría de lo dibujado, que
// las pruebas usan para revisar que ningún rótulo pise otro ni una línea.

import { BOTTOM, DIAGRAM_SIZE, DIAGRAM_UNIT, TOP, type LabelSide } from '../data/network-diagram-layout.ts';
import { displayRouteColor } from '../lib/route-colors.ts';
import { readableTextOn } from '../lib/utils.ts';
import { BRAND_COLORS } from './isotipo.ts';
import { logotipoLayout, shapesSvg, type BrandTone } from './logo.ts';
import { SHARE_MAP_COLORS } from './share-card.ts';

export const U = DIAGRAM_UNIT;
export const { width: W, height: H } = DIAGRAM_SIZE;
export const SANS = 'Inter, ui-sans-serif, system-ui, sans-serif';
export const MONO = '"JetBrains Mono", ui-monospace, monospace';
/** Letra de los títulos: la de los títulos del visor (`font-display`) y del logotipo. El texto sigue en Inter. */
export const DISPLAY = '"Roboto Condensed", "Arial Narrow", Inter, ui-sans-serif, sans-serif';
/** Títulos del afiche y de cada bloque de la leyenda: Roboto Condensed 700, como los títulos del visor. */
export const TITLE_FONT = { weight: 700, family: DISPLAY } as const;
/** Radio de las esquinas de tarjetas y recuadros: el de las tarjetas del visor (`--radius`, 6 px). */
export const CARD_RADIUS = 6;

// --- Tema: papel u oscuro ------------------------------------------------------

/**
 * Tema del afiche: `light` en papel, para imprimir y para el tema claro del
 * sitio; `dark` sobre tinta, para el tema oscuro. Mismo dibujo, otros colores.
 */
export type DiagramTheme = 'light' | 'dark';

export interface DiagramPalette {
  /** Texto, bordes de discos y combinaciones. */
  ink: string;
  /** Fondo, halos de los rótulos y relleno de los discos. */
  paper: string;
  /** Texto secundario, referencias en cursiva y flecha del norte. */
  muted: string;
  /** Filete sobre el pie. */
  rule: string;
  water: string;
  waterLabel: string;
  /** Tubos de las micros urbanas: relleno y borde. */
  pipeFill: string;
  pipeEdge: string;
  /** Versión del logotipo en la cabecera: a color, la de fondo claro u oscuro. */
  logo: BrandTone;
  logoDark: boolean;
}

/**
 * Colores de cada tema, del sistema gráfico: tinta y papel de la marca, los
 * grises zinc de la interfaz (texto secundario y bordes de su tema) y el agua
 * del mapa base de cada tema (src/lib/basemap-style.ts; una prueba lo vigila).
 */
export const DIAGRAM_PALETTES: Record<DiagramTheme, DiagramPalette> = {
  light: {
    ink: BRAND_COLORS.tinta,
    paper: BRAND_COLORS.papel,
    muted: '#52525b',
    rule: '#e4e4e7',
    water: SHARE_MAP_COLORS.water,
    waterLabel: SHARE_MAP_COLORS.waterLabel,
    pipeFill: '#d4d4d8',
    pipeEdge: '#71717a',
    logo: 'color',
    logoDark: false,
  },
  dark: {
    ink: BRAND_COLORS.papel,
    paper: BRAND_COLORS.tinta,
    muted: '#a1a1aa',
    rule: '#27272a',
    water: '#35383d',
    waterLabel: '#9fb2bf',
    pipeFill: '#52525b',
    pipeEdge: '#a1a1aa',
    logo: 'color',
    logoDark: true,
  },
};

let theme: DiagramTheme = 'light';

// Los colores del tema que se está dibujando (withDiagramTheme los cambia).
export let INK = DIAGRAM_PALETTES.light.ink;
export let PAPER = DIAGRAM_PALETTES.light.paper;
export let MUTED = DIAGRAM_PALETTES.light.muted;
export let WATER_COLOR = DIAGRAM_PALETTES.light.water;
export let WATER_LABEL_COLOR = DIAGRAM_PALETTES.light.waterLabel;
export let PIPE_FILL = DIAGRAM_PALETTES.light.pipeFill;
export let PIPE_EDGE = DIAGRAM_PALETTES.light.pipeEdge;

function applyTheme(t: DiagramTheme): void {
  const p = DIAGRAM_PALETTES[t];
  theme = t;
  INK = p.ink;
  PAPER = p.paper;
  MUTED = p.muted;
  WATER_COLOR = p.water;
  WATER_LABEL_COLOR = p.waterLabel;
  PIPE_FILL = p.pipeFill;
  PIPE_EDGE = p.pipeEdge;
}

/** Dibuja con los colores de un tema (y vuelve al de antes). */
export function withDiagramTheme<T>(t: DiagramTheme, draw: () => T): T {
  const before = theme;
  applyTheme(t);
  try {
    return draw();
  } finally {
    applyTheme(before);
  }
}

export function diagramTheme(): DiagramTheme {
  return theme;
}

/**
 * Color de una línea en el tema que se dibuja: el de papel tal cual, o en
 * oscuro el que le da el visor (src/lib/route-colors.ts: Biotrén e
 * interurbanos curados, el resto con luminosidad fija). `dark` lo fija a mano.
 */
export function lineColor(light: string, dark?: string): string {
  return theme === 'dark' ? (dark ?? displayRouteColor(light, 'dark')) : light;
}

/** Texto más chico del afiche, en puntos: a 820 px de ancho en pantalla son 11 px. */
export const DIAGRAM_MIN_TEXT = 16;

export const fmt = (n: number) => String(Math.round(n * 100) / 100);
export const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export const pathOf = (points: ReadonlyArray<readonly [number, number]>) =>
  points.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${fmt(x)} ${fmt(y)}`).join('');

export interface Segment {
  from: [number, number];
  to: [number, number];
  offset: number;
}

/**
 * Línea paralela a una serie de segmentos, cada uno corrido `offset` puntos a
 * su izquierda: las esquinas se juntan en la intersección (en bisel si la
 * vuelta es tan cerrada que la esquina saldría en punta); si dos segmentos
 * seguidos van en la misma dirección con distinto corrimiento, la línea da un
 * salto que tapa el disco del lugar.
 */
export function offsetPolyline(segments: Segment[], options: { octilinear?: boolean } = {}): Array<[number, number]> {
  // Une dos puntas: derecho, o (en un plano de 8 direcciones) en diagonal y
  // después derecho, para que la unión también vaya a 0, 45 o 90 grados.
  const join = (from: [number, number], to: [number, number]): Array<[number, number]> => {
    const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
    if (!options.octilinear || Math.abs(dx) < 0.01 || Math.abs(dy) < 0.01 || Math.abs(Math.abs(dx) - Math.abs(dy)) < 0.01) return [from, to];
    const m = Math.min(Math.abs(dx), Math.abs(dy));
    return [from, [from[0] + Math.sign(dx) * m, from[1] + Math.sign(dy) * m], to];
  };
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
      if (Math.hypot(p.b[0] - q.a[0], p.b[1] - q.a[1]) > 0.01) out.push(...join(p.b, q.a));
      continue;
    }
    const t = ((q.a[0] - p.a[0]) * q.d[1] - (q.a[1] - p.a[1]) * q.d[0]) / cross;
    const corner: [number, number] = [p.a[0] + p.d[0] * t, p.a[1] + p.d[1] * t];
    // En una vuelta cerrada la esquina se iría lejos (una punta): se corta en bisel.
    const reach = Math.max(Math.abs(segments[i - 1].offset), Math.abs(segments[i].offset));
    if (Math.hypot(corner[0] - p.b[0], corner[1] - p.b[1]) > 2 * reach + 0.5) out.push(...join(p.b, q.a));
    else out.push(corner);
  }
  out.push(shifted[shifted.length - 1].b);
  return out;
}

// --- Escena: lo que se dibuja, para revisar choques ---------------------------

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

export interface DiagramScene {
  labels: DiagramBox[];
  strokes: DiagramStroke[];
  discs: Array<{ what: string; at: [number, number]; r: number }>;
  /** Borde de abajo de la leyenda: el pie no la puede tapar. */
  legendBottom: number;
}

let scene: DiagramScene | null = null;

/** La escena que se está anotando, si alguien la pidió (captureScene). */
export function activeScene(): DiagramScene | null {
  return scene;
}

/** Dibuja anotando lo dibujado con su geometría (para las pruebas). */
export function captureScene(draw: () => void): DiagramScene {
  scene = { labels: [], strokes: [], discs: [], legendBottom: 0 };
  try {
    draw();
    return scene;
  } finally {
    scene = null;
  }
}

// --- Texto -------------------------------------------------------------------

/** Ancho aproximado de un texto en Inter (sin medir: el SVG se arma sin DOM). */
export function textWidth(text: string, size: number, weight = 400): number {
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

/**
 * Parte un texto en renglones de hasta `maxWidth` puntos, entre palabras; una
 * «y» o una «a» suelta al final de un renglón pasa al siguiente si cabe ahí.
 */
export function wrapText(content: string, size: number, maxWidth: number, weight = 400): string {
  const lines: string[][] = [];
  for (const word of content.split(' ')) {
    const line = lines[lines.length - 1];
    if (line && textWidth([...line, word].join(' '), size, weight) <= maxWidth) line.push(word);
    else lines.push([word]);
  }
  for (let i = 0; i < lines.length - 1; i++) {
    const last = lines[i][lines[i].length - 1];
    const fits = textWidth([last, ...lines[i + 1]].join(' '), size, weight) <= maxWidth;
    if (lines[i].length > 1 && (last === 'y' || last === 'a') && fits) lines[i + 1].unshift(lines[i].pop()!);
  }
  return lines.map((l) => l.join(' ')).join('\n');
}

export interface TextOptions {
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

export function text(x: number, y: number, content: string, o: TextOptions): string {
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
export function sideLabel(p: [number, number], side: LabelSide, content: string, gap: number, o: TextOptions): string {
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

export function badge(x: number, y: number, code: string, color: string, size = DIAGRAM_MIN_TEXT): { svg: string; width: number } {
  const w = code.length * size * 0.6 + size * 0.9;
  const h = size * 1.45;
  return {
    width: w,
    svg:
      `<rect x="${fmt(x)}" y="${fmt(y - h / 2)}" width="${fmt(w)}" height="${fmt(h)}" rx="${fmt(h * 0.28)}" fill="${color}"/>` +
      text(x + w / 2, y + size * 0.36, code, { size, weight: 500, fill: readableTextOn(color), anchor: 'middle', family: MONO }),
  };
}

/** Cabecera del afiche: título, subtítulo y la marca con «Visor ciudadano». */
export function posterHeader(title: string, subtitle: string): string {
  const x0 = 3 * U;
  const p = DIAGRAM_PALETTES[theme];
  const l = logotipoLayout({ tone: p.logo, dark: p.logoDark, domain: true });
  const h = 30;
  const sc = h / l.height;
  const lx = W - x0 - l.width * sc;
  const ly = 30;
  const logo = `<g transform="translate(${fmt(lx)} ${fmt(ly)}) scale(${fmt(sc)})">${shapesSvg(l.shapes)}</g>`;
  return (
    `<rect width="${W}" height="${fmt(TOP * U)}" fill="${PAPER}"/>` +
    text(x0, 54, title, { size: 36, ...TITLE_FONT }) +
    text(x0, 128, subtitle, { size: 19, fill: MUTED }) +
    logo +
    text(W - x0, ly + h + 26, 'Visor ciudadano', { size: 18, fill: MUTED, anchor: 'end' })
  );
}

/** Pie del afiche: filete y el texto de fuentes. */
export function posterFooter(content: string): string {
  const y = (BOTTOM + 2) * U;
  return (
    `<rect y="${fmt(BOTTOM * U)}" width="${W}" height="${fmt(H - BOTTOM * U)}" fill="${PAPER}"/>` +
    `<path d="M${3 * U} ${fmt(BOTTOM * U + 4)}H${W - 3 * U}" stroke="${DIAGRAM_PALETTES[theme].rule}" stroke-width="1.5"/>` +
    text(3 * U, y, content, { size: DIAGRAM_MIN_TEXT, fill: MUTED })
  );
}

/** Flecha del norte en (x, y): el plano es esquemático, pero el norte va arriba. */
export function northArrow(x: number, y: number): string {
  const h = 1.6 * U;
  return (
    `<g aria-hidden="true"><path d="M${fmt(x)} ${fmt(y - h / 2)}L${fmt(x + 7)} ${fmt(y + h / 2)}L${fmt(x)} ${fmt(y + h / 2 - 6)}L${fmt(x - 7)} ${fmt(y + h / 2)}Z" fill="${MUTED}"/>` +
    text(x, y - h / 2 - 6, 'N', { size: DIAGRAM_MIN_TEXT, weight: 700, fill: MUTED, anchor: 'middle' }) +
    '</g>'
  );
}
