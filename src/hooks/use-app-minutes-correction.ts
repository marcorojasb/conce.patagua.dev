// La corrección de los minutos de la app de un paradero (appMinutesCorrection
// en src/realtime/live-arrivals.ts) con la última medición del recolector
// (/api/app-error, que se pide mientras haya un paradero abierto).

import { useMemo } from 'react';
import { useAppError } from '@/realtime/app-error';
import { appMinutesCorrection, type AppMinutesCorrection, type LiveServiceMatch } from '@/realtime/live-arrivals';

/** Para `liveView`: null sin paradero o sin medición. */
export function useAppMinutesCorrection(
  stopId: string | null,
  services: ReadonlyMap<string, LiveServiceMatch>,
): AppMinutesCorrection | null {
  const table = useAppError(stopId != null);
  return useMemo(() => (stopId ? appMinutesCorrection(table, stopId, services) : null), [table, stopId, services]);
}
