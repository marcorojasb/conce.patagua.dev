// Minutos de un viaje del planificador: caminata, espera y tiempo arriba de
// cada micro o tren, para comparar opciones por el tiempo total. El motor
// (src/lib/journeys.ts) los pide por sentido y franja horaria.
//
// - Micros: lo que midió el GPS del recolector propio en los últimos 21 días
//   (/api/travel-times, src/realtime/travel-times.ts), en la franja horaria en
//   que se sube: la mediana de cada tramo entre paraderos seguidos y un «día
//   lento» (p80/mediana); la espera es la media de quien llega al paradero
//   sin mirar la hora. Los tramos sin dato se completan con la velocidad de
//   los medidos de ese sentido; con menos del 70 % de los tramos entre la
//   subida y la bajada medidos, la opción queda «sin medición».
// - Biotrén: el itinerario de EFE (src/data/static-service-patterns.ts), tren
//   por tren: la duración de cabecera a cabecera repartida por los kilómetros
//   del trazado. La 201, con la lista de salidas del operador
//   (src/data/operator-timetables.ts), repartida igual. La espera es lo que
//   falta para la próxima salida desde ese paradero.
// - Caminata: walkingMinutes sobre los metros por calles (src/lib/street-walk.ts).

import { OPERATOR_TIMETABLES, operatorListRuns } from '@/data/operator-timetables';
import { STATIC_SERVICE_PATTERNS, staticPatternRuns, type StaticServiceDay } from '@/data/static-service-patterns';
import { chileClock, isChileHoliday } from '@/lib/chile-time';
import { fitFromWait, type HeadwayFit } from '@/lib/common-lines';
import type { TravelDirection } from '@/realtime/travel-times';
import type { DirectionId } from '@/types/ui-contracts';
import type { Route, Stop } from '@/types/transport';

/** Parte mínima de los tramos que tiene que estar medida para dar minutos. */
export const MIN_MEASURED_SHARE = 0.7;
/** Sin próxima salida en este tiempo, no hay espera que dar. */
export const MAX_SCHEDULE_WAIT_MIN = 180;
/** A una salida con horario (Biotrén, 201) se llega con esto de anticipación: el andén, el torniquete, un bus que pasa un poco antes. */
export const SCHEDULE_MARGIN_MIN = 2;
/**
 * Para alcanzar una salida con horario después de otra micro, esa micro se
 * cuenta tarde: su espera media por esto, más su viaje de un día lento. Con
 * micros parejas la espera va de 0 al intervalo y la media es la mitad, así que
 * el doble es el intervalo entero; si pasan al azar, el doble de la media
 * alcanza 86 de cada 100 veces. Si no, el viaje depende de que la micro pase
 * justo: «alcanza el tren de las 9:19» por segundos.
 */
export const LATE_WAIT_FACTOR = 2;
/**
 * Espera con que se ordena una micro sin intervalos medidos: si en 21 días no
 * juntó ni 8 en ninguna franja, pasa poco (más de cada media hora), así que
 * no se la pone adelante por no saber su espera.
 */
export const UNKNOWN_WAIT_MIN = 15;

