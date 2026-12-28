// Salidas de las micros estimadas del mapa (los sentidos sin GPS) con lo que
// midió el GPS (/api/frequency). El programa de la DTPR (2025, vencido) pide en
// día hábil micros unas 2,2 veces más seguidas que las que pasan y viajes que
// duran otra cosa: con el intervalo medido y la duración del programa el mapa
// ponía 1,3 veces las micros que el GPS ve (mediana, hábiles del 14 al 18 dic
// 2026), casi todo por la duración.
//
// - Donde el GPS midió cada cuánto pasan, las salidas de ese sentido se
//   rehacen con lo medido, alineadas a la mitad del viaje: el intervalo de
//   una hora es el de las micros que en esa hora van por el recorrido, y una
//   micro va por la mitad cuando lleva media duración. Cada viaje dura lo que
//   midió el GPS para esa hora (`t`, por la hora de la mitad del viaje); sin
//   eso, lo del programa por la corrección del sentido (o de la red). Con las
//   micros que andan a la vez (`r`), sale una cada duración ÷ r (ley de
//   Little): el intervalo mediano, con micros apelotonadas, es más corto que el
//   medio, y en uno de cada diez sentidos y horas el mapa ponía 1,21 veces o
//   más las que el GPS ve (con r, 1,05; hábiles del 14 al 18 dic 2026). Entre
//   una hora y la siguiente el cursor gasta lo que queda del intervalo con el
//   ritmo de cada hora, así una hora con pocas micros no se salta las
//   siguientes.
// - Las horas sin intervalo quedan sin salidas, como en la tira de Horarios;
//   con las franjas de los tiempos de viaje, solo dentro del horario de
//   servicio del día. Con el horario medido del sentido (de la primera a la
//   última micro, measuredDirectionWindow), en la hora en que empieza o
//   termina el servicio las micros andan solo en una parte de la hora (sin
//   eso, a las 5 y a las 23 el mapa ponía 3 a 5 veces las que ve el GPS): con
//   `r`, que es el promedio de la hora entera, las micros de esa hora se
//   juntan en la parte con servicio y la mitad de cada viaje cae dentro; sin
//   `r`, ningún viaje sale antes de la primera ni llega después de la última. Una hora sin intervalo porque la app casi siempre dio
//   el sentido sin GPS (`a` ≥ NO_GPS_HOUR_PCT) no es una hora sin micros: ahí
//   va el programa corregido.
// - Programa corregido: el intervalo del programa a esa hora por cuánto más
//   espaciadas pasan de verdad, y su duración por cuánto más corto o largo es
//   el viaje de verdad (`ProgramRatio`). La corrección es la del mismo
//   sentido si el GPS la midió en OWN_RATIO_HOURS horas o más; si no, la
//   mediana de la red a esa hora (de los sentidos que `corrects` deja). Nunca
//   pone más salidas que el programa: solo las espacia.
// - Un sentido que el GPS nunca midió (la 302 y la 304, que la fuente no
//   sigue, y los que nunca tuvieron un intervalo) va todo el día con el
//   programa corregido por la red, si `corrects` lo deja.
// - La 201 (lista del operador, `skip`) y el Biotrén (sin código de medición)
//   quedan como estaban; las líneas con flota conocida tampoco se corrigen
//   con la red, porque ya se ralean a sus buses (capToKnownFleets).

import { hoursBetween } from '@/lib/measured-frequency';
import { NO_GPS_HOUR_PCT, type MeasuredDirection, type MeasuredFrequency } from '@/realtime/frequency';
import type { TravelDayType } from '@/realtime/travel-times';
import type { RouteSchedule, ScheduledTrip } from '@/types/transport';

/** El día de servicio va de las 04:00 a las 04:00 del día siguiente. */
const SERVICE_START = 4 * 60;
const SERVICE_END = SERVICE_START + 1440;
const HOURS = 24;

