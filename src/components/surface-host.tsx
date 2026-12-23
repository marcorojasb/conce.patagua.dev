// La única superficie a la vista (panel derecho en escritorio, hoja inferior
// en móvil): el panel si hay uno, si no la ficha de la selección. El historial
// es la pila; aquí solo se elige qué mostrar y se le pasa el marco común
// (`chrome`: "← anterior" y "×").
//
// Fichas y herramientas se cargan recién al abrirse: no hacen falta para el
// primer dibujo del mapa y sacarlas del chunk principal lo mantiene dentro del
// presupuesto (scripts/check-bundle-budget.ts).

import { lazy } from 'react';
import { LazyBoundary } from '@/components/lazy-boundary';
import { ROUTES_BY_ID, useRoutesVersion } from '@/data/routes';
import { TERMINALS } from '@/data/terminals.generated';
import type { LiveArrivalsSnapshot } from '@/hooks/use-live-arrivals';
import { findStop, flyMapTo, flyTargetFor, isPendingRoute } from '@/hooks/use-view-state';
import { isRouteOperatingNow } from '@/lib/operating-hours';
import type { Theme } from '@/types/transport';
import type {
  DirectionId,
  LatLng,
  PanelId,
  PlannerPanelProps,
  RouteTab,
  Selection,
  SelectOrigin,
  SurfaceChrome,
  ViewPrefs,
} from '@/types/ui-contracts';

const RouteDetailSheet = lazy(() =>
  import('@/components/route-detail/route-detail-sheet').then((m) => ({ default: m.RouteDetailSheet })),
);
const StopDetailSheet = lazy(() =>
  import('@/components/stop-detail-sheet').then((m) => ({ default: m.StopDetailSheet })),
);
const TerminalDetailSheet = lazy(() =>
  import('@/components/terminal-detail-sheet').then((m) => ({ default: m.TerminalDetailSheet })),
);
const PoiDetailSheet = lazy(() =>
  import('@/components/poi-detail-sheet').then((m) => ({ default: m.PoiDetailSheet })),
);
const CorridorDetailSheet = lazy(() =>
  import('@/components/corridor-detail-sheet').then((m) => ({ default: m.CorridorDetailSheet })),
);
const FutureProjectSheet = lazy(() =>
  import('@/components/future-project-sheet').then((m) => ({ default: m.FutureProjectSheet })),
);
const RuralServiceSheet = lazy(() =>
  import('@/components/rural-service-sheet').then((m) => ({ default: m.RuralServiceSheet })),
);
const ServiceNoticesSheet = lazy(() =>
  import('@/components/service-notices-sheet').then((m) => ({ default: m.ServiceNoticesSheet })),
);
const DataSourcesSheet = lazy(() =>
  import('@/components/data-sources-sheet').then((m) => ({ default: m.DataSourcesSheet })),
);
const FloatingToolsPanel = lazy(() =>
  import('@/components/floating-tools-panel').then((m) => ({ default: m.FloatingToolsPanel })),
);

interface SurfaceHostProps {
  selection: Selection | null;
  panel: PanelId | null;
  chrome: SurfaceChrome;
  theme: Theme;
  prefs: ViewPrefs;
  /** Líneas en el mapa (sin aplicar el filtro de horario). */
  visibleRouteIds: readonly string[];
  live: LiveArrivalsSnapshot;
  planner: PlannerPanelProps;
  onSelect: (selection: Selection, origin: SelectOrigin) => void;
  onRefineRoute: (patch: { tab?: RouteTab; dir?: DirectionId | null }) => void;
  onSetLineVisible: (id: string, visible: boolean) => void;
  onSetOperatorVisible: (operator: string, visible: boolean) => void;
  /** Muestra las micros en el mapa (si estaban ocultas) desde la ficha del paradero. */
  onShowMicros: () => void;
  /** "Dónde recargar": enciende la capa Recarga BusApp. */
  onShowRecharge: () => void;
  onPlanFrom: (point: LatLng) => void;
  onPlanTo: (point: LatLng) => void;
  /** El chunk de la superficie no cargó: se cierra y el mapa sigue. */
  onError: () => void;
  /** Falló la geometría de Tramos futuros (la ficha del proyecto lo avisa). */
  futureTraceError: boolean;
  onRetryFutureTrace: () => void;
  /** Falló el trazado de los buses rurales (la ficha del servicio lo avisa). */
  ruralTraceError: boolean;
  onRetryRuralTrace: () => void;
  /** Falló el trazado de los corredores interurbanos (la ficha del corredor lo avisa). */
  corridorTraceError: boolean;
  onRetryCorridorTrace: () => void;
}

function selectRoute(onSelect: SurfaceHostProps['onSelect']) {
  return (id: string, dir?: DirectionId) => onSelect({ kind: 'route', id, dir: dir ?? null, tab: 'info' }, 'list');
}

function focusOn(selection: Selection): () => void {
  return () => {
    const target = flyTargetFor(selection);
    if (target) flyMapTo(target);
  };
}

export function SurfaceHost(props: SurfaceHostProps) {
  // Las fichas leen ROUTES/STOPS, que crecen al llegar el chunk GTFS.
  useRoutesVersion();
  return (
    <LazyBoundary onError={props.onError} resetKey={surfaceKey(props)}>
      {renderSurface(props)}
    </LazyBoundary>
  );
}

