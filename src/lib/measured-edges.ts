// Primera y última pasada de cada sentido por cada paradero según el GPS
// (/api/frequency, del /service del recolector: la mediana de los días del
// mismo tipo), ordenadas como el viaje de la primera y de la última micro del
// día.
//
// El recolector da por paradero la primera y la última pasada que vio. En el
// medio del recorrido son el viaje de una misma micro: de un paradero al
// siguiente suman lo que tarda (de 188 sentidos hábiles, desviación típica de
// 1 min contra los tiempos de viaje). En las puntas no: la micro espera en la
// cabecera con el GPS a medias o lo apaga antes del final, y ahí la pasada que
// quedó es de otra micro, a veces horas después (el 14-12-2026, ningún sentido
// tenía primera ni última que calzara en su primer ni en su último paradero).
//
// Por eso cada serie (primeras y últimas) se lee como un viaje:
// - tramos: paraderos seguidos (a lo más uno sin dato entre medio) donde la
//   hora avanza como una micro: no retrocede más de 1,5 min ni tarda más que
//   a TRIP_MIN_KMH con TRIP_SLACK_MIN de holgura;
// - el viaje es el tramo más largo, más los que calzan con él aunque haya
//   hasta TRIP_MAX_SKIP paraderos raros o sin dato entre medio;
// - entre sus paraderos, los que no calzaban van interpolados por distancia;
// - hacia las puntas se sigue con la velocidad de la misma micro hasta
//   EDGE_EXTEND_MIN de viaje (la cabecera queda a uno o dos minutos del primer
//   paradero que se ve bien). Más lejos no hay dato: queda el programa.
// Probado ocultando los primeros y los últimos 4 min de cada viaje medido y
// extendiendo desde ahí: error típico 0,8 min, p90 2,7 min, p99 5,5 min
// (hábiles y domingo del 14-12-2026).
//
// Un paradero entra solo con al menos 2 días y la mitad de los medidos (la
// misma vara con que el recolector da una hora).

import { distanceMeters } from '@/lib/geo';
import type { MeasuredStopEdges } from '@/lib/stop-services';
import type { MeasuredFrequency, MeasuredStopTimes } from '@/realtime/frequency';

/** Más lento que esto de un paradero al siguiente ya no es la misma micro (km/h). */
const TRIP_MIN_KMH = 8;
/** Más rápido que esto entre dos tramos separados no es la misma micro (km/h). */
const TRIP_MAX_KMH = 60;
/** Holgura de cada paso del viaje, en minutos. */
const TRIP_SLACK_MIN = 3;
/** Cuánto puede retroceder la hora de un paradero al siguiente (medianas de días distintos). */
const TRIP_BACK_MIN = 1.5;
/** Paraderos raros o sin dato que se saltan para unir un tramo al viaje. */
const TRIP_MAX_SKIP = 8;
/** Hasta cuántos minutos de viaje se sigue hacia las puntas. */
export const EDGE_EXTEND_MIN = 8;
/** La velocidad para seguir hacia una punta sale de estos paraderos del viaje, o de 2 km. */
const SPEED_STOPS = 8;
const SPEED_METERS = 2000;
const SPEED_MIN_KMH = 10;
const SPEED_MAX_KMH = 50;
/** Distancia entre paraderos cuando a uno le falta la ubicación. */
const DEFAULT_HOP_M = 400;
/** Para comparar minutos calculados sin que el redondeo deje fuera justo el borde. */
const EPS_MIN = 0.01;

const kmhToMPerMin = (kmh: number) => (kmh * 1000) / 60;

/** Dónde está un paradero (stop_id del GTFS, sin prefijo): [lat, lng]; null si no se sabe. */
export type StopPlace = (stopId: string) => readonly [number, number] | null;

/** Primera y última pasada de cada paradero del sentido, en el orden de `stops.ids`; null sin dato. */
export interface DirectionEdges {
  first: readonly (number | null)[];
  last: readonly (number | null)[];
}

/** Metros recorridos hasta cada paradero, por línea recta entre paraderos seguidos. */
function cumulativeMeters(ids: readonly string[], place: StopPlace): number[] {
  const points = ids.map((id) => place(id));
  const hops: (number | null)[] = points.map((point, i) => {
    const before = points[i - 1];
    return i > 0 && point && before ? distanceMeters([before[0], before[1]], [point[0], point[1]]) : null;
  });
  const known = hops.filter((hop): hop is number => hop != null).sort((a, b) => a - b);
  const fallback = known.length > 0 ? known[Math.floor(known.length / 2)] : DEFAULT_HOP_M;
  const cum = [0];
  for (let i = 1; i < ids.length; i++) cum.push(cum[i - 1] + (hops[i] ?? fallback));
  return cum;
}

