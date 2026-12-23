import { lazy, Suspense, useMemo, type ReactNode } from 'react';
import { Building2, CreditCard, Download, Gauge, ImageDown, Route as RouteIcon } from 'lucide-react';
import { AboutDataFold } from '@/components/about-data-fold';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { List } from '@/components/ui/list';
import { Notice } from '@/components/ui/notice';
import { LineBadges } from '@/components/line-badges';
import { PlannerPanel } from '@/components/planner-panel';
import { FloatingInfoPanel } from '@/components/floating-info-panel';
import { NETWORK_COPY_DATE } from '@/data/bus-feeds';
import { ROUTES, useRoutesVersion } from '@/data/routes';
import { useOperatorStats } from '@/lib/operator-stats';
import { isInterurban, routePillCode } from '@/lib/route-labels';
import type { FloatingToolsPanelProps, ToolId } from '@/types/ui-contracts';

const ExportTool = lazy(() => import('@/components/export-tool'));
const WallpaperTool = lazy(() => import('@/components/wallpaper-tool'));
const DataQualityTool = lazy(() => import('@/components/data-quality-tool'));
const BusappCardTool = lazy(() => import('@/components/busapp-card-tool'));

// Mismos nombres que los botones de la columna de herramientas (map-layer-control).
const TOOL_META: Record<ToolId, { label: string; Icon: typeof RouteIcon }> = {
  planner: { label: 'Planificador', Icon: RouteIcon },
  card: { label: 'Tarjeta BusApp', Icon: CreditCard },
  operators: { label: 'Operadores', Icon: Building2 },
  quality: { label: 'Calidad de datos', Icon: Gauge },
  export: { label: 'Descargar datos', Icon: Download },
  wallpaper: { label: 'Fondo de pantalla', Icon: ImageDown },
};

export function FloatingToolsPanel({
  tool,
  chrome,
  planner,
  onSetOperatorVisible,
  onSelectRoute,
  visibleRouteIds,
  theme,
  scope,
  layers,
  onShowRecharge,
}: FloatingToolsPanelProps) {
  const meta = TOOL_META[tool];

  return (
    <FloatingInfoPanel
      chrome={chrome}
      title={meta.label}
      titleIcon={<meta.Icon />}
      headerTools={
        tool === 'planner' && (planner.a || planner.b) ? (
          <Button type="button" size="sm" variant="ghost" className="px-2 text-muted-foreground hover:text-foreground coarse:h-11" onClick={planner.onClear}>
            Limpiar
          </Button>
        ) : undefined
      }
      closeLabel="Cerrar herramienta"
      // Las herramientas cortas no ocupan toda la altura en escritorio (con
      // contenido largo el panel igual tiene tope y desplazamiento propio).
      fit={tool === 'planner' || tool === 'quality' || tool === 'export'}
    >
      {tool === 'planner' && <PlannerPanel {...planner} />}

      {tool === 'card' && (
        <LazyPanelFallback>
          <BusappCardTool onShowRecharge={onShowRecharge} />
        </LazyPanelFallback>
      )}

      {tool === 'operators' && (
        <OperatorsTool visibleRouteIds={visibleRouteIds} onSetOperatorVisible={onSetOperatorVisible} onSelectRoute={onSelectRoute} />
      )}

      {tool === 'export' && (
        <LazyPanelFallback>
          <ExportTool visibleRouteIds={visibleRouteIds} />
        </LazyPanelFallback>
      )}

      {tool === 'quality' && (
        <LazyPanelFallback>
          <DataQualityTool onSelectRoute={onSelectRoute} />
        </LazyPanelFallback>
      )}

      {tool === 'wallpaper' && (
        <LazyPanelFallback>
          <WallpaperTool
            visibleRouteIds={visibleRouteIds}
            theme={theme}
            scope={scope}
            layers={layers}
            plannerMidpoint={planner.midpoint}
            plannerOrigin={planner.a}
            plannerDestination={planner.b}
          />
        </LazyPanelFallback>
      )}
    </FloatingInfoPanel>
  );
}

/**
 * Operadores con sus recorridos en insignias, que abren su ficha, y una
 * casilla que los pone o los quita todos del mapa, la misma de la barra de
 * recorridos. El panel sigue abierto (App avisa «Agregados N · Deshacer»).
 */
function OperatorsTool({
  visibleRouteIds,
  onSetOperatorVisible,
  onSelectRoute,
}: {
  visibleRouteIds: readonly string[];
  onSetOperatorVisible: (operator: string, visible: boolean) => void;
  onSelectRoute: (id: string) => void;
}) {
  const operatorStats = useOperatorStats();
  const routesVersion = useRoutesVersion();
  const microCounts = useMemo(() => {
    void routesVersion;
    const micros = ROUTES.filter((r) => r.type === 'micro');
    const interurban = micros.filter(isInterurban).length;
    return { all: micros.length, urban: micros.length - interurban, interurban };
  }, [routesVersion]);
  const visible = useMemo(() => new Set(visibleRouteIds), [visibleRouteIds]);

  return (
    <div className="space-y-3">
      <List>
        {operatorStats.map((s) => {
          const shown = s.routes.filter((r) => visible.has(r.id)).length;
          return (
            <li key={s.operator} className="flex items-start gap-2 py-2" data-operator={s.operator}>
              <div className="min-w-0 flex-1 pt-1">
                <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                  <h3 className="text-cuerpo font-medium leading-5">{s.operator}</h3>
                  <span className="text-detalle tabular-nums text-muted-foreground">{s.totalKm.toFixed(0)} km</span>
                </div>
                <LineBadges
                  className="mt-1"
                  lines={s.routes.map((r) => ({ service: r.id, code: routePillCode(r), color: r.color, routeId: r.id, directionId: null }))}
                  onSelectRoute={onSelectRoute}
                />
              </div>
              <Checkbox
                className="-mr-2"
                checked={shown === 0 ? false : shown === s.routesCount ? true : 'mixed'}
                onCheckedChange={(checked) => onSetOperatorVisible(s.operator, checked)}
                aria-label={`Ver los recorridos de ${s.operator} en el mapa`}
                title={shown === s.routesCount ? 'Quitar del mapa' : 'Mostrar en el mapa'}
              />
            </li>
          );
        })}
      </List>
      {/* Qué miden los kilómetros y de dónde salen los recorridos: una vez, al pie. */}
      <AboutDataFold source={[`GTFS de Transapp del ${NETWORK_COPY_DATE}`]}>
        <p>
          Los kilómetros suman el largo de cada recorrido con todos sus sentidos: no son los que hacen las micros en el
          día.
        </p>
        <p className="tabular-nums">
          {microCounts.all} recorridos de micro: {microCounts.urban} urbanos y {microCounts.interurban} interurbanos.
        </p>
      </AboutDataFold>
    </div>
  );
}

function LazyPanelFallback({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<Notice>Cargando…</Notice>}>
      {children}
    </Suspense>
  );
}
