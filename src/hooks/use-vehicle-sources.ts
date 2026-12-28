// Micros en el mapa y llegadas en vivo. Una sola fuente de micros (las con
// GPS y, en los sentidos sin GPS, estimadas: map-vehicle-feed.ts) y un
// paradero consultado en vivo a la vez.

import { useCallback, useMemo, useState } from 'react';
import { ROUTES, ROUTES_BY_ID } from '@/data/routes';
import { useLiveArrivals } from '@/hooks/use-live-arrivals';
import { findStop } from '@/lib/stop-index';
import type { SimulationCounting } from '@/lib/micros-meta';
import type { NearbyState } from '@/lib/nearby';
import { buildApproach } from '@/lib/nearby-approach';
import { liveStopCode, onlyUntrackedLines } from '@/realtime/live-arrivals';
import { mapVehicleFeed, simulates } from '@/realtime/map-vehicle-feed';
import { serviceMoment, useMeasuredFrequency } from '@/realtime/frequency';
import { useBusSpeeds } from '@/realtime/segment-speeds';
import { buildSimulationRoutes } from '@/realtime/simulated-vehicles';
import { useSimulationControl } from '@/realtime/use-simulated-vehicles';
import type { MapFocus, MicrosMode, Selection, SimulationScope } from '@/types/ui-contracts';

interface Options {
  micros: MicrosMode;
  scope: SimulationScope;
  /** Líneas de la red en el mapa (sin las que esconde «Operando ahora»). */
  networkIds: readonly string[];
  focus: MapFocus | null;
  /** «Cerca de ti» cuando manda en el mapa (sin ficha ni panel abiertos). */
  nearbyOnMap: NearbyState | null;
  /** Ficha a la vista (null mientras la del recorrido espera sus datos). */
  selection: Selection | null;
  panelOpen: boolean;
  /** La subida de «Ir» mientras caminas a ella o esperas: va después de la ficha abierta. */
  guideStopId: string | null;
  /** Paradero seguido (la isla sobre el mapa): va después de «Ir». */
  followedStopId: string | null;
  routesVersion: number;
}

export function useVehicleSources({
  micros,
  scope,
  networkIds,
  focus,
  nearbyOnMap,
  selection,
  panelOpen,
  guideStopId,
  followedStopId,
  routesVersion,
}: Options) {
  // Micros que vienen a los paraderos de «Cerca de ti», destacadas en el mapa.
  const nearbyStopsKey = nearbyOnMap?.stops.map((s) => s.stop.id).join(',') ?? '';
  const approach = useMemo(() => {
    void routesVersion;
    if (!nearbyStopsKey || micros === 'off') return null;
    // En "Toda la red" todos los recorridos están en el mapa: ninguna micro se esconde por no venir.
    const onMap = scope === 'all' ? ROUTES.map((r) => r.id) : networkIds;
    return buildApproach(nearbyStopsKey.split(','), ROUTES, onMap);
  }, [nearbyStopsKey, micros, scope, networkIds, routesVersion]);

  const vehicleFeed = micros === 'on' ? mapVehicleFeed : null;
  // La cifra es de lo que el mapa dibuja. "Mis líneas" cuenta las de la red y
  // del foco: las de los recorridos que pasan por "Cerca de ti" también se
  // simulan, pero el mapa dibuja solo las que vienen. Con un sentido elegido,
  // el mapa no dibuja las del otro. Por clave, así el reloj de "Operando
  // ahora" o elegir otro paradero de las mismas líneas no reinicia el tic.
  const ownKey = [...new Set([...networkIds, ...(focus?.routeIds ?? [])])].sort().join(',');
  const hiddenScheduleId =
    focus?.routeIds.length === 1 && focus.directionId != null ? `${focus.routeIds[0]}#${1 - focus.directionId}` : null;
  const counting = useMemo<SimulationCounting>(
    () => ({
      routeIds: scope === 'all' ? null : new Set(ownKey.split(',').filter(Boolean)),
      hiddenScheduleId,
    }),
    [scope, ownKey, hiddenScheduleId],
  );
  const simulationKey =
    scope === 'all' ? 'all' : [...new Set([...ownKey.split(',').filter(Boolean), ...(approach?.routeIds ?? [])])].sort().join(',');
  const simulationRoutes = useMemo(() => {
    void routesVersion;
    if (simulationKey === 'all') return buildSimulationRoutes(ROUTES);
    const ids = new Set(simulationKey.split(','));
    return buildSimulationRoutes(ROUTES.filter((r) => ids.has(r.id)));
  }, [simulationKey, routesVersion]);
  const [scheduleRetryKey, setScheduleRetryKey] = useState(0);
  const onRetrySchedule = useCallback(() => setScheduleRetryKey((k) => k + 1), []);
  // Cada cuánto pasan según el GPS: las estimadas de los sentidos sin GPS salen a ese intervalo.
  const frequency = useMeasuredFrequency(micros === 'on' ? serviceMoment(new Date()).dayType : null);
  // Y avanzan al ritmo de la última hora por tramo (la misma foto que usan las micros con GPS).
  const speeds = useBusSpeeds(micros === 'on');
  // Solo los sentidos sin GPS (simulates): con GPS, el mapa dibuja las del GPS.
  useSimulationControl({
    enabled: micros === 'on',
    routes: simulationRoutes,
    counting,
    retryKey: scheduleRetryKey,
    frequency,
    filter: simulates,
    speeds,
  });

  // GPS: los mismos recorridos que la simulación (en "Toda la red", todos),
  // primero el foco, luego las agregadas más recientemente y después las que
  // pasan por "Cerca de ti".
  const gpsRoutes = useMemo(() => {
    void routesVersion;
    const ids = [
      ...(focus?.routeIds ?? []),
      ...[...networkIds].reverse(),
      ...(scope === 'all' ? ROUTES.map((r) => r.id) : (approach?.routeIds ?? [])),
    ];
    return [...new Set(ids)].flatMap((id) => ROUTES_BY_ID.get(id) ?? []);
  }, [focus, networkIds, scope, approach, routesVersion]);

  // Llegadas en vivo de un solo paradero: el de la ficha a la vista; sin
  // ficha, la subida de «Ir» (su isla), el seguido (la isla), y si no, el más
  // cercano de "Cerca de ti" (sus llegadas van en la tarjeta y, en GPS, sus
  // micros al mapa). Nunca de los que solo tocan líneas que la fuente no sigue (302/304).
  const openStop = selection?.kind === 'stop' && !panelOpen ? findStop(selection.id) : null;
  const guideStop = guideStopId ? findStop(guideStopId) : null;
  const followedStop = followedStopId ? findStop(followedStopId) : null;
  const nearestStopId = nearbyOnMap?.stops[0]?.stop.id ?? null;
  const liveSource = openStop ?? guideStop ?? followedStop ?? (nearestStopId ? findStop(nearestStopId) : null);
  const liveStopTracked = useMemo(() => {
    if (!liveSource || routesVersion === 0) return false;
    return !onlyUntrackedLines(liveSource.routes.flatMap((id) => ROUTES_BY_ID.get(id) ?? []));
  }, [liveSource, routesVersion]);
  const live = useLiveArrivals(liveSource && liveStopTracked && liveStopCode(liveSource.id) ? liveSource.id : null);

  return { approach, vehicleFeed, gpsRoutes, liveSource, live, onRetrySchedule };
}
