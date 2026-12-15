// Lo que va dentro del globo del mapa (map-tooltip.ts), por filas y sin
// Leaflet, así el manual (/wiki/sistema-grafico-interfaz) muestra el globo
// real. Se arma con nodos y textContent, nunca con HTML: los nombres vienen
// de datasets externos.

import { PICTOGRAM_GRID, PICTOGRAM_STROKE, PICTOGRAMS, type PictogramId } from '@/brand/pictograms';
import { ACCESS_BLUE, ACCESS_GLYPH, ACCESS_HEAD, ACCESS_STROKES, ACCESS_SYMBOL_VIEWBOX } from '@/lib/access-symbol';
import { routeColorVars } from '@/lib/route-colors';

/** Marca antes de la línea principal. */
export type MapTooltipMark =
  /** Insignia de la línea (RouteBadge): micros y trazados. `color` es el de la línea, sin tema. */
  | { kind: 'route'; code: string; color: string }
  /** Muestra de una línea de datos en su color de pantalla, cortada si lo está en el mapa (tramo de velocidad). */
  | { kind: 'swatch'; color: string; dashed?: boolean }
  | { kind: 'pictogram'; id: PictogramId };

/** Estado del dato de una micro: su pictograma (en vivo, viejo o según horario) va delante. */
export type MapTooltipTone = 'live' | 'stale' | 'estimate';

