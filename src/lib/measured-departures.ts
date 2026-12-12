// Salidas de las micros estimadas del mapa (los sentidos sin GPS) al intervalo que
// midió el GPS (/api/frequency). El programa de la DTPR pide en día hábil
// micros unas 2,5 veces más seguidas que las que pasan; donde el GPS midió
// cada cuánto pasan, las salidas de ese sentido se rehacen con ese intervalo,
// alineadas a la mitad del viaje: el intervalo de una hora es el de las micros
// que en esa hora van por el recorrido, y una micro va por la mitad cuando
// lleva media duración. Cada viaje dura lo que el programa a esa hora. Las
// horas sin medición quedan sin salidas, como en la tira de Horarios; con las
// franjas de los tiempos de viaje, solo dentro del horario de servicio del día.
// Una hora sin medición porque la app casi siempre dio el sentido sin GPS
// (`a` ≥ NO_GPS_HOUR_PCT) no es una hora sin micros: ahí quedan las salidas
// del programa. Los sentidos sin medición y los días con lista del operador
// (la 201) quedan como estaban.

import { hoursBetween } from '@/lib/measured-frequency';
import { NO_GPS_HOUR_PCT, type MeasuredFrequency } from '@/realtime/frequency';
import type { TravelDayType } from '@/realtime/travel-times';
import type { RouteSchedule, ScheduledTrip } from '@/types/transport';

/** El día de servicio va de las 04:00 a las 04:00 del día siguiente. */
const SERVICE_START = 4 * 60;
const SERVICE_END = SERVICE_START + 1440;

/** Días de la semana (0 lunes) de cada tipo de día del recolector. */
export const WEEKDAYS_OF_DAY_TYPE: Readonly<Record<TravelDayType, readonly number[]>> = {
  0: [0, 1, 2, 3, 4],
  1: [5],
  2: [6],
};

/** Hora de reloj (0 a 23) de un minuto del día de servicio, que puede pasar de 1440. */
const clockHour = (minute: number) => Math.floor((minute % 1440) / 60);

/**
 * Salidas a partir de los intervalos medidos por hora de reloj (segundos; 0 =
 * sin dato) y las duraciones del programa de ese día; `hours`, si viene, son
 * las únicas horas que valen. En las horas de `programHours` sin intervalo
 * medido van las salidas del programa cuya mitad del viaje cae en esa hora
 * (horas que el GPS no pudo medir). Null si no queda ninguna salida (el
 * sentido sigue con su programa).
 */
export function measuredDepartures(
  headwaySeconds: readonly number[],
  program: readonly ScheduledTrip[],
  hours: ReadonlySet<number> | null = null,
  programHours: ReadonlySet<number> | null = null,
): ScheduledTrip[] | null {
  if (program.length === 0) return null;
  const byStart = [...program].sort((a, b) => a[0] - b[0]);
  const durationNear = (minute: number): number => {
    let best = byStart[0];
    for (const trip of byStart) {
      if (Math.abs(trip[0] - minute) < Math.abs(best[0] - minute)) best = trip;
      else if (trip[0] > minute) break;
    }
    return best[1];
  };
  const counts = (hour: number) => headwaySeconds[hour] > 0 && (hours == null || hours.has(hour));
  const out: ScheduledTrip[] = [];
  // Cursor en la mitad del viaje: avanza el intervalo de su hora y salta las horas sin medición.
  let middle = SERVICE_START;
  while (middle < SERVICE_END) {
    const hour = clockHour(middle);
    if (!counts(hour)) {
      middle = (Math.floor(middle / 60) + 1) * 60;
      continue;
    }
    const duration = durationNear(middle - durationNear(middle) / 2);
    const start = Math.round(middle - duration / 2);
    if (start >= SERVICE_START && (out.length === 0 || start > out[out.length - 1][0])) out.push([start, duration]);
    middle += headwaySeconds[hour] / 60;
  }
  if (programHours && programHours.size > 0) {
    const kept = byStart.filter(([start, duration]) => {
      const hour = clockHour(start + duration / 2);
      return programHours.has(hour) && !counts(hour) && (hours == null || hours.has(hour));
    });
    if (kept.length > 0) {
      const merged = [...out, ...kept].sort((a, b) => a[0] - b[0]);
      return merged.filter((trip, i) => i === 0 || trip[0] > merged[i - 1][0]);
    }
  }
  return out.length > 0 ? out : null;
}

/** Horas de reloj que el GPS no pudo medir porque la app casi siempre dio el sentido sin GPS. */
export function hoursWithoutGps(a: readonly number[] | undefined, headwaySeconds: readonly number[]): Set<number> | null {
  if (!a) return null;
  const out = new Set<number>();
  a.forEach((pct, hour) => {
    if (pct >= NO_GPS_HOUR_PCT && !(headwaySeconds[hour] > 0)) out.add(hour);
  });
  return out.size > 0 ? out : null;
}

/**
 * Copia del índice de horarios con las salidas medidas en los días de
 * `frequency.dayType` (en `weekdays`, los de la semana de ese tipo; en un
 * índice de feriados, los siete). `codeOf` da la clave de la medición
 * («30QE#0») de una clave del índice («<routeId>#0»); `skip`, las claves que
 * no se tocan (las que tienen lista del operador). No muta nada.
 */
export function withMeasuredFrequency(
  index: Readonly<Record<string, RouteSchedule>>,
  frequency: MeasuredFrequency,
  codeOf: (scheduleKey: string) => string | null,
  weekdays: readonly number[],
  skip: ReadonlySet<string>,
): Record<string, RouteSchedule> {
  const out: Record<string, RouteSchedule> = { ...index };
  for (const [key, schedule] of Object.entries(index)) {
    if (skip.has(key)) continue;
    const code = codeOf(key);
    const measured = code ? frequency.directions.get(code) : undefined;
    if (!measured || !measured.h.some((seconds) => seconds > 0)) continue;
    let next: RouteSchedule | null = null;
    for (const day of weekdays) {
      const program = schedule[day] ?? [];
      const hours = frequency.source === 'travel-times' ? windowHours(program) : null;
      const trips = measuredDepartures(measured.h, program, hours, hoursWithoutGps(measured.a, measured.h));
      if (!trips) continue;
      next ??= [...schedule] as RouteSchedule;
      next[day] = trips;
    }
    if (next) out[key] = next;
  }
  return out;
}

/** Horas de reloj de la primera a la última salida del programa del día. */
function windowHours(program: readonly ScheduledTrip[]): Set<number> {
  if (program.length === 0) return new Set();
  let first = Infinity;
  let last = -Infinity;
  for (const [start] of program) {
    first = Math.min(first, start);
    last = Math.max(last, start);
  }
  return new Set(hoursBetween(first, last));
}
