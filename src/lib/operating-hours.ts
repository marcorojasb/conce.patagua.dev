// "Operando ahora" según el horario programado de cada recorrido, día por día.
//
// Cada ruta trae `serviceSpans`: los tramos del día en que hay al menos un
// viaje programado en curso (GTFS oficial DTPR para micros, itinerarios EFE
// para Biotrén). Un hueco de hasta SERVICE_GAP_TOLERANCE_MIN entre la llegada
// de un viaje y la salida del siguiente no corta el tramo: una línea cada
// 40 min sigue operando entre pasadas, pero la L1 sin trenes de 13:15 a 15:00
// queda fuera de servicio a esa hora, igual que en el itinerario.
//
// Imports relativos con extensión: scripts/sync-gtfs-official.ts usa
// `serviceSpansFromTrips` desde Node, sin el alias `@/` de Vite.

import { chileClock, isChileHoliday } from './chile-time.ts';
import type { Route, ScheduledTrip, ServiceSpan, ServiceSpans } from '../types/transport.ts';

export const SERVICE_GAP_TOLERANCE_MIN = 60;

/** Une los viajes [salida, duración] de cada día en tramos con servicio. */
export function serviceSpansFromTrips(days: ReadonlyArray<readonly ScheduledTrip[]>): ServiceSpans {
  return days.map((trips) => {
    const spans: ServiceSpan[] = [];
    for (const [start, duration] of [...trips].sort((a, b) => a[0] - b[0])) {
      const end = start + duration;
      const last = spans[spans.length - 1];
      if (last && start - last[1] <= SERVICE_GAP_TOLERANCE_MIN) last[1] = Math.max(last[1], end);
      else spans.push([start, end]);
    }
    return spans;
  });
}

function inSpans(spans: readonly ServiceSpan[] | undefined, minute: number): boolean {
  return spans?.some(([start, end]) => minute >= start && minute <= end) ?? false;
}

export function isRouteOperatingAt(route: Pick<Route, 'serviceSpans' | 'holidaySpans'>, date: Date): boolean {
  const { day, minutes } = chileClock(date);
  return isRouteOperatingAtClock(route, day, minutes, (offset) => isChileHoliday(date, offset));
}

/**
 * Lo mismo con la hora de Chile ya leída (día 0 = lunes, minutos del día) y
 * qué días son feriado (`holiday(-1)` ayer, `holiday(0)` hoy): el
 * planificador lo pregunta cientos de veces por búsqueda sin volver a Intl.
 */
export function isRouteOperatingAtClock(
  route: Pick<Route, 'serviceSpans' | 'holidaySpans'>,
  day: number,
  minutes: number,
  holiday: (offset: 0 | -1) => boolean,
): boolean {
  const spans = route.serviceSpans;
  if (!spans) return false;
  // En feriado, los recorridos con lista del operador van con la de los festivos (o el programa).
  const spansOf = (offset: 0 | -1) => (route.holidaySpans && holiday(offset) ? route.holidaySpans : spans)[(day + offset + 7) % 7];
  // Los viajes de anoche que siguen de madrugada viven en el día anterior
  // con horas sobre 24:00.
  return inSpans(spansOf(0), minutes) || inSpans(spansOf(-1), minutes + 1440);
}

export function isRouteOperatingNow(route: Pick<Route, 'serviceSpans' | 'holidaySpans'>): boolean {
  return isRouteOperatingAt(route, new Date());
}
