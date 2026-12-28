// Pintado compartido del mapa: paradas, muestras de línea y la estela de una
// micro. Lo usan la red de recorridos (estilo de las paradas), el canvas de
// micros y las muestras de la leyenda y de "Micros en el mapa"
// (map-swatches.tsx): la leyenda dibuja con el mismo código que el mapa. La
// micro misma, en vehicle-symbol.ts.

import { routeStyleFor, stopStyleForZoom } from '@/components/map/route-network-diff';
import { MAP_THEME, RECHARGE_COLOR } from '@/lib/map-theme';
import { mixHex } from '@/lib/route-colors';
import type { Theme } from '@/types/transport';

const TAU = Math.PI * 2;

/** Opciones de L.CircleMarker de una parada; paintStopSymbol pinta lo mismo. */
export interface StopMarkerStyle {
  radius: number;
  weight: number;
  color: string;
  fillColor: string;
  fillOpacity: number;
  opacity: number;
}

/**
 * Parada de la red: relleno del tema y aro del color de pantalla de la línea
 * que se pinta encima (o gris neutro sin línea); la estación del Biotrén con
 * aro grueso. Atenuada al 0,25 cuando hay otro recorrido en foco.
 */
export function stopMarkerStyle(o: {
  lineColor: string | null;
  theme: Theme;
  zoom: number;
  station?: boolean;
  dim?: boolean;
}): StopMarkerStyle {
  const c = MAP_THEME[o.theme];
  const { radius, weight } = stopStyleForZoom(o.zoom, o.station);
  const opacity = o.dim ? routeStyleFor({ focus: false, dim: true }, o.theme).stopOpacity : 1;
  return { radius, weight, color: o.lineColor ?? c.neutralStop, fillColor: c.stopFill, fillOpacity: opacity, opacity };
}

/** Paradero GTFS (capa Paraderos): punto gris chico; el elegido, oscuro con aro del fondo. */
export function paraderoMarkerStyle(o: { selected: boolean; dim: boolean; theme: Theme }): StopMarkerStyle {
  const c = MAP_THEME[o.theme];
  if (o.selected) return { radius: 6, weight: 3, color: c.stopFill, fillColor: c.selection, fillOpacity: 1, opacity: 1 };
  return { radius: 3, weight: 1, color: c.neutralStop, fillColor: c.stopFill, fillOpacity: 0.86, opacity: o.dim ? 0.55 : 0.9 };
}

/** Pinta un punto como lo hace L.CircleMarker en el canvas de Leaflet (relleno, luego aro). */
export function paintCircleMarker(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  s: Pick<StopMarkerStyle, 'radius' | 'weight' | 'color' | 'fillColor' | 'fillOpacity'> & { opacity?: number },
): void {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, s.radius, 0, TAU);
  ctx.globalAlpha = s.fillOpacity;
  ctx.fillStyle = s.fillColor;
  ctx.fill();
  ctx.globalAlpha = s.opacity ?? 1;
  ctx.lineWidth = s.weight;
  ctx.strokeStyle = s.color;
  ctx.stroke();
  ctx.restore();
}

// ── Recarga BusApp ──────────────────────────────────────────────────────────
//
// Los comercios de la capa Recarga BusApp eran círculos verdes de un tamaño
// fijo: entre micros (una gota chica del color de su línea cuando no cabe) y
// paradas se leían como una micro de una línea verde. Ahora son un cuadrado de
// esquinas redondeadas, la forma de la placa del centro de atención, con borde
// neutro: el que vende la tarjeta va lleno del verde de BusApp y el que solo
// recarga, en un verde claro. Crece con el zoom, sin saltos (el pellizco lo
// dibuja cuadro a cuadro), hasta 11 px a nivel de calle; con el dedo el toque
// alcanza ~27 px a zoom 16 (canvas-hit.ts suma 8 px de tolerancia).

/** Opciones (como las de L.CircleMarker) de un comercio; `radius` es el medio lado del cuadrado. */
export interface RechargePointStyle {
  radius: number;
  weight: number;
  color: string;
  fillColor: string;
  fillOpacity: number;
}

const RECHARGE_HALF_FAR = 2.5;
const RECHARGE_HALF_STREET = 5.5;

/** Medio lado del cuadrado según el zoom (también fraccionario, a mitad de un gesto): 2,5 px hasta zoom 12, 5,5 desde 17. */
export function rechargePointHalf(zoom: number): number {
  const t = Math.min(1, Math.max(0, (zoom - 12) / 5));
  return RECHARGE_HALF_FAR + t * (RECHARGE_HALF_STREET - RECHARGE_HALF_FAR);
}

/** Estilo del comercio que vende la tarjeta (lleno) o solo la recarga (verde claro), con el mismo borde. */
export function rechargePointStyle(sellsCard: boolean, theme: Theme, zoom: number): RechargePointStyle {
  const c = MAP_THEME[theme];
  return {
    radius: rechargePointHalf(zoom),
    weight: 1.5,
    color: c.sample,
    fillColor: sellsCard ? RECHARGE_COLOR : mixHex(RECHARGE_COLOR, c.stopFill, 0.7),
    fillOpacity: 1,
  };
}

