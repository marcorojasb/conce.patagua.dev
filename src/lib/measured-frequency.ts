// Cada cuánto pasan las micros según el GPS (/api/frequency), listo para las
// fichas: por sentido, los minutos entre micros en cada hora, el más corto y
// el más largo de un grupo de horas y las horas que se dibujan en la tira del
// día. La medición por hora del /service del recolector vale tal cual; las
// franjas de los tiempos de viaje (6 horas de madrugada en una) solo dentro
// del horario de servicio del sentido, porque fuera de él repetirían la franja
// donde no pasa ninguna micro.

import type { MeasuredStopEdges } from '@/lib/stop-services';
import type { MeasuredFrequency } from '@/realtime/frequency';

const DAY_MIN = 1440;

/** Clave de un sentido en la medición: «30QE#0». */
export function directionKey(code: string, directionId: 0 | 1): string {
  return `${code}#${directionId}`;
}

const toMinutes = (seconds: number | undefined) => (seconds && seconds > 0 ? Math.max(1, Math.round(seconds / 60)) : null);

/** Minutos entre micros en cada hora de reloj (0 a 23); null sin dato. Null si el sentido no tiene medición. */
export function headwayByHour(frequency: MeasuredFrequency | null, key: string): (number | null)[] | null {
  const direction = frequency?.directions.get(key);
  if (!direction) return null;
  const hours = direction.h.map((seconds) => toMinutes(seconds));
  return hours.some((minutes) => minutes != null) ? hours : null;
}

/**
 * Horas de reloj de un horario de servicio, de la primera a la última salida
 * (en minutos del día de servicio; la última puede pasar de 1440): 05:00 a
 * 21:30 son las horas 5 a 21.
 */
export function hoursBetween(first: number, last: number): number[] {
  const out: number[] = [];
  for (let hour = Math.floor(first / 60); hour <= Math.floor(last / 60) && out.length < 24; hour++) out.push(hour % 24);
  return out;
}

/**
 * Horas con micros medidas de un sentido. Con la medición por hora, las que
 * tienen dato; con las franjas, las que tienen dato dentro de `window` (su
 * horario de servicio, [primera, última] en minutos del día de servicio).
 */
export function measuredHours(
  frequency: MeasuredFrequency | null,
  key: string,
  window: readonly [first: number, last: number] | null,
): number[] {
  const byHour = headwayByHour(frequency, key);
  if (!byHour || !frequency) return [];
  const candidates =
    frequency.source === 'travel-times' && window ? hoursBetween(window[0], window[1]) : serviceDayOrder();
  return candidates.filter((hour) => byHour[hour] != null);
}

/** Las horas de un día de servicio, de las 04 a las 03. */
function serviceDayOrder(): number[] {
  return Array.from({ length: 24 }, (_, i) => (i + 4) % 24);
}

export interface MinutesRange {
  min: number;
  max: number;
}

/** El intervalo más corto y el más largo de esos sentidos en esas horas; null sin dato en ninguna. */
export function headwayRange(
  frequency: MeasuredFrequency | null,
  keys: readonly string[],
  hours: readonly number[],
): MinutesRange | null {
  return rangeOf(frequency, keys, hours, 'h');
}

/** La espera media más corta y la más larga de esos sentidos en esas horas. */
export function waitRange(
  frequency: MeasuredFrequency | null,
  keys: readonly string[],
  hours: readonly number[],
): MinutesRange | null {
  return rangeOf(frequency, keys, hours, 'w');
}

function rangeOf(
  frequency: MeasuredFrequency | null,
  keys: readonly string[],
  hours: readonly number[],
  field: 'h' | 'w',
): MinutesRange | null {
  let min = Infinity;
  let max = -Infinity;
  for (const key of keys) {
    const direction = frequency?.directions.get(key);
    if (!direction) continue;
    for (const hour of hours) {
      const minutes = toMinutes(direction[field][hour]);
      if (minutes == null) continue;
      min = Math.min(min, minutes);
      max = Math.max(max, minutes);
    }
  }
  return Number.isFinite(min) ? { min, max } : null;
}

/**
 * Sentidos que a la hora `hour` tienen micros medidas dentro de su horario
 * (measuredHours): los que valen para decir «ahora». Cada sentido va con su
 * horario de ese día.
 */
