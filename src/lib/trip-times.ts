// Minutos de un viaje del planificador: caminata, espera y tiempo arriba de
// cada micro, para comparar opciones por el tiempo total.
//
// - Micros: lo que midió el GPS del recolector propio en los últimos 21 días
//   (/api/travel-times, src/realtime/travel-times.ts), en la franja horaria de
//   la salida: la mediana de cada tramo entre paraderos seguidos y un «día
//   lento» (p80/mediana); la espera es la media de quien llega al paradero
//   sin mirar la hora. Si faltan pocos tramos se completan con el promedio de
//   los medidos; si faltan muchos, no hay minutos («sin medición»).
// - Biotrén: el itinerario de EFE (src/data/static-service-patterns.ts): la
//   duración de cabecera a cabecera repartida por los kilómetros del tramo, y
//   como espera, lo que falta para el próximo tren en esa estación.
// - Caminata: walkingMinutes sobre los metros del planificador, por calles
//   (src/lib/street-walk.ts).

import { STATIC_SERVICE_PATTERNS, staticPatternRuns, type StaticServiceDay } from '@/data/static-service-patterns';
import { chileClock, isChileHoliday } from '@/lib/chile-time';
import { distanceMeters } from '@/lib/geo';
import { walkingMinutes } from '@/lib/nearby';
import type { PlannedTransfer, PlannedTrip } from '@/lib/planner';
import { travelBand, type TravelTimes } from '@/realtime/travel-times';
import type { Route } from '@/types/transport';

/** Parte mínima de los tramos que tiene que estar medida para dar minutos. */
export const MIN_MEASURED_SHARE = 0.7;
/** Sin próximo tren en este tiempo, no hay espera que dar. */
const MAX_TRAIN_WAIT_MIN = 180;
/**
 * Espera con que se ordena una micro sin intervalos medidos: si en 21 días no
 * juntó ni 8 en ninguna franja, pasa poco (más de cada media hora), así que
 * no se la pone adelante por no saber su espera.
 */
export const UNKNOWN_WAIT_MIN = 15;

export interface LegTime {
  /** Segundos arriba de la micro un día normal (suma de medianas). */
  rideS: number;
  /** Segundos un día lento (p80 de cada tramo). */
  slowS: number;
  /** Espera en la subida, en segundos; null si no se sabe. */
  waitS: number | null;
  /** Cada cuánto pasa a esta hora (intervalo mediano), en segundos; null si no se sabe. */
  headwayS: number | null;
  /** «gps»: medido por el recolector; «horario»: el itinerario publicado (Biotrén). */
  source: 'gps' | 'horario';
  /**
   * Cuánto de lo medido es de esa misma línea a esa hora: «linea» si casi
   * todo, «par» si se completa con otras líneas por los mismos paraderos,
   * «respaldo» si sale de todo el día u otro tipo de día.
   */
  quality: 'linea' | 'par' | 'respaldo';
  /** La espera salió de otra franja (en la de ahora no hay intervalos medidos). */
  waitOtherBand: boolean;
}

export interface TripTime {
  /** Minutos a pie en total (hasta la subida, entre micros y desde la bajada). */
  walkMin: number;
  /** Minutos de espera en total; null si alguna espera no se sabe. */
  waitMin: number | null;
  /** Total un día normal y uno lento, con las esperas que se saben (las que no, fuera). */
  /** Minutos arriba de las micros, un día normal y uno lento. */
  rideMin: number;
  slowRideMin: number;
  totalMin: number;
  slowTotalMin: number;
  /** Con qué se ordena: el total con UNKNOWN_WAIT_MIN por cada espera que no se sabe. */
  rankMin: number;
  legs: LegTime[];
}

export interface TripTimeContext {
  travel: TravelTimes | null;
  now: Date;
}

const gtfsCode = (stopId: string) => stopId.replace(/^gtfs-stop-/, '');

