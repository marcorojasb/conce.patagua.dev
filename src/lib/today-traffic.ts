// El taco de hoy en el planificador. Con «Ahora», los minutos del GPS de la
// franja (lo típico de los últimos 21 días, src/lib/trip-times.ts) se
// corrigen tramo a tramo con la velocidad de la última hora (/api/speeds, la
// misma de la capa «Velocidad de las micros»): lo que tardaría hoy un tramo es
// su largo por el trazado dividido por los km/h de la última hora.
//
// - Solo tramos con el tiempo típico medido y con al menos TODAY_MIN_BUSES
//   micros en la última hora: uno solo puede ser una micro detenida.
// - Cada tramo cambia a lo más entre TODAY_FACTOR_MIN y TODAY_FACTOR_MAX veces
//   lo típico: un tramo corto con el largo mal tomado no dispara el total.
// - Sin velocidades frescas (de hace más de TODAY_MAX_AGE_MS) no hay corrección.
// - Un día lento ya no suma su p80 entero encima de un taco que ya se ve: queda
//   lo más lento entre hoy y el día lento típico.

import type { BusSpeeds } from '@/lib/bus-speeds';
import type { PatternTimes } from '@/lib/trip-times';
import type { Stop } from '@/types/transport';

/**
 * La foto de más edad que se usa. El recolector la rehace cada 5 min y el
 * visor la pide cada 5 (con 60 s de caché): en uso normal llega con 11 min o
 * menos. Medido el 9-12-2026 (consulta «taco» del recolector, corrida
 * 48450600342), un trecho de 8 tramos con la foto de ahora se equivoca
 * ±12,8 % contra ±13,5 % de lo típico; con la foto atrasada 15 min, ±13,3 %;
 * con 20, ±13,5 % (ya no ayuda), y con 30, ±13,8 % (peor). Más vieja, la foto
 * es de un recolector atrasado o detenido y no se usa.
 */
export const TODAY_MAX_AGE_MS = 15 * 60_000;
/** Micros medidas en la última hora para creerle a un tramo. */
export const TODAY_MIN_BUSES = 2;
export const TODAY_FACTOR_MIN = 0.6;
export const TODAY_FACTOR_MAX = 2.5;
/**
 * Lo que tiene que cambiar el taco de hoy un viaje para decirlo en pantalla
 * (el pase del planificador, el total de «Recorrido»): menos queda dentro del
 * redondeo de los minutos y de lo que varía un día normal.
 */
export const TODAY_SHOWN_DELTA_S = 120;
/** Tramos más cortos no se corrigen: el largo por el trazado sale de sus vértices. */
const MIN_SEGMENT_M = 40;

const gtfsCode = (stopId: string) => stopId.replace(/^gtfs-stop-/, '');

/** Las velocidades si la foto tiene TODAY_MAX_AGE_MS o menos; si no, null. */
export function freshSpeeds(speeds: BusSpeeds | null | undefined, now: number): BusSpeeds | null {
  if (!speeds || speeds.generatedAt == null || speeds.segments.size === 0) return null;
  return now - speeds.generatedAt <= TODAY_MAX_AGE_MS ? speeds : null;
}

/**
 * Los minutos de un sentido con el taco de hoy: `meters` son los metros por el
 * trazado hasta cada paradero. Null si ningún tramo tiene velocidad de hoy.
 */
export function todayPatternTimes(times: PatternTimes, stops: readonly Stop[], meters: Float64Array, speeds: BusSpeeds): PatternTimes | null {
  const n = stops.length;
  const cum = new Float64Array(n);
  const today = new Uint16Array(n);
  for (let i = 1; i < n; i++) {
    const typical = times.cum[i] - times.cum[i - 1];
    let seconds = typical;
    let covered = 0;
    if (times.known[i] > times.known[i - 1] && typical > 0) {
      const entry = speeds.segments.get(`${gtfsCode(stops[i - 1].id)}>${gtfsCode(stops[i].id)}`);
      const length = meters[i] - meters[i - 1];
      if (entry && entry[1] >= TODAY_MIN_BUSES && length >= MIN_SEGMENT_M) {
        const factor = length / (entry[0] / 3.6) / typical;
        seconds = typical * Math.min(TODAY_FACTOR_MAX, Math.max(TODAY_FACTOR_MIN, factor));
        covered = 1;
      }
    }
    cum[i] = cum[i - 1] + seconds;
    today[i] = today[i - 1] + covered;
  }
  if (today[n - 1] === 0) return null;
  const typicalTotal = times.cum[n - 1];
  const todayTotal = cum[n - 1];
  return {
    ...times,
    cum,
    slowRatio: todayTotal > 0 ? Math.max(1, (typicalTotal * times.slowRatio) / todayTotal) : times.slowRatio,
    typical: times.cum,
    today,
  };
}
