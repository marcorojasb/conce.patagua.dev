// Muestras de la leyenda y de "Micros en el mapa": pintadas con
// vehicle-symbol.ts y map-paint.ts, el mismo código que dibuja el mapa, y nítidas con devicePixelRatio. La
// muestra es el símbolo: si cambia el dibujo del mapa, cambia la leyenda.
// Van sobre la tierra del mapa base del tema («Micros en el mapa», el
// manual) o, dentro de `BareSwatches`, sin fondo: en la leyenda el símbolo va
// directo sobre la ficha, sin una placa gris de otro tamaño detrás de cada uno.
//
// Se pintan en un canvas fuera del documento y se muestran como <img>: cada
// <canvas> en la página era su propia capa de composición (21 con la leyenda
// abierta y las capas temáticas encendidas) y encarecía cada cuadro de zoom.

import { createContext, useContext, useMemo, type ReactNode } from 'react';
import {
  paintCircleMarker,
  paintLineSample,
  paintRechargePoint,
  paintStopSymbol,
  paintTrail,
  rechargePointStyle,
} from '@/components/map/map-paint';
import { paintVehicleSymbol, vehicleEdgeColor, vehicleRouteColor } from '@/components/map/vehicle-symbol';
import { useCurrentTheme } from '@/hooks/use-theme';
import { MAP_THEME } from '@/lib/map-theme';
import { cn } from '@/lib/utils';
import type { Theme } from '@/types/transport';

export type VehicleSymbol = 'estimate' | 'gps' | 'gpsStale';

/** Rumbo fijo de las muestras: noreste. */
const SAMPLE_BUCKET = 2;
/** Zoom al que se muestran las paradas: 12 px por fuera, como el paradero de siempre. */
const SAMPLE_STOP_ZOOM = 15;

/**
 * Gota más grande que cabe en una muestra de `size` px con la punta al
 * noreste. Para eso el disco va corrido hacia el suroeste (swatchShift).
 */
export function swatchDiameter(size: number): number {
  return Math.floor((size - 1.5) / 1.13);
}

/** Cuánto se corre el centro del disco para que la gota entera, con su punta, quede centrada. */
function swatchShift(diameter: number): number {
  return (diameter / 2) * 0.13;
}

const images = new Map<string, string>();

/** Si las muestras llevan detrás la tierra del mapa (por omisión) o van sin fondo. */
const SwatchLand = createContext(true);

/** Las muestras de adentro van sin fondo, directo sobre la superficie que las contiene (la leyenda). */
export function BareSwatches({ children }: { children: ReactNode }) {
  return <SwatchLand.Provider value={false}>{children}</SwatchLand.Provider>;
}

/**
 * Imagen de la muestra (DPR y, salvo dentro de `BareSwatches`, fondo de
 * tierra), pintada una vez por clave y guardada: `key` resume todo lo que
 * pinta `paint`.
 */
function useSwatchImage(
  width: number,
  height: number,
  theme: Theme,
  key: string,
  paint: (ctx: CanvasRenderingContext2D) => void,
): string | undefined {
  const land = useContext(SwatchLand);
  const dpr = typeof window === 'undefined' ? 1 : Math.min(3, Math.max(1, window.devicePixelRatio || 1));
  const id = `${theme}|${land ? 'land' : 'bare'}|${width}x${height}@${dpr}|${key}`;
  // `id` resume lo que pinta `paint` (y el tamaño, el tema, el fondo y el DPR).
  return useMemo(() => swatchImage(id, width, height, dpr, land ? MAP_THEME[theme].land : null, paint), [id]);
}

function swatchImage(
  id: string,
  width: number,
  height: number,
  dpr: number,
  land: string | null,
  paint: (ctx: CanvasRenderingContext2D) => void,
): string | undefined {
  const cached = images.get(id);
  if (cached !== undefined || typeof document === 'undefined') return cached;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  const ctx = canvas.getContext('2d');
  if (!ctx) return undefined;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (land) {
    ctx.fillStyle = land;
    ctx.fillRect(0, 0, width, height);
  }
  paint(ctx);
  const url = canvas.toDataURL();
  images.set(id, url);
  return url;
}

/**
 * Micro como la dibuja el mapa, con rumbo noreste: en el gris de ejemplo o, con
 * `line`, en el color de una línea y con su código si cabe.
 */
export function VehicleSwatch({
  kind,
  line,
  size = 20,
  className,
}: {
  kind: VehicleSymbol;
  line?: { code: string; color: string };
  size?: number;
  className?: string;
}) {
  const theme = useCurrentTheme();
  const diameter = swatchDiameter(size);
  const shift = swatchShift(diameter);
  const src = useSwatchImage(size, size, theme, line ? `${kind}|${line.code}|${line.color}` : kind, (ctx) =>
    paintVehicleSymbol(ctx, size / 2 - shift, size / 2 + shift, {
      kind: kind === 'estimate' ? 'estimate' : 'gps',
      stale: kind === 'gpsStale',
      ink: line ? vehicleRouteColor(line.color, theme, diameter) : MAP_THEME[theme].sample,
      diameter,
      bucket: SAMPLE_BUCKET,
      theme,
      code: line?.code,
    }),
  );
  return (
    <img
      src={src}
      alt=""
      draggable={false}
      aria-hidden
      data-vehicle-symbol={kind}
      className={cn('block shrink-0 rounded-md', className)}
      style={{ width: size, height: size }}
    />
  );
}