/** Lo que midió el GPS para un tramo de micro; null si no hay medición suficiente. */
function gpsLeg(trip: PlannedTrip, { travel, now }: TripTimeContext): LegTime | null {
  if (!travel || trip.directionId == null) return null;
  const direction = travel.directions.get(`${trip.route.code}#${trip.directionId}`);
  if (!direction) return null;
  const band = travelBand(travel.bands, now);
  if (band < 0) return null;
  const from = direction.stops.indexOf(gtfsCode(trip.board.id));
  const to = from < 0 ? -1 : direction.stops.indexOf(gtfsCode(trip.alight.id), from + 1);
  if (to < 0) return null;
  const seconds = direction.t[band];
  const sources = direction.src[band];
  let known = 0;
  let sum = 0;
  let own = 0;
  let shared = 0;
  for (let i = from; i < to; i++) {
    if (seconds[i] <= 0) continue;
    known++;
    sum += seconds[i];
    if (sources[i] === '1') own++;
    else if (sources[i] === '2') shared++;
  }
  const legs = to - from;
  if (known / legs < MIN_MEASURED_SHARE) return null;
  const rideS = (sum / known) * legs;
  const ratio = Math.max(1, direction.r[band] / 100);
  // La espera de la franja; si no tiene intervalos medidos, la de la franja más cercana que sí.
  let waitBand = band;
  if (!(direction.w[band] > 0)) {
    waitBand = -1;
    for (let d = 1; d < direction.w.length && waitBand < 0; d++) {
      if (direction.w[band - d] > 0) waitBand = band - d;
      else if (direction.w[band + d] > 0) waitBand = band + d;
    }
  }
  return {
    rideS,
    slowS: rideS * ratio,
    waitS: waitBand >= 0 ? direction.w[waitBand] : null,
    headwayS: waitBand >= 0 && direction.h[waitBand] > 0 ? direction.h[waitBand] : null,
    source: 'gps',
    quality: own / legs >= MIN_MEASURED_SHARE ? 'linea' : (own + shared) / legs >= MIN_MEASURED_SHARE ? 'par' : 'respaldo',
    waitOtherBand: waitBand >= 0 && waitBand !== band,
  };
}

const SERVICE_DAY: StaticServiceDay[] = ['weekday', 'weekday', 'weekday', 'weekday', 'weekday', 'saturday', 'sunday'];

function pathKm(route: Route): number {
  let meters = 0;
  for (let i = 1; i < route.path.length; i++) {
    meters += distanceMeters([route.path[i - 1][0], route.path[i - 1][1]], [route.path[i][0], route.path[i][1]]);
  }
  return meters / 1000;
}

/** El Biotrén según su itinerario; null fuera de horario o si el tramo no se puede ubicar. */
function trainLeg(trip: PlannedTrip, { now }: TripTimeContext): LegTime | null {
  if (trip.route.type !== 'biotren' || (trip.directionKey !== 'forward' && trip.directionKey !== 'reverse')) return null;
  const clock = chileClock(now);
  const holiday = isChileHoliday(now);
  const patterns = STATIC_SERVICE_PATTERNS.filter(
    (p) => p.routeId === trip.route.id && p.direction === trip.directionKey && staticPatternRuns(p, SERVICE_DAY[clock.day], holiday),
  );
  const total = pathKm(trip.route);
  if (patterns.length === 0 || total <= 0) return null;
  const stops = trip.route.stops;
  const ordered = trip.directionKey === 'forward' ? stops : [...stops].reverse();
  const toBoard = (() => {
    const i = ordered.findIndex((s) => s.id === trip.board.id);
    if (i <= 0) return 0;
    let meters = 0;
    for (let j = 1; j <= i; j++) meters += distanceMeters([ordered[j - 1].lat, ordered[j - 1].lng], [ordered[j].lat, ordered[j].lng]);
    return meters / 1000;
  })();
  const share = Math.min(1, trip.km / total);
  const boardShare = Math.min(1, toBoard / total);
  // Cada tren, a la hora en que pasa por la subida.
  const runs: { at: number; ride: number }[] = [];
  for (const pattern of patterns) {
    for (const [start, duration] of pattern.trips ?? []) runs.push({ at: start + duration * boardShare, ride: duration * share });
  }
  runs.sort((a, b) => a.at - b.at);
  const next = runs.findIndex((run) => run.at >= clock.minutes);
  if (next < 0 || runs[next].at - clock.minutes > MAX_TRAIN_WAIT_MIN) return null;
  const best = { wait: runs[next].at - clock.minutes, ride: runs[next].ride };
  const headway = next + 1 < runs.length ? runs[next + 1].at - runs[next].at : null;
  return {
    rideS: best.ride * 60,
    slowS: best.ride * 60,
    waitS: best.wait * 60,
    headwayS: headway != null && headway > 0 ? headway * 60 : null,
    source: 'horario',
    quality: 'linea',
    waitOtherBand: false,
  };
}

