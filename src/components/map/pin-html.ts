// HTML de los pines DOM del mapa: terminal, aeropuerto, lugar, feria libre, centro de recarga, paradero
// de «Cerca de ti», puntos del planificador, el código de la línea sobre un viaje del
// planificador, la cabecera de la línea abierta y llegada de un corredor interurbano. Sin Leaflet ni datos GTFS, así lo
// pueden usar el mapa (map-markers.tsx, recharge-layer.tsx, journey-layer.tsx), la leyenda y el
// manual de normas gráficas del wiki (map-swatches.tsx → PinSwatch). Los estilos
// están en src/index.css (.terminal-marker, .poi-marker, .nearby-stop-pin,
// .planner-pin, .journey-line-pin, .line-end, .interurban-pin).

import { pictogramSvg } from '@/brand/pictograms';
import type { EndSide } from '@/lib/end-names';
import { FERIA_COLOR, POI_COLOR, RECHARGE_COLOR } from '@/lib/map-theme';
import { routeColorVars } from '@/lib/route-colors';
import type { PoiCategory } from '@/types/transport';

// Lugares que no son de transporte: íconos Lucide (grilla 24, trazo 2), no
// pictogramas propios. wallpaper.ts repite estos trazados y wallpaper.test.ts
// comprueba que sigan iguales.
const POI_SVG: Record<PoiCategory, string> = {
  hospital:
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.29 1.51 4.04 3 5.5l7 7Z"/><path d="M3.22 12H9.5l.5-1 2 4.5 2-7 1.5 3.5h5.27"/></svg>',
  university:
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 10v6M2 10l10-5 10 5-10 5z"/><path d="M6 12v5c3 3 9 3 12 0v-5"/></svg>',
  college:
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 10v6M2 10l10-5 10 5-10 5z"/><path d="M6 12v5c3 3 9 3 12 0v-5"/></svg>',
  mall: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>',
};

export const POI_LABEL: Record<PoiCategory, string> = {
  hospital: 'Hospital o clínica',
  university: 'Universidad',
  college: 'Instituto o CFT',
  mall: 'Centro comercial',
};

/** Pin de terminal: tinta con el pictograma propio «terminal». */
export function terminalPinHtml(active: boolean): string {
  return `<div class="terminal-marker${active ? ' is-active' : ''}">${pictogramSvg('terminal')}</div>`;
}

/** Pin del aeropuerto: el de un terminal (placa de tinta) con el pictograma «aeropuerto». */
export function airportPinHtml(active: boolean): string {
  return `<div class="terminal-marker${active ? ' is-active' : ''}" data-airport>${pictogramSvg('aeropuerto')}</div>`;
}

/** Pin de lugar (hospital, universidad…): círculo del color de su categoría. */
export function poiPinHtml(category: PoiCategory, active: boolean): string {
  return `<div class="poi-marker${active ? ' is-active' : ''}" style="--poi-bg:${POI_COLOR[category]};--poi-fg:#fff">${POI_SVG[category]}</div>`;
}

/**
 * Establecimiento elegido de Salud o Educación (la ficha de lugar abierta): el
 * pin de un lugar en el color de su punto en la capa, así se ve aunque la
 * capa esté apagada.
 */
export function layerPlacePinHtml(icon: 'health' | 'education', color: string): string {
  const svg = icon === 'health' ? POI_SVG.hospital : POI_SVG.university;
  return `<div class="poi-marker is-active" data-selected-place style="--poi-bg:${color};--poi-fg:#fff">${svg}</div>`;
}

/** Lucide «Store» (un puesto con toldo): las ferias libres. */
const FERIA_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m2 7 4.41-4.41A2 2 0 0 1 7.83 2h8.34a2 2 0 0 1 1.42.59L22 7"/><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><path d="M15 22v-4a2 2 0 0 0-2-2h-2a2 2 0 0 0-2 2v4"/><path d="M2 7h20"/><path d="M22 7v3a2 2 0 0 1-2 2a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 16 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 12 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 8 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 4 12a2 2 0 0 1-2-2V7"/></svg>';