/** Estela de una micro con GPS que avanzó desde su último reporte, como en el mapa (paintTrail). */
export function TrailSwatch({ width = 26, height = 10, className }: { width?: number; height?: number; className?: string }) {
  const theme = useCurrentTheme();
  const src = useSwatchImage(width, height, theme, 'trail', (ctx) =>
    paintTrail(
      ctx,
      () => {
        ctx.beginPath();
        ctx.moveTo(3, height / 2);
        ctx.lineTo(width - 3, height / 2);
      },
      3,
      { dash: vehicleEdgeColor(theme), ring: MAP_THEME[theme].sample },
    ),
  );
  return (
    <img
      src={src}
      alt=""
      draggable={false}
      aria-hidden
      className={cn('block shrink-0', className)}
      style={{ width, height }}
    />
  );
}

/**
 * Parada de la red (o estación del Biotrén, aro grueso) con el aro de `color`
 * (color de pantalla ya resuelto; por defecto, la línea de ejemplo del tema),
 * o con `layer` el punto gris de la capa Paraderos.
 */
export function StopSwatch({
  station = false,
  layer = false,
  color,
  size = 20,
  className,
}: {
  station?: boolean;
  layer?: boolean;
  color?: string;
  size?: number;
  className?: string;
}) {
  const theme = useCurrentTheme();
  const lineColor = color ?? MAP_THEME[theme].sample;
  const src = useSwatchImage(size, size, theme, `${station}|${layer}|${lineColor}`, (ctx) =>
    paintStopSymbol(ctx, size / 2, size / 2, { lineColor, theme, zoom: SAMPLE_STOP_ZOOM, station, layer }),
  );
  return (
    <img
      src={src}
      alt=""
      draggable={false}
      aria-hidden
      className={cn('block shrink-0 rounded-md', className)}
      style={{ width: size, height: size }}
    />
  );
}

/**
 * Tramo de línea como el trazado del mapa (borde del tema y línea). `color`
 * es el color de pantalla ya resuelto (displayRouteColor); por defecto, la
 * línea de ejemplo del tema.
 */
export function LineSwatch({
  color,
  dash,
  casing = true,
  weight,
  cap,
  width = 20,
  height = 8,
  className,
}: {
  color?: string;
  dash?: string;
  casing?: boolean;
  weight?: number;
  cap?: CanvasLineCap;
  width?: number;
  height?: number;
  className?: string;
}) {
  const theme = useCurrentTheme();
  const lineColor = color ?? MAP_THEME[theme].sample;
  const src = useSwatchImage(width, height, theme, `${lineColor}|${dash}|${casing}|${weight}|${cap}`, (ctx) =>
    paintLineSample(ctx, 4, width - 4, height / 2, { lineColor, theme, dash, casing, weight, cap }),
  );
  return (
    <img
      src={src}
      alt=""
      draggable={false}
      aria-hidden
      className={cn('block shrink-0 rounded-sm', className)}
      style={{ width, height }}
    />
  );
}

/** Punto como un L.CircleMarker del mapa (p. ej. schoolMarkerStyle de la capa Educación). */
export function CircleMarkerSwatch({
  style,
  size = 14,
  className,
}: {
  style: Parameters<typeof paintCircleMarker>[3];
  size?: number;
  className?: string;
}) {
  const theme = useCurrentTheme();
  const key = `${style.radius}|${style.weight}|${style.color}|${style.fillColor}|${style.fillOpacity}`;
  const src = useSwatchImage(size, size, theme, key, (ctx) => paintCircleMarker(ctx, size / 2, size / 2, style));
  return (
    <img
      src={src}
      alt=""
      draggable={false}
      aria-hidden
      className={cn('block shrink-0 rounded-sm', className)}
      style={{ width: size, height: size }}
    />
  );
}

/** Comercio de Recarga BusApp, con el mismo dibujo y tamaño que en el mapa a zoom 15. */
export function RechargePointSwatch({ sellsCard, size = 14, className }: { sellsCard: boolean; size?: number; className?: string }) {
  const theme = useCurrentTheme();
  const style = rechargePointStyle(sellsCard, theme, 15);
  const src = useSwatchImage(size, size, theme, `recharge|${sellsCard}`, (ctx) => paintRechargePoint(ctx, size / 2, size / 2, style));
  return (
    <img
      src={src}
      alt=""
      draggable={false}
      aria-hidden
      className={cn('block shrink-0 rounded-sm', className)}
      style={{ width: size, height: size }}
    />
  );
}

/**
 * Pin del mapa (terminal, lugar, corredor) con el mismo HTML y CSS que su
 * marcador (terminalPinHtml, poiPinHtml, corridorPinHtml), reducido.
 */
export function PinSwatch({ html, scale = 0.8, className }: { html: string; scale?: number; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn('pointer-events-none grid shrink-0 place-items-center [&>div]:shadow-none', className)}
      style={{ transform: `scale(${scale})` }}
      // HTML fijo del propio visor (map-markers.tsx, pin-html.ts), sin datos de terceros.
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
