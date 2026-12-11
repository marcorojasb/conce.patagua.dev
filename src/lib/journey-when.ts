// Cuándo se sale en el planificador: «Ahora», «Salir a las…» o «Llegar a
// las…», con día y hora de Chile. El motor (src/lib/journeys.ts) busca desde
// una hora de salida; aquí se elige esa hora y se dice, por opción, a qué
// hora salir y llegar.
//
// - Salir a las: la búsqueda parte a esa hora (los minutos del GPS de esa
//   franja y ese tipo de día, las salidas del Biotrén y la 201 desde ahí, y
//   solo las micros que corren a esa hora).
// - Llegar a las: se busca desde una salida estimada por la distancia y, si
//   la mejor opción llega muy antes o después, una vez más desde la salida
//   que le calza (a lo más dos búsquedas). Cada opción dice a qué hora salir
//   para llegar a tiempo **un día lento**; con horario, la del tren o la 201
//   que la lleva, y si ni así llega, no se muestra.
// - Con otra hora que «Ahora», si lo primero es un tren o la 201, la espera
//   hasta su salida se hace en casa: la opción sale para llegar a la
//   estación 2 min antes y su total ya no cuenta esa espera.
//
// - Con «Ahora», además, lo de hoy: el taco de la última hora y los paraderos
//   que el GPS ve saltados (`query.live`, en el motor) y las llegadas en vivo
//   (src/lib/journey-live.ts, sobre lo que devuelve esto).
//
// Nada de esto va a la URL: como el orden y el pasaje, vive en memoria.

import { chileClock, chileDate, chileWallTime, isChileHoliday, shiftIsoDate } from '@/lib/chile-time';
import { distanceMeters } from '@/lib/geo';
import { planJourneys, type Journey, type JourneyPlan, type JourneyQuery } from '@/lib/journeys';
import { SCHEDULE_MARGIN_MIN, tripTimeOf } from '@/lib/trip-times';

export type WhenMode = 'now' | 'depart' | 'arrive';

export interface PlannerWhen {
  mode: WhenMode;
  /** Día de Chile, "2026-12-10" (sin uso con «Ahora»). */
  date: string;
  /** Minutos del día de Chile (sin uso con «Ahora»). */
  minutes: number;
}

/** A qué hora salir de A y llegar a B con una opción (instantes en ms). */
export interface JourneyClock {
  leave: number;
  /** Un día normal. */
  arrive: number;
  /** Un día lento: con «Llegar a las», a esto o antes. */
  arriveSlow: number;
}

export interface WhenPlan {
  plan: JourneyPlan;
  /** Desde cuándo buscó el motor. */
  start: Date;
  /** Por `journey.key`; sin reloj las opciones sin minutos (o con una espera sin medir). */
  clocks: ReadonlyMap<string, JourneyClock>;
}

/** Cuántos días se pueden elegir, hoy incluido. */
export const WHEN_DAYS = 7;
/** El paso del reloj al elegir la hora. */
export const WHEN_STEP_MIN = 5;
const MINUTE_MS = 60_000;

/** Primera salida estimada con «Llegar a las»: minutos por km en línea recta, más un fijo, entre un tope y otro. */
const ARRIVE_MIN_PER_KM = 4;
const ARRIVE_BASE_MIN = 10;
const ARRIVE_FIRST_MIN = 20;
const ARRIVE_FIRST_MAX = 180;
/** Se busca otra vez si la salida que le calza a la mejor queda a más de esto de la primera. */
const ARRIVE_RETRY_MIN = 8;
/** Holgura sobre el día lento, al buscar la segunda vez. */
const ARRIVE_MARGIN_MIN = 2;
/** Con un tren o la 201 primero y otra hora elegida: se llega a la estación con la misma anticipación que en el motor. */
const SCHEDULE_MARGIN_S = SCHEDULE_MARGIN_MIN * 60;

/** El instante de un «Salir a las» o «Llegar a las». */
export function whenInstant(when: PlannerWhen): Date {
  return chileWallTime(when.date, when.minutes);
}

/** Lo que se ofrece al pasar a «Salir a las» o «Llegar a las»: hoy, en 15 min (o en una hora, para llegar), al paso del reloj. */
export function defaultWhen(mode: Exclude<WhenMode, 'now'>, now: Date): PlannerWhen {
  const ahead = now.getTime() + (mode === 'arrive' ? 60 : 15) * MINUTE_MS;
  const at = new Date(Math.ceil(ahead / (WHEN_STEP_MIN * MINUTE_MS)) * WHEN_STEP_MIN * MINUTE_MS);
  return { mode, date: chileDate(at), minutes: Math.round(chileClock(at).minutes) };
}

const WEEKDAYS = ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'];
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

export interface WhenDay {
  date: string;
  /** «Hoy», «Mañana», «vie 11 dic» y, si es feriado, «· festivo». */
  label: string;
}

/** Los días que se pueden elegir, desde hoy en Chile. */
export function whenDays(now: Date): WhenDay[] {
  const today = chileDate(now);
  return Array.from({ length: WHEN_DAYS }, (_, i) => {
    const date = shiftIsoDate(today, i);
    const [year, month, day] = date.split('-').map(Number);
    const weekday = (new Date(Date.UTC(year, month - 1, day)).getUTCDay() + 6) % 7;
    const name = i === 0 ? 'Hoy' : i === 1 ? 'Mañana' : `${WEEKDAYS[weekday]} ${day} ${MONTHS[month - 1]}`;
    return { date, label: isChileHoliday(now, i) ? `${name} · festivo` : name };
  });
}