/** Horas con medición y programa que necesita un sentido para corregirse con lo suyo. */
export const OWN_RATIO_HOURS = 3;
/** Sentidos que necesita una hora para tener la corrección de la red a esa hora; con menos, la de todo el día. */
export const HOUR_RATIO_DIRECTIONS = 20;
/** Una razón fuera de esto entre lo medido y el programa es un error de datos, no del programa. */
const RATIO_MIN = 0.2;
const RATIO_MAX = 8;

/** Días de la semana (0 lunes) de cada tipo de día del recolector. */
export const WEEKDAYS_OF_DAY_TYPE: Readonly<Record<TravelDayType, readonly number[]>> = {
  0: [0, 1, 2, 3, 4],
  1: [5],
  2: [6],
};

/** Hora de reloj (0 a 23) de un minuto del día de servicio, que puede pasar de 1440. */
const clockHour = (minute: number) => Math.floor((minute % 1440) / 60);

/**
 * Cuánto se aparta lo que pasa de verdad del programa: intervalo medido ÷ el
 * del programa (2 = pasan la mitad de seguido) y duración medida ÷ la del
 * programa; null sin dato.
 */
export interface ProgramRatio {
  headway: number | null;
  duration: number | null;
}

const NO_RATIO: ProgramRatio = { headway: null, duration: null };

/** La corrección de la red: por hora de reloj y, para las horas con pocos sentidos, la de todo el día. */
export interface NetworkRatio {
  byHour: readonly ProgramRatio[];
  day: ProgramRatio;
}

/** Lo que dice el programa de una hora de reloj: viajes cuya mitad cae en ella. */
interface ProgramHour {
  trips: number;
  /** Duración mediana de esos viajes, en minutos. */
  duration: number;
  /** La mitad del primero, en minutos del día de servicio. */
  firstMiddle: number;
}

function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

const usableRatio = (value: number) => Number.isFinite(value) && value >= RATIO_MIN && value <= RATIO_MAX;

/** Por hora de reloj, las salidas del programa cuya mitad del viaje cae en ella. */
function programByHour(program: readonly ScheduledTrip[]): (ProgramHour | null)[] {
  const durations: number[][] = Array.from({ length: HOURS }, () => []);
  const first: number[] = Array(HOURS).fill(Infinity);
  for (const [start, duration] of program) {
    const middle = start + duration / 2;
    const hour = clockHour(middle);
    durations[hour].push(duration);
    first[hour] = Math.min(first[hour], middle);
  }
  return durations.map((values, hour) =>
    values.length > 0 ? { trips: values.length, duration: median(values) as number, firstMiddle: first[hour] } : null,
  );
}

/** Por hora, lo medido ÷ el programa: intervalo y duración del viaje (null sin uno de los dos). */
interface HourRatios {
  headway: (number | null)[];
  duration: (number | null)[];
}

function hourRatios(measured: MeasuredDirection, byHour: readonly (ProgramHour | null)[], headways = departureHeadways(measured)): HourRatios {
  const headway: (number | null)[] = Array(HOURS).fill(null);
  const duration: (number | null)[] = Array(HOURS).fill(null);
  byHour.forEach((program, hour) => {
    if (!program) return;
    const h = headways[hour] ?? 0;
    if (h > 0) {
      const ratio = h / (3600 / program.trips);
      if (usableRatio(ratio)) headway[hour] = ratio;
    }
    const t = measured.t?.[hour] ?? 0;
    if (t > 0 && program.duration > 0) {
      const ratio = t / 60 / program.duration;
      if (usableRatio(ratio)) duration[hour] = ratio;
    }
  });
  return { headway, duration };
}

/** La corrección propia de un sentido: la mediana de sus horas, si tiene OWN_RATIO_HOURS o más. */
function ownRatio({ headway, duration }: HourRatios): ProgramRatio {
  const pick = (values: (number | null)[]) => {
    const known = values.filter((v): v is number => v != null);
    return known.length >= OWN_RATIO_HOURS ? median(known) : null;
  };
  return { headway: pick(headway), duration: pick(duration) };
}

