// En vivo en el planificador. Con «Ahora», las LIVE_OPTIONS primeras opciones
// de la lista, en el orden elegido (la recomendada primero, si no se cambia),
// que suben a una micro con GPS miran las llegadas en vivo de su paradero de
// subida (/api/stop-arrivals, la misma fuente y la misma caché de la ficha
// del paradero) y la espera media del GPS pasa a ser la de la micro anunciada
// que se alcanza caminando.
//
// La app se equivoca, y cuánto lo midió el recolector (APP_ERROR): a más
// plazo, más error, sin atraso de fondo. Por eso:
// - se cuenta la micro solo si se llega al paradero antes que ella aun si
//   pasa antes de lo anunciado por su error típico (la mediana del error);
// - un día lento, la espera suma el error del 90 % (la micro llega tarde).
// - Solo cuentan las llegadas con GPS (`realtime`), no las que esperan en la
//   cabecera, y con el dato de hace menos de SNAPSHOT_MAX_AGE_MS. Sin una
//   micro anunciada que se alcance (la fuente anuncia unos 30 min y a veces
//   responde vacío), queda la espera media del GPS: nunca se concluye que no
//   viene ninguna.
// - Si después va un tren o la 201 (con horario), se vuelve a ver qué salida
//   se alcanza con lo anunciado, con la misma regla del motor (withLiveFirst).

import { chileClock } from '@/lib/chile-time';
import { walkMinutesOf, type Journey, type JourneyLeg } from '@/lib/journeys';
import { directionCode } from '@/lib/route-labels';
import type { WhenPlan } from '@/lib/journey-when';
import { LATE_WAIT_FACTOR, SCHEDULE_MARGIN_MIN, UNKNOWN_WAIT_MIN, tripTimeOf, type LegTime } from '@/lib/trip-times';
import { SNAPSHOT_MAX_AGE_MS, liveStopCode, visorServiceNames, type StopInfoSnapshot } from '@/realtime/live-arrivals';
import type { Route } from '@/types/transport';

/** Cuántas opciones miran las llegadas en vivo (y, como mucho, cuántos paraderos se consultan por búsqueda). */
export const LIVE_OPTIONS = 3;

export interface AppErrorBand {
  /** Hasta cuántos minutos anunciados vale la fila. */
  upToMin: number;
  /** Atraso mediano: paso real menos lo anunciado (positivo: llega después). */
  biasMin: number;
  /** Mediana del error absoluto: el error típico. */
  typicalMin: number;
  /** El error absoluto que no se pasa 9 de cada 10 veces. */
  p90Min: number;
}

/**
 * Error de los minutos que anuncia la app para una micro con GPS, por plazo:
 * informe del recolector («Error de los minutos de la app»), 7 días al
 * 9 dic 2026, 259.730 anuncios en 120 paraderos de muestra, 184.024 con su
 * paso medido por el GPS de la misma micro.
 */
export const APP_ERROR: readonly AppErrorBand[] = [
  { upToMin: 2, biasMin: 0, typicalMin: 0.8, p90Min: 2.9 },
  { upToMin: 5, biasMin: 0.1, typicalMin: 1.5, p90Min: 4.6 },
  { upToMin: 10, biasMin: 0.1, typicalMin: 2, p90Min: 6.9 },
  { upToMin: 20, biasMin: 0.3, typicalMin: 3, p90Min: 7.8 },
  { upToMin: Infinity, biasMin: -0.1, typicalMin: 4.2, p90Min: 9.8 },
];

export function appErrorFor(announcedMin: number): AppErrorBand {
  return APP_ERROR.find((band) => announcedMin < band.upToMin) ?? APP_ERROR[APP_ERROR.length - 1];
}

const MINUTE_MS = 60_000;

/** El sentido de `route` que sube en `boardId` y baja después en `alightId`. */
function directionServing(route: Route, boardId: string, alightId: string): 0 | 1 | null {
  for (const direction of route.directions ?? []) {
    const from = direction.stops.findIndex((stop) => stop.id === boardId);
    if (from >= 0 && direction.stops.findIndex((stop, i) => i > from && stop.id === alightId) > 0) return direction.directionId;
  }
  return null;
}

/** Nombre en la fuente → código del sentido en el visor, de las micros del primer tramo. */
function firstServices(journey: Journey): Map<string, string> {
  const [first] = journey.legs;
  const services = new Map<string, string>();
  const add = (route: Route, directionId: 0 | 1 | null) => {
    if (directionId == null) return;
    // El código que lleva la micro en ese sentido («30Q»), como su insignia en el pase.
    for (const name of visorServiceNames(route.code, { directionId })) services.set(name, directionCode(route, directionId));
  };
  add(first.trip.route, first.trip.directionId);
  for (const route of first.also) add(route, directionServing(route, first.trip.board.id, first.trip.alight.id));
  return services;
}

/** El paradero de subida de una opción que puede mirar llegadas en vivo; null si no. */
function liveBoardCode(journey: Journey): string | null {
  const [first] = journey.legs;
  if (!journey.time || first.time.source !== 'gps') return null;
  const code = liveStopCode(first.trip.board.id);
  return code && firstServices(journey).size > 0 ? code : null;
}

/** Los paraderos que se consultan: los de subida de las LIVE_OPTIONS primeras opciones que pueden (sin repetir), en el orden en que vienen. */
export function liveStopsFor(journeys: readonly Journey[]): string[] {
  const codes: string[] = [];
  let options = 0;
  for (const journey of journeys) {
    if (options >= LIVE_OPTIONS) break;
    const code = liveBoardCode(journey);
    if (!code) continue;
    options++;
    if (!codes.includes(code)) codes.push(code);
  }
  return codes;
}

