// Piezas de la marca en SVG (logotipo, isotipo suelto e ícono de la app),
// armadas con la geometría de isotipo.ts y la palabra contorneada de
// wordmark.ts. Las escribe en public/ `npm run brand:build`; el manual
// (/wiki/sistema-grafico) muestra esos mismos archivos.

import { BRAND_COLORS, ISOTIPO_BOUNDS, ISOTIPO_COLOR_PARTS, ISOTIPO_PATH } from './isotipo.ts';
import { WORDMARK_CONCE, WORDMARK_DOMAIN, WORDMARK_X_HEIGHT } from './wordmark.ts';

const fmt = (n: number) => String(Math.round(n * 100) / 100);

export type BrandTone = 'positivo' | 'negativo' | 'color';

/** `dark`: sobre tinta (la placa del ícono o un fondo oscuro); cambia la versión a color. */
function isoPaths(tone: BrandTone, dark = false): string {
  const fg = tone === 'positivo' ? BRAND_COLORS.tinta : BRAND_COLORS.papel;
  if (tone !== 'color') return `<path fill="${fg}" d="${ISOTIPO_PATH}"/>`;
  const ring = dark ? BRAND_COLORS.turquesa : BRAND_COLORS.turquesaPapel;
  const ink = dark ? BRAND_COLORS.papel : BRAND_COLORS.tinta;
  return (
    `<path fill="${ink}" d="${ISOTIPO_COLOR_PARTS.band}"/>` +
    `<path fill="${ring}" d="${ISOTIPO_COLOR_PARTS.ring}"/>` +
    `<path fill="${ink}" d="${ISOTIPO_COLOR_PARTS.center}"/>`
  );
}

const svgOpen = (viewBox: string, w: number, h: number, label: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" width="${fmt(w)}" height="${fmt(h)}" role="img" aria-label="${label}">`;

/** Isotipo suelto en su caja de 48 (el margen de la caja es el resguardo). */
export function isotipoSvg(tone: BrandTone, size = 48, dark = false): string {
  return `${svgOpen('0 0 48 48', size, size, 'conce')}${isoPaths(tone, dark)}</svg>`;
}

/**
 * Ícono de la app: placa tinta con el isotipo a color, reducido a `scale`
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

/**
 * Logotipo horizontal: isotipo + «conce» (+ «.patagua.dev» en la versión
 * completa). Coordenadas de la palabra a 100 de cuerpo; el SVG mide `height`
 * de alto.
 */
export function logotipoSvg(o: { tone: BrandTone; domain: boolean; height?: number; dark?: boolean }): string {
  const xh = WORDMARK_X_HEIGHT;
  const b = ISOTIPO_BOUNDS;
  const scale = (LOCKUP.isoHeight * xh) / (b.y1 - b.y0);
  const isoTop = -xh / 2 - ((b.y1 - b.y0) * scale) / 2;
  const isoX = -b.x0 * scale;
  const isoY = isoTop - b.y0 * scale;
  const textX = (b.x1 - b.x0) * scale + LOCKUP.gap * xh;
  const width = textX + WORDMARK_CONCE.width + (o.domain ? WORDMARK_DOMAIN.width : 0);
  // El dominio sube con la «d» y baja con la «p» y la «g» más que el isotipo.
  const top = Math.min(isoTop, o.domain ? WORDMARK_DOMAIN.ink.y0 : 0);
  const bottom = Math.max(isoTop + (b.y1 - b.y0) * scale, o.domain ? WORDMARK_DOMAIN.ink.y1 : 0);
  const negative = o.tone === 'negativo' || (o.tone === 'color' && o.dark === true);
  const ink = negative ? BRAND_COLORS.papel : BRAND_COLORS.tinta;
  const muted = negative ? BRAND_COLORS.dominioNegativo : BRAND_COLORS.dominio;
  const h = o.height ?? 48;
  const w = (h * width) / (bottom - top);
  return (
    `${svgOpen(`0 ${fmt(top)} ${fmt(width)} ${fmt(bottom - top)}`, w, h, o.domain ? 'conce.patagua.dev' : 'conce')}` +
    `<g transform="translate(${fmt(isoX)} ${fmt(isoY)}) scale(${fmt(scale)})">${isoPaths(o.tone, negative)}</g>` +
    `<path fill="${ink}" transform="translate(${fmt(textX)} 0)" d="${WORDMARK_CONCE.d}"/>` +
    (o.domain ? `<path fill="${muted}" transform="translate(${fmt(textX + WORDMARK_CONCE.width)} 0)" d="${WORDMARK_DOMAIN.d}"/>` : '') +
    '</svg>'
  );
}
