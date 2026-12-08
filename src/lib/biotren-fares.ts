// Cuánto cuesta un viaje en Biotrén entre dos estaciones: la ficha de la
// estación, el planificador y la ficha de L1/L2 leen de aquí. Datos y fuentes
// en src/data/biotren-fares.ts.

import { BIOTREN_FARE_ZONE, BIOTREN_SAME_ZONE_ADULT, BIOTREN_ZONE_FARES } from '@/data/biotren-fares';
import type { FareKind } from '@/lib/fares';

/** Pasaje de un par de estaciones. null en estudiante o persona mayor: no publicado. */
export type BiotrenFare = Readonly<{ adult: number } & Record<Exclude<FareKind, 'adult'>, number | null>>;

export function biotrenFareZone(stopId: string): number | null {
  return BIOTREN_FARE_ZONE[stopId] ?? null;
}

/**
 * Pasaje entre dos estaciones del Biotrén (en cualquier sentido, con o sin
 * transbordo en Concepción). null si alguna no es estación, si es la misma o
 * si el par está dentro de una zona cuyo pasaje no está publicado.
 */
export function biotrenFare(fromStopId: string, toStopId: string): BiotrenFare | null {
  if (fromStopId === toStopId) return null;
  const from = biotrenFareZone(fromStopId);
  const to = biotrenFareZone(toStopId);
  if (from == null || to == null) return null;
  if (from === to) {
    const adult = BIOTREN_SAME_ZONE_ADULT[from];
    return adult == null ? null : { adult, student: null, senior: null };
  }
  const triple = BIOTREN_ZONE_FARES[from - 1]?.[to - 1];
  if (!triple) return null;
  const [adult, student, senior] = triple;
  return { adult, student, senior };
}

function adultFares(): number[] {
  const amounts = Object.values(BIOTREN_SAME_ZONE_ADULT).filter((n): n is number => n != null);
  for (const row of BIOTREN_ZONE_FARES) for (const cell of row) if (cell) amounts.push(cell[0]);
  return amounts;
}

/** El pasaje adulto más barato y el más caro de la red. */
export const BIOTREN_ADULT_RANGE = (() => {
  const amounts = adultFares();
  return { min: Math.min(...amounts), max: Math.max(...amounts) };
})();
