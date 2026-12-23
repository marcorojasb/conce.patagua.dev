// Cascarón del visor: une la navegación (URL + historial, `useNavigation`),
// el mapa, los controles sobre el mapa y la superficie de fichas y
// herramientas. El estado de pantalla vive en el store de navegación; aquí
// solo se derivan las líneas del mapa, el foco y la fuente de micros.

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { ConceMap } from '@/components/conce-map';
import { Header } from '@/components/header';
import { MapHints } from '@/components/map-hints';
import { MapLayerControl } from '@/components/map-layer-control';
import { MapLegend } from '@/components/map-legend';
import { MapOverlayColumn, OverlayItem } from '@/components/map-overlay-column';
import { MicrosSlot } from '@/components/micros-slot';
import { NearbyCard } from '@/components/nearby-card';
import { Sidebar } from '@/components/sidebar';
import { TripGuideIsland } from '@/components/trip-guide-island';
import { StopIsland } from '@/components/stop-island';
import { SurfaceHost } from '@/components/surface-host';
import { WelcomeCard, useWelcomeCard } from '@/components/welcome-card';
import { CONCE_CENTER, ROUTES, ROUTES_BY_ID, useRoutesVersion } from '@/data/routes';
import { useAppNotices } from '@/hooks/use-app-notices';
import { useClock } from '@/hooks/use-clock';
import { useMapLayerStatuses } from '@/hooks/use-map-layer-statuses';
import { useIsDesktop, useMediaQuery } from '@/hooks/use-media-query';
import { LG_QUERY, SM_QUERY } from '@/lib/breakpoints';
import { usePlannerState } from '@/hooks/use-planner-state';
import { useTheme } from '@/hooks/use-theme';
import { useVehicleSources } from '@/hooks/use-vehicle-sources';
import type { DetourView } from '@/lib/detour-map';
import {
  LINES_CATALOG,
  findStop,
  flyMapTo,
  getNavState,
  isPendingRoute,
  useNavigation,
} from '@/hooks/use-view-state';
import { followStop, getFollowedStop, subscribeFollowExpired, subscribeFollowedStop } from '@/lib/followed-stop';
import { getTripGuide, guideLiveStopId, startTripGuide, subscribeTripGuide, subscribeTripGuideExpired } from '@/lib/trip-guide';
import { getMapViewport } from '@/lib/map-viewport';
import { outOfView, SPARSE_LAYERS } from '@/lib/layer-extent';
import { getNearby, subscribeNearby } from '@/lib/nearby';
import { isRouteOperatingNow } from '@/lib/operating-hours';
import { serviceMoment, useMeasuredFrequency } from '@/realtime/frequency';
import { installMeasuredServiceSpans } from '@/realtime/measured-service';
import { hiddenByFilter, resolveLines, setLinesVisible, toggleLine } from '@/lib/visible-lines';
import { clearFavorites, restoreFavorites } from '@/lib/favorites';
import { rememberRecent } from '@/lib/recent-items';
import type {
  DirectionId,
  LatLng,
  MapFocus,
  MapLayersState,
  MapTarget,
  MicrosMode,
  Selection,
  SelectOrigin,
  SimulationScope,
  SurfaceChrome,
  ToolId,
  StartActions,
} from '@/types/ui-contracts';

const EMPTY_IDS = new Set<string>();

// «Operando ahora» suma las horas en que el GPS ve correr cada línea.
installMeasuredServiceSpans();

