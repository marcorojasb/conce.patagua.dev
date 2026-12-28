// Piezas de la marca en SVG (logotipo, isotipo suelto e ícono de la app),
// armadas con la geometría de isotipo.ts y las palabras contorneadas de
// wordmark.ts. Las escribe en public/ `npm run brand:build`; el manual
// (/wiki/sistema-grafico), la cabecera del visor, las piezas para compartir y
// los planos usan estas mismas formas.
//
// El logotipo es una insignia como la de una línea en el visor
// (route-badge.tsx): «conce» es el código, en Roboto Condensed 700, y «Gran /
// Concepción» el nombre, en 500 y en dos renglones, sobre un bloque turquesa.

import { BRAND_COLORS, ISOTIPO_BOUNDS, ISOTIPO_COLOR_PARTS, ISOTIPO_PATH } from './isotipo.ts';
import {
  WORDMARK_CAP_HEIGHT,
  WORDMARK_CONCE,
  WORDMARK_CONCEPCION,
  WORDMARK_DOMAIN,
  WORDMARK_GRAN,
  WORDMARK_X_HEIGHT,
} from './wordmark.ts';

const fmt = (n: number) => String(Math.round(n * 100) / 100);

/** `color`: turquesa (con `dark`, la versión para fondos oscuros); `positivo` y `negativo`: una sola tinta. */
export type BrandTone = 'positivo' | 'negativo' | 'color';

/** Una forma de la marca con su color, ya ubicada: se dibuja corrida a (x, y) y a `scale`. */
export interface BrandShape {
  fill: string;
  d: string;
  x: number;
  y: number;
  scale: number;
}

/** Colores de la marca según el tono y el fondo: el del bloque (o placa), el de sus letras y el de la dirección. */
function palette(tone: BrandTone, dark: boolean): { block: string; letters: string; address: string } {
  if (tone === 'positivo') return { block: BRAND_COLORS.tinta, letters: BRAND_COLORS.papel, address: BRAND_COLORS.tinta };
  if (tone === 'negativo') return { block: BRAND_COLORS.papel, letters: BRAND_COLORS.tinta, address: BRAND_COLORS.papel };
  return dark
    ? { block: BRAND_COLORS.turquesa, letters: BRAND_COLORS.tinta, address: BRAND_COLORS.dominioNegativo }
    : { block: BRAND_COLORS.turquesaPapel, letters: BRAND_COLORS.papel, address: BRAND_COLORS.dominio };
}

function roundedRect(x: number, y: number, w: number, h: number, r: number): string {
  return (
    `M${fmt(x + r)} ${fmt(y)}H${fmt(x + w - r)}A${fmt(r)} ${fmt(r)} 0 0 1 ${fmt(x + w)} ${fmt(y + r)}` +
    `V${fmt(y + h - r)}A${fmt(r)} ${fmt(r)} 0 0 1 ${fmt(x + w - r)} ${fmt(y + h)}` +
    `H${fmt(x + r)}A${fmt(r)} ${fmt(r)} 0 0 1 ${fmt(x)} ${fmt(y + h - r)}` +
    `V${fmt(y + r)}A${fmt(r)} ${fmt(r)} 0 0 1 ${fmt(x + r)} ${fmt(y)}Z`
  );
}

/**
 * Partes del isotipo con su color, en la grilla de 48: la placa y, a color, la
 * «C» encima. Las usan el SVG y el lienzo de las piezas para compartir.
 */
export function isotipoParts(tone: BrandTone, dark = false): Array<{ fill: string; d: string }> {
  const c = palette(tone, dark);
  if (tone !== 'color') return [{ fill: c.block, d: ISOTIPO_PATH }];
  return [
    { fill: c.block, d: ISOTIPO_COLOR_PARTS.plate },
    { fill: c.letters, d: ISOTIPO_COLOR_PARTS.letter },
  ];
}

const shapeSvg = (s: BrandShape) =>
  `<path fill="${s.fill}" transform="translate(${fmt(s.x)} ${fmt(s.y)})${s.scale === 1 ? '' : ` scale(${fmt(s.scale)})`}" d="${s.d}"/>`;

/** Las formas en SVG, para meterlas en un `<g>` o un `<svg>`. */
export function shapesSvg(shapes: BrandShape[]): string {
  return shapes.map(shapeSvg).join('');
}