export interface LegTime {
  /** Segundos arriba un día normal. */
  rideS: number;
  /** Segundos un día lento (p80 de cada tramo). */
  slowS: number;
  /** Espera en la subida, en segundos; null si no se sabe. */
  waitS: number | null;
  /** Cada cuánto pasa a esta hora (intervalo mediano, o el de todas las juntas), en segundos; null si no se sabe. */
  headwayS: number | null;
  /** «gps»: medido por el recolector; «horario»: salidas publicadas (Biotrén, 201). */
  source: 'gps' | 'horario';
  /** Con «horario»: el itinerario de EFE o la lista del operador. */
  schedule: 'efe' | 'operador' | null;
  /** Con «horario»: minuto del día de Chile en que sale de la subida el tren o la micro que se alcanza. */
  departure: number | null;
  /**
   * Cuánto de lo medido es de esa misma línea a esa hora: «linea» si casi
   * todo, «par» si se completa con otras líneas por los mismos paraderos,
   * «respaldo» si sale de todo el día u otro tipo de día.
   */
  quality: 'linea' | 'par' | 'respaldo';
  /** La espera salió de otra franja (en la de ahora no hay intervalos medidos). */
  waitOtherBand: boolean;
  /**
   * Con «Ahora»: segundos que el taco de hoy (la velocidad de la última hora)
   * suma a `rideS` contra lo típico de la franja (negativo si hoy va más
   * rápido); sin el dato, ausente. `rideS` y `slowS` ya lo traen.
   */
  todayDeltaS?: number;
  /** Con «Ahora» y la micro anunciada en vivo: la espera de un día lento (si llega tarde), en segundos. */
  slowWaitS?: number;
  /** Con «Ahora»: la micro que se alcanza según las llegadas en vivo (`waitS` ya es hasta ella). */
  live?: LiveWait;
  /**
   * Con «Ahora»: los detectores del recolector dicen que la línea no pasa
   * (ninguna micro cruza la mitad de su recorrido en mucho más que su
   * intervalo común): los minutos que lleva sin pasar. Su espera media ya no
   * vale, así que `waitS` es null mientras no haya una micro anunciada.
   */
  stalledMin?: number;
}

/** La micro anunciada en vivo en la subida que se alcanza, con el error medido de la app (src/lib/journey-live.ts). */
export interface LiveWait {
  /** Código del sentido de la línea, como su insignia («30Q»; una de las juntas). */
  code: string;
  /** Minutos que anuncia la app al consultar. */
  announcedMin: number;
  /** Cuándo pasaría: lo anunciado, corregido con lo que la app suele errar a esa hora, en esa línea y en ese paradero (ms Unix). */
  passAt: number;
  /** Minutos que faltan para que pase, al calcular. */
  passInMin: number;
  /** Error típico de esos minutos (mediana del error absoluto): el de los corregidos o, sin medición, el de la app a ese plazo. */
  typicalErrorMin: number;
  /** Cuándo se consultó (ms Unix). */
  fetchedAt: number;
}

export interface TripTime {
  /** Minutos a pie en total (hasta la subida, en los cambios y desde la bajada). */
  walkMin: number;
  /** Minutos de espera en total; null si alguna espera no se sabe. */
  waitMin: number | null;
  /** Minutos arriba, un día normal y uno lento. */
  rideMin: number;
  slowRideMin: number;
  /** Total un día normal y uno lento, con las esperas que se saben (las que no, fuera). */
  totalMin: number;
  slowTotalMin: number;
  /** Con qué se ordena: el total con UNKNOWN_WAIT_MIN por cada espera que no se sabe. */
  rankMin: number;
  legs: LegTime[];
}

/** Lo que tarda un sentido en una franja, acumulado desde su primer paradero. */
export interface PatternTimes {
  /** Segundos desde el primer paradero hasta cada uno (los tramos sin dato, a la velocidad de los medidos). */
  cum: Float64Array;
  /** Tramos medidos hasta cada paradero: todos, los de esa línea en esa franja y los del par de paraderos. */
  known: Uint16Array;
  own: Uint16Array;
  pair: Uint16Array;
  /** Espera media de la franja (o de la más cercana con intervalos), en segundos; null si no hay. */
  waitS: number | null;
  headwayS: number | null;
  /** Los intervalos de esa misma franja, ajustados por su media y su variación (src/lib/common-lines.ts); null sin espera medida. */
  headway: HeadwayFit | null;
  waitOtherBand: boolean;
  /** Un día lento: p80/mediana de los tramos. */
  slowRatio: number;
  /** Con el taco de hoy (src/lib/today-traffic.ts): los segundos típicos de la franja y los tramos con velocidad de la última hora, acumulados. */
  typical?: Float64Array;
  today?: Uint16Array;
}

const gtfsCode = (stopId: string) => stopId.replace(/^gtfs-stop-/, '');

