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

/** "lunes a viernes de 08:30 a 19:30 horas; sábado, …" → "L–V 08:30–19:30 · …" para el tooltip. */
export function shortHours(hours: string): string {
  return hours
    .replace(/\.$/, '')
    .replace(/lunes a viernes/gi, 'L–V')
    .replace(/sábado, domingo y festivos/gi, 'S, D y festivos')
    .replace(/de (\d{1,2}:\d{2}) a (\d{1,2}:\d{2}) horas/gi, '$1–$2')
    .replace(/;\s*/g, ' · ');
}
