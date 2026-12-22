import { lazy, Suspense, useMemo, type ReactNode } from 'react';
import { Building2, CreditCard, Download, Gauge, ImageDown, Plus, Route as RouteIcon } from 'lucide-react';
import { AboutDataFold } from '@/components/about-data-fold';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { PlannerPanel } from '@/components/planner-panel';
import { FloatingInfoPanel } from '@/components/floating-info-panel';
import { NETWORK_COPY_DATE } from '@/data/bus-feeds';
import { ROUTES, useRoutesVersion } from '@/data/routes';
import { useOperatorStats } from '@/lib/operator-stats';
import { routeColorVars } from '@/lib/route-colors';
import { isInterurban } from '@/lib/route-labels';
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
  onShowOperatorRoutes,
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
        <OperatorsTool visibleRouteIds={visibleRouteIds} onShowOperatorRoutes={onShowOperatorRoutes} />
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
 * Operadores con sus recorridos. "Mostrar N" los agrega al mapa y el panel
 * sigue abierto (App avisa "Agregados N · Deshacer").
 */
function OperatorsTool({
  visibleRouteIds,
  onShowOperatorRoutes,
}: {
  visibleRouteIds: readonly string[];
  onShowOperatorRoutes: (operator: string) => void;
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
  // La barra de cada operador, contra el que suma más kilómetros.
  const longest = Math.max(1, ...operatorStats.map((s) => s.totalKm));

  return (
    <div className="space-y-3">
      <ul className="divide-y overflow-hidden rounded-md border">
        {operatorStats.map((s) => {
          const missing = s.routeIds.filter((id) => !visible.has(id)).length;
          return (
            <li key={s.operator} className="flex items-center gap-3 px-3 py-2">
              <div className="min-w-0 flex-1">
                <div className="text-balance text-cuerpo leading-5 font-medium">{s.operator}</div>
                <div className="text-nota tabular-nums text-muted-foreground">
                  {s.routesCount} {s.routesCount === 1 ? 'recorrido' : 'recorridos'} · {s.totalKm.toFixed(0)} km
                </div>
                {/* Los kilómetros de la fila, en el color del operador y a la misma escala en toda la lista. */}
                <span
                  aria-hidden
                  className="mt-1.5 block h-1.5 min-w-1.5 rounded-full bg-[var(--route)] dark:bg-[var(--route-dark)]"
                  style={{ ...routeColorVars(s.color), width: `${(s.totalKm / longest) * 100}%` }}
                  data-operator-bar
                />
              </div>
              {missing > 0 ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="shrink-0 px-2 text-nota"
                  onClick={() => onShowOperatorRoutes(s.operator)}
                >
                  <Plus className="size-3" />
                  {/* En 320 px, «Mostrar 8»: con la palabra el botón dejaba al nombre en «Las Ga…».
                      Todo en un tramo: suelto, el espacio del botón separaba la cifra de su palabra. */}
                  <span>
                    Mostrar {s.routesCount}{' '}
                    <span className="max-[359px]:sr-only">{s.routesCount === 1 ? 'recorrido' : 'recorridos'}</span>
                  </span>
                </Button>
              ) : (
                <span className="shrink-0 text-nota text-muted-foreground">Todos en el mapa</span>
              )}
            </li>
          );
        })}
      </ul>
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
