// El símbolo de una micro en el mapa: una gota del color de su línea cuya
// punta dice hacia dónde va. Es uno solo para todas; lo normal (GPS al día) no
// lleva marca y se marca la excepción:
//   - con GPS: gota llena;
//   - estimada según el programa: gota hueca (papel con borde del color);
//   - GPS de hace más de 2 min: gota desteñida con un punto ámbar.
// Las tres se distinguen sin color: llena, hueca y clara con punto.
//
// Adentro lleva lo que cabe según su tamaño: el código del sentido (Ø26 o más,
// zoom 15 en adelante), el pictograma de su medio (Ø20 o más) o nada. Así el
// código no necesita una etiqueta al lado, que tapaba calles, paraderos y otras
// micros.
//
// El color es el de la insignia de la línea (vehicleRouteColor): letra blanca y
// filo blanco en claro; letra negra y filo casi negro en oscuro, como la
// insignia de las filas. La micro del mapa y su línea en la ficha se leen
// iguales.
//
// Lo usan el canvas de micros (vehicle-draw.ts arma sprites con esto), las
// muestras de la leyenda y del manual (map-swatches.tsx) y el fondo de
// pantalla: un solo dibujo.

import { BRAND_COLORS } from '@/brand/isotipo';
import { PICTOGRAM_GRID, PICTOGRAMS } from '@/brand/pictograms';
import { paintAccessSymbol } from '@/lib/access-symbol';
import { MAP_THEME } from '@/lib/map-theme';
import { displayRouteColor, mixHex, pillRouteColor } from '@/lib/route-colors';
import type { RouteMode } from '@/lib/route-labels';
import type { Theme } from '@/types/transport';

export type VehicleSymbolKind = 'estimate' | 'gps';

const TAU = Math.PI * 2;
/** El rumbo se redondea a 16 direcciones (22,5°). */
export const BEARING_STEPS = 16;
/** Contorno tenue: despega la gota de su propia línea (del mismo color) y del mapa. */
export const BADGE_CONTOUR = 'rgba(15, 23, 42, 0.45)';
/** Hasta dónde llega la punta desde el centro, en radios. */
const TIP_REACH = 1.42;
/** Redondeo de la punta, en radios. */
const TIP_ROUND = 0.18;
/** Desde este diámetro cabe el código adentro; desde el otro, el pictograma. */
export const CODE_MIN_DIAMETER = 26;
export const PICTOGRAM_MIN_DIAMETER = 20;
/** La letra del código: la de la insignia. */
export const VEHICLE_CODE_FONT = '"Roboto Condensed", Inter, ui-sans-serif, sans-serif';
const CODE_FONT_MAX = 13.5;
const CODE_FONT_MIN = 10;

/**
 * Diámetro de la gota según el zoom (12 o menos, 13, 14 y 15 o más). El código
 * entra desde 15 y el pictograma en 14; más lejos va sola, chica, para no
 * tapar la ciudad.
 */
export function vehicleDiameterForZoom(zoom: number): 14 | 18 | 22 | 28 {
  if (zoom >= 15) return 28;
  if (zoom >= 14) return 22;
  return zoom >= 13 ? 18 : 14;
}

/** Gota chica: la de toda la red vista de lejos y la que no cabe entera junto a otra. */
export const MINI_DIAMETER = 10;

/**
 * Color de la micro de una línea. Con el código adentro, el de la insignia, que
 * asegura que se lea. Sin él, en claro, el de la línea tal cual: la insignia
 * oscurece las más claras para su letra blanca, y sin código a la vista una 421
 * se confundía con una 401, que van juntas hasta Tomé.
 */
export function vehicleRouteColor(color: string, theme: Theme, diameter: number): string {
  return theme === 'light' && diameter < CODE_MIN_DIAMETER ? displayRouteColor(color, theme) : pillRouteColor(color, theme);
}

/** Filo que separa la gota de lo de atrás: papel en claro, casi negro en oscuro. */
export function vehicleEdgeColor(theme: Theme): string {
  return theme === 'dark' ? BRAND_COLORS.tinta : BRAND_COLORS.papel;
}

export function vehicleEdgeWidth(diameter: number): number {
  if (diameter >= 26) return 2;
  if (diameter >= 18) return 1.75;
  return diameter >= 14 ? 1.5 : 1.25;
}

/** Relleno del dato viejo: el color desteñido hacia la superficie, opaco (nada de α, que dejaba ver la línea). */
export function staleFill(ink: string, theme: Theme): string {
  return mixHex(ink, MAP_THEME[theme].surface, 0.68);
}

/** Radio del disco con su contorno (la punta aparte): lo que cuenta para tocarla. */
export function vehicleSymbolRadius(diameter: number): number {
  return diameter / 2 + 0.75;
}