export interface MapTooltipContent {
  /** Línea principal, en negrita. Con `to`, un destino: se lee «a <destino>». */
  primary: string;
  to?: boolean;
  mark?: MapTooltipMark;
  /** Tras la principal, chica y apagada («7 micros en la última hora» junto a «25 km/h»). */
  aside?: string;
  /** Atributos de una micro con GPS: símbolos con su nombre al final de la línea principal, como en la ficha del paradero. */
  universalAccess?: boolean;
  electric?: boolean;
  /** Un paradero: las insignias de las líneas que se detienen, como la fila de paradero compacta (StopRow). */
  lines?: ReadonlyArray<{ code: string; color: string }>;
  /** Fila del medio, a tamaño normal: el estado del dato (con `tone`) o lo que precisa la principal; `note` va apagada. */
  middle?: { text: string; tone?: MapTooltipTone; note?: string };
  /** Última fila, chica y apagada. */
  secondary?: string;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

function svgNode(tag: string, attrs: Record<string, string | number>): SVGElement {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  return node;
}

function span(className: string, text?: string): HTMLSpanElement {
  const node = document.createElement('span');
  node.className = className;
  if (text) node.textContent = text;
  return node;
}

/** Pictograma del sistema gráfico (src/brand/pictograms.ts), del color del texto. */
function pictogram(id: PictogramId, className: string): SVGElement {
  const p = PICTOGRAMS[id];
  const svg = svgNode('svg', { viewBox: `0 0 ${PICTOGRAM_GRID} ${PICTOGRAM_GRID}`, class: className, 'aria-hidden': 'true' });
  if (p.fill) svg.append(svgNode('path', { d: p.fill, fill: 'currentColor', 'fill-rule': 'evenodd' }));
  if (p.stroke) {
    svg.append(
      svgNode('path', {
        d: p.stroke,
        fill: 'none',
        stroke: 'currentColor',
        'stroke-width': PICTOGRAM_STROKE,
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
      }),
    );
  }
  return svg;
}

/** Símbolo con nombre (acceso universal, eléctrica): los mismos que la ficha del paradero. */
function namedSymbol(name: string, svg: SVGElement): HTMLSpanElement {
  const wrap = span('map-tooltip-symbol');
  wrap.setAttribute('role', 'img');
  wrap.setAttribute('aria-label', name);
  wrap.title = name;
  svg.setAttribute('aria-hidden', 'true');
  wrap.append(svg);
  return wrap;
}

/** Símbolo Internacional de Accesibilidad, como AccessSymbol (src/components/access-symbol.tsx). */
function accessSymbol(): HTMLSpanElement {
  const box = ACCESS_SYMBOL_VIEWBOX;
  const svg = svgNode('svg', { viewBox: `0 0 ${box} ${box}` });
  svg.append(svgNode('rect', { width: box, height: box, rx: 4, fill: ACCESS_BLUE }));
  const glyph = svgNode('g', {
    transform: `translate(${ACCESS_GLYPH.tx} ${ACCESS_GLYPH.ty}) scale(${ACCESS_GLYPH.scale})`,
    fill: 'none',
    stroke: '#fff',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
  });
  glyph.append(svgNode('circle', { cx: ACCESS_HEAD.cx, cy: ACCESS_HEAD.cy, r: ACCESS_HEAD.r, fill: '#fff', stroke: 'none' }));
  for (const stroke of ACCESS_STROKES) glyph.append(svgNode('path', { d: stroke.d, 'stroke-width': stroke.width }));
  svg.append(glyph);
  return namedSymbol('Acceso universal', svg);
}

/** Micro eléctrica, como ElectricSymbol (src/components/brand/pictogram.tsx): placa del color del texto con el rayo. */
function electricSymbol(): HTMLSpanElement {
  const g = PICTOGRAM_GRID;
  const svg = svgNode('svg', { viewBox: `0 0 ${g} ${g}`, class: 'map-tooltip-electric' });
  svg.append(svgNode('rect', { width: g, height: g, rx: 4 }));
  svg.append(svgNode('path', { d: PICTOGRAMS.electrica.fill!, transform: `translate(${g / 8} ${g / 8}) scale(0.75)`, 'fill-rule': 'evenodd' }));
  return namedSymbol('Micro eléctrica', svg);
}

function routeBadge(code: string, color: string): HTMLSpanElement {
  const badge = span('map-tooltip-badge', code);
  for (const [k, v] of Object.entries(routeColorVars(color))) badge.style.setProperty(k, String(v));
  return badge;
}

function markNode(mark: MapTooltipMark): HTMLElement | SVGElement {
  if (mark.kind === 'pictogram') return pictogram(mark.id, 'map-tooltip-pictogram');
  if (mark.kind === 'swatch') {
    const swatch = span(`map-tooltip-swatch${mark.dashed ? ' is-dashed' : ''}`);
    swatch.style.setProperty('--swatch', mark.color);
    return swatch;
  }
  return routeBadge(mark.code, mark.color);
}

/** Insignias de un paradero en el globo: las que caben en una fila de 18 rem y, si sobran, «+N». */
const TOOLTIP_LINE_BADGES = 6;

function linesRow(lines: NonNullable<MapTooltipContent['lines']>): HTMLDivElement {
  const row = document.createElement('div');
  row.className = 'map-tooltip-lines';
  const shown = lines.slice(0, TOOLTIP_LINE_BADGES);
  shown.forEach((line, i) => {
    if (i > 0) row.append(' ');
    row.append(routeBadge(line.code, line.color));
  });
  const more = lines.length - shown.length;
  if (more > 0) row.append(' ', span('map-tooltip-more', `+${more}`));
  return row;
}

const TONE_PICTOGRAM: Record<MapTooltipTone, PictogramId> = { live: 'en-vivo', stale: 'dato-viejo', estimate: 'horario' };

/**
 * Las filas del globo. Entre la marca, el título y los símbolos va un espacio
 * que la fila flexible no dibuja: el texto del globo (lectores de pantalla,
 * pruebas) se lee «201 a Concepción», no «201a Concepción».
 */
export function tooltipRows(content: MapTooltipContent): HTMLElement[] {
  const primary = document.createElement('div');
  primary.className = 'map-tooltip-primary';
  const parts: Array<HTMLElement | SVGElement> = [];
  if (content.mark) parts.push(markNode(content.mark));
  if (content.primary) {
    const title = span('map-tooltip-title');
    if (content.to) title.append(span('to-word', 'a'), ' ');
    title.append(content.primary);
    parts.push(title);
  }
  if (content.aside) parts.push(span('map-tooltip-aside', content.aside));
  // Los atributos de la micro, uno sobre otro y la eléctrica arriba (SymbolStack de las filas).
  const symbols = [content.electric && electricSymbol(), content.universalAccess && accessSymbol()].filter((s): s is HTMLSpanElement => !!s);
  if (symbols.length === 1) parts.push(symbols[0]);
  else if (symbols.length > 1) {
    const stack = span('map-tooltip-symbols');
    stack.append(...symbols);
    parts.push(stack);
  }
  parts.forEach((part, i) => {
    if (i > 0) primary.append(' ');
    primary.append(part);
  });
  const out = [primary];
  if (content.lines && content.lines.length > 0) out.push(linesRow(content.lines));
  if (content.middle) {
    const { text, tone, note } = content.middle;
    const middle = document.createElement('div');
    middle.className = 'map-tooltip-middle';
    if (tone) {
      middle.dataset.tone = tone;
      middle.append(pictogram(TONE_PICTOGRAM[tone], 'map-tooltip-tone'), ' ');
    }
    const body = span('map-tooltip-middle-text', text);
    if (note) body.append(span('map-tooltip-note', ` · ${note}`));
    middle.append(body);
    out.push(middle);
  }
  if (content.secondary) {
    const secondary = document.createElement('div');
    secondary.className = 'map-tooltip-secondary';
    secondary.textContent = content.secondary;
    out.push(secondary);
  }
  return out;
}

