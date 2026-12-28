// Micros con GPS del mapa y qué sentidos van estimados. Con las micros a la
// vista consulta el GPS de las líneas dadas (useRouteVehicles: cada 30 s con
// la pestaña a la vista) y las velocidades de la última hora por tramo
// (useBusSpeeds, cada 5 min), envejece las posiciones con un reloj de 5 s,
// hace avanzar cada micro desde su último reporte (gps-ahead.ts) y publica
// las micros en gpsVehicleFeed. Con eso, la frecuencia medida (`a` y lo
// normal a esta hora) y lo que dicen los detectores del recolector, decide
// sentido por sentido si va con GPS, en pausa, sin GPS o fuera de servicio
// (gps-coverage.ts) y lo publica para la simulación (map-vehicle-feed.ts),
// que estima solo los sin GPS. Con las micros ocultas no consulta nada y
// publica [].
//
// Devuelve el resumen para la barra «Ahora en el mapa» (MicrosControl). Ese
// objeto cambia solo cuando cambia algo que se muestra, no con cada tic del
// reloj: quien lo usa no se vuelve a dibujar cada 5 s.
//
// Lo llama un solo componente (MicrosSlot): el store de useRouteVehicles y la
// fuente del mapa son uno para la app.

import { useEffect, useMemo } from 'react';
import { ROUTES, useRoutesVersion } from '@/data/routes';
import { useClock } from '@/hooks/use-clock';
import { useRouteVehicles } from '@/hooks/use-route-vehicles';
import { measuredDirectionWindow } from '@/lib/measured-edges';
import { gtfsStopPlace } from '@/lib/stop-index';
import { currentAnomalies, useAnomalies } from '@/realtime/anomalies';
import { serviceMoment, useMeasuredFrequency } from '@/realtime/frequency';
import { directionKey, gpsCoverage } from '@/realtime/gps-coverage';
import { gpsViewKey, summarizeGpsLines } from '@/realtime/gps-mode-summary';
import { buildGpsMapVehicles, publishGpsVehicles, stopGpsOnMap, type StopGpsArrivals } from '@/realtime/gps-vehicle-feed';
import { indexLiveServices, liveView } from '@/realtime/live-arrivals';
import { gpsServicesFor, gpsStatusByRoute, sourceClock, type RouteGpsStatus } from '@/realtime/route-vehicles';
import { publishGpsCoverage } from '@/realtime/map-vehicle-feed';
import { useBusSpeeds } from '@/realtime/segment-speeds';
import { useSimulationStatus } from '@/realtime/use-simulated-vehicles';
import type { GpsModeOptions, GpsModeView, MapVehicle } from '@/types/ui-contracts';

const AGE_TICK_MS = 5_000;
const NO_VEHICLES: readonly MapVehicle[] = [];

const IDLE_VIEW: GpsModeView = {
  active: false,
  loading: false,
  failure: null,
  fetchedAt: null,
  lines: [],
  vehicles: 0,
  estimated: 0,
  unmeasured: 0,
  stale: 0,
  sourceDown: false,
};