/** Medio lado del sprite: hasta donde llega la punta, con su contorno. */
export function vehicleSpriteHalf(diameter: number): number {
  return Math.ceil((diameter / 2) * TIP_REACH + 1.5);
}

/**
 * Traza la gota: un disco de radio `r` con la punta hacia `bucket`·22,5° (0 =
 * norte, horario); sin rumbo, el disco solo.
 */
export function traceDrop(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, bucket: number | null): void {
  ctx.beginPath();
  if (bucket == null) {
    ctx.arc(cx, cy, r, 0, TAU);
    return;
  }
  const heading = (bucket * TAU) / BEARING_STEPS - TAU / 4;
  // Los lados salen tangentes al disco: sin quiebres entre el disco y la punta.
  const half = Math.acos(1 / TIP_REACH);
  const at = (angle: number, distance: number): [number, number] => [cx + Math.cos(angle) * distance, cy + Math.sin(angle) * distance];
  const tip = at(heading, r * TIP_REACH);
  const side = at(heading + half, r);
  ctx.arc(cx, cy, r, heading + half, heading - half + TAU);
  ctx.arcTo(tip[0], tip[1], side[0], side[1], r * TIP_ROUND);
  ctx.closePath();
}

// ── Atributos en la esquina: acceso universal y eléctrica ───────────────────

/** Lado del símbolo de accesibilidad en la esquina de la gota: 10 lejos, 11 a Ø18 y 12 desde Ø22. */
export function accessBadgeSize(diameter: number): number {
  if (diameter >= 22) return 12;
  return diameter >= 18 ? 11 : 10;
}

/** Con la punta hacia el noreste, la esquina de arriba a la derecha es de la punta: los símbolos van a la izquierda. */
function badgeOnLeft(bucket: number | null): boolean {
  return bucket != null && bucket >= 1 && bucket <= 3;
}

/** Esquina superior izquierda del símbolo de accesibilidad: montado en la esquina de arriba de la gota, lejos de la punta. */
export function accessBadgeOrigin(cx: number, cy: number, diameter: number, bucket: number | null = null): { x: number; y: number; size: number } {
  const size = accessBadgeSize(diameter);
  const side = badgeOnLeft(bucket) ? -1 : 1;
  return { x: Math.round(cx + side * (diameter / 2 - 1) - size / 2), y: Math.round(cy - diameter / 2 + 1 - size / 2), size };
}

/**
 * Esquina superior izquierda del rayo de micro eléctrica, en la misma esquina:
 * solo, donde iría el de accesibilidad; con él, encima, a 1 px (los atributos
 * de la micro van uno sobre otro, la eléctrica arriba, como junto a la insignia
 * de las filas: SymbolStack).
 */
export function electricBadgeOrigin(
  cx: number,
  cy: number,
  diameter: number,
  withAccess = false,
  bucket: number | null = null,
): { x: number; y: number; size: number } {
  const corner = accessBadgeOrigin(cx, cy, diameter, bucket);
  return withAccess ? { ...corner, y: corner.y - corner.size - 1 } : corner;
}

let boltPath: Path2D | null = null;

/**
 * Atributo «micro eléctrica» (manual: /wiki/sistema-grafico): placa del color
 * del texto del tema (tinta en claro, papel en oscuro) con el rayo del otro
 * color y un filo que la despega de la micro. Sin Path2D (pruebas en Node)
 * pinta solo la placa.
 */
export function paintElectricSymbol(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, theme: Theme): void {
  const plate = theme === 'dark' ? BRAND_COLORS.papel : BRAND_COLORS.tinta;
  const mark = theme === 'dark' ? BRAND_COLORS.tinta : BRAND_COLORS.papel;
  ctx.save();
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') ctx.roundRect(x, y, size, size, size * 0.18);
  else ctx.rect(x, y, size, size);
  ctx.fillStyle = plate;
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = mark;
  ctx.stroke();
  if (typeof Path2D !== 'undefined') {
    boltPath ??= new Path2D(PICTOGRAMS.electrica.fill);
    const unit = size / PICTOGRAM_GRID;
    ctx.translate(x + size / 8, y + size / 8);
    ctx.scale(0.75 * unit, 0.75 * unit);
    ctx.fillStyle = mark;
    ctx.fill(boltPath);
  }
  ctx.restore();
}

// ── La gota ─────────────────────────────────────────────────────────────────

export interface VehicleSymbolOptions {
  kind: VehicleSymbolKind;
  /** Solo GPS: dato de hace más de 2 min. */
  stale: boolean;
  /** Color de su línea a ese tamaño: vehicleRouteColor. */
  ink: string;
  diameter: number;
  /** Rumbo en 16 direcciones; null sin rumbo (disco sin punta). */
  bucket: number | null;
  theme: Theme;
  /** Código del sentido: se escribe adentro si cabe (Ø26 o más). */
  code?: string;
  /** Medio, para el pictograma (Ø20 o más, cuando no va el código). */
  mode?: RouteMode;
  /** Bus con acceso universal: símbolo de accesibilidad en la esquina. */
  access?: boolean;
  /** Bus eléctrico: rayo en la misma esquina, sobre el de accesibilidad si lo lleva. */
  electric?: boolean;
}

