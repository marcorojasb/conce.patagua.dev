// Textos de las horas de la ficha de paradero, con la misma regla en
// «Próximas pasadas», «Últimas de hoy» y la frase que queda cuando ya pasó la
// última de todas las líneas: la hora que el visor calcula (interpolada desde
// la cabecera o reconstruida desde una frecuencia) va con «aprox.» y, si sale
// de otra parte, con la salida desde la cabecera. De qué fuente sale cada hora
// no se repite en cada fila (pedido de Holanda, dic 2026): lo dice una vez
// «Condiciones de uso», en Fuentes de datos; solo el pase del planificador,
// que muestra una hora suelta, la nombra.
//
// «Programa por hora» dice a qué horas del día de servicio hay pasadas en el
// programa, sin contarlas: el GTFS reparte cada recorrido a intervalo fijo y
// la suma por hora no es cuántas micros pasan («Programa, no itinerario»).

import { chileClock, isChileHoliday } from '@/lib/chile-time';
import { formatServiceClock, SERVICE_DAY_START_MIN, type NextStopService } from '@/lib/stop-services';
import type { RouteTypeId } from '@/types/transport';

/** La hora es un cálculo del visor o la típica que midió el GPS, no una hora publicada. */
export function isApproxPass(service: NextStopService): boolean {
  return service.origin != null || service.source === 'static-frequency' || service.measured === true;
}

// Fuera del Biotrén, la única lista salida por salida es la del operador de la 201.
function publishedSource(service: NextStopService, routeType: RouteTypeId | undefined): string {
  if (service.source === 'static-frequency') return 'estimada según frecuencia publicada';
  return routeType === 'biotren' ? 'itinerario EFE' : 'lista del operador';
}

/**
 * «sale de Coronel 05:55», o en la cabecera «sale de aquí»: igual en
 * «Próximas pasadas», «Últimas de hoy» y la frase tras la última, con la hora
 * (y su «aprox.») siempre aparte.
 */
function staticDetail(service: NextStopService): string {
  if (!service.origin) return 'sale de aquí';
  return `sale de ${service.origin.name} ${formatServiceClock(service.origin.departureMin)}`;
}

/**
 * Las salidas que siguen a la próxima, de una lista publicada: «luego 08:46
 * y 09:01». Sin «aprox.»: valen lo mismo que la próxima, que ya lo dice.
 */
export function followingDetail(service: NextStopService): string {
  const times = (service.following ?? []).map(formatServiceClock);
  if (times.length === 0) return '';
  return `luego ${times.length === 1 ? times[0] : `${times.slice(0, -1).join(', ')} y ${times[times.length - 1]}`}`;
}

/** Segunda línea de «Próximas pasadas». */
export function nextServiceDetail(service: NextStopService): string {
  if (service.source !== 'gtfs-window') return staticDetail(service);
  const passes = service.passesInDay ?? 0;
  // Que la midió el GPS lo dice el título de la sección («con GPS»); la fila, su «aprox.».
  if (service.windowEdge === 'first') return passes > 1 ? 'primera pasada del día' : 'única pasada del día';
  if (service.windowEdge === 'last') return 'última pasada del día';
  // En servicio, la fila dice «cada ~N min» a la derecha y no necesita más.
  return service.headwayMin ? '' : 'aprox.';
}

/**
 * «Próxima» del pase del planificador, en una línea y con su fuente: «cada ~6
 * min según el programa», «08:35 · lista del operador», «08:41 · itinerario
 * EFE, paso aprox.». Del programa solo se da hora en la primera y la última
 * pasada del día, que vienen tal cual del GTFS.
 */
export function plannerNextLabel(service: NextStopService, routeType: RouteTypeId | undefined): string {
  const tomorrow = service.scheduledMin >= 1440 && service.minutesUntil >= 60 ? 'mañana ' : '';
  const clock = `${tomorrow}${formatServiceClock(service.scheduledMin)}`;
  if (service.source === 'gtfs-window') {
    const source = service.measured ? 'con GPS' : 'según el programa';
    if (service.windowEdge === 'first') return `${clock} · primera pasada del día, ${source}`;
    if (service.windowEdge === 'last') return `${clock} · última pasada del día, ${source}`;
    return service.headwayMin ? `cada ~${service.headwayMin} min según el programa` : 'según el programa';
  }
  return `${clock} · ${publishedSource(service, routeType)}${isApproxPass(service) ? ', paso aprox.' : ''}`;
}

