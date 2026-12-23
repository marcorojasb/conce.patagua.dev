// Plano esquemático de los buses rurales subsidiados de la provincia de
// Concepción (/wiki/servicios-rurales-subsidiados y /wiki/plano-red-gran-concepcion):
// los siete servicios en bus con sus localidades, en un afiche A2 como el de
// la red. Qué une cada servicio y en qué orden sale de las bases de licitación
// (src/data/rural-services.ts, anexo 4: localidades, sin calles ni paraderos);
// dónde va cada localidad en el plano es de src/data/rural-diagram-layout.ts.
//
// Cada contrato lleva un color propio del afiche (el mapa del visor los dibuja
// a todos en gris punteado): tonos de tierra y violetas, sin el turquesa de la
// marca ni los azules y verdes del Biotrén y los interurbanos. Un contrato sin
// operador confirmado (status «unknown») va con guiones.

import { RURAL_PLACES, RURAL_SERVICES, type RuralService } from '../data/rural-services.ts';
import {
  RURAL_BADGES,
  RURAL_DIAGRAM_NODES,
  RURAL_EDGE_BENDS,
  RURAL_LEGEND,
  RURAL_NORTH_ARROW,
  RURAL_WATER,
} from '../data/rural-diagram-layout.ts';
import type { GridPoint } from '../data/network-diagram-layout.ts';
import {
  DIAGRAM_MIN_TEXT,
  H,
  INK,
  MUTED,
  PAPER,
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
  fmt,
  lineColor,
  northArrow,
  pathOf,
  posterFooter,
  posterHeader,
  sideLabel,
  text,
  withDiagramTheme,
  type DiagramScene,
  type DiagramTheme,
} from './diagram-kit.ts';
import { POSTERS } from './network-diagram-files.ts';

/** Color de cada contrato en el afiche en papel. */
export const RURAL_DIAGRAM_COLORS: Record<string, string> = {
  CTR0222: '#0369a1',
  CTR0345: '#7e22ce',
  CTA0691: '#b91c1c',
  CTR0201: '#4d7c0f',
  CTR0402: '#c2410c',
  CTR0237: '#4338ca',
  CTR0238: '#78350f',
};

/**
 * Los mismos tonos sobre tinta, a mano (la regla de route-colors.ts dejaba
 * el rojo, el naranjo y el café casi iguales): los 400 de la misma familia y,
 * para el café, un tostado. Una prueba revisa contraste y distancia entre ellos.
 */
export const RURAL_DIAGRAM_COLORS_DARK: Record<string, string> = {
  CTR0222: '#38bdf8',
  CTR0345: '#c084fc',
  CTA0691: '#f87171',
  CTR0201: '#84cc16',
  CTR0402: '#fb923c',
  CTR0237: '#818cf8',
  CTR0238: '#c8a47e',
};

/** Color de un contrato en el tema que se dibuja. */
function serviceColor(code: string | undefined): string {
  const light = code ? RURAL_DIAGRAM_COLORS[code] : undefined;
  return light && code ? lineColor(light, RURAL_DIAGRAM_COLORS_DARK[code]) : MUTED;
}

const LINE_WIDTH = 5;
const DASH = '10 7';
const at = (p: GridPoint): [number, number] => [p[0] * U, p[1] * U];
const NODE_BY_ID = new Map(RURAL_DIAGRAM_NODES.map((n) => [n.id, n]));

function node(id: string) {
  const n = NODE_BY_ID.get(id);
  if (!n) throw new Error(`Plano rural: localidad sin lugar en el trazado: ${id}`);
  return n;
}

const placeName = (id: string) => node(id).name ?? RURAL_PLACES[id]?.name ?? id;

/** Los tramos de un contrato: cada par de localidades seguidas de alguna de sus rutas, una vez. */
export function ruralServiceEdges(service: RuralService): string[] {
  const edges = new Set<string>();
  for (const route of service.routes) {
    route.places.forEach((p, i) => {
      if (i === 0 || p === route.places[i - 1]) return;
      const [a, b] = [route.places[i - 1], p].sort();
      edges.add(`${a}|${b}`);
    });
  }
  return [...edges];
}