/**
 * Los minutos del GPS de un sentido en la franja `band`. `km` son los
 * kilómetros acumulados de sus paraderos (para completar tramos sin dato).
 * Los paraderos que el sentido medido no tiene van como tramo sin dato.
 */
export function gpsPatternTimes(
  direction: TravelDirection,
  stops: readonly Stop[],
  km: Float64Array,
  band: number,
  fallbackKmh: number,
): PatternTimes {
  const n = stops.length;
  const index = new Int32Array(n).fill(-1);
  let from = 0;
  for (let i = 0; i < n; i++) {
    const at = direction.stops.indexOf(gtfsCode(stops[i].id), from);
    if (at >= 0) {
      index[i] = at;
      from = at + 1;
    }
  }
  const seconds = direction.t[band];
  const sources = direction.src[band];
  const segS = new Float64Array(Math.max(0, n - 1));
  const segOwn = new Uint8Array(Math.max(0, n - 1));
  const segPair = new Uint8Array(Math.max(0, n - 1));
  let knownKm = 0;
  let knownS = 0;
  for (let i = 0; i < n - 1; i++) {
    const a = index[i];
    const b = index[i + 1];
    if (a < 0 || b <= a) continue;
    let sum = 0;
    let own = true;
    let pair = true;
    for (let k = a; k < b; k++) {
      if (!(seconds[k] > 0)) {
        sum = 0;
        break;
      }
      sum += seconds[k];
      own &&= sources[k] === '1';
      pair &&= sources[k] === '1' || sources[k] === '2';
    }
    if (sum <= 0) continue;
    segS[i] = sum;
    segOwn[i] = own ? 1 : 0;
    segPair[i] = pair ? 1 : 0;
    knownKm += km[i + 1] - km[i];
    knownS += sum;
  }
  const kmPerS = knownS > 0 && knownKm > 0 ? knownKm / knownS : fallbackKmh / 3600;
  const cum = new Float64Array(n);
  const known = new Uint16Array(n);
  const own = new Uint16Array(n);
  const pair = new Uint16Array(n);
  for (let i = 1; i < n; i++) {
    const measured = segS[i - 1] > 0;
    cum[i] = cum[i - 1] + (measured ? segS[i - 1] : (km[i] - km[i - 1]) / kmPerS);
    known[i] = known[i - 1] + (measured ? 1 : 0);
    own[i] = own[i - 1] + segOwn[i - 1];
    pair[i] = pair[i - 1] + segPair[i - 1];
  }
  // La espera de la franja; si no tiene intervalos medidos, la de la franja más cercana que sí.
  let waitBand = direction.w[band] > 0 ? band : -1;
  for (let d = 1; waitBand < 0 && d < direction.w.length; d++) {
    if (direction.w[band - d] > 0) waitBand = band - d;
    else if (direction.w[band + d] > 0) waitBand = band + d;
  }
  const waitS = waitBand >= 0 ? direction.w[waitBand] : null;
  // El intervalo medio; sin él (datos de antes del 12-12-2026), el mediano.
  const meanS = waitBand >= 0 ? direction.m?.[waitBand] || direction.h[waitBand] : 0;
  return {
    cum,
    known,
    own,
    pair,
    waitS,
    headwayS: waitBand >= 0 && direction.h[waitBand] > 0 ? direction.h[waitBand] : null,
    headway: waitS != null ? fitFromWait(waitS, meanS > 0 ? meanS : waitS) : null,
    waitOtherBand: waitBand >= 0 && waitBand !== band,
    slowRatio: Math.max(1, direction.r[band] / 100),
  };
}

/** Sin medición del GPS: los kilómetros a una velocidad de respaldo, solo para ordenar. */
export function estimatedPatternTimes(km: Float64Array, kmh: number): PatternTimes {
  const n = km.length;
  const cum = new Float64Array(n);
  for (let i = 1; i < n; i++) cum[i] = (km[i] / kmh) * 3600;
  const none = new Uint16Array(n);
  return { cum, known: none, own: none, pair: none, waitS: null, headwayS: null, headway: null, waitOtherBand: false, slowRatio: 1.25 };
}