const modePaths = new Map<RouteMode, Path2D>();

function paintMode(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number, mode: RouteMode, color: string): void {
  if (typeof Path2D === 'undefined') return;
  let path = modePaths.get(mode);
  if (!path) modePaths.set(mode, (path = new Path2D(PICTOGRAMS[mode].fill)));
  const unit = size / PICTOGRAM_GRID;
  ctx.save();
  ctx.translate(cx - size / 2, cy - size / 2);
  ctx.scale(unit, unit);
  ctx.fillStyle = color;
  ctx.fill(path, 'evenodd');
  ctx.restore();
}

/** El código al centro, con la letra más grande que entra en el disco. */
function paintCode(ctx: CanvasRenderingContext2D, cx: number, cy: number, inner: number, code: string, color: string): void {
  // Ancho del disco a la altura de las letras (≈ 9 px de alto).
  const room = 2 * Math.sqrt(Math.max(0, inner * inner - 4.5 * 4.5));
  let size = CODE_FONT_MAX;
  ctx.font = `700 ${size}px ${VEHICLE_CODE_FONT}`;
  const width = ctx.measureText(code).width;
  if (width > room) {
    size = Math.max(CODE_FONT_MIN, (size * room) / width);
    ctx.font = `700 ${size}px ${VEHICLE_CODE_FONT}`;
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = color;
  // Mayúsculas y números: su alto es ~0,71 del cuerpo.
  ctx.fillText(code, cx, cy + size * 0.355);
}

/** Micro centrada en (cx, cy). */
export function paintVehicleSymbol(ctx: CanvasRenderingContext2D, cx: number, cy: number, o: VehicleSymbolOptions): void {
  const c = MAP_THEME[o.theme];
  const stale = o.kind === 'gps' && o.stale;
  const hollow = o.kind === 'estimate';
  const r = o.diameter / 2;
  const edge = vehicleEdgeColor(o.theme);
  const width = vehicleEdgeWidth(o.diameter);
  ctx.save();
  ctx.lineJoin = 'round';
  traceDrop(ctx, cx, cy, r, o.bucket);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = BADGE_CONTOUR;
  ctx.stroke();
  ctx.fillStyle = edge;
  ctx.fill();
  traceDrop(ctx, cx, cy, r - width, o.bucket);
  ctx.fillStyle = stale ? staleFill(o.ink, o.theme) : o.ink;
  ctx.fill();
  let inner = r - width;
  if (hollow) {
    inner -= width;
    traceDrop(ctx, cx, cy, inner, o.bucket);
    ctx.fillStyle = c.surface;
    ctx.fill();
  }
  const mark = hollow || stale ? o.ink : edge;
  if (o.code && o.diameter >= CODE_MIN_DIAMETER) paintCode(ctx, cx, cy, inner, o.code, mark);
  else if (o.diameter >= PICTOGRAM_MIN_DIAMETER) paintMode(ctx, cx, cy, o.diameter * (hollow ? 0.56 : 0.62), o.mode ?? 'micro', mark);
  if (stale) paintStaleDot(ctx, cx, cy, o.diameter, o.bucket, o.theme);
  if (o.access) {
    const badge = accessBadgeOrigin(cx, cy, o.diameter, o.bucket);
    paintAccessSymbol(ctx, badge.x, badge.y, badge.size);
  }
  if (o.electric) {
    const badge = electricBadgeOrigin(cx, cy, o.diameter, o.access === true, o.bucket);
    paintElectricSymbol(ctx, badge.x, badge.y, badge.size, o.theme);
  }
  ctx.restore();
}

/** Punto ámbar del dato viejo: abajo a la derecha, o a la izquierda si ahí está la punta. */
function paintStaleDot(ctx: CanvasRenderingContext2D, cx: number, cy: number, diameter: number, bucket: number | null, theme: Theme): void {
  const side = bucket != null && bucket >= 5 && bucket <= 7 ? -1 : 1;
  const radius = Math.max(2, diameter * 0.14);
  const reach = (diameter / 2) * 0.74;
  ctx.beginPath();
  ctx.arc(cx + side * reach, cy + reach, radius + 1, 0, TAU);
  ctx.fillStyle = vehicleEdgeColor(theme);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx + side * reach, cy + reach, radius, 0, TAU);
  ctx.fillStyle = MAP_THEME[theme].stale;
  ctx.fill();
}
