// Centros de atención y comercios de recarga del pago electrónico (BusApp),
// en un chunk diferido: lo piden la capa "Recarga BusApp" y "Cerca de ti"
// (punto de recarga más cercano) solo cuando hacen falta.

import type { BusappRechargePoint, BusappServiceCenter } from '@/data/busapp-points.generated';

export interface RechargeData {
  centers: readonly BusappServiceCenter[];
  points: readonly BusappRechargePoint[];
}

let cache: RechargeData | null = null;
let pending: Promise<RechargeData> | null = null;

export function loadRechargeData(): Promise<RechargeData> {
  if (cache) return Promise.resolve(cache);
  pending ??= import('@/data/busapp-points.generated')
    .then((mod) => {
      cache = { centers: mod.BUSAPP_SERVICE_CENTERS, points: mod.BUSAPP_RECHARGE_POINTS };
      return cache;
    })
    .catch((err: unknown) => {
      pending = null;
      throw err;
    });
  return pending;
}

export function rechargeDataNow(): RechargeData | null {
  return cache;
}

const SMALL_WORDS = new Set(['de', 'del', 'la', 'las', 'los', 'el', 'y', 'e']);

/**
 * Las direcciones vienen como las escribió cada comercio ("AV CHILE 444",
 * "Padre Alberto hurtado 95"): las palabras todo en mayúsculas o todo en
 * minúsculas pasan a mayúscula inicial; las que ya traen mayúsculas y
 * minúsculas ("Gutiérrez") quedan como están.
 */
export function tidyAddress(address: string): string {
  return address.replace(/\p{L}+/gu, (word, offset: number) => {
    const lower = word.toLocaleLowerCase('es-CL');
    if (word !== lower && word !== word.toLocaleUpperCase('es-CL')) return word;
    if (offset > 0 && SMALL_WORDS.has(lower)) return lower;
    return lower.charAt(0).toLocaleUpperCase('es-CL') + lower.slice(1);
  });
}

/** "lunes a viernes de 08:30 a 19:30 horas; sábado, …" → "L–V 08:30–19:30 · …" para el tooltip. */
export function shortHours(hours: string): string {
  return hours
    .replace(/\.$/, '')
    .replace(/lunes a viernes/gi, 'L–V')
    .replace(/sábado, domingo y festivos/gi, 'S, D y festivos')
    .replace(/de (\d{1,2}:\d{2}) a (\d{1,2}:\d{2}) horas/gi, '$1–$2')
    .replace(/;\s*/g, ' · ');
}
