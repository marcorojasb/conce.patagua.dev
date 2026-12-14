// "Operando ahora" según el horario programado de cada recorrido, día por día,
// más las horas en que el GPS ve correr la línea.
//
// Cada ruta trae `serviceSpans`: los tramos del día en que hay al menos un
// viaje programado en curso (GTFS oficial DTPR para micros, itinerarios EFE
// para Biotrén). Un hueco de hasta SERVICE_GAP_TOLERANCE_MIN entre la llegada
// de un viaje y la salida del siguiente no corta el tramo: una línea cada
// 40 min sigue operando entre pasadas, pero la L1 sin trenes de 13:15 a 15:00
// queda fuera de servicio a esa hora, igual que en el itinerario.
//
// El programa (DTPR 2025, vencido) y las horas de Transapp no siempre calzan
// con la calle: en domingo y festivo (mediana de 3 días al 14-12-2026), de 21
// a 23 h, entre 12 y 15 líneas tenían micros con GPS fuera de su programa. Por eso una línea también opera
// mientras el GPS la ve correr en los días de ese tipo (`setMeasuredServiceSpans`,
// de la primera a la última micro: src/lib/measured-edges.ts). Solo suma: que
// el GPS no vea micros no la saca de servicio, porque una micro puede andar sin
// GPS.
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

/** Tipo de día del recolector: 0 hábil, 1 sábado, 2 domingo o festivo. */
export type MeasuredDayType = 0 | 1 | 2;

/**
 * Horas en que el GPS ve correr cada línea (por código, «30QE»), en minutos
 * desde las 00:00 de un día de servicio de ese tipo (de 04:00 a 04:00: de
 * madrugada pasan de 1440); null sin medición de ese tipo de día.
 */
export type MeasuredSpansOf = (dayType: MeasuredDayType) => ReadonlyMap<string, readonly ServiceSpan[]> | null;

let measuredSpansOf: MeasuredSpansOf = () => null;

/** De dónde salen las horas medidas (la frecuencia del recolector ya cargada). */
export function setMeasuredServiceSpans(source: MeasuredSpansOf): void {
  measuredSpansOf = source;
}

/** El día de servicio empieza a las 04:00, como cuenta el recolector. */
const SERVICE_DAY_START_MIN = 4 * 60;

function measuredAt(code: string | undefined, day: number, minutes: number, holiday: (offset: 0 | -1) => boolean): boolean {
  if (!code) return false;
  const offset = minutes < SERVICE_DAY_START_MIN ? -1 : 0;
  const serviceDay = (day + offset + 7) % 7;
  const dayType: MeasuredDayType = serviceDay === 6 || holiday(offset) ? 2 : serviceDay === 5 ? 1 : 0;
  return inSpans(measuredSpansOf(dayType)?.get(code), minutes - offset * 1440);
}

type OperatingRoute = Pick<Route, 'serviceSpans' | 'holidaySpans'> & { code?: string };

export function isRouteOperatingAt(route: OperatingRoute, date: Date): boolean {
  const { day, minutes } = chileClock(date);
  return isRouteOperatingAtClock(route, day, minutes, (offset) => isChileHoliday(date, offset));
}

/**
 * Lo mismo con la hora de Chile ya leída (día 0 = lunes, minutos del día) y
 * qué días son feriado (`holiday(-1)` ayer, `holiday(0)` hoy): el
 * planificador lo pregunta cientos de veces por búsqueda sin volver a Intl.
 */
export function isRouteOperatingAtClock(
  route: OperatingRoute,
  day: number,
  minutes: number,
  holiday: (offset: 0 | -1) => boolean,
): boolean {
  const spans = route.serviceSpans;
  if (!spans) return false;
  if (measuredAt(route.code, day, minutes, holiday)) return true;
  // En feriado, los recorridos con lista del operador van con la de los festivos (o el programa).
  const spansOf = (offset: 0 | -1) => (route.holidaySpans && holiday(offset) ? route.holidaySpans : spans)[(day + offset + 7) % 7];
  // Los viajes de anoche que siguen de madrugada viven en el día anterior
  // con horas sobre 24:00.
  return inSpans(spansOf(0), minutes) || inSpans(spansOf(-1), minutes + 1440);
}

export function isRouteOperatingNow(route: OperatingRoute): boolean {
  return isRouteOperatingAt(route, new Date());
}
