// Estado de carga de las capas que bajan su dato al encenderlas (cobertura,
// ciclovías, áreas verdes, colegios, recarga, tramos futuros, velocidad) y de la calidad
// del aire, con un reintento por capa.

import { useCallback, useMemo, useState } from 'react';
import { useAirQuality } from '@/hooks/use-air-quality';
import { useLayerStatus } from '@/hooks/use-layer-status';
import type { LoadableLayer } from '@/types/ui-contracts';

const NO_RETRIES: Record<LoadableLayer, number> = { coverage: 0, cycleways: 0, greenspace: 0, schools: 0, recharge: 0, future: 0, speeds: 0 };

export function useMapLayerStatuses(airQualityOn: boolean) {
  const coverage = useLayerStatus();
  const cycleways = useLayerStatus();
  const greenspace = useLayerStatus();
  const schools = useLayerStatus();
  const recharge = useLayerStatus();
  const future = useLayerStatus();
  const speeds = useLayerStatus();
  const [retryKeys, setRetryKeys] = useState(NO_RETRIES);
  const [airRetryKey, setAirRetryKey] = useState(0);
  const airQuality = useAirQuality(airQualityOn, airRetryKey);
  const load = useMemo(
    () => ({
      coverage: coverage.controls,
      cycleways: cycleways.controls,
      greenspace: greenspace.controls,
      schools: schools.controls,
      recharge: recharge.controls,
      future: future.controls,
      speeds: speeds.controls,
    }),
    [coverage.controls, cycleways.controls, greenspace.controls, schools.controls, recharge.controls, future.controls, speeds.controls],
  );
  const status = useMemo(
    () => ({
      coverage: coverage.status,
      cycleways: cycleways.status,
      greenspace: greenspace.status,
      schools: schools.status,
      recharge: recharge.status,
      future: future.status,
      speeds: speeds.status,
      airQuality: { stations: airQuality.stations.length, loading: airQuality.loading, error: airQuality.error },
    }),
    [coverage.status, cycleways.status, greenspace.status, schools.status, recharge.status, future.status, speeds.status, airQuality],
  );
  const onRetry = useCallback((layer: LoadableLayer | 'airQuality') => {
    if (layer === 'airQuality') setAirRetryKey((k) => k + 1);
    else setRetryKeys((keys) => ({ ...keys, [layer]: keys[layer] + 1 }));
  }, []);
  const onRetryFutureTrace = useCallback(() => onRetry('future'), [onRetry]);
  return {
    load,
    status,
    retryKeys,
    airStations: airQuality.stations,
    onRetry,
    futureTraceError: future.status.error != null,
    onRetryFutureTrace,
  };
}
