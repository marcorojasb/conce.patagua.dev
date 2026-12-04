// Textos de las horas de la ficha de paradero, con la misma regla en
// «Próximas pasadas», «Últimas de hoy» y la frase que queda cuando ya pasó la
// última de todas las líneas: cada hora dice de dónde sale, y la que el visor
// calcula (interpolada desde la cabecera o reconstruida desde una frecuencia)
// va con «aprox.» y, si sale de otra parte, con la salida desde la cabecera.

import { formatServiceClock, type NextStopService } from '@/lib/stop-services';
import type { RouteTypeId } from '@/types/transport';

/** La hora es un cálculo del visor, no una hora publicada. */
export function isApproxPass(service: NextStopService): boolean {
  return service.origin != null || service.source === 'static-frequency';
}

// Fuera del Biotrén, la única lista salida por salida es la del operador de la 201.
function publishedSource(service: NextStopService, routeType: RouteTypeId | undefined): string {
  if (service.source === 'static-frequency') return 'estimada según frecuencia publicada';
  return routeType === 'biotren' ? 'itinerario EFE' : 'lista del operador';
}

/** «sale de Coronel 05:55 · itinerario EFE», o la fuente sola en la cabecera. */
function staticDetail(service: NextStopService, routeType: RouteTypeId | undefined, atOrigin: string): string {
  const source = publishedSource(service, routeType);
  if (!service.origin) return atOrigin + source;
  return `sale de ${service.origin.name} ${formatServiceClock(service.origin.departureMin)} · ${source}`;
}

/** Segunda línea de «Próximas pasadas». */
export function nextServiceDetail(service: NextStopService, routeType: RouteTypeId | undefined): string {
  if (service.source !== 'gtfs-window') return staticDetail(service, routeType, 'sale de aquí · ');
  const passes = service.passesInDay ?? 0;
  if (service.windowEdge === 'first') return passes > 1 ? 'primera pasada del día' : 'única pasada del día';
  if (service.windowEdge === 'last') return 'última pasada del día';
  return service.headwayMin ? 'en servicio · intervalo según el programa' : 'aprox.';
}

/** Segunda línea de «Últimas de hoy». */
export function lastServiceDetail(service: NextStopService, routeType: RouteTypeId | undefined): string {
  return service.source === 'gtfs-window' ? 'según el programa' : staticDetail(service, routeType, '');
}

/**
 * Cuando ya pasó la última de todas las líneas, con la próxima (la primera de
 * «Próximas pasadas») rotulada como su fila: «aprox.», cabecera, fuente y
 * «mañana». Si la próxima es una proyección dentro de una ventana, sin hora.
 */
export function afterLastSentence(next: NextStopService | null, routeType: RouteTypeId | undefined): string {
  const passed = 'Por aquí ya pasó la última programada de todas las líneas';
  if (!next || (next.source === 'gtfs-window' && !next.windowEdge)) return `${passed}.`;
  // Pasada la medianoche y a más de una hora, es la de mañana (igual que en la fila).
  const day = next.scheduledMin >= 1440 && next.minutesUntil >= 60 ? 'mañana ' : '';
  const clock = formatServiceClock(next.scheduledMin);
  const at = isApproxPass(next) ? `aprox. a las ${clock}` : `a las ${clock}`;
  const detail = next.source === 'gtfs-window' ? 'según el programa' : staticDetail(next, routeType, '');
  return `${passed}; la próxima pasa ${day}${at} (${detail}).`;
}