/** Feria libre de hoy: círculo del verde de feria (el de claro en los dos temas, como los lugares) con un puesto. */
export function feriaPinHtml(): string {
  return `<div class="poi-marker" data-feria-pin style="--poi-bg:${FERIA_COLOR.light};--poi-fg:#fff">${FERIA_SVG}</div>`;
}

/** Centro de recarga de la tarjeta: placa (esquinas redondeadas) con el pictograma «recarga». */
export function rechargeCenterPinHtml(): string {
  return `<div class="poi-marker" data-recharge-center style="--poi-bg:${RECHARGE_COLOR};--poi-fg:#fff;border-radius:6px">${pictogramSvg('recarga')}</div>`;
}

/** Paradero cercano de «Cerca de ti», con los minutos a pie. */
export function nearbyStopPinHtml(minutes: number): string {
  return `<div class="nearby-stop-pin"><span class="nearby-stop-dot"></span>${minutes} min</div>`;
}

export type PlannerPinLabel = 'A' | 'B' | 'M';

/** Color de los puntos del planificador: A y B con los tokens --origin y --destination. */
export function plannerPinColor(label: PlannerPinLabel): string {
  return label === 'A' ? 'hsl(var(--origin))' : label === 'B' ? 'hsl(var(--destination))' : '#7C3AED';
}

/** Gota del planificador: A (origen), B (destino) o M (punto medio). */
export function plannerPinHtml(label: PlannerPinLabel): string {
  return `<div class="planner-pin" style="--pin-bg:${plannerPinColor(label)}">${label}</div>`;
}

/**
 * El código de una línea sobre su trecho del viaje abierto del planificador:
 * la insignia chica del visor (el color de la píldora de cada tema), con un
 * borde del color de la ficha que la despega del trazo.
 */
export function journeyLinePinHtml(code: string, color: string): string {
  const name = code.replace(/[<>&"]/g, '');
  const vars = Object.entries(routeColorVars(color))
    .map(([key, value]) => `${key}:${value}`)
    .join(';');
  return `<div class="journey-line-pin" style="${vars}" data-planner-journey-line="${name}">${name}</div>`;
}

/** Cabecera de la línea abierta: el anillo de una estación en el color del trazado. */
export function lineEndDotHtml(color: string): string {
  return `<div class="line-end" style="--line:${color}"><span class="line-end-dot"></span></div>`;
}

/** Y su nombre, el del letrero, en una placa del color del fondo al lado que la línea deja libre. */
export function lineEndNameHtml(name: string, color: string, side: EndSide): string {
  const text = name.replace(/[<>&"]/g, '');
  return `<div class="line-end" data-line-end="${text}" data-side="${side}" style="--line:${color}"><span class="line-end-name">${text}</span></div>`;
}

/** Ancho de la placa del nombre (Inter 600 de 12 px, ~6,6 px por letra, y sus márgenes): solo para ver si cabe. */
export function lineEndNameWidth(name: string): number {
  return Math.ceil(16 + name.length * 6.6);
}

/** Ancho del pin de un corredor: pictograma, nombre del pueblo y márgenes (Inter 600 de 12 px, ~7 px por letra). */
export function corridorPinWidth(destination: string): number {
  return Math.ceil(36 + destination.length * 7.2);
}

/**
 * Llegada de un corredor interurbano sin GTFS: placa neutra (zinc-600, texto
 * blanco 7,7:1) con el pictograma «interurbano» y el pueblo al que va. Nunca
 * el color de una línea con recorrido oficial.
 */
export function corridorPinHtml(destination: string, active: boolean): string {
  const name = destination.replace(/[<>&"]/g, '');
  return `<div class="interurban-pin${active ? ' is-active' : ''}">${pictogramSvg('interurbano')}<span>${name}</span></div>`;
}