/** Qué superficie se muestra: un panel o la ficha de una selección. */
function surfaceKey({ panel, selection }: SurfaceHostProps): string {
  if (panel) return `panel:${panel}`;
  if (!selection) return '';
  return `${selection.kind}:${'id' in selection ? selection.id : ''}`;
}

function renderSurface({
  selection,
  panel,
  chrome,
  theme,
  prefs,
  visibleRouteIds,
  live,
  planner,
  onSelect,
  onRefineRoute,
  onSetLineVisible,
  onSetOperatorVisible,
  onShowMicros,
  onShowRecharge,
  onPlanFrom,
  onPlanTo,
  futureTraceError,
  onRetryFutureTrace,
  ruralTraceError,
  onRetryRuralTrace,
  corridorTraceError,
  onRetryCorridorTrace,
}: SurfaceHostProps) {
  if (panel === 'sources') return <DataSourcesSheet chrome={chrome} />;
  if (panel === 'notices') {
    return (
      <ServiceNoticesSheet chrome={chrome} onSelectRoute={selectRoute(onSelect)} onSelectStop={(id) => onSelect({ kind: 'stop', id }, 'list')} />
    );
  }
  if (panel) {
    return (
      <FloatingToolsPanel
        tool={panel}
        chrome={chrome}
        planner={planner}
        onSetOperatorVisible={onSetOperatorVisible}
        onSelectRoute={selectRoute(onSelect)}
        visibleRouteIds={visibleRouteIds}
        theme={theme}
        scope={prefs.scope}
        layers={prefs.layers}
        onShowRecharge={onShowRecharge}
      />
    );
  }
  if (!selection || isPendingRoute(selection)) return null;

  switch (selection.kind) {
    case 'route': {
      const route = ROUTES_BY_ID.get(selection.id);
      if (!route) return null;
      const onMap = visibleRouteIds.includes(route.id);
      return (
        <RouteDetailSheet
          key={route.id}
          chrome={chrome}
          route={route}
          tab={selection.tab}
          onTabChange={(tab) => onRefineRoute({ tab })}
          directionId={selection.dir}
          onDirectionChange={(dir) => onRefineRoute({ dir })}
          membership={{
            onMap,
            hiddenByFilter: prefs.onlyOperating && !isRouteOperatingNow(route),
            onAdd: () => onSetLineVisible(route.id, true),
            onRemove: () => onSetLineVisible(route.id, false),
          }}
          onFocusRoute={focusOn(selection)}
          onSelectStop={(id) => onSelect({ kind: 'stop', id }, 'list')}
          onShowRecharge={onShowRecharge}
          onSelectProject={(id) => onSelect({ kind: 'project', id }, 'list')}
        />
      );
    }
    case 'stop': {
      const stop = findStop(selection.id);
      if (!stop) return null;
      return (
        <StopDetailSheet
          key={stop.id}
          chrome={chrome}
          stop={stop}
          live={live}
          micros={prefs.micros}
          onShowMicros={onShowMicros}
          onSelectRoute={selectRoute(onSelect)}
          onSelectStop={(id) => onSelect({ kind: 'stop', id }, 'list')}
          onPlanFrom={onPlanFrom}
          onPlanTo={onPlanTo}
        />
      );
    }
    case 'terminal': {
      const terminal = TERMINALS.find((t) => t.id === selection.id);
      if (!terminal) return null;
      return (
        <TerminalDetailSheet
          key={terminal.id}
          chrome={chrome}
          terminal={terminal}
          onFocus={focusOn(selection)}
          onSelectStop={(id) => onSelect({ kind: 'stop', id }, 'list')}
          onSelectRoute={(id) => onSelect({ kind: 'route', id, dir: null, tab: 'info' }, 'list')}
          onPlanFrom={onPlanFrom}
          onPlanTo={onPlanTo}
        />
      );
    }
    case 'poi': {
      // Los de Salud y Educación pueden llegar por enlace sin su capa: la ficha los carga.
      return (
        <PoiDetailSheet
          key={selection.id}
          chrome={chrome}
          placeId={selection.id}
          onFocus={focusOn(selection)}
          onSelectStop={(id) => onSelect({ kind: 'stop', id }, 'list')}
          onSelectRoute={(id) => onSelect({ kind: 'route', id, dir: null, tab: 'info' }, 'list')}
          onPlanFrom={onPlanFrom}
          onPlanTo={onPlanTo}
        />
      );
    }
    case 'corridor':
      return (
        <CorridorDetailSheet
          key={selection.id}
          chrome={chrome}
          corridorId={selection.id}
          onFocus={focusOn(selection)}
          traceError={corridorTraceError}
          onRetryTrace={onRetryCorridorTrace}
          onSelectRural={(code) => onSelect({ kind: 'rural', id: code }, 'list')}
        />
      );
    case 'project':
      return (
        <FutureProjectSheet
          key={selection.id}
          chrome={chrome}
          projectId={selection.id}
          onFocus={focusOn(selection)}
          traceError={futureTraceError}
          onRetryTrace={onRetryFutureTrace}
          onSelectRoute={selectRoute(onSelect)}
        />
      );
    case 'rural':
      return (
        <RuralServiceSheet
          key={selection.id}
          chrome={chrome}
          code={selection.id}
          onFocus={focusOn(selection)}
          traceError={ruralTraceError}
          onRetryTrace={onRetryRuralTrace}
        />
      );
  }
}
