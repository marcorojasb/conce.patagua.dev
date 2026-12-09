// La barra de tiempo de una opción del planificador: caminar, esperar, micro,
// cambio, micro, caminar, cada trecho tan largo como sus minutos. Todas las
// opciones de la lista van en la misma escala (la más larga, con su día
// lento, ocupa el ancho), así se comparan de una mirada. Lo que suma un día
// lento va al final, aparte. Una espera que no se sabe no se dibuja (el total
// dice «48+ min»); una opción sin medición no tiene barra.

import { walkMinutesOf, type Journey } from '@/lib/journeys';
import { slowExtraS } from '@/lib/trip-times';

export type BarPiece =
  | { kind: 'walk'; minutes: number }
  | { kind: 'wait'; minutes: number; leg: number }
  /** `color`: el de la línea (el de su insignia). */
  | { kind: 'ride'; minutes: number; leg: number; color: string };

export interface JourneyBar {
  pieces: BarPiece[];
  /** Minutos de un día normal (la suma de los trechos). */
  minutes: number;
  /** Lo que suma un día lento: lo mismo que el rango del total de la opción. */
  slowExtra: number;
  /** Alguna espera no se sabe: la barra no la dibuja. */
  unknownWait: boolean;
}

/** Los trechos de una opción en orden; null si va sin medición (sin minutos no hay barra). */
export function journeyBar(journey: Journey): JourneyBar | null {
  if (!journey.time) return null;
  const pieces: BarPiece[] = [];
  const walk = (meters: number) => {
    const minutes = walkMinutesOf(meters);
    if (minutes > 0) pieces.push({ kind: 'walk', minutes });
  };
  let unknownWait = false;
  walk(journey.legs[0].trip.boardMeters);
  journey.legs.forEach((leg, i) => {
    if (i > 0) walk(journey.transfers[i - 1] ?? 0);
    const { waitS, rideS } = leg.time;
    if (waitS == null) unknownWait = true;
    else if (waitS > 0) pieces.push({ kind: 'wait', minutes: waitS / 60, leg: i });
    pieces.push({ kind: 'ride', minutes: rideS / 60, leg: i, color: leg.trip.route.color });
  });
  walk(journey.legs[journey.legs.length - 1].trip.alightMeters);
  const minutes = pieces.reduce((sum, piece) => sum + piece.minutes, 0);
  // Lo mismo que suma el total de la opción (trip-times.ts): lo atrasado antes de un tren se espera menos en el andén.
  const slowExtra = slowExtraS(journey.legs.map((leg) => leg.time)) / 60;
  return { pieces, minutes, slowExtra, unknownWait };
}

/** La escala común: los minutos de la barra más larga con su día lento (0 si ninguna tiene barra). */
export function barScale(bars: readonly (JourneyBar | null)[]): number {
  return bars.reduce((max, bar) => (bar ? Math.max(max, bar.minutes + bar.slowExtra) : max), 0);
}