/** Recto si el tramo ya va a 0, 45 o 90 grados; si no, en diagonal y después recto. */
function autoBend(pa: GridPoint, pb: GridPoint): GridPoint[] {
  const dx = pb[0] - pa[0];
  const dy = pb[1] - pa[1];
  if (dx === 0 || dy === 0 || Math.abs(dx) === Math.abs(dy)) return [pa, pb];
  const d = Math.min(Math.abs(dx), Math.abs(dy));
  return [pa, [pa[0] + Math.sign(dx) * d, pa[1] + Math.sign(dy) * d], pb];
}

/** Puntos de grilla de un tramo `a|b` (en orden alfabético), de a a b. */
export function ruralEdgeGridPoints(edge: string): GridPoint[] {
  const [a, b] = edge.split('|');
  const pa = node(a).xy;
  const pb = node(b).xy;
  const bends = RURAL_EDGE_BENDS[edge];
  if (bends) return [pa, ...bends, pb];
  return autoBend(pa, pb);
}

/** Contratos que pasan por cada localidad. */
function servicesByPlace(): Map<string, RuralService[]> {
  const out = new Map<string, RuralService[]>();
  for (const s of RURAL_SERVICES) {
    const places = new Set(s.routes.flatMap((r) => r.places));
    for (const p of places) out.set(p, [...(out.get(p) ?? []), s]);
  }
  return out;
}

function waterSvg(): string {
  const sea = RURAL_WATER.sea.map((poly) => `<path d="${pathOf(poly.map(at))}Z" fill="${WATER_COLOR}"/>`).join('');
  const river = `<path d="${pathOf(RURAL_WATER.river.line.map(at))}" fill="none" stroke="${WATER_COLOR}" stroke-width="${fmt(RURAL_WATER.river.width * U)}" stroke-linejoin="round"/>`;
  const labels = RURAL_WATER.labels
    .map((l) => {
      const [x, y] = at(l.xy);
      return text(x, y, l.text, { size: 18, italic: true, weight: 500, fill: WATER_LABEL_COLOR, anchor: 'middle', rotate: l.rotate });
    })
    .join('');
  return `<g aria-hidden="true">${sea}${river}${labels}</g>`;
}

function linesSvg(): string {
  return RURAL_SERVICES.map((s) => {
    const color = serviceColor(s.code);
    const paths = ruralServiceEdges(s).map((edge) => {
      const points = ruralEdgeGridPoints(edge).map(at);
      activeScene()?.strokes.push({ what: `${s.code} ${edge}`, points, width: LINE_WIDTH });
      return `<path d="${pathOf(points)}"/>`;
    });
    // Un atributo repetido deja el SVG mal formado y el navegador no lo muestra.
    const dashed = s.status === 'unknown';
    const style = dashed ? `stroke-linecap="butt" stroke-dasharray="${DASH}"` : 'stroke-linecap="round"';
    return `<g fill="none" stroke="${color}" stroke-width="${LINE_WIDTH}" ${style} stroke-linejoin="round">${paths.join('')}</g>`;
  }).join('');
}

/** Tramos que llegan a cada localidad, de todos los contratos. */
function degrees(): Map<string, number> {
  const out = new Map<string, number>();
  for (const s of RURAL_SERVICES) for (const edge of ruralServiceEdges(s)) for (const id of edge.split('|')) out.set(id, (out.get(id) ?? 0) + 1);
  return out;
}

function placesSvg(): string {
  const byPlace = servicesByPlace();
  const degree = degrees();
  return RURAL_DIAGRAM_NODES.map((n) => {
    const p = at(n.xy);
    const services = byPlace.get(n.id) ?? [];
    const shared = services.length > 1;
    // Un nudo (tres tramos o más) lleva un disco más grande: si no, se pierde entre las líneas.
    const r = n.town ? 7.5 : shared || (degree.get(n.id) ?? 0) >= 3 ? 6 : 4.5;
    const stroke = n.town || shared ? INK : serviceColor(services[0]?.code);
    activeScene()?.discs.push({ what: n.id, at: p, r: r + 1.25 });
    const disc = `<circle cx="${fmt(p[0])}" cy="${fmt(p[1])}" r="${r}" fill="${PAPER}" stroke="${stroke}" stroke-width="2.5"/>`;
    const label = n.town
      ? sideLabel(p, n.label, placeName(n.id), n.gap ?? 15, { size: 22, weight: 700, halo: PAPER })
      : sideLabel(p, n.label, placeName(n.id), n.gap ?? 10, { size: DIAGRAM_MIN_TEXT, weight: shared ? 600 : 400, halo: PAPER });
    return disc + label;
  }).join('');
}