export function useGpsMode({ enabled, routes, selectedRouteId, stopLive }: GpsModeOptions): GpsModeView {
  const routesVersion = useRoutesVersion();
  const selection = useMemo(() => gpsServicesFor(routes, { selectedRouteId }), [routes, selectedRouteId]);
  const { state, loading } = useRouteVehicles(enabled ? selection.pairs : null);
  const speeds = useBusSpeeds(enabled);
  // Sin avanzar con la pestaña oculta (useClock): nadie mira el mapa.
  const now = useClock(AGE_TICK_MS, enabled);

  const routesById = useMemo(() => new Map(routes.map((route) => [route.id, route])), [routes]);
  // Las llegadas del paradero pueden ser de cualquier línea, no solo de las del mapa.
  const liveServices = useMemo(() => {
    void routesVersion;
    return indexLiveServices(ROUTES);
  }, [routesVersion]);

  // Las del paradero con la misma regla que la ficha usa para decir qué dibuja el mapa.
  const stop = useMemo<StopGpsArrivals | null>(() => {
    if (!enabled || !stopLive?.state.snapshot) return null;
    return stopGpsOnMap(liveView(stopLive.state, now, stopLive.loading));
  }, [enabled, stopLive, now]);

  // Posiciones envejecidas en el reloj del servidor: un equipo con la hora
  // corrida no las ve todas vencidas.
  const sourceNow = sourceClock(state, now);
  const vehicles = useMemo(
    () =>
      enabled
        ? buildGpsMapVehicles({
            byService: state.byService,
            routeByPair: selection.routeByPair,
            routesById,
            liveServices,
            stop,
            now: sourceNow,
            speeds,
          })
        : NO_VEHICLES,
    [enabled, state.byService, selection.routeByPair, routesById, liveServices, stop, sourceNow, speeds],
  );

  useEffect(() => {
    publishGpsVehicles(vehicles);
  }, [vehicles]);
  useEffect(() => () => publishGpsVehicles(NO_VEHICLES), []);

  // Lo normal a esta hora: la medición del tipo de día de hoy y, mientras no
  // la haya (un sábado sin días medidos), la de días hábiles.
  const { dayType, hour, minute } = serviceMoment(new Date(now));
  const frequency = useMeasuredFrequency(enabled ? dayType : null);
  const fallback = useMeasuredFrequency(enabled && dayType !== 0 ? 0 : null);
  const anomalies = useAnomalies(enabled);
  const coverage = useMemo(() => {
    if (!enabled) return null;
    const result = gpsCoverage({
      routeByPair: selection.routeByPair,
      codeOf: (routeId) => routesById.get(routeId)?.code,
      state,
      now: sourceNow,
      frequency,
      fallback: dayType === 0 ? null : fallback,
      hour,
      minute,
      windowOf: (key) => measuredDirectionWindow(frequency, key, gtfsStopPlace),
      anomalies: currentAnomalies(anomalies, now),
    });
    // Un sentido con una micro con GPS dibujada (también una del paradero abierto) nunca se estima.
    for (const vehicle of vehicles) {
      if (vehicle.directionId == null) continue;
      const key = directionKey(vehicle.routeId, vehicle.directionId);
      if (result.byDirection.has(key)) result.byDirection.set(key, 'gps');
    }
    return result;
  }, [enabled, selection.routeByPair, routesById, state, sourceNow, frequency, fallback, dayType, hour, minute, anomalies, now, vehicles]);
  useEffect(() => {
    publishGpsCoverage(coverage);
  }, [coverage]);
  useEffect(() => () => publishGpsCoverage(null), []);
  const simulation = useSimulationStatus();

  const view: GpsModeView = useMemo(() => {
    if (!enabled) return IDLE_VIEW;
    // Cada fila cuenta lo que el mapa dibuja de esa línea (sin repetir
    // patente, con las del paradero abierto): nunca otro número.
    const drawnByRoute = new Map<string, number>();
    let stale = 0;
    for (const vehicle of vehicles) {
      if (vehicle.stale) stale += 1;
      drawnByRoute.set(vehicle.routeId, (drawnByRoute.get(vehicle.routeId) ?? 0) + 1);
    }
    const statusByRoute = new Map<string, { status: RouteGpsStatus; vehicles: number; lastSignalAgeMs?: number }>();
    for (const [routeId, entry] of gpsStatusByRoute(selection.routeByPair, state, sourceNow)) {
      const drawn = drawnByRoute.get(routeId) ?? 0;
      statusByRoute.set(routeId, drawn > 0 ? { status: 'live', vehicles: drawn } : { ...entry, vehicles: 0 });
    }
    return {
      active: true,
      loading,
      failure: state.lastFailure,
      // En la hora del equipo, para que "hace 12 s" no dependa de su reloj corrido.
      fetchedAt: state.fetchedAt != null ? state.fetchedAt + (now - sourceNow) : null,
      lines: summarizeGpsLines(selection, routesById, statusByRoute, coverage, simulation.byRoute, simulation.unmeasuredByRoute),
      vehicles: vehicles.length,
      estimated: simulation.count,
      unmeasured: simulation.unmeasured,
      stale,
      sourceDown: coverage?.sourceDown ?? false,
    };
  }, [enabled, selection, state, now, sourceNow, vehicles, loading, routesById, coverage, simulation]);

  // El resumen se rehace en cada tic, pero se entrega el mismo objeto mientras
  // su clave (todo lo que se muestra de él) no cambie: así la barra no se
  // dibuja de nuevo cada 5 s.
  const key = gpsViewKey(view);
  return useMemo(() => view, [key]); // react-doctor-disable-line react-doctor/exhaustive-deps -- `key` resume `view`.
}
