// La corrección de los minutos de un paradero (minutesCorrection en
// src/realtime/live-arrivals.ts: los de la app que quedan y los del visor con
// el GPS) con la última medición del recolector (/api/app-error, que se pide
// mientras haya un paradero abierto).

import { useMemo } from 'react';
import { useAppError } from '@/realtime/app-error';
import { minutesCorrection, type AppMinutesCorrection, type LiveServiceMatch } from '@/realtime/live-arrivals';

/** Para `liveView`: null sin paradero o sin medición. */
export function useAppMinutesCorrection(
  stopId: string | null,
  services: ReadonlyMap<string, LiveServiceMatch>,
): AppMinutesCorrection | null {
  const table = useAppError(stopId != null);
  return useMemo(() => (stopId ? minutesCorrection(table, stopId, services) : null), [table, stopId, services]);
}
