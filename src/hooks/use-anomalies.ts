// Lo que no anda como lo común a esta hora (src/realtime/anomalies.ts), ya
// llevado a las líneas y paraderos del visor (src/lib/anomalies.ts), para el
// chip y la ficha de avisos, las fichas de línea y de paradero, el mapa y su
// leyenda. Todos comparten la misma consulta.

import { useMemo } from 'react';
import { ROUTES, useRoutesVersion } from '@/data/routes';
import { useClock } from '@/hooks/use-clock';
import { NO_ANOMALIES, resolveAnomalies, tacoDrawings, type ResolvedAnomalies, type TacoDrawing } from '@/lib/anomalies';
import type { DetourView } from '@/lib/detour-map';
import { ANOMALIES_REFRESH_MS, currentAnomalies, useAnomalies } from '@/realtime/anomalies';

const CLOCK_MS = 60_000;

/**
 * Lo que dicen ahora los detectores, en líneas y paraderos del visor (vacío
 * mientras no llega, si falla o si la evaluación es vieja). `every`: cada
 * cuánto se quiere al día; sin `enabled`, no se pide.
 */
export function useResolvedAnomalies(enabled = true, every = ANOMALIES_REFRESH_MS): ResolvedAnomalies {
  const raw = useAnomalies(enabled, every);
  const routesVersion = useRoutesVersion();
  // La edad de la evaluación se mira al minuto.
  const minute = Math.floor(useClock(CLOCK_MS, enabled) / 60_000);
  return useMemo(() => {
    void routesVersion;
    if (!enabled) return NO_ANOMALIES;
    return resolveAnomalies(currentAnomalies(raw, minute * 60_000), ROUTES);
  }, [enabled, raw, routesVersion, minute]);
}

/** Los tacos dibujados en el mapa para lo que se mira (tacoView); sin nada que mirar (null), ninguno y sin consulta. */
export function useTacoDrawings(view: DetourView | null): TacoDrawing[] {
  const anomalies = useResolvedAnomalies(view != null);
  return useMemo(() => (view ? tacoDrawings(anomalies.tacos, ROUTES, view) : []), [anomalies, view]);
}