/** La corrección de la red con las razones por hora de varios sentidos. */
export function networkRatio(samples: readonly HourRatios[]): NetworkRatio {
  const all = { headway: [] as number[], duration: [] as number[] };
  const byHour = Array.from({ length: HOURS }, (_, hour) => {
    const at = { headway: [] as number[], duration: [] as number[] };
    for (const sample of samples) {
      for (const kind of ['headway', 'duration'] as const) {
        const value = sample[kind][hour];
        if (value == null) continue;
        at[kind].push(value);
        all[kind].push(value);
      }
    }
    return at;
  });
  const day: ProgramRatio = { headway: median(all.headway), duration: median(all.duration) };
  return {
    day,
    byHour: byHour.map((at) => ({
      headway: at.headway.length >= HOUR_RATIO_DIRECTIONS ? median(at.headway) : day.headway,
      duration: at.duration.length >= HOUR_RATIO_DIRECTIONS ? median(at.duration) : day.duration,
    })),
  };
}

export interface DepartureOptions {
  /** Por hora de la mitad del viaje: cuánto dura el viaje según el GPS, en segundos; 0 = sin dato. */
  trip?: readonly number[];
  /**
   * Horario medido del sentido, [primera, última] micro en minutos del día de
   * servicio. En una hora medida con micros en ruta, la mitad de cada viaje
   * cae dentro; sin ellas, el viaje entero (no sale antes ni llega después).
   */
  window?: readonly [number, number] | null;
  /** La corrección del programa a cada hora (para la duración sin `trip` y las horas de `programHours`). */
  ratioAt?: (hour: number) => ProgramRatio;
  /**
   * Por hora de reloj: cuántas micros andan a la vez por el sentido, en
   * promedio (0 = sin dato). En una hora medida con dato, sale una cada
   * duración ÷ micros en ruta (ley de Little), y si el horario medido toma
   * solo parte de la hora, esas micros se juntan en esa parte (son un
   * promedio de la hora entera).
   */
  onRoute?: readonly number[];
}

/**
 * Salidas a partir de los intervalos medidos por hora de reloj (segundos; 0 =
 * sin dato) y el programa de ese día; `hours`, si viene, son las únicas horas
 * que valen. En las horas de `programHours` sin intervalo medido van salidas
 * al intervalo del programa por la corrección (nunca más seguidas que el
 * programa). Cada viaje dura lo medido a esa hora o, sin eso, lo del programa
 * por la corrección. Null si no queda ninguna salida.
 */