/** El viaje de una serie (primeras o últimas): sus minutos por paradero, null fuera de él. */
function tripOf(values: readonly (number | null)[], usable: readonly boolean[], cum: readonly number[]): (number | null)[] {
  const n = values.length;
  const at = (i: number): number | null => (usable[i] ? values[i] : null);
  const fits = (from: number, to: number, minKmh: number | null) => {
    const step = (at(to) as number) - (at(from) as number);
    const meters = cum[to] - cum[from];
    const low = minKmh == null ? -TRIP_BACK_MIN : meters / kmhToMPerMin(minKmh) - TRIP_BACK_MIN;
    return step >= low && step <= meters / kmhToMPerMin(TRIP_MIN_KMH) + TRIP_SLACK_MIN;
  };
  // Tramos de paraderos seguidos que avanzan como una micro.
  const runs: number[][] = [];
  let current: number[] = [];
  for (let i = 0; i < n; i++) {
    if (at(i) == null) continue;
    const previous = current[current.length - 1];
    if (previous != null && (i - previous > 2 || !fits(previous, i, null))) {
      runs.push(current);
      current = [];
    }
    current.push(i);
  }
  if (current.length > 0) runs.push(current);
  if (runs.length === 0) return values.map(() => null);
  const span = (run: number[]) => cum[run[run.length - 1]] - cum[run[0]];
  let trip = runs.reduce((best, run) => (span(run) > span(best) || (span(run) === span(best) && run.length > best.length) ? run : best));
  // Los tramos que siguen el mismo viaje, aunque haya paraderos raros entre medio.
  for (let joined = true; joined; ) {
    joined = false;
    for (const run of runs) {
      const head = trip[0];
      const tail = trip[trip.length - 1];
      if (run[0] > tail && run[0] - tail <= TRIP_MAX_SKIP && fits(tail, run[0], TRIP_MAX_KMH)) {
        trip = [...trip, ...run];
        joined = true;
      } else if (run[run.length - 1] < head && head - run[run.length - 1] <= TRIP_MAX_SKIP && fits(run[run.length - 1], head, TRIP_MAX_KMH)) {
        trip = [...run, ...trip];
        joined = true;
      }
    }
  }
  const out: (number | null)[] = values.map(() => null);
  for (const i of trip) out[i] = at(i);
  // Entre paraderos del viaje, los raros o sin dato: por distancia.
  for (let k = 1; k < trip.length; k++) {
    const a = trip[k - 1];
    const b = trip[k];
    const va = at(a) as number;
    const vb = at(b) as number;
    for (let i = a + 1; i < b; i++) out[i] = va + ((vb - va) * (cum[i] - cum[a])) / Math.max(cum[b] - cum[a], 1);
  }
  // Hacia las puntas, con la velocidad de la misma micro cerca de cada una.
  const speed = (stops: number[]) => {
    const start = stops[0];
    let end = start;
    for (const i of stops.slice(1, SPEED_STOPS + 1)) {
      end = i;
      if (Math.abs(cum[i] - cum[start]) >= SPEED_METERS) break;
    }
    const minutes = Math.abs((at(end) as number) - (at(start) as number));
    const meters = Math.abs(cum[end] - cum[start]);
    const perMin = end === start ? kmhToMPerMin(20) : minutes > 0 ? meters / minutes : kmhToMPerMin(SPEED_MAX_KMH);
    return Math.min(Math.max(perMin, kmhToMPerMin(SPEED_MIN_KMH)), kmhToMPerMin(SPEED_MAX_KMH));
  };
  const first = trip[0];
  const last = trip[trip.length - 1];
  const headSpeed = speed(trip);
  const tailSpeed = speed([...trip].reverse());
  for (let i = first - 1; i >= 0; i--) {
    const minutes = (cum[first] - cum[i]) / headSpeed;
    if (minutes > EDGE_EXTEND_MIN + EPS_MIN) break;
    out[i] = (at(first) as number) - minutes;
  }
  for (let i = last + 1; i < n; i++) {
    const minutes = (cum[i] - cum[last]) / tailSpeed;
    if (minutes > EDGE_EXTEND_MIN + EPS_MIN) break;
    out[i] = (at(last) as number) + minutes;
  }
  return out.map((value) => (value == null ? null : Math.round(value)));
}

/** La primera y la última pasada de cada paradero del sentido, como el viaje de la primera y la última micro. */
export function directionEdges(stops: MeasuredStopTimes, measuredDays: number, place: StopPlace): DirectionEdges {
  const usable = stops.days.map((days) => days >= 2 && days * 2 >= measuredDays);
  const cum = cumulativeMeters(stops.ids, place);
  return { first: tripOf(stops.first, usable, cum), last: tripOf(stops.last, usable, cum) };
}