/** La espera hasta la micro anunciada que se alcanza; null si ninguna. */
function liveFirstLeg(journey: Journey, snapshot: StopInfoSnapshot, nowMs: number): LegTime | null {
  const [first] = journey.legs;
  const services = firstServices(journey);
  const reachAt = nowMs + walkMinutesOf(first.trip.boardMeters) * MINUTE_MS;
  let best: { passAt: number; code: string; announcedMin: number; band: AppErrorBand } | null = null;
  for (const arrival of snapshot.arrivals) {
    const code = services.get(arrival.route);
    if (!code || !arrival.realtime || arrival.departsAt != null) continue;
    const announcedMin = Math.max(0, (arrival.arrivalAt - snapshot.fetchedAt) / MINUTE_MS);
    const band = appErrorFor(announcedMin);
    const passAt = arrival.arrivalAt + band.biasMin * MINUTE_MS;
    if (passAt - band.typicalMin * MINUTE_MS < reachAt) continue;
    if (!best || passAt < best.passAt) best = { passAt, code, announcedMin, band };
  }
  if (!best) return null;
  const waitS = Math.round((best.passAt - reachAt) / 1000);
  return {
    ...first.time,
    waitS,
    slowWaitS: waitS + Math.round(best.band.p90Min * 60),
    live: {
      code: best.code,
      announcedMin: Math.round(best.announcedMin),
      passAt: best.passAt,
      passInMin: Math.max(0, Math.round((best.passAt - nowMs) / MINUTE_MS)),
      typicalErrorMin: best.band.typicalMin,
      fetchedAt: snapshot.fetchedAt,
    },
  };
}

/**
 * Los tramos de la opción con la primera micro en vivo (`first`; el motor
 * buscó desde `start`). Si después va un tren o la 201, cambia cuándo se llega
 * a su estación. Como en el motor, se toma la misma salida si aun un mal día
 * se llega SCHEDULE_MARGIN_MIN antes (la micro anunciada con su error del
 * 90 %, las micros de día lento y cada otra espera por LATE_WAIT_FACTOR), y
 * la espera en el andén es lo que queda hasta ella; si no, la salida
 * siguiente. Si tampoco se alcanza, si no se sabe cuál es o si más allá hay
 * otra con horario que ya no se puede revisar, null: la opción queda como la
 * planeó el motor. Llegando antes, se espera la misma salida (de la anterior
 * no se sabe la hora).
 */
export function withLiveFirst(journey: Journey, first: LegTime, start: Date, nowMs: number): JourneyLeg[] | null {
  const legs = [{ ...journey.legs[0], time: first }, ...journey.legs.slice(1)];
  const k = legs.findIndex((leg) => leg.time.departure != null);
  if (k < 0) return legs;
  // Desde ahora hasta la estación, en segundos: un día normal y uno malo.
  let normalS = walkMinutesOf(legs[0].trip.boardMeters) * 60;
  let lateS = normalS;
  for (let m = 0; m < k; m++) {
    const { time } = legs[m];
    const waitS = time.waitS ?? UNKNOWN_WAIT_MIN * 60;
    const walkS = walkMinutesOf(journey.transfers[m] ?? 0) * 60;
    normalS += waitS + time.rideS + walkS;
    lateS += (time.slowWaitS ?? waitS * LATE_WAIT_FACTOR) + time.slowS + walkS;
  }
  const leg = legs[k];
  const departure = leg.time.departure ?? 0;
  const reach = nowMs + (lateS + SCHEDULE_MARGIN_MIN * 60) * 1000;
  // `departure` es un minuto contado desde la medianoche del día en que partió la búsqueda.
  let at = start.getTime() + (departure - chileClock(start).minutes) * MINUTE_MS;
  let next = false;
  if (reach > at) {
    const { headwayS } = leg.time;
    if (headwayS == null || legs.slice(k + 1).some((later) => later.time.departure != null)) return null;
    at += headwayS * 1000;
    if (reach > at) return null;
    next = true;
  }
  const waitS = Math.round((at - nowMs) / 1000 - normalS);
  const time: LegTime = next
    ? { ...leg.time, waitS, departure: departure + (leg.time.headwayS ?? 0) / 60, headwayS: null }
    : { ...leg.time, waitS };
  legs[k] = { ...leg, time };
  return legs;
}

/**
 * Las opciones con las llegadas en vivo de `snapshots` (por stopCode de la
 * fuente): la espera del primer tramo (y la de un tren o la 201 que venga
 * después) y su reloj. Las demás quedan igual.
 */
export function applyLiveArrivals(planned: WhenPlan, snapshots: ReadonlyMap<string, StopInfoSnapshot>, nowMs: number): WhenPlan {
  if (snapshots.size === 0) return planned;
  let changed = false;
  const clocks = new Map(planned.clocks);
  const journeys = planned.plan.journeys.map((journey) => {
    const code = liveBoardCode(journey);
    const snapshot = code ? snapshots.get(code) : undefined;
    if (!snapshot || !journey.time || nowMs - snapshot.fetchedAt > SNAPSHOT_MAX_AGE_MS) return journey;
    const leg = liveFirstLeg(journey, snapshot, nowMs);
    const legs = leg && withLiveFirst(journey, leg, planned.start, nowMs);
    if (!legs) return journey;
    const time = tripTimeOf(
      legs.map((l) => l.time),
      journey.time.walkMin,
    );
    changed = true;
    clocks.set(journey.key, { leave: nowMs, arrive: nowMs + time.totalMin * MINUTE_MS, arriveSlow: nowMs + time.slowTotalMin * MINUTE_MS });
    return { ...journey, legs, time };
  });
  return changed ? { ...planned, plan: { ...planned.plan, journeys }, clocks } : planned;
}