const svgOpen = (viewBox: string, w: number, h: number, label: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" width="${fmt(w)}" height="${fmt(h)}" role="img" aria-label="${label}">`;

/** Isotipo suelto en su caja de 48 (el margen de la caja es el resguardo). */
export function isotipoSvg(tone: BrandTone, size = 48, dark = false): string {
  const parts = isotipoParts(tone, dark).map((p) => `<path fill="${p.fill}" d="${p.d}"/>`);
  return `${svgOpen('0 0 48 48', size, size, 'conce')}${parts.join('')}</svg>`;
}

/** Favicon: la placa a color, de borde a borde (a 16 px no sobra lugar para el resguardo). */
export function faviconSvg(size = 32): string {
  const b = ISOTIPO_BOUNDS;
  const parts = isotipoParts('color', true).map((p) => `<path fill="${p.fill}" d="${p.d}"/>`);
  return `${svgOpen(`${b.x0} ${b.y0} ${b.x1 - b.x0} ${b.y1 - b.y0}`, size, size, 'conce')}${parts.join('')}</svg>`;
}

/**
 * Ícono de la app: placa de tinta, como la cabecera, con el isotipo a color
 * reducido a `scale` (0,8 deja todo dentro de la zona segura de los íconos
 * «maskable»). `radius` es la fracción del lado para las esquinas; 0 para iOS,
 * que recorta solo.
 */
export function appIconSvg(o: { size: number; scale?: number; radius?: number }): string {
  const scale = o.scale ?? 0.8;
  const r = (o.radius ?? 0.22) * 48;
  const t = (48 * (1 - scale)) / 2;
  const parts = isotipoParts('color', true).map((p) => `<path fill="${p.fill}" d="${p.d}"/>`);
  return (
    `${svgOpen('0 0 48 48', o.size, o.size, 'conce')}<rect width="48" height="48" rx="${fmt(r)}" fill="${BRAND_COLORS.tinta}"/>` +
    `<g transform="translate(${fmt(t)} ${fmt(t)}) scale(${scale})">${parts.join('')}</g></svg>`
  );
}

/**
 * Medidas de la insignia, en unidades del código a 100 de cuerpo: las de
 * RouteBadge a 22 px de código (30 px de alto, nombre a 11 px en renglones de
 * 12, 6 px a la izquierda y entre código y nombre, 8 a la derecha, esquinas de
 * 4) llevadas a 100. La dirección, a 64 de cuerpo y separada media altura.
 */
export const INSIGNIA = (() => {
  const k = 100 / 22;
  return {
    height: 30 * k,
    padLeft: 6 * k,
    gap: 6 * k,
    padRight: 8 * k,
    radius: 4 * k,
    nameScale: 11 / 22,
    nameLeading: 12 * k,
    addressScale: 0.64,
    addressGap: 12 * k,
  } as const;
})();

/** Medidas del logotipo y sus formas, con la esquina de arriba a la izquierda en (0, 0). */
export interface LogotipoLayout {
  width: number;
  height: number;
  /** Ancho de la insignia sola (sin la dirección). */
  insigniaWidth: number;
  shapes: BrandShape[];
}

/**
 * La insignia «conce · Gran Concepción» y, con `domain`, la dirección
 * «conce.patagua.dev» a su derecha, como el destino junto a la insignia en una
 * fila de línea.
 */
export function logotipoLayout(o: { tone: BrandTone; domain: boolean; dark?: boolean }): LogotipoLayout {
  const I = INSIGNIA;
  const c = palette(o.tone, o.dark === true);
  const H = I.height;
  const nameWidth = Math.max(WORDMARK_GRAN.width, WORDMARK_CONCEPCION.width) * I.nameScale;
  const insigniaWidth = I.padLeft + WORDMARK_CONCE.width + I.gap + nameWidth + I.padRight;
  // El código centrado por su altura de x («conce» no tiene astas); el nombre, de la mayúscula
  // del primer renglón a la línea base del segundo.
  const codeBase = H / 2 + WORDMARK_X_HEIGHT / 2;
  const cap = WORDMARK_CAP_HEIGHT * I.nameScale;
  const nameBase = H / 2 + (cap - I.nameLeading) / 2;
  const nameX = I.padLeft + WORDMARK_CONCE.width + I.gap;
  const shapes: BrandShape[] = [
    { fill: c.block, d: roundedRect(0, 0, insigniaWidth, H, I.radius), x: 0, y: 0, scale: 1 },
    { fill: c.letters, d: WORDMARK_CONCE.d, x: I.padLeft, y: codeBase, scale: 1 },
    { fill: c.letters, d: WORDMARK_GRAN.d, x: nameX, y: nameBase, scale: I.nameScale },
    { fill: c.letters, d: WORDMARK_CONCEPCION.d, x: nameX, y: nameBase + I.nameLeading, scale: I.nameScale },
  ];
  let width = insigniaWidth;
  if (o.domain) {
    const s = I.addressScale;
    // La dirección centrada por su altura de x, como el código.
    shapes.push({ fill: c.address, d: WORDMARK_DOMAIN.d, x: insigniaWidth + I.addressGap, y: H / 2 + (WORDMARK_X_HEIGHT * s) / 2, scale: s });
    width += I.addressGap + WORDMARK_DOMAIN.width * s;
  }
  return { width, height: H, insigniaWidth, shapes };
}

/** Logotipo en SVG, de `height` de alto. */
export function logotipoSvg(o: { tone: BrandTone; domain: boolean; height?: number; dark?: boolean }): string {
  const l = logotipoLayout(o);
  const h = o.height ?? 48;
  const w = (h * l.width) / l.height;
  const label = o.domain ? 'conce · Gran Concepción · conce.patagua.dev' : 'conce · Gran Concepción';
  return `${svgOpen(`0 0 ${fmt(l.width)} ${fmt(l.height)}`, w, h, label)}${shapesSvg(l.shapes)}</svg>`;
}