/** Agrega al trazado actual el cuadrado de esquinas redondeadas de un comercio, centrado en (cx, cy). */
export function traceRechargeSquare(ctx: CanvasRenderingContext2D, cx: number, cy: number, half: number): void {
  const r = Math.min(2, half / 2);
  const x0 = cx - half;
  const y0 = cy - half;
  const x1 = cx + half;
  const y1 = cy + half;
  ctx.moveTo(x0 + r, y0);
  ctx.arcTo(x1, y0, x1, y1, r);
  ctx.arcTo(x1, y1, x0, y1, r);
  ctx.arcTo(x0, y1, x0, y0, r);
  ctx.arcTo(x0, y0, x1, y0, r);
  ctx.closePath();
}

/** Pinta un comercio como lo dibuja la capa (relleno, luego borde): también la muestra de la leyenda. */
export function paintRechargePoint(ctx: CanvasRenderingContext2D, cx: number, cy: number, s: RechargePointStyle): void {
  ctx.save();
  ctx.beginPath();
  traceRechargeSquare(ctx, cx, cy, s.radius);
  ctx.globalAlpha = s.fillOpacity;
  ctx.fillStyle = s.fillColor;
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.lineWidth = s.weight;
  ctx.strokeStyle = s.color;
  ctx.stroke();
  ctx.restore();
}

/**
 * Parada de la red (o estación del Biotrén) con el aro de `lineColor`; el
 * paradero elegido; o, con `layer`, el punto gris de la capa Paraderos.
 */
export function paintStopSymbol(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  o: { lineColor: string; theme: Theme; zoom: number; station?: boolean; selected?: boolean; layer?: boolean },
): void {
  const s =
    o.selected || o.layer
      ? paraderoMarkerStyle({ selected: o.selected === true, dim: false, theme: o.theme })
      : stopMarkerStyle({ lineColor: o.lineColor, theme: o.theme, zoom: o.zoom, station: o.station });
  paintCircleMarker(ctx, cx, cy, s);
}

/**
 * Estela de una micro con GPS que avanzó desde su último reporte: guiones del
 * color del filo de la micro con borde del color de su línea, así se ven
 * también encima de su propio recorrido (del mismo color) y no se confunden con
 * los paraderos (aros). `trace` arma el camino (beginPath, moveTo, lineTo) y se
 * recorre dos veces: borde y guion.
 */
export function paintTrail(ctx: CanvasRenderingContext2D, trace: () => void, dot: number, color: { dash: string; ring: string }): void {
  const ring = dot + 3;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.setLineDash([dot * 1.6, ring * 1.8]);
  trace();
  ctx.lineWidth = ring;
  ctx.strokeStyle = color.ring;
  ctx.stroke();
  ctx.lineWidth = dot;
  ctx.strokeStyle = color.dash;
  ctx.stroke();
  ctx.restore();
}

/** Grosor de los guiones de la estela: un sexto de la insignia, no menos de 2,5 px. */
export function trailDotDiameter(diameter: number): number {
  return Math.max(2.5, diameter / 6);
}

/**
 * Tramo de línea como el trazado del mapa: borde del tema y línea encima, con
 * los anchos y opacidades de routeStyleFor. Sin borde (`casing: false`) es una
 * línea sola, opaca salvo que se pida otra cosa (ciclovías).
 */
export function paintLineSample(
  ctx: CanvasRenderingContext2D,
  x0: number,
  x1: number,
  y: number,
  o: {
    lineColor: string;
    theme: Theme;
    focus?: boolean;
    dash?: string;
    casing?: boolean;
    weight?: number;
    opacity?: number;
    /** Guiones planos ('butt'), como los tramos futuros; por defecto redondos. */
    cap?: CanvasLineCap;
  },
): void {
  const style = routeStyleFor({ focus: o.focus === true, dim: false }, o.theme);
  const casing = o.casing !== false;
  ctx.save();
  ctx.lineCap = o.cap ?? 'round';
  if (casing) {
    ctx.beginPath();
    ctx.moveTo(x0, y);
    ctx.lineTo(x1, y);
    ctx.globalAlpha = style.casing.opacity;
    ctx.lineWidth = style.casing.weight;
    ctx.strokeStyle = MAP_THEME[o.theme].casing;
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(x0, y);
  ctx.lineTo(x1, y);
  ctx.globalAlpha = o.opacity ?? (casing ? style.line.opacity : 1);
  ctx.lineWidth = o.weight ?? style.line.weight;
  ctx.strokeStyle = o.lineColor;
  if (o.dash) ctx.setLineDash(o.dash.split(/[\s,]+/).map(Number).filter((n) => Number.isFinite(n) && n >= 0));
  ctx.stroke();
  ctx.restore();
}