function badgesSvg(): string {
  return RURAL_SERVICES.map((s) => {
    const xy = RURAL_BADGES[s.code];
    if (!xy) return '';
    const [x, y] = at(xy);
    const b = badge(x, y, s.code, serviceColor(s.code));
    activeScene()?.labels.push({ text: s.code, x0: x, y0: y - 12, x1: x + b.width, y1: y + 12 });
    return b.svg;
  }).join('');
}

function legendSvg(): string {
  const [x0, y0] = at(RURAL_LEGEND);
  const parts: string[] = [];
  const lh = DIAGRAM_MIN_TEXT * 1.15;
  let y = y0;
  parts.push(text(x0, y, 'Servicios', { size: 18, ...TITLE_FONT }));
  y += 30;
  for (const s of RURAL_SERVICES) {
    const color = serviceColor(s.code);
    const b = badge(x0, y - 6, s.code, color);
    parts.push(b.svg);
    const name = s.name.replace(/ y /, '\ny ');
    parts.push(text(x0 + b.width + 8, y, name, { size: DIAGRAM_MIN_TEXT }));
    y += lh * name.split('\n').length;
    if (s.status === 'unknown') {
      parts.push(
        `<path d="M${fmt(x0 + b.width + 8)} ${fmt(y - 5)}h34" stroke="${color}" stroke-width="${LINE_WIDTH}" stroke-dasharray="${DASH}"/>`,
        text(x0 + b.width + 50, y, 'sin operador confirmado', { size: DIAGRAM_MIN_TEXT, fill: MUTED }),
      );
      y += lh;
    }
    y += 10;
  }
  y += 10;
  parts.push(
    `<circle cx="${fmt(x0 + 14)}" cy="${fmt(y - 6)}" r="7.5" fill="${PAPER}" stroke="${INK}" stroke-width="2.5"/>`,
    text(x0 + 34, y, 'Ciudad o pueblo cabecera', { size: DIAGRAM_MIN_TEXT }),
  );
  y += 28;
  parts.push(
    `<circle cx="${fmt(x0 + 14)}" cy="${fmt(y - 6)}" r="4.5" fill="${PAPER}" stroke="${MUTED}" stroke-width="2.5"/>`,
    text(x0 + 34, y, 'Localidad que nombran las bases', { size: DIAGRAM_MIN_TEXT }),
  );
  const scene = activeScene();
  if (scene) scene.legendBottom = y + DIAGRAM_MIN_TEXT * 0.3;
  return `<g>${parts.join('')}</g>`;
}

const FOOTER =
  'Fuente: bases de licitación y decretos de la DTPR (Consulta de licitaciones, leídos el 7 dic 2026); costa y río de OpenStreetMap\n' +
  '(© colaboradores de OpenStreetMap). Plano esquemático, sin escala: cada servicio une sus localidades en el orden de las bases,\n' +
  'que no dan calles ni paraderos. Horarios, tarifas y operador de cada servicio en conce.patagua.dev';

export function ruralDiagramAlt(): string {
  return `Plano esquemático de los buses rurales subsidiados de la provincia de Concepción: ${RURAL_SERVICES.map((s) => `${s.code} ${s.name}`).join('; ')}.`;
}

/** El afiche, en papel (`light`) o sobre tinta (`dark`). */
export function ruralDiagramSvg(theme: DiagramTheme = 'light'): string {
  return withDiagramTheme(theme, drawRuralDiagram);
}

function drawRuralDiagram(): string {
  const [nx, ny] = at(RURAL_NORTH_ARROW);
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(ruralDiagramAlt())}" font-family='${SANS}'>` +
    `<rect width="${W}" height="${H}" fill="${PAPER}"/>` +
    waterSvg() +
    linesSvg() +
    placesSvg() +
    badgesSvg() +
    northArrow(nx, ny) +
    posterHeader(POSTERS.rurales.title, 'Plano esquemático: los siete servicios rurales en bus que licita el MTT') +
    legendSvg() +
    posterFooter(FOOTER) +
    '</svg>'
  );
}

/** Lo dibujado con su geometría: rótulos, trazos y discos (para las pruebas). */
export function ruralDiagramScene(): DiagramScene {
  return captureScene(() => ruralDiagramSvg());
}
