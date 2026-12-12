// «Ahora en el mapa» sobre el mapa. El GPS se consulta aquí y no en App: cada
// sondeo (30 s) y cada tic de antigüedad vuelve a dibujar solo esta barra, no
// todo el visor. El mapa recibe las micros por `mapVehicleFeed`.

import { memo } from 'react';
import { MicrosControl } from '@/components/micros-control';
import { useGpsMode } from '@/hooks/use-gps-mode';
import type { LiveArrivalsSnapshot } from '@/hooks/use-live-arrivals';
import type { Route } from '@/types/transport';
import type { MicrosMode, SimulationScope } from '@/types/ui-contracts';

interface MicrosSlotProps {
  mode: MicrosMode;
  onModeChange: (mode: MicrosMode) => void;
  scope: SimulationScope;
  onScopeChange: (scope: SimulationScope) => void;
  /** Recorridos a consultar en orden de prioridad: foco primero, luego los últimos agregados. */
  routes: readonly Route[];
  selectedRouteId: string | null;
  stopLive: LiveArrivalsSnapshot | null;
  onOpenLines: () => void;
  /** Teléfono con una ficha abierta: la fila de las cifras y, si algo falla, una línea. */
  compact: boolean;
  /** Detalle GPS por línea plegado: ficha abierta en escritorio o avisos debajo. */
  detailCollapsed: boolean;
  onRetrySchedule: () => void;
  /** Fila de avisos de servicio dentro de la barra; sin ella no va (ficha de avisos abierta). */
  onOpenNotices?: () => void;
}

export const MicrosSlot = memo(function MicrosSlot({
  mode,
  onModeChange,
  scope,
  onScopeChange,
  routes,
  selectedRouteId,
  stopLive,
  onOpenLines,
  compact,
  detailCollapsed,
  onRetrySchedule,
  onOpenNotices,
}: MicrosSlotProps) {
  const gps = useGpsMode({ enabled: mode === 'on', routes, selectedRouteId, stopLive });
  return (
    <MicrosControl
      mode={mode}
      onModeChange={onModeChange}
      scope={scope}
      onScopeChange={onScopeChange}
      gps={gps}
      onOpenLines={onOpenLines}
      compact={compact}
      onRetrySchedule={onRetrySchedule}
      selectedRouteId={selectedRouteId}
      detailCollapsed={detailCollapsed}
      onOpenNotices={onOpenNotices}
    />
  );
});