/** Los minutos de un tramo en micro o tren; null si no hay medición ni horario. */
export function legTime(trip: PlannedTrip, context: TripTimeContext): LegTime | null {
  return trip.route.type === 'biotren' ? trainLeg(trip, context) : gpsLeg(trip, context);
}

function combine(legs: LegTime[], walkMin: number): TripTime {
  const waits = legs.map((leg) => leg.waitS);
  const waitS = waits.every((w) => w != null) ? waits.reduce<number>((a, w) => a + (w ?? 0), 0) : null;
  const rideS = legs.reduce((a, leg) => a + leg.rideS, 0);
  const slowS = legs.reduce((a, leg) => a + leg.slowS, 0);
  const known = legs.reduce((a, leg) => a + (leg.waitS ?? 0), 0);
  const total = (seconds: number) => Math.round(walkMin + (seconds + known) / 60);
  const unknown = waits.filter((w) => w == null).length;
  return {
    walkMin,
    waitMin: waitS == null ? null : Math.round(waitS / 60),
    rideMin: Math.max(1, Math.round(rideS / 60)),
    slowRideMin: Math.max(1, Math.round(slowS / 60)),
    totalMin: total(rideS),
    slowTotalMin: total(slowS),
    rankMin: total(rideS) + unknown * UNKNOWN_WAIT_MIN,
    legs,
  };
}

/** Minutos de un viaje directo; null si la micro no tiene medición ni horario. */
export function tripTime(trip: PlannedTrip, context: TripTimeContext): TripTime | null {
  const leg = legTime(trip, context);
  if (!leg) return null;
  return combine([leg], walkingMinutes(trip.boardMeters) + walkingMinutes(trip.alightMeters));
}

/**
 * Minutos de una combinación. La segunda micro se espera desde que se llega
 * al paradero de cambio: su espera es la media de su paradero a esa hora,
 * igual que la primera (el tren, lo que falta para el próximo a esa hora).
 */
export function transferTime(transfer: PlannedTransfer, context: TripTimeContext): TripTime | null {
  const first = legTime(transfer.first, context);
  if (!first) return null;
  const reachSecond = (first.waitS ?? 0) + first.rideS + walkingMinutes(transfer.first.boardMeters) * 60 + transfer.transferMeters / 1.25;
  const second = legTime(transfer.second, { ...context, now: new Date(context.now.getTime() + reachSecond * 1000) });
  if (!second) return null;
  const walk =
    walkingMinutes(transfer.first.boardMeters) +
    (transfer.transferMeters < 15 ? 0 : walkingMinutes(transfer.transferMeters)) +
    walkingMinutes(transfer.second.alightMeters);
  return combine([first, second], walk);
}

/**
 * Ordena por el total de un día normal (rankMin); los que no tienen minutos
 * van al final, en el orden que traían (lo que menos se camina).
 */
export function byTotalTime<T>(items: readonly T[], timeOf: (item: T) => TripTime | null): T[] {
  const timed = items.map((item, index) => ({ item, index, time: timeOf(item) }));
  timed.sort((a, b) => {
    if (a.time && b.time) return a.time.rankMin - b.time.rankMin || a.time.slowTotalMin - b.time.slowTotalMin || a.index - b.index;
    if (a.time) return -1;
    if (b.time) return 1;
    return a.index - b.index;
  });
  return timed.map(({ item }) => item);
}