/** Parte de los tramos medidos entre los paraderos i y j (i < j). */
export function measuredShare(times: PatternTimes, i: number, j: number): number {
  return (times.known[j] - times.known[i]) / (j - i);
}

export function legQuality(times: PatternTimes, i: number, j: number): LegTime['quality'] {
  const legs = j - i;
  if ((times.own[j] - times.own[i]) / legs >= MIN_MEASURED_SHARE) return 'linea';
  return (times.pair[j] - times.pair[i]) / legs >= MIN_MEASURED_SHARE ? 'par' : 'respaldo';
}

/** Una salida publicada: minuto del día en que sale de la cabecera y cuánto dura hasta la otra. */
export interface ScheduledRun {
  start: number;
  duration: number;
}

const SERVICE_DAY: StaticServiceDay[] = ['weekday', 'weekday', 'weekday', 'weekday', 'weekday', 'saturday', 'sunday'];

/** El tipo de día de los horarios publicados en Chile, y si es festivo. */
export function serviceDayOf(now: Date): { day: StaticServiceDay; holiday: boolean } {
  return { day: SERVICE_DAY[chileClock(now).day], holiday: isChileHoliday(now) };
}

/**
 * Las salidas de ese día de un sentido con horario publicado, en orden: el
 * Biotrén (`directionKey` «forward»/«reverse») y la 201 (lista del
 * operador). null si el sentido no tiene horario propio ese día (va por el GPS).
 */
export function scheduledRuns(
  route: Route,
  directionId: DirectionId | null,
  directionKey: string,
  { day, holiday }: { day: StaticServiceDay; holiday: boolean },
): { runs: ScheduledRun[]; schedule: 'efe' | 'operador' } | null {
  const toRuns = (trips: readonly (readonly [number, number])[]) =>
    trips.map(([start, duration]) => ({ start, duration })).sort((a, b) => a.start - b.start);
  if (route.type === 'biotren') {
    const trips = STATIC_SERVICE_PATTERNS.filter(
      (p) => p.routeId === route.id && p.direction === directionKey && staticPatternRuns(p, day, holiday),
    ).flatMap((p) => p.trips ?? []);
    return { runs: toRuns(trips), schedule: 'efe' };
  }
  if (directionId == null) return null;
  const list = OPERATOR_TIMETABLES.find((t) => t.scheduleKey === `${route.id}#${directionId}` && operatorListRuns(t, day, holiday));
  return list ? { runs: toRuns(list.trips), schedule: 'operador' } : null;
}

/**
 * Lo que un día lento suma a uno normal, en segundos: lo que tardan más las
 * micros y, con una micro anunciada en vivo, lo que puede llegar tarde. A una
 * salida con horario (Biotrén, 201) se llega con margen aun un mal día (el
 * motor la da por alcanzada solo así), de modo que lo atrasado antes se come
 * en la espera del andén: el mismo tren sale a la misma hora y el día lento
 * vuelve a contar desde ahí.
 */
export function slowExtraS(legs: readonly LegTime[]): number {
  let extra = 0;
  for (const leg of legs) {
    if (leg.departure != null) extra = 0;
    extra += Math.max(0, leg.slowS - leg.rideS);
    if (leg.waitS != null && leg.slowWaitS != null) extra += Math.max(0, leg.slowWaitS - leg.waitS);
  }
  return extra;
}

/**
 * Suma los tramos de un viaje: los minutos a pie, las esperas que se saben y
 * lo que se va arriba, un día normal y uno lento.
 */
export function tripTimeOf(legs: LegTime[], walkMin: number): TripTime {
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
    slowTotalMin: total(rideS + slowExtraS(legs)),
    rankMin: total(rideS) + unknown * UNKNOWN_WAIT_MIN,
    legs,
  };
}