export default function App() {
  const routesVersion = useRoutesVersion();
  const [theme, toggleTheme] = useTheme();
  const nav = useNavigation();
  const { state, select, refineRoute, togglePanel, openPanel, backSurface, closeSurface, setPrefs, openOverlay, closeOverlay } = nav;
  const { selection, panel, overlay, prefs, backLabel } = state;
  const isDesktop = useIsDesktop();
  const [dockedOpen, setDockedOpen] = useState(true);
  const [commandOpen, setCommandOpen] = useState(false);
  // «+N paraderos» de la barra abre el buscador con lo escrito allá.
  const [commandSeed, setCommandSeed] = useState<{ query: string } | null>(null);
  const onSearchAll = useCallback((query: string) => {
    setCommandSeed({ query });
    setCommandOpen(true);
  }, []);
  const welcome = useWelcomeCard();
  const hideWelcome = welcome.hide;
  const notices = useAppNotices(nav.invalid, hideWelcome);
  const pushNotice = notices.push;
  const { locationOn } = notices;

  // ── Líneas en el mapa ─────────────────────────────────────────────────────
  const visibleIds = useMemo(() => {
    void routesVersion;
    return resolveLines(prefs.lines, LINES_CATALOG).ids;
  }, [prefs.lines, routesVersion]);
  // "Operando ahora" se recalcula cada minuto, solo con el filtro puesto, y
  // cuando llegan las horas que mide el GPS (la frecuencia de hoy).
  const minute = useClock(60_000, prefs.onlyOperating);
  const measuredToday = useMeasuredFrequency(serviceMoment(new Date(minute)).dayType);
  const hiddenIds = useMemo(() => {
    void minute;
    void measuredToday;
    if (!prefs.onlyOperating) return EMPTY_IDS;
    return hiddenByFilter(visibleIds, (id) => {
      const route = ROUTES_BY_ID.get(id);
      return !!route && isRouteOperatingNow(route);
    });
  }, [visibleIds, prefs.onlyOperating, minute, measuredToday]);
  const networkIds = useMemo(
    () => (hiddenIds.size > 0 ? visibleIds.filter((id) => !hiddenIds.has(id)) : visibleIds),
    [visibleIds, hiddenIds],
  );

  // ── Selección y foco ──────────────────────────────────────────────────────
  const routePending = isPendingRoute(selection);
  const shownSelection = routePending ? null : selection;
  const selectedRouteId = shownSelection?.kind === 'route' ? shownSelection.id : null;
  const focus = useMemo<MapFocus | null>(() => {
    void routesVersion;
    if (shownSelection?.kind === 'route') return { routeIds: [shownSelection.id], directionId: shownSelection.dir };
    if (shownSelection?.kind === 'stop') {
      const network = new Set(networkIds);
      const serving = findStop(shownSelection.id)?.routes ?? [];
      const routeIds = serving.filter((id) => network.has(id));
      if (routeIds.length > 0) return { routeIds, directionId: null };
      // Ninguna de sus líneas está en tu mapa: se dibujan finas, para que el
      // paradero no quede como un punto entre calles vacías.
      return serving.length > 0 ? { routeIds: [], directionId: null, context: serving } : null;
    }
    return null;
  }, [shownSelection, networkIds, routesVersion]);
  // La ficha abierta de un recorrido o un paradero pasa a «Recientes» del
  // buscador (solo en memoria: src/lib/recent-items.ts).
  const recent = shownSelection?.kind === 'route' || shownSelection?.kind === 'stop' ? shownSelection : null;
  const recentKind = recent?.kind ?? null;
  const recentId = recent?.id ?? null;
  useEffect(() => {
    if (recentKind && recentId) rememberRecent({ kind: recentKind, id: recentId });
  }, [recentKind, recentId]);
  const surfaceOpen = !!panel || !!shownSelection;
  // Los desvíos se dibujan en el mapa mientras se mira su ficha: con la de
  // avisos, todos; con la de una línea o un paradero, los suyos.
  const detourRouteId = shownSelection?.kind === 'route' ? shownSelection.id : null;
  const detourDir = shownSelection?.kind === 'route' ? shownSelection.dir : null;
  const detourStopId = shownSelection?.kind === 'stop' ? shownSelection.id : null;
  const detourView = useMemo<DetourView | null>(() => {
    if (panel === 'notices') return { kind: 'all' };
    if (panel) return null;
    if (detourRouteId) return { kind: 'route', routeId: detourRouteId, directionId: detourDir };
    if (detourStopId) return { kind: 'stop', stopId: detourStopId };
    return null;
  }, [panel, detourRouteId, detourDir, detourStopId]);

  // ── Cerca de ti en el mapa ────────────────────────────────────────────────
  // Sus paraderos marcados y las micros que vienen a ellos destacadas. Con una
  // ficha o un panel abierto manda eso; vuelve al cerrarlo. Nada de esto va a
  // la URL: saldría la ubicación.
  const nearby = useSyncExternalStore(subscribeNearby, getNearby, getNearby);
  const nearbyOnMap = surfaceOpen ? null : nearby;

  // ── Paradero seguido ──────────────────────────────────────────────────────
  // En memoria (src/lib/followed-stop.ts), nunca en la URL. Con la ficha de
  // ese paradero abierta la isla no se muestra; con la de otro, queda en pausa.
  const followed = useSyncExternalStore(subscribeFollowedStop, getFollowedStop, getFollowedStop);
  const followedStop = followed ? findStop(followed.stopId) : null;
  const openStopId = shownSelection?.kind === 'stop' && !panel ? shownSelection.id : null;
  // A los 30 min sin tocar la isla se deja de seguir (D7); el aviso permite volver.
  useEffect(
    () =>
      subscribeFollowExpired((stop) => {
        pushNotice(`Se dejó de seguir ${findStop(stop.stopId)?.name ?? 'el paradero'} tras 30 min`, {
          label: 'Seguir otra vez',
          run: () => followStop(stop.stopId),
        });
      }),
    [pushNotice],
  );

  // ── Ir paso a paso ────────────────────────────────────────────────────────
  // En memoria (src/lib/trip-guide.ts), como el paradero seguido. Se apaga solo
  // a las 2 h; el aviso vuelve a la etapa en que iba.
  const guide = useSyncExternalStore(subscribeTripGuide, getTripGuide, getTripGuide);
  const guideStopId = guideLiveStopId(guide);
  useEffect(
    () =>
      subscribeTripGuideExpired((ended) => {
        pushNotice('«Ir» se apagó tras 2 h', {
          label: 'Ir otra vez',
          run: () => startTripGuide(ended.trip, { from: ended.stage }),
        });
      }),
    [pushNotice],
  );

  // ── Micros y llegadas en vivo ─────────────────────────────────────────────
  const { approach, vehicleFeed, gpsRoutes, liveSource, live, onRetrySchedule } = useVehicleSources({
    micros: prefs.micros,
    scope: prefs.scope,
    networkIds,
    focus,
    nearbyOnMap,
    selection: shownSelection,
    panelOpen: !!panel,
    guideStopId,
    followedStopId: followedStop?.id ?? null,
    routesVersion,
  });

  // ── Capas ─────────────────────────────────────────────────────────────────
  const layers = useMapLayerStatuses(prefs.layers.airQuality);
  // Paraderos viene encendida: el aviso de acercar el mapa para verlos sale
  // solo si alguien la encendió en Capas, no en cada visita a toda la ciudad.
  const [paraderosTurnedOn, setParaderosTurnedOn] = useState(false);
  const onLayersChange = useCallback(
    (patch: Partial<MapLayersState>) => {
      if (patch.paraderos === true) setParaderosTurnedOn(true);
      const before = getNavState().prefs.layers;
      setPrefs((p) => ({ layers: { ...p.layers, ...patch } }));
      // Corredores, rurales y tramos futuros son pocos y lejos: encendidos con
      // el mapa en otra parte, se dice cuántos no se ven y «Ver» los encuadra.
      const view = getMapViewport()?.bounds;
      const layer = SPARSE_LAYERS.find((key) => patch[key] === true && !before[key]);
      const hidden = view && layer ? outOfView(layer, view) : null;
      if (hidden) pushNotice(hidden.text, { label: 'Ver', run: () => flyMapTo({ kind: 'bounds', path: hidden.path }) });
    },
    [setPrefs, pushNotice],
  );
  const onLayersOpenChange = useCallback(
    (open: boolean) => (open ? openOverlay('layers') : closeOverlay()),
    [openOverlay, closeOverlay],
  );

  // ── Acciones ──────────────────────────────────────────────────────────────
  const selectAndHideWelcome = useCallback(
    (next: Selection, origin: SelectOrigin) => {
      hideWelcome();
      select(next, origin);
    },
    [hideWelcome, select],
  );
  const onSelectRouteFromList = useCallback(
    (id: string, dir?: DirectionId) => selectAndHideWelcome({ kind: 'route', id, dir: dir ?? null, tab: 'info' }, 'list'),
    [selectAndHideWelcome],
  );
  const onSelectStopFromList = useCallback(
    (id: string) => selectAndHideWelcome({ kind: 'stop', id }, 'list'),
    [selectAndHideWelcome],
  );
  const onSelectPlaceFromList = useCallback(
    (place: { kind: 'poi' | 'terminal'; id: string }) => selectAndHideWelcome(place, 'list'),
    [selectAndHideWelcome],
  );
  const onMapSelect = useCallback(
    (target: MapTarget) => {
      if (target.kind === 'planner') {
        openPanel('planner');
      } else if (target.kind === 'vehicle') {
        selectAndHideWelcome({ kind: 'route', id: target.routeId, dir: target.directionId, tab: 'info' }, 'map');
      } else if (target.kind === 'route') {
        selectAndHideWelcome({ kind: 'route', id: target.id, dir: null, tab: 'info' }, 'map');
      } else {
        selectAndHideWelcome({ kind: target.kind, id: target.id }, 'map');
      }
    },
    [selectAndHideWelcome, openPanel],
  );

  // «Ir» empezó: en el teléfono se cierra el planificador y queda el mapa con la isla.
  const onGoStarted = useCallback(() => {
    if (!isDesktop) closeSurface();
  }, [isDesktop, closeSurface]);
  const planner = usePlannerState({
    a: prefs.planner.a,
    b: prefs.planner.b,
    open: panel === 'planner',
    overlay,
    networkIds,
    noLines: visibleIds.length === 0,
    routesVersion,
    onSelectRoute: onSelectRouteFromList,
    onSelectStop: onSelectStopFromList,
    onNotice: pushNotice,
    onGoStarted,
  });
  // Con el planificador cerrado y «Ir» en camino, el mapa dibuja el viaje que se sigue.
  const guideJourney = panel !== 'planner' ? (guide?.trip.journey ?? null) : null;
  const plannerOnMap = useMemo(
    () =>
      guideJourney && guide
        ? { a: guide.trip.a, b: guide.trip.b, midpoint: null, journey: guideJourney, walkPaths: guide.trip.walkPaths ?? null }
        : {
            a: prefs.planner.a,
            b: prefs.planner.b,
            midpoint: planner.midpoint,
            journey: planner.openJourney,
            walkPaths: planner.openWalkPaths,
          },
    [guideJourney, guide, prefs.planner.a, prefs.planner.b, planner.midpoint, planner.openJourney, planner.openWalkPaths],
  );

  const onToggleVisible = useCallback(
    (id: string) => {
      hideWelcome();
      setPrefs((p) => ({ lines: toggleLine(p.lines, id, LINES_CATALOG) }));
    },
    [hideWelcome, setPrefs],
  );
  const onSetVisible = useCallback(
    (ids: readonly string[], visible: boolean) => {
      hideWelcome();
      setPrefs((p) => ({ lines: setLinesVisible(p.lines, ids, visible, LINES_CATALOG) }));
    },
    [hideWelcome, setPrefs],
  );
  const onSetLineVisible = useCallback((id: string, visible: boolean) => onSetVisible([id], visible), [onSetVisible]);
  const onClearAll = useCallback(() => {
    const before = getNavState().prefs.lines;
    const count = resolveLines(before, LINES_CATALOG).ids.length;
    if (count === 0) return;
    setPrefs({ lines: [] });
    pushNotice(`Quitadas ${count} ${count === 1 ? 'línea' : 'líneas'}`, {
      label: 'Deshacer',
      run: () => setPrefs({ lines: before }),
    });
  }, [setPrefs, pushNotice]);
  const onClearFavorites = useCallback(() => {
    const before = clearFavorites();
    const count = before.lines.length + before.stops.length;
    pushNotice(`Quitados ${count} ${count === 1 ? 'favorito' : 'favoritos'}`, {
      label: 'Deshacer',
      run: () => restoreFavorites(before),
    });
  }, [pushNotice]);
  const onSetOperatorVisible = useCallback(
    (operator: string, visible: boolean) => {
      const before = getNavState().prefs.lines;
      const current = new Set(resolveLines(before, LINES_CATALOG).ids);
      const ids = ROUTES.filter((r) => r.operator === operator).map((r) => r.id);
      const changed = ids.filter((id) => current.has(id) !== visible).length;
      if (changed === 0) return;
      hideWelcome();
      setPrefs({ lines: setLinesVisible(before, ids, visible, LINES_CATALOG) });
      pushNotice(`${visible ? 'Agregados' : 'Quitados'} ${changed} ${changed === 1 ? 'recorrido' : 'recorridos'}`, {
        label: 'Deshacer',
        run: () => setPrefs({ lines: before }),
      });
    },
    [hideWelcome, setPrefs, pushNotice],
  );
  const onToggleOnlyOperating = useCallback(() => setPrefs((p) => ({ onlyOperating: !p.onlyOperating })), [setPrefs]);
  const onClearOperatingFilter = useCallback(() => setPrefs({ onlyOperating: false }), [setPrefs]);
  const onModeChange = useCallback((micros: MicrosMode) => setPrefs({ micros }), [setPrefs]);
  const onShowMicros = useCallback(() => setPrefs({ micros: 'on' }), [setPrefs]);
  const onScopeChange = useCallback((scope: SimulationScope) => setPrefs({ scope }), [setPrefs]);
  const onToggleTool = useCallback((tool: ToolId) => togglePanel(tool), [togglePanel]);
  const onOpenPlanner = useCallback(() => openPanel('planner'), [openPanel]);
  const onOpenSources = useCallback(() => openPanel('sources'), [openPanel]);
  const onOpenNotices = useCallback(() => openPanel('notices'), [openPanel]);
  const onRecenter = useCallback(
    () => flyMapTo({ kind: 'point', lat: CONCE_CENTER.lat, lng: CONCE_CENTER.lng, zoom: 12 }),
    [],
  );
  const onParaderosZoomIn = useCallback(() => {
    // Acerca sin correr el centro: lo que se mira sigue en el mismo lugar.
    const viewport = getMapViewport();
    const center = viewport?.center ?? CONCE_CENTER;
    flyMapTo({ kind: 'view', lat: center.lat, lng: center.lng, zoom: 15 });
  }, []);
  // Atajo de la tarjeta de inicio: paraderos encendidos y el mapa acercado al
  // centro, donde se ven (desde zoom 14).
  const onShowStops = useCallback(() => {
    hideWelcome();
    setPrefs((p) => ({ layers: { ...p.layers, paraderos: true } }));
    flyMapTo({ kind: 'point', lat: CONCE_CENTER.lat, lng: CONCE_CENTER.lng, zoom: 16 });
    pushNotice('Toca un paradero para ver sus llegadas en vivo');
  }, [hideWelcome, setPrefs, pushNotice]);
  const onSearch = useCallback(() => setCommandOpen(true), []);
  // "Dónde recargar" (ficha de recorrido) y "Cerca de ti": la capa de
  // recarga encendida; desde "Cerca de ti", además, el mapa sobre el punto.
  const onShowRecharge = useCallback(() => {
    setPrefs((p) => ({ layers: { ...p.layers, recharge: true } }));
    pushNotice('Recarga BusApp: centros de atención y comercios en el mapa');
  }, [setPrefs, pushNotice]);
  const onShowRechargePoint = useCallback(
    (point: LatLng) => {
      setPrefs((p) => ({ layers: { ...p.layers, recharge: true } }));
      flyMapTo({ kind: 'point', lat: point.lat, lng: point.lng, zoom: 17 });
    },
    [setPrefs],
  );

  // Barra lateral: acoplada en escritorio (estado local); en móvil es una
  // capa transitoria del historial, así Atrás y Escape la cierran.
  // En tableta (768 a 1023 px) la barra (320) y la ficha (380) juntas dejaban
  // una tira de mapa: con una ficha abierta la barra se pliega, como en el
  // teléfono, y vuelve sola al cerrarla. Abierta a mano sobre una ficha, se
  // queda hasta que se abre otra.
  const isLarge = useMediaQuery(LG_QUERY, true);
  const smUp = useMediaQuery(SM_QUERY, true);
  const surfaceKey = panel ? `panel:${panel}` : shownSelection ? `${shownSelection.kind}:${shownSelection.id}` : null;
  const [sidebarOverSurface, setSidebarOverSurface] = useState<string | null>(null);
  // Al cerrar la ficha se olvida: la misma ficha abierta otra vez vuelve a plegarla.
  if (surfaceKey == null && sidebarOverSurface != null) setSidebarOverSurface(null);
  const foldedForSurface = isDesktop && !isLarge && surfaceKey != null && sidebarOverSurface !== surfaceKey;
  const sidebarOpen = isDesktop ? dockedOpen && !foldedForSurface : overlay === 'sidebar';
  // En el teléfono la barra es un diálogo: cabecera, mapa y fichas quedan inertes detrás.
  const sidebarModal = !isDesktop && sidebarOpen;
  const onToggleSidebar = useCallback(() => {
    if (isDesktop && foldedForSurface) {
      setDockedOpen(true);
      setSidebarOverSurface(surfaceKey);
    } else if (isDesktop) setDockedOpen((open) => !open);
    else if (getNavState().overlay === 'sidebar') closeOverlay();
    else openOverlay('sidebar');
  }, [isDesktop, foldedForSurface, surfaceKey, openOverlay, closeOverlay]);
  const onCloseSidebar = useCallback(() => {
    if (isDesktop) setDockedOpen(false);
    else closeOverlay();
  }, [isDesktop, closeOverlay]);
  const onOpenLines = useCallback(() => {
    if (isDesktop) {
      setDockedOpen(true);
      if (foldedForSurface) setSidebarOverSurface(surfaceKey);
    } else openOverlay('sidebar');
  }, [isDesktop, foldedForSurface, surfaceKey, openOverlay]);

  // La ficha no cargó (sin red, o un despliegue nuevo que main.tsx no pudo
  // recargar): se cierra, pero diciéndolo, no como si se cerrara sola.
  const onSurfaceError = useCallback(() => {
    closeSurface();
    pushNotice('No se pudo abrir: revisa la conexión y vuelve a intentar');
  }, [closeSurface, pushNotice]);

  const chrome = useMemo<SurfaceChrome>(
    () => ({
      onClose: closeSurface,
      back: backLabel ? { label: backLabel, onBack: () => backSurface() } : null,
      collapsed: overlay === 'pick-a' || overlay === 'pick-b' || overlay === 'sidebar',
    }),
    [closeSurface, backSurface, backLabel, overlay],
  );

  const pickHint = useMemo(
    () => (planner.pick ? { target: planner.pick, onCancel: planner.panel.onCancelPick } : null),
    [planner.pick, planner.panel.onCancelPick],
  );
  const operatingHint = useMemo(
    () => (prefs.onlyOperating ? { hiddenCount: hiddenIds.size, onClear: onClearOperatingFilter } : null),
    [prefs.onlyOperating, hiddenIds.size, onClearOperatingFilter],
  );
  const paraderosHint = useMemo(
    () => (prefs.layers.paraderos && paraderosTurnedOn ? { onZoomIn: onParaderosZoomIn } : null),
    [prefs.layers.paraderos, paraderosTurnedOn, onParaderosZoomIn],
  );
  // A/B del planificador con el planificador cerrado: los pines siguen en el
  // mapa (y en el enlace) hasta que se quitan; el aviso dice de qué son.
  const hasPlannerPoints = !!(prefs.planner.a || prefs.planner.b);
  const onClearPlannerPoints = useCallback(() => setPrefs({ planner: { a: null, b: null } }), [setPrefs]);
  const plannerPointsHint = useMemo(
    // Con «Ir» en camino, la isla ya es el planificador sobre el mapa.
    () => (hasPlannerPoints && panel !== 'planner' && !guide ? { onOpen: onOpenPlanner, onClear: onClearPlannerPoints } : null),
    [hasPlannerPoints, panel, guide, onOpenPlanner, onClearPlannerPoints],
  );
  // Sola aparece sin nada abierto; pedida con "?" aparece igual sobre una ficha.
  // Con "Cerca de ti" ya hay una tarjeta abierta: sola, no se suma la de inicio.
  const showWelcome = welcome.visible && !overlay && (welcome.requested || (!surfaceOpen && !locationOn));
  const start = useMemo<StartActions>(() => {
    // Cada puerta deja atrás la tarjeta de inicio, como elegir algo.
    const then = (action: () => void) => () => {
      hideWelcome();
      action();
    };
    return {
      // Con la barra a la vista, sus líneas y favoritos ya están al lado.
      onOpenLines: sidebarOpen ? undefined : then(onOpenLines),
      onShowStops,
      onOpenPlanner: then(onOpenPlanner),
      onShowAll: prefs.scope === 'all' ? undefined : then(() => setPrefs({ scope: 'all', micros: 'on' })),
      onSelectRoute: onSelectRouteFromList,
      onSelectStop: onSelectStopFromList,
    };
  }, [hideWelcome, sidebarOpen, onOpenLines, onShowStops, onOpenPlanner, prefs.scope, setPrefs, onSelectRouteFromList, onSelectStopFromList]);
  // El detalle GPS por línea (largo) se pliega si debajo hay avisos o la
  // tarjeta de inicio, o si una ficha ocupa la derecha: taparía lo encuadrado.
  const gpsDetailCollapsed =
    surfaceOpen ||
    showWelcome ||
    locationOn ||
    !!notices.notice ||
    !!pickHint ||
    !!operatingHint ||
    !!plannerPointsHint;
  // Desde 640 px, una tarjeta de la columna; en el teléfono, una hoja de abajo
  // (NearbyCard decide su forma con el mismo corte).
  const nearbyCard =
    surfaceOpen && !isDesktop ? null : (
      <NearbyCard live={live} onSelectStop={onSelectStopFromList} onShowRecharge={onShowRechargePoint} onPlanFrom={planner.onPlanFrom} />
    );

  return (
    <div className="flex h-full w-full flex-col bg-background text-foreground">
      {/* Con teclado, la lista de ~100 recorridos de la barra lateral queda antes del mapa:
          el primer Tab ofrece saltarla (estudio de usuarios, 7-dic-2026). */}
      <a
        href="#mapa"
        inert={sidebarModal}
        data-skip-link
        className="sr-only z-50 rounded-md bg-background px-3 py-2 text-cuerpo leading-5 font-medium shadow-md focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus-ring"
      >
        Saltar al mapa
      </a>
      <Header
        theme={theme}
        onToggleTheme={toggleTheme}
        onToggleSidebar={onToggleSidebar}
        onSelectRoute={onSelectRouteFromList}
        onSelectStop={onSelectStopFromList}
        onSelectPlace={onSelectPlaceFromList}
        commandOpen={commandOpen}
        onCommandOpenChange={setCommandOpen}
        commandSeed={commandSeed}
        inert={sidebarModal}
      />

      <div className="relative flex min-h-0 flex-1">
        <Sidebar
          open={sidebarOpen}
          modal={!isDesktop}
          onClose={onCloseSidebar}
          routes={ROUTES}
          visibleRouteIds={visibleIds}
          hiddenByFilter={hiddenIds}
          onToggleVisible={onToggleVisible}
          onSetVisible={onSetVisible}
          onClearAll={onClearAll}
          onClearFavorites={onClearFavorites}
          selectedRouteId={selectedRouteId}
          onSelectRoute={onSelectRouteFromList}
          onSelectStop={onSelectStopFromList}
          onSearchAll={onSearchAll}
          onlyOperatingNow={prefs.onlyOperating}
          onToggleOnlyOperatingNow={onToggleOnlyOperating}
          onOpenPlanner={onOpenPlanner}
          onOpenSources={onOpenSources}
        />

        <main id="mapa" tabIndex={-1} inert={sidebarModal} className="relative flex-1 outline-none">
          <h1 className="sr-only">Mapa del transporte público del Gran Concepción</h1>
          <ConceMap
            theme={theme}
            networkRouteIds={networkIds}
            focus={focus}
            selection={shownSelection}
            layers={prefs.layers}
            layerLoad={layers.load}
            layerRetryKeys={layers.retryKeys}
            airQuality={layers.airStations}
            vehicleFeed={vehicleFeed}
            vehiclesDense={prefs.scope === 'all'}
            planner={plannerOnMap}
            pick={planner.pick}
            onPick={planner.onMapPick}
            flyTo={nav.flyTo}
            surfaceOpen={surfaceOpen}
            nearby={nearbyOnMap}
            approach={approach}
            detourView={detourView}
            onSelect={onMapSelect}
          />

          <MapOverlayColumn
            hideLegendOnPhone={surfaceOpen}
            legend={
              <MapLegend
                micros={prefs.micros}
                layers={prefs.layers}
                collapsed={surfaceOpen || showWelcome}
                plannerPoints={hasPlannerPoints}
                nearby={!!nearbyOnMap?.stops.length}
                lines={networkIds}
                detourView={detourView}
              />
            }
          >
            {guide && (
              <OverlayItem>
                <TripGuideIsland guide={guide} live={live} />
              </OverlayItem>
            )}
            {followedStop && openStopId !== followedStop.id && (
              <OverlayItem>
                <StopIsland
                  stop={followedStop}
                  // Con la ficha de otro paradero o la subida de «Ir», el visor consulta ese: la isla queda en pausa.
                  paused={openStopId != null || (guideStopId != null && guideStopId !== followedStop.id)}
                  live={live}
                  onOpen={onSelectStopFromList}
                />
              </OverlayItem>
            )}
            <OverlayItem>
              <MicrosSlot
                mode={prefs.micros}
                onModeChange={onModeChange}
                scope={prefs.scope}
                onScopeChange={onScopeChange}
                routes={gpsRoutes}
                selectedRouteId={selectedRouteId}
                stopLive={liveSource ? live : null}
                // Con una ficha abierta o la tarjeta de inicio (que trae las mismas puertas), sin líneas la barra no va.
                start={surfaceOpen || showWelcome ? undefined : start}
                compact={surfaceOpen && !isDesktop}
                detailCollapsed={gpsDetailCollapsed}
                onRetrySchedule={onRetrySchedule}
                // Los avisos van en la misma barra; en el teléfono con una ficha abierta, en la ficha.
                onOpenNotices={!(surfaceOpen && !isDesktop) && panel !== 'notices' ? onOpenNotices : undefined}
              />
            </OverlayItem>
            <OverlayItem>
              <MapHints
                operatingFilter={operatingHint}
                paraderosZoom={paraderosHint}
                pick={pickHint}
                plannerPoints={plannerPointsHint}
                notice={notices.notice}
                onDismissNotice={notices.dismiss}
              />
            </OverlayItem>
            {/* En el teléfono con una ficha abierta queda poco mapa: "Cerca de ti" vuelve al cerrarla. */}
            {nearbyCard && smUp && <OverlayItem>{nearbyCard}</OverlayItem>}
            {showWelcome && (
              <OverlayItem className="animate-fade-in">
                <WelcomeCard
                  onSearch={onSearch}
                  start={start}
                  onDismiss={hideWelcome}
                />
              </OverlayItem>
            )}
          </MapOverlayColumn>

          {/* En el teléfono, "Cerca de ti" es una hoja de abajo, fuera de la columna. */}
          {!smUp && nearbyCard}

          <MapLayerControl
            layers={prefs.layers}
            onLayersChange={onLayersChange}
            status={layers.status}
            onRetry={layers.onRetry}
            layersOpen={overlay === 'layers'}
            onLayersOpenChange={onLayersOpenChange}
            onRecenter={onRecenter}
            activePanel={panel}
            onToggleTool={onToggleTool}
          />
        </main>
      </div>

      {/* Sin caja propia: las fichas se ubican igual; solo quedan inertes detrás de la barra en el teléfono. */}
      <div className="contents" inert={sidebarModal}>
        <SurfaceHost
          selection={selection}
          panel={panel}
          chrome={chrome}
          theme={theme}
          prefs={prefs}
          visibleRouteIds={visibleIds}
          live={live}
          planner={planner.panel}
          onSelect={selectAndHideWelcome}
          onRefineRoute={refineRoute}
          onSetLineVisible={onSetLineVisible}
          onSetOperatorVisible={onSetOperatorVisible}
          onShowMicros={onShowMicros}
          onShowRecharge={onShowRecharge}
          onPlanFrom={planner.onPlanFrom}
          onPlanTo={planner.onPlanTo}
          onError={onSurfaceError}
          futureTraceError={layers.futureTraceError}
          onRetryFutureTrace={layers.onRetryFutureTrace}
          ruralTraceError={layers.ruralTraceError}
          onRetryRuralTrace={layers.onRetryRuralTrace}
          corridorTraceError={layers.corridorTraceError}
          onRetryCorridorTrace={layers.onRetryCorridorTrace}
        />
      </div>
    </div>
  );
}
