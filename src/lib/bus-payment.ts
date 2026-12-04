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

/** Días entre dos fechas "YYYY-MM-DD" (b − a). */
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

/** Días de la marcha blanca, el primero y el último incluidos. */
const MIXED_DAYS = daysBetween(BUS_PAYMENT_START, BUS_CASH_LAST_DAY) + 1;

export interface CashPeriodProgress {
  /** Día de la marcha blanca que es hoy, desde 1. */
  day: number;
  totalDays: number;
  /** Días con efectivo a bordo que quedan, hoy incluido. */
  daysLeft: number;
}

/** En qué día de la marcha blanca va hoy; null antes y después de ella. */
export function cashPeriodProgress(now: Date): CashPeriodProgress | null {
  if (busPaymentPhase(now) !== 'mixed') return null;
  const day = daysBetween(BUS_PAYMENT_START, chileDate(now)) + 1;
  return { day, totalDays: MIXED_DAYS, daysLeft: MIXED_DAYS - day + 1 };
}

/** Desde cuántos días antes del fin del efectivo la tarifa lo avisa. */
const CASH_WARNING_DAYS = 14;

/** Días con efectivo a bordo que quedan, hoy incluido, en las dos últimas semanas de la marcha blanca; null fuera de ellas. */
export function cashDaysLeft(now: Date): number | null {
  const progress = cashPeriodProgress(now);
  return progress && progress.daysLeft <= CASH_WARNING_DAYS ? progress.daysLeft : null;
}