/** Segunda línea de «Últimas de hoy»: solo si sale de otra parte. Las que midió el GPS van con «aprox.» y el título de la sección lo dice. */
export function lastServiceDetail(service: NextStopService): string {
  return service.source === 'gtfs-window' ? '' : staticDetail(service);
}

/**
 * Cuando ya pasó la última de todas las líneas, con la próxima (la primera de
 * «Próximas pasadas») rotulada como su fila: «aprox.», cabecera, fuente y
 * «mañana». Si la próxima es una proyección dentro de una ventana, sin hora.
 */
export function afterLastSentence(next: NextStopService | null, measured = false): string {
  // Con alguna última medida por el GPS, ya no son todas «programadas».
  const passed = `Por aquí ya pasó la última${measured ? '' : ' programada'} de todas las líneas`;
  if (!next || (next.source === 'gtfs-window' && !next.windowEdge)) return `${passed}.`;
  // Pasada la medianoche y a más de una hora, es la de mañana (igual que en la fila).
  const day = next.scheduledMin >= 1440 && next.minutesUntil >= 60 ? 'mañana ' : '';
  const clock = formatServiceClock(next.scheduledMin);
  const at = isApproxPass(next) ? `aprox. a las ${clock}` : `a las ${clock}`;
  const detail = next.source === 'gtfs-window' ? '' : ` (${staticDetail(next)})`;
  return `${passed}; la próxima pasa ${day}${at}${detail}.`;
}

const FIRST_SERVICE_HOUR = SERVICE_DAY_START_MIN / 60;

/** Las 24 horas de un día de servicio en orden: de las 04 a las 03 del día siguiente. */
export const SERVICE_DAY_HOURS: readonly number[] = Array.from({ length: 24 }, (_, i) => (i + FIRST_SERVICE_HOUR) % 24);

const hh = (hour: number) => String(hour).padStart(2, '0');

/**
 * Día de servicio (0 = lunes), si es festivo y hora de ahora: entre las 00:00
 * y las 04:00 sigue el día anterior, como en «Últimas de hoy».
 */
export function serviceDayHour(now: Date): { day: number; holiday: boolean; hour: number } {
  const clock = chileClock(now);
  const hour = Math.floor(clock.minutes / 60);
  const previous = hour < FIRST_SERVICE_HOUR;
  return {
    day: previous ? (clock.day + 6) % 7 : clock.day,
    holiday: isChileHoliday(now, previous ? -1 : 0),
    hour,
  };
}

/**
 * Las horas de «Programa por hora» con las pasadas por hora de un día de
 * servicio (`hourly[hora]`), como cifra: la primera y la última hora con
 * pasadas, como las celdas de la tira, con la última hasta su minuto 59 (una
 * celda «00 h» son pasadas hasta las 00:59). Las de 00 a 03 h son las de ese
 * día que pasan después de medianoche (en el GTFS, 24:xx, que STOP_FREQUENCY
 * dobla a la hora 0…3): no abren el servicio, lo cierran («06:00–00:59»).
 * Null si ese día no hay ninguna.
 */
export function scheduledHoursRange(hourly: readonly number[]): string | null {
  const on = SERVICE_DAY_HOURS.filter((hour) => (hourly[hour] ?? 0) > 0);
  if (on.length === 0) return null;
  return `${hh(on[0])}:00–${hh(on[on.length - 1])}:59`;
}

/** Nombre de una hora de la tira, sin cifras de pasadas: «08 h, ahora: hay servicio». */
export function hourPresenceLabel(hour: number, on: boolean, current: boolean): string {
  return `${hh(hour)} h${current ? ', ahora' : ''}: ${on ? 'hay servicio' : 'sin servicio'}`;
}
