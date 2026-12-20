// Pasaje del viaje completo en el planificador: la suma del pasaje de cada
// tramo según el tipo de pasajero, con las reglas de hoy. Los montos salen de
// src/lib/fares.ts (redes de micro) y src/lib/biotren-fares.ts (zonas del
// Biotrén), los mismos de las fichas.
//
// Reglas de hoy (revisadas el 9 dic 2026): no hay transbordo entre micros ni
// integración con el Biotrén, así que cada micro se paga aparte; en el
// Biotrén, un viaje con cambio de L2 a L1 (o al revés) en Concepción paga un
// solo pasaje entre la primera y la última estación. Esa regla vive en
// FARE_INTEGRATIONS: un transbordo futuro entre micros es una línea más ahí,
// no un cambio del motor.

import { biotrenFare } from '@/lib/biotren-fares';
import { URBAN_FARES, type FareKind } from '@/lib/fares';
import type { Route, Stop } from '@/types/transport';

/** Con qué sistema se paga un tramo. */
export type FareSystem = 'urbano' | 'biotren' | 'santa-juana' | 'tome' | 'lota' | 'otro';

export const FARE_SYSTEMS: readonly FareSystem[] = ['urbano', 'biotren', 'santa-juana', 'tome', 'lota', 'otro'];

export function fareSystem(route: Pick<Route, 'type' | 'network'>): FareSystem {
  if (route.type === 'biotren') return 'biotren';
  switch (route.network) {
    case undefined:
    case 'GTFS Gran Concepción':
      return 'urbano';
    case 'Interurbano Santa Juana':
      return 'santa-juana';
    case 'Interurbano Tomé':
      return 'tome';
    case 'Interurbano Lota':
      return 'lota';
    default:
      return route.network.startsWith('Interurbano') ? 'otro' : 'urbano';
  }
}

/**
 * Sistemas en que tramos seguidos (bajar y subir en la misma estación) se
 * pagan como uno solo, de la primera subida a la última bajada. Hoy solo el
 * Biotrén: EFE cobra por la zona de origen y la de destino, con o sin
 * transbordo en Concepción.
 */
export const FARE_INTEGRATIONS: readonly FareSystem[] = ['biotren'];

/** Monto por tipo de pasajero; null donde no está publicado. */
export type FareAmounts = Readonly<Record<FareKind, number | null>>;

const UNKNOWN: FareAmounts = { adult: null, student: null, senior: null };

/**
 * Las micros de Tomé cobran por tramo (se valida al subir y al bajar): el
 * pasaje publicado es el de un viaje que llega a Tomé, $780, o más al norte
 * (Coliumo, Dichato), $830 (reajuste del 23 feb 2025). Un tramo que no llega
 * a Tomé (de Penco a Concepción, dentro de Concepción) no tiene monto publicado.
 */
const TOME_FROM_LAT = -36.67;
const DICHATO_FROM_LAT = -36.6;

const SANTA_JUANA = { adult: 1000, student: 330, senior: 0 } as const;
function tomeAdult(board: Pick<Stop, 'lat'>, alight: Pick<Stop, 'lat'>): number | null {
  const north = Math.max(board.lat, alight.lat);
  if (north > DICHATO_FROM_LAT) return 830;
  return north > TOME_FROM_LAT ? 780 : null;
}

/** Pasaje de un tramo, de `board` a `alight`, en su sistema. */
export function legFareAmounts(system: FareSystem, board: Pick<Stop, 'id' | 'lat'>, alight: Pick<Stop, 'id' | 'lat'>): FareAmounts {
  switch (system) {
    case 'urbano':
      return { adult: URBAN_FARES.adult.amount, student: URBAN_FARES.student.amount, senior: URBAN_FARES.senior.amount };
    case 'biotren':
      return biotrenFare(board.id, alight.id) ?? UNKNOWN;
    case 'santa-juana':
      // Servicio licitado ELC0007: estudiantes $330; mayores y personas con discapacidad, gratis.
      return SANTA_JUANA;
    case 'tome':
      return { adult: tomeAdult(board, alight), student: null, senior: null };
    case 'lota':
    case 'otro':
      return UNKNOWN;
  }
}

/** Solo el pasaje adulto de un tramo, como `legFareAmounts` (el motor lo pide muchas veces). */
export function adultLegFare(system: FareSystem, board: Pick<Stop, 'id' | 'lat'>, alight: Pick<Stop, 'id' | 'lat'>): number | null {
  switch (system) {
    case 'urbano':
      return URBAN_FARES.adult.amount;
    case 'santa-juana':
      return SANTA_JUANA.adult;
    case 'tome':
      return tomeAdult(board, alight);
    default:
      return legFareAmounts(system, board, alight).adult;
  }
}

export interface FareLeg {
  system: FareSystem;
  board: Pick<Stop, 'id' | 'lat'>;
  alight: Pick<Stop, 'id' | 'lat'>;
}

export interface TripFarePart {
  system: FareSystem;
  /** Índices de los tramos del viaje que paga este pasaje (dos si es L2 con L1). */
  legs: number[];
  amounts: FareAmounts;
}

export interface TripFare {
  parts: TripFarePart[];
  /** Total por tipo de pasajero; null si algún pasaje de ese tipo no está publicado. */
  total: FareAmounts;
  /** Lo que suman los pasajes conocidos de cada tipo (para «$580 + la 302»). */
  known: Readonly<Record<FareKind, number>>;
}

const KINDS: readonly FareKind[] = ['adult', 'student', 'senior'];

/**
 * Los pasajes de un viaje. `walkedBefore[i]`: se caminó entre el tramo i - 1 y
 * el i (no es el mismo paradero), así que no hay integración entre ellos.
 */
export function tripFare(legs: readonly FareLeg[], walkedBefore: readonly boolean[] = []): TripFare {
  const parts: TripFarePart[] = [];
  let open: { part: TripFarePart; board: FareLeg['board'] } | null = null;
  legs.forEach((leg, i) => {
    const integrated =
      open != null && FARE_INTEGRATIONS.includes(leg.system) && open.part.system === leg.system && !walkedBefore[i];
    if (integrated && open) {
      open.part.legs.push(i);
      open.part.amounts = legFareAmounts(leg.system, open.board, leg.alight);
      return;
    }
    const part: TripFarePart = { system: leg.system, legs: [i], amounts: legFareAmounts(leg.system, leg.board, leg.alight) };
    parts.push(part);
    open = FARE_INTEGRATIONS.includes(leg.system) ? { part, board: leg.board } : null;
  });
  const total = {} as Record<FareKind, number | null>;
  const known = {} as Record<FareKind, number>;
  for (const kind of KINDS) {
    let sum = 0;
    let complete = true;
    for (const part of parts) {
      const amount = part.amounts[kind];
      if (amount == null) complete = false;
      else sum += amount;
    }
    total[kind] = complete ? sum : null;
    known[kind] = sum;
  }
  return { parts, total, known };
}
