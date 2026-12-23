// Piezas de la marca en SVG (logotipo, isotipo suelto e ícono de la app),
// armadas con la geometría de isotipo.ts y la palabra contorneada de
// wordmark.ts. Las escribe en public/ `npm run brand:build`; el manual
// (/wiki/sistema-grafico) muestra esos mismos archivos.

import { BRAND_COLORS, ISOTIPO_BOUNDS, ISOTIPO_COLOR_PARTS, ISOTIPO_PATH } from './isotipo.ts';
import { WORDMARK_CONCE, WORDMARK_DOMAIN, WORDMARK_X_HEIGHT } from './wordmark.ts';

const fmt = (n: number) => String(Math.round(n * 100) / 100);

export type BrandTone = 'positivo' | 'negativo' | 'color';

/**
 * Partes del isotipo con su color (`dark`: sobre tinta o noche, cambia la
 * versión a color). A color, la línea en turquesa y el paradero del color del
 * texto; el centro del paradero queda hueco, del color del fondo. Las usan el
 * SVG y el lienzo de las piezas para compartir.
 */
export function isotipoParts(tone: BrandTone, dark = false): Array<{ fill: string; d: string }> {
  const fg = tone === 'positivo' ? BRAND_COLORS.tinta : BRAND_COLORS.papel;
  if (tone !== 'color') return [{ fill: fg, d: ISOTIPO_PATH }];
  return [
    { fill: dark ? BRAND_COLORS.turquesa : BRAND_COLORS.turquesaPapel, d: ISOTIPO_COLOR_PARTS.band },
    { fill: dark ? BRAND_COLORS.papel : BRAND_COLORS.tinta, d: ISOTIPO_COLOR_PARTS.ring },
  ];
}

function isoPaths(tone: BrandTone, dark = false): string {
  return isotipoParts(tone, dark)
    .map((p) => `<path fill="${p.fill}" d="${p.d}"/>`)
    .join('');
}

const svgOpen = (viewBox: string, w: number, h: number, label: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" width="${fmt(w)}" height="${fmt(h)}" role="img" aria-label="${label}">`;

/** Isotipo suelto en su caja de 48 (el margen de la caja es el resguardo). */
export function isotipoSvg(tone: BrandTone, size = 48, dark = false): string {
  return `${svgOpen('0 0 48 48', size, size, 'conce')}${isoPaths(tone, dark)}</svg>`;
}

/**
 * Ícono de la app: placa de tinta río con el isotipo a color, reducido a `scale`
 * (0,8 deja todo dentro de la zona segura de los íconos «maskable»). `radius`
 * es la fracción del lado para las esquinas; 0 para iOS, que recorta solo.
 */
export function appIconSvg(o: { size: number; scale?: number; radius?: number }): string {
  const scale = o.scale ?? 0.8;
  const r = (o.radius ?? 0.22) * 48;
  const t = (48 * (1 - scale)) / 2;
  return (
    `${svgOpen('0 0 48 48', o.size, o.size, 'conce')}<rect width="48" height="48" rx="${fmt(r)}" fill="${BRAND_COLORS.tinta}"/>` +
    `<g transform="translate(${fmt(t)} ${fmt(t)}) scale(${scale})">${isoPaths('color', true)}</g></svg>`
  );
}

/** Proporciones del logotipo: el isotipo mide 1,5 alturas de x y se separa media altura de x de la palabra. */
const LOCKUP = { isoHeight: 1.5, gap: 0.5 } as const;

/** Medidas del logotipo en las coordenadas de la palabra (100 de cuerpo): caja, isotipo y dónde empieza la palabra. */
export interface LogotipoLayout {
  top: number;
  width: number;
  height: number;
  iso: { x: number; y: number; scale: number };
  textX: number;
  negative: boolean;
  ink: string;
  muted: string;
}

export function logotipoLayout(o: { tone: BrandTone; domain: boolean; dark?: boolean }): LogotipoLayout {
  const xh = WORDMARK_X_HEIGHT;
  const b = ISOTIPO_BOUNDS;
  const scale = (LOCKUP.isoHeight * xh) / (b.y1 - b.y0);
  const isoTop = -xh / 2 - ((b.y1 - b.y0) * scale) / 2;
  const textX = (b.x1 - b.x0) * scale + LOCKUP.gap * xh;
  // El dominio sube con la «d» y baja con la «p» y la «g» más que el isotipo.
  const top = Math.min(isoTop, o.domain ? WORDMARK_DOMAIN.ink.y0 : 0);
  const bottom = Math.max(isoTop + (b.y1 - b.y0) * scale, o.domain ? WORDMARK_DOMAIN.ink.y1 : 0);
  const negative = o.tone === 'negativo' || (o.tone === 'color' && o.dark === true);
  return {
    top,
    width: textX + WORDMARK_CONCE.width + (o.domain ? WORDMARK_DOMAIN.width : 0),
    height: bottom - top,
    iso: { x: -b.x0 * scale, y: isoTop - b.y0 * scale, scale },
    textX,
    negative,
    ink: negative ? BRAND_COLORS.papel : BRAND_COLORS.tinta,
    muted: negative ? BRAND_COLORS.dominioNegativo : BRAND_COLORS.dominio,
  };
}

/**
 * Logotipo horizontal: isotipo + «conce» (+ «.patagua.dev» en la versión
 * completa). Coordenadas de la palabra a 100 de cuerpo; el SVG mide `height`
 * de alto.
 */
export function logotipoSvg(o: { tone: BrandTone; domain: boolean; height?: number; dark?: boolean }): string {
  const l = logotipoLayout(o);
  const h = o.height ?? 48;
  const w = (h * l.width) / l.height;
  return (
    `${svgOpen(`0 ${fmt(l.top)} ${fmt(l.width)} ${fmt(l.height)}`, w, h, o.domain ? 'conce.patagua.dev' : 'conce')}` +
    `<g transform="translate(${fmt(l.iso.x)} ${fmt(l.iso.y)}) scale(${fmt(l.iso.scale)})">${isoPaths(o.tone, l.negative)}</g>` +
    `<path fill="${l.ink}" transform="translate(${fmt(l.textX)} 0)" d="${WORDMARK_CONCE.d}"/>` +
    (o.domain ? `<path fill="${l.muted}" transform="translate(${fmt(l.textX + WORDMARK_CONCE.width)} 0)" d="${WORDMARK_DOMAIN.d}"/>` : '') +
    '</svg>'
  );
}