export function measuredDepartures(
  headwaySeconds: readonly number[],
  program: readonly ScheduledTrip[],
  hours: ReadonlySet<number> | null = null,
  programHours: ReadonlySet<number> | null = null,
  { trip, ratioAt, window, onRoute }: DepartureOptions = {},
): ScheduledTrip[] | null {
  if (program.length === 0) return null;
  const byStart = [...program].sort((a, b) => a[0] - b[0]);
  const byHour = programByHour(byStart);
  const ratio = (hour: number) => ratioAt?.(hour) ?? NO_RATIO;
  const durationNear = (minute: number): number => {
    let best = byStart[0];
    for (const t of byStart) {
      if (Math.abs(t[0] - minute) < Math.abs(best[0] - minute)) best = t;
      else if (t[0] > minute) break;
    }
    return best[1];
  };
  const allowed = (hour: number) => hours == null || hours.has(hour);
  const measuredAt = (hour: number) => headwaySeconds[hour] > 0 && allowed(hour);
  const durationAt = (middle: number): number => {
    const hour = clockHour(middle);
    const measured = trip?.[hour] ?? 0;
    if (measured > 0) return Math.max(1, Math.round(measured / 60));
    const planned = durationNear(middle - durationNear(middle) / 2);
    return Math.max(1, Math.round(planned * (ratio(hour).duration ?? 1)));
  };
  /** Parte de la hora de `minute` dentro del horario medido (1 sin horario). */
  const inService = (minute: number): number => {
    if (!window) return 1;
    const from = Math.floor(minute / 60) * 60;
    return Math.max(0, Math.min(from + 60, window[1]) - Math.max(from, window[0])) / 60;
  };
  /** Intervalo en minutos en `minute` (la mitad del viaje); 0 sin salidas. */
  const headwayAt = (minute: number): number => {
    const hour = clockHour(minute);
    if (measuredAt(hour)) {
      const cars = onRoute?.[hour] ?? 0;
      if (!(cars > 0)) return headwaySeconds[hour] / 60;
      const share = inService(minute);
      return (durationAt(minute) * (share > 0 ? share : 1)) / cars;
    }
    const planned = byHour[hour];
    if (!planned || !programHours?.has(hour) || !allowed(hour)) return 0;
    return (60 / planned.trips) * Math.max(1, ratio(hour).headway ?? 1);
  };
  const out: ScheduledTrip[] = [];
  // Cursor en la mitad del viaje: avanza el intervalo de su hora y salta las horas sin salidas.
  let middle = SERVICE_START;
  let resumed = true;
  while (middle < SERVICE_END) {
    const hour = clockHour(middle);
    const headway = headwayAt(middle);
    if (headway <= 0) {
      middle = (Math.floor(middle / 60) + 1) * 60;
      resumed = true;
      continue;
    }
    // Una hora del programa que abre servicio parte con el primer viaje del programa, no a la hora en punto.
    const planned = byHour[hour];
    if (resumed && !measuredAt(hour) && planned) middle = Math.max(middle, planned.firstMiddle);
    resumed = false;
    const duration = durationAt(middle);
    const start = Math.round(middle - duration / 2);
    const byOnRoute = (onRoute?.[hour] ?? 0) > 0;
    const inWindow =
      !window ||
      !measuredAt(hour) ||
      (byOnRoute ? middle >= window[0] && middle <= window[1] : start >= window[0] && start + duration <= window[1]);
    if (inWindow && start >= SERVICE_START && (out.length === 0 || start > out[out.length - 1][0])) out.push([start, duration]);
    // Hasta la próxima: un intervalo, gastado con el de cada hora que cruza; una hora sin salidas corta.
    let left = 1;
    let at = middle;
    while (at < SERVICE_END) {
      const step = headwayAt(at);
      if (step <= 0) break;
      const end = (Math.floor(at / 60) + 1) * 60;
      const fits = (end - at) / step;
      if (fits >= left) {
        at += left * step;
        break;
      }
      left -= fits;
      at = end;
    }
    middle = at;
  }
  return out.length > 0 ? out : null;
}

/**
 * Intervalo de las salidas en cada hora medida, en segundos (0 sin intervalo
 * medido), para comparar con el programa: la duración del viaje sobre las
 * micros que andan a la vez (ley de Little: si andan r y cada viaje dura t,
 * sale una cada t / r) o, sin eso, el intervalo mediano.
 */
