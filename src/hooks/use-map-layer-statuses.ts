// Estado de carga de las capas que bajan su dato al encenderlas (las que
// tienen `load` en map-layers.ts) y de la calidad del aire, con un reintento
// por capa.

import { useCallback, useMemo, useState, type Dispatch, type SetStateAction } from 'react';
import { useAirQuality } from '@/hooks/use-air-quality';
import { IDLE_LAYER_STATUS, type LayerLoadStatus, type LayerStatusControls } from '@/lib/layer-load-status';
import { LOADABLE_LAYERS } from '@/lib/map-layers';
import type { LoadableLayer } from '@/types/ui-contracts';

type ByLayer<T> = Record<LoadableLayer, T>;

function byLayer<T>(value: (layer: LoadableLayer) => T): ByLayer<T> {
  return Object.fromEntries(LOADABLE_LAYERS.map((layer) => [layer, value(layer)])) as ByLayer<T>;
}

/** Controles de una capa: identidad estable, porque las capas los tienen en las dependencias de sus efectos. */
function controlsFor(layer: LoadableLayer, setStatuses: Dispatch<SetStateAction<ByLayer<LayerLoadStatus>>>): LayerStatusControls {
  const set = (status: LayerLoadStatus) => setStatuses((all) => ({ ...all, [layer]: status }));
  return {
    start: () => set({ loading: true, error: null, ready: false }),
    succeed: () => set({ loading: false, error: null, ready: true }),
    fail: (err, fallback) => set({ loading: false, error: err instanceof Error ? err.message : fallback, ready: false }),
    reset: () => set(IDLE_LAYER_STATUS),
  };
}

export function useMapLayerStatuses(airQualityOn: boolean) {
  const [statuses, setStatuses] = useState<ByLayer<LayerLoadStatus>>(() => byLayer(() => IDLE_LAYER_STATUS));
  const load = useMemo(() => byLayer((layer) => controlsFor(layer, setStatuses)), []);
  const [retryKeys, setRetryKeys] = useState<ByLayer<number>>(() => byLayer(() => 0));
  const [airRetryKey, setAirRetryKey] = useState(0);
  const airQuality = useAirQuality(airQualityOn, airRetryKey);
  const status = useMemo(
    () => ({
      ...statuses,
      airQuality: { stations: airQuality.stations.length, loading: airQuality.loading, error: airQuality.error },
    }),
    [statuses, airQuality],
  );
  const onRetry = useCallback((layer: LoadableLayer | 'airQuality') => {
    if (layer === 'airQuality') setAirRetryKey((k) => k + 1);
    else setRetryKeys((keys) => ({ ...keys, [layer]: keys[layer] + 1 }));
  }, []);
  const onRetryFutureTrace = useCallback(() => onRetry('future'), [onRetry]);
  const onRetryRuralTrace = useCallback(() => onRetry('rural'), [onRetry]);
  const onRetryCorridorTrace = useCallback(() => onRetry('corridors'), [onRetry]);
  return {
    load,
    status,
    retryKeys,
    airStations: airQuality.stations,
    onRetry,
    futureTraceError: statuses.future.error != null,
    onRetryFutureTrace,
    ruralTraceError: statuses.rural.error != null,
    onRetryRuralTrace,
    corridorTraceError: statuses.corridors.error != null,
    onRetryCorridorTrace,
  };
}