export function keysMeasuredAt(
  frequency: MeasuredFrequency | null,
  directions: readonly { key: string; window: readonly [number, number] | null }[],
  hour: number,
): string[] {
  return directions.filter(({ key, window }) => measuredHours(frequency, key, window).includes(hour)).map(({ key }) => key);
}

/** Minuto del día de servicio en que empieza una hora de reloj: las 00 a 03 son las de después de medianoche. */
export function serviceHourStart(hour: number): number {
  return (hour < 4 ? hour + 24 : hour) * 60;
}

/** Minuto de reloj de hoy pasado a minuto del día de servicio (de 00:00 a 03:59, del día anterior). */
export function serviceMinute(clockMinutes: number): number {
  return clockMinutes < 4 * 60 ? clockMinutes + DAY_MIN : clockMinutes;
}

const DAY_NOUN: Readonly<Record<0 | 1 | 2, readonly [string, string]>> = {
  0: ['día hábil', 'días hábiles'],
  1: ['sábado', 'sábados'],
  2: ['domingo o festivo', 'domingos o festivos'],
};

/** «3 días hábiles», «1 sábado»: los días medidos de ese tipo. */
export function measuredDaysLabel(frequency: Pick<MeasuredFrequency, 'dayType' | 'days'>): string {
  const [one, many] = DAY_NOUN[frequency.dayType];
  return `${frequency.days} ${frequency.days === 1 ? one : many}`;
}

/** Minutos de holgura de los chequeos de la primera y la última pasada medidas. */
const EDGE_SLACK_MIN = 10;

/**
 * Primera y última pasada típicas de un sentido por un paradero (`stopId` del
 * visor, «gtfs-stop-37520»), en minutos desde las 00:00 del día de servicio.
 * Cada una vale solo si calza con el resto del sentido:
 * - entraron días suficientes (al menos 2 y la mitad de los días medidos, la
 *   misma vara con que el recolector da una hora), aquí y en los dos
 *   paraderos vecinos;
 * - los dos vecinos dan casi la misma hora (están a uno o dos minutos):
 *   descarta las puntas del sentido, donde no hay vecino de un lado, y los
 *   saltos donde la medición cambia de micro;
 * - respeta el orden del recorrido: la última micro que se vio antes en el
 *   sentido pasa por aquí después, y la primera que se vio más adelante pasó
 *   por aquí antes. Si no, el GPS no vio aquí esa micro (en el último viaje
 *   suele apagarse antes del final del recorrido).
 * Si el sentido pasa dos veces por el paradero, la más temprana y la más
 * tarde de las que valen. Null sin ninguna.
 */
export function measuredStopEdges(frequency: MeasuredFrequency | null, key: string, stopId: string): MeasuredStopEdges | null {
  const stops = frequency?.directions.get(key)?.stops;
  if (!frequency || !stops) return null;
  const code = stopId.replace(/^gtfs-stop-/, '');
  const count = stops.ids.length;
  const at = (list: readonly (number | null)[], i: number): number | null => {
    if (i < 0 || i >= count) return null;
    const days = stops.days[i] ?? 0;
    return days >= 2 && days * 2 >= frequency.days ? (list[i] ?? null) : null;
  };
  const fits = (list: readonly (number | null)[], i: number, order: (other: number, own: number, j: number) => boolean) => {
    const own = at(list, i);
    if (own == null) return null;
    for (const j of [i - 1, i + 1]) {
      const near = at(list, j);
      if (near == null || Math.abs(near - own) > EDGE_SLACK_MIN) return null;
    }
    for (let j = 0; j < count; j++) {
      const other = at(list, j);
      if (j !== i && other != null && !order(other, own, j)) return null;
    }
    return own;
  };
  let first: number | null = null;
  let last: number | null = null;
  stops.ids.forEach((id, i) => {
    if (id !== code) return;
    // Más adelante (j > i), la primera no pasa antes que aquí; más atrás (j < i), la última no pasa después.
    const f = fits(stops.first, i, (other, own, j) => j < i || other >= own - EDGE_SLACK_MIN);
    const l = fits(stops.last, i, (other, own, j) => j > i || other <= own + EDGE_SLACK_MIN);
    if (f != null) first = first == null ? f : Math.min(first, f);
    if (l != null) last = last == null ? l : Math.max(last, l);
  });
  return first == null && last == null ? null : { first, last };
}