export function departureHeadways(measured: Pick<MeasuredDirection, 'h' | 't' | 'r'>): number[] {
  return measured.h.map((median, hour) => {
    if (!(median > 0)) return 0;
    const trip = measured.t?.[hour] ?? 0;
    const onRoute = measured.r?.[hour] ?? 0;
    return trip > 0 && onRoute > 0 ? Math.round(trip / onRoute) : median;
  });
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

const ALL_HOURS: ReadonlySet<number> = new Set(Array.from({ length: HOURS }, (_, hour) => hour));
const NO_HEADWAY: readonly number[] = Array(HOURS).fill(0);

/** Qué cambió en un índice de horarios con la medición. */
export interface MeasuredIndex {
  schedules: Record<string, RouteSchedule>;
  /** Claves que salen con lo que midió el GPS en ese mismo sentido. */
  measured: Set<string>;
  /** Claves sin medición propia que salen con el programa corregido por la red. */
  corrected: Set<string>;
  /** La corrección de la red que se usó; null si no hubo con qué armarla. */
  network: NetworkRatio | null;
}

/**
 * Copia del índice de horarios con las salidas medidas en los días de
 * `frequency.dayType` (en `weekdays`, los de la semana de ese tipo; en un
 * índice de feriados, los siete). `codeOf` da la clave de la medición
 * («30QE#0») de una clave del índice («<routeId>#0»); `skip`, las claves que
 * no se tocan (las que tienen lista del operador); `corrects`, las que entran
 * a la corrección de la red y la reciben (sin ella, ninguna); `windowOf`, el
 * horario medido de un sentido por su clave de medición. No muta nada.
 */
export function withMeasuredFrequency(
  index: Readonly<Record<string, RouteSchedule>>,
  frequency: MeasuredFrequency,
  codeOf: (scheduleKey: string) => string | null,
  weekdays: readonly number[],
  skip: ReadonlySet<string>,
  corrects: (scheduleKey: string) => boolean = () => false,
  windowOf: (code: string) => readonly [number, number] | null = () => null,
): MeasuredIndex {
  const schedules: Record<string, RouteSchedule> = { ...index };
  const measuredKeys = new Set<string>();
  const corrected = new Set<string>();
  const travelTimes = frequency.source === 'travel-times';

  // Lo de cada sentido medido, y la red con los que la corrección deja, del primer día del tipo.
  const sample = weekdays[0] ?? 0;
  const own = new Map<string, ProgramRatio>();
  const samples: HourRatios[] = [];
  for (const [key, schedule] of Object.entries(index)) {
    if (skip.has(key)) continue;
    const code = codeOf(key);
    const measured = code ? frequency.directions.get(code) : undefined;
    if (!measured || !measured.h.some((seconds) => seconds > 0)) continue;
    const ratios = hourRatios(measured, programByHour(schedule[sample] ?? []));
    own.set(key, ownRatio(ratios));
    if (corrects(key)) samples.push(ratios);
  }
  const network = samples.length > 0 ? networkRatio(samples) : null;
  const networkAt = (hour: number): ProgramRatio => network?.byHour[hour] ?? NO_RATIO;

  for (const [key, schedule] of Object.entries(index)) {
    if (skip.has(key)) continue;
    const code = codeOf(key);
    if (!code) continue;
    const measured = frequency.directions.get(code);
    const mine = own.get(key);
    const withNetwork = corrects(key);
    let next: RouteSchedule | null = null;
    for (const day of weekdays) {
      const program = schedule[day] ?? [];
      let trips: ScheduledTrip[] | null = null;
      if (measured && mine) {
        const ratioAt = (hour: number): ProgramRatio => {
          const fallback = withNetwork ? networkAt(hour) : NO_RATIO;
          return { headway: mine.headway ?? fallback.headway, duration: mine.duration ?? fallback.duration };
        };
        trips = measuredDepartures(measured.h, program, travelTimes ? windowHours(program) : null, hoursWithoutGps(measured.a, measured.h), {
          trip: measured.t,
          ratioAt,
          window: windowOf(code),
          onRoute: measured.r,
        });
      } else if (withNetwork && network?.day.headway != null) {
        trips = measuredDepartures(NO_HEADWAY, program, null, ALL_HOURS, { ratioAt: networkAt });
      }
      if (!trips) continue;
      next ??= [...schedule] as RouteSchedule;
      next[day] = trips;
    }
    if (!next) continue;
    schedules[key] = next;
    (mine ? measuredKeys : corrected).add(key);
  }
  return { schedules, measured: measuredKeys, corrected, network };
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
