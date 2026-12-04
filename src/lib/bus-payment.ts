// Pago electrónico de las micros del Gran Concepción (BusApp, operado por
// Busmatick): cronograma de la seremi y del operador, y qué servicios del
// visor lo usan. Marcha blanca con pago mixto (efectivo o electrónico) del
// 1-12-2026 al 28-02-2027; desde el 1-03-2027 se elimina el efectivo a bordo.
// Fuentes: Diario Concepción 25-09 y 30-11-2026, El Conquistador 1-12-2026,
// mibusapp.cl (ver el artículo /wiki/buspay). Las fechas se comparan en hora
// de Chile.

import { chileDate } from '@/lib/chile-time';

export const BUS_PAYMENT_START = '2026-12-01';
export const BUS_CASH_LAST_DAY = '2027-02-28';
/** Primer día sin efectivo a bordo: el que sigue a BUS_CASH_LAST_DAY. */
export const BUS_ELECTRONIC_ONLY_FROM = '2027-03-01';

/** Antes de la marcha blanca, durante (efectivo o electrónico) y después (solo electrónico). */
export type BusPaymentPhase = 'cash-only' | 'mixed' | 'electronic';

export function busPaymentPhase(now: Date): BusPaymentPhase {
  const today = chileDate(now);
  if (today < BUS_PAYMENT_START) return 'cash-only';
  if (today < BUS_ELECTRONIC_ONLY_FROM) return 'mixed';
  return 'electronic';
}

/** Desde cuántos días antes del fin del efectivo la tarifa lo avisa. */
const CASH_WARNING_DAYS = 14;

/** Días con efectivo a bordo que quedan, hoy incluido, en las dos últimas semanas de la marcha blanca; null fuera de ellas. */
export function cashDaysLeft(now: Date): number | null {
  if (busPaymentPhase(now) !== 'mixed') return null;
  const days = Math.round((Date.parse(BUS_CASH_LAST_DAY) - Date.parse(chileDate(now))) / 86_400_000) + 1;
  return days <= CASH_WARNING_DAYS ? days : null;
}