const cache = new WeakMap<MeasuredFrequency, Map<string, DirectionEdges | null>>();

/** Lo mismo para el sentido `key` («30QE#0») de una medición, guardado por medición; null sin paraderos. */
export function measuredDirectionEdges(frequency: MeasuredFrequency | null, key: string, place: StopPlace): DirectionEdges | null {
  if (!frequency) return null;
  let byKey = cache.get(frequency);
  if (!byKey) {
    byKey = new Map();
    cache.set(frequency, byKey);
  }
  if (!byKey.has(key)) {
    const stops = frequency.directions.get(key)?.stops;
    byKey.set(key, stops ? directionEdges(stops, frequency.days, place) : null);
  }
  return byKey.get(key) ?? null;
}

/**
 * Primera y última pasada típicas de un sentido por un paradero (`stopId` del
 * visor, «gtfs-stop-37520»), en minutos desde las 00:00 del día de servicio
 * (de madrugada pasan de 1440). Si el sentido pasa dos veces por el paradero,
 * la más temprana y la más tarde. Null sin ninguna.
 */
export function measuredStopEdges(
  frequency: MeasuredFrequency | null,
  key: string,
  stopId: string,
  place: StopPlace,
): MeasuredStopEdges | null {
  const stops = frequency?.directions.get(key)?.stops;
  const edges = measuredDirectionEdges(frequency, key, place);
  if (!stops || !edges) return null;
  const code = stopId.replace(/^gtfs-stop-/, '');
  let first: number | null = null;
  let last: number | null = null;
  stops.ids.forEach((id, i) => {
    if (id !== code) return;
    const f = edges.first[i];
    const l = edges.last[i];
    if (f != null) first = first == null ? f : Math.min(first, f);
    if (l != null) last = last == null ? l : Math.max(last, l);
  });
  return first == null && last == null ? null : { first, last };
}

/** Cuándo corre un sentido según el GPS, en minutos desde las 00:00 del día de servicio. */
export interface MeasuredDirectionWindow {
  /** Primera y última salida de la cabecera (su primer paradero); null si ahí no hay dato. */
  firstDeparture: number | null;
  lastDeparture: number | null;
  /** Desde la primera micro hasta la última, en cualquier paradero del sentido. */
  firstSeen: number;
  lastSeen: number;
}

/** El horario del sentido `key` según el viaje de la primera y la última micro; null sin medición. */
export function measuredDirectionWindow(
  frequency: MeasuredFrequency | null,
  key: string,
  place: StopPlace,
): MeasuredDirectionWindow | null {
  const edges = measuredDirectionEdges(frequency, key, place);
  if (!edges) return null;
  const firsts = edges.first.filter((value): value is number => value != null);
  const lasts = edges.last.filter((value): value is number => value != null);
  if (firsts.length === 0 || lasts.length === 0) return null;
  const firstSeen = Math.min(...firsts);
  const lastSeen = Math.max(...lasts);
  if (lastSeen <= firstSeen) return null;
  return { firstDeparture: edges.first[0], lastDeparture: edges.last[0], firstSeen, lastSeen };
}

/**
 * Las horas en que el GPS ve correr cada línea (por código, «30QE»), de la
 * primera micro de cualquiera de sus sentidos a la última, en minutos desde
 * las 00:00 del día de servicio (de madrugada pasan de 1440). Dos sentidos se
 * juntan si se tocan o los separa una hora o menos, como el programa.
 */
export function measuredRouteSpans(frequency: MeasuredFrequency | null, place: StopPlace, gapMin: number): Map<string, [number, number][]> {
  const byRoute = new Map<string, [number, number][]>();
  if (!frequency) return byRoute;
  for (const key of frequency.directions.keys()) {
    const window = measuredDirectionWindow(frequency, key, place);
    if (!window) continue;
    const code = key.slice(0, key.lastIndexOf('#'));
    const spans = byRoute.get(code) ?? [];
    spans.push([window.firstSeen, window.lastSeen]);
    byRoute.set(code, spans);
  }
  for (const [code, spans] of byRoute) {
    spans.sort((a, b) => a[0] - b[0]);
    const merged: [number, number][] = [];
    for (const [start, end] of spans) {
      const previous = merged[merged.length - 1];
      if (previous && start - previous[1] <= gapMin) previous[1] = Math.max(previous[1], end);
      else merged.push([start, end]);
    }
    byRoute.set(code, merged);
  }
  return byRoute;
}