/** «08:05» de un minuto del día. */
export function clockText(minutes: number): string {
  const m = ((Math.round(minutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/** «08:05» de un instante, en Chile. */
export function instantText(ms: number): string {
  return clockText(chileClock(new Date(ms)).minutes);
}

/** «08:05» del minuto entero hacia abajo (salir) o hacia arriba (llegar). */
export const floorMinute = (ms: number) => Math.floor(ms / MINUTE_MS) * MINUTE_MS;
export const ceilMinute = (ms: number) => Math.ceil(ms / MINUTE_MS) * MINUTE_MS;

const anyScheduled = (journey: Journey) => journey.legs.some((leg) => leg.time.source === 'horario');

/**
 * Con otra hora elegida, si la primera es un tren o la 201, la espera hasta
 * esa salida se hace antes de salir de A (menos SCHEDULE_MARGIN_S, para no
 * llegar justo): la opción sale más tarde y su total ya no la cuenta.
 * Devuelve la opción así y cuántos segundos después de la búsqueda se sale.
 */
function leaveForSchedule(journey: Journey): { journey: Journey; delayS: number } {
  const [first, ...rest] = journey.legs;
  const waitS = first.time.source === 'horario' ? (first.time.waitS ?? 0) : 0;
  const delayS = Math.max(0, waitS - SCHEDULE_MARGIN_S);
  if (delayS === 0 || !journey.time) return { journey, delayS: 0 };
  const legs = [{ ...first, time: { ...first.time, waitS: waitS - delayS } }, ...rest];
  return { journey: { ...journey, legs, time: tripTimeOf(legs.map((leg) => leg.time), journey.time.walkMin) }, delayS };
}

/** El reloj de una opción que sale `leave`, con lo que suma. */
function clockAt(journey: Journey, leave: number): JourneyClock | null {
  const { time } = journey;
  if (!time || time.waitMin == null) return null;
  return { leave, arrive: leave + time.totalMin * MINUTE_MS, arriveSlow: leave + time.slowTotalMin * MINUTE_MS };
}

/** La primera salida que se prueba para llegar a `deadline`: por la distancia de A a B. */
function firstStart(query: Omit<JourneyQuery, 'now'>, deadline: number): number {
  const km = distanceMeters(query.origin, query.destination) / 1000;
  const minutes = Math.min(ARRIVE_FIRST_MAX, Math.max(ARRIVE_FIRST_MIN, Math.round(km * ARRIVE_MIN_PER_KM + ARRIVE_BASE_MIN)));
  return deadline - minutes * MINUTE_MS;
}

/** El día lento más corto entre las opciones con reloj: lo que hay que salir antes, como mínimo. */
function quickestSlowMin(plan: JourneyPlan): number | null {
  let best: number | null = null;
  for (const journey of plan.journeys) {
    const { time } = journey;
    if (!time || time.waitMin == null) continue;
    if (best == null || time.slowTotalMin < best) best = time.slowTotalMin;
  }
  return best;
}

/** Busca según `when` («Ahora» con `nowMs`) y le pone a cada opción su hora de salida y de llegada. */
export function planWhen(query: Omit<JourneyQuery, 'now'>, when: PlannerWhen, nowMs: number): WhenPlan {
  if (when.mode === 'now') {
    const start = new Date(nowMs);
    const plan = planJourneys({ ...query, now: start });
    const clocks = new Map<string, JourneyClock>();
    for (const journey of plan.journeys) {
      const clock = clockAt(journey, nowMs);
      if (clock) clocks.set(journey.key, clock);
    }
    return { plan, start, clocks };
  }
  // El taco y los desvíos de hoy (`live`) solo valen con «Ahora».
  const later = { ...query, live: null };
  const deadline = when.mode === 'arrive' ? whenInstant(when).getTime() : null;
  let start = deadline == null ? whenInstant(when).getTime() : firstStart(query, deadline);
  let plan = planJourneys({ ...later, now: new Date(start) });
  if (deadline != null) {
    const quickest = quickestSlowMin(plan);
    if (quickest != null) {
      const fitted = deadline - (quickest + ARRIVE_MARGIN_MIN) * MINUTE_MS;
      if (Math.abs(fitted - start) > ARRIVE_RETRY_MIN * MINUTE_MS) {
        start = fitted;
        plan = planJourneys({ ...later, now: new Date(start) });
      }
    }
  }
  const clocks = new Map<string, JourneyClock>();
  const journeys: Journey[] = [];
  for (const found of plan.journeys) {
    const { journey, delayS } = leaveForSchedule(found);
    const { time } = journey;
    let clock = clockAt(journey, start + delayS * 1000);
    if (deadline != null && clock && time) {
      if (anyScheduled(journey)) {
        // Con horario: la que no llega a tiempo un día lento no sirve.
        if (clock.arriveSlow > deadline + MINUTE_MS / 2) continue;
      } else {
        // Sin horario: sale lo justo para llegar a tiempo un día lento.
        clock = clockAt(journey, deadline - time.slowTotalMin * MINUTE_MS);
      }
    }
    if (clock) clocks.set(journey.key, clock);
    journeys.push(journey);
  }
  return { plan: { ...plan, journeys, timed: journeys.some((journey) => journey.time != null) }, start: new Date(start), clocks };
}
