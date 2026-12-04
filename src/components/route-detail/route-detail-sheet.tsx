import { Clock, Crosshair, Ellipsis, EyeOff, Github, Plus } from 'lucide-react';
import { useEffect, useId, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { FloatingInfoPanel } from '@/components/floating-info-panel';
import { RouteBadge } from '@/components/route-badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import { StatusChip } from '@/components/ui/status-chip';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { DirectionGroup } from '@/components/route-detail/direction-group';
import { InfoTab } from '@/components/route-detail/info-tab';
import { ScheduleTab } from '@/components/route-detail/schedule-tab';
import { pathKilometers, routeDirections } from '@/components/route-detail/schedule-data';
import { StopsTab } from '@/components/route-detail/stops-tab';
import { useRouteSchedule } from '@/components/route-detail/use-route-schedule';
import { ROUTE_TYPES } from '@/data/routes';
import { WikiLinkButton } from '@/components/wiki-link';
import { isInterurban, routePillCode, routeShortName } from '@/lib/route-labels';
import type { Route } from '@/types/transport';
import type { RouteDetailSheetProps, RouteTab } from '@/types/ui-contracts';

const REPORT_URL = 'https://github.com/marcorojasb/conce.patagua.dev/issues';

/** Hora actual que avanza sola mientras la ficha está abierta. */
function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

/** "hacia Nonguén" → "Hacia Nonguén" (título de la ficha). */
function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

const TABS: readonly RouteTab[] = ['info', 'recorrido', 'horarios'];
const isRouteTab = (value: string): value is RouteTab => (TABS as readonly string[]).includes(value);

export function RouteDetailSheet({
  chrome,
  route,
  tab,
  onTabChange,
  directionId,
  onDirectionChange,
  membership,
  onFocusRoute,
  onSelectStop,
  onShowRecharge,
}: RouteDetailSheetProps) {
  const schedule = useRouteSchedule(route);
  const now = useNow();
  const directions = useMemo(() => routeDirections(route), [route]);
  const routeKm = useMemo(() => pathKilometers(route.path), [route]);
  // Micros: el sentido viene de la URL y cambia el mapa. Biotrén: su patrón
  // EFE es una elección local de la ficha (el mapa dibuja la línea entera).
  const [patternKey, setPatternKey] = useState<string | null>(null);
  const gtfsDirections = directions.filter((d) => d.directionId !== null);
  const twoWay = gtfsDirections.length > 1;
  const activeKey =
    gtfsDirections.length > 0
      ? twoWay
        ? (gtfsDirections.find((d) => d.directionId === directionId)?.key ?? null)
        : gtfsDirections[0].key
      : (patternKey ?? directions[0]?.key ?? null);

  const pickDirection = (key: string) => {
    const view = directions.find((d) => d.key === key);
    if (!view) return;
    if (view.directionId === null) setPatternKey(key);
    else onDirectionChange(view.directionId);
  };
  const showDirection = (key: string) => {
    pickDirection(key);
    onTabChange('recorrido');
  };

  const TypeIcon = ROUTE_TYPES[route.type].Icon;

  return (
    <FloatingInfoPanel
      chrome={chrome}
      title={capitalize(routeShortName(route))}
      description={
        <>
          {route.operator}
          <MembershipChips onMap={membership.onMap} hiddenByFilter={membership.hiddenByFilter} />
        </>
      }
      scroll={false}
      eyebrow={
        <div className="flex flex-wrap items-center gap-1.5">
          <RouteBadge code={routePillCode(route)} color={route.color} />
          <TypeIcon />
          <span>{ROUTE_TYPES[route.type].label}</span>
          {isInterurban(route) && <StatusChip tone="muted">{route.network}</StatusChip>}
        </div>
      }
      actions={<RouteActions route={route} membership={membership} onFocusRoute={onFocusRoute} />}
    >
      <Tabs
        value={tab}
        onValueChange={(value) => {
          if (isRouteTab(value)) onTabChange(value);
        }}
        className="flex h-full min-h-0 flex-col px-5 pb-5 pt-4"
      >
        {/* Zona fija: con la pestaña desplazada lleva un borde abajo (data-scrolled,
            de FloatingInfoPanel), justo donde se corta el contenido. */}
        <div
          data-scroll-edge
          className="-mx-5 flex shrink-0 flex-col gap-3 border-b border-transparent px-5 pb-3 transition-colors duration-150 motion-reduce:transition-none data-[scrolled=true]:border-border"
        >
          <TabsList className="grid grid-cols-3">
            <TabsTrigger value="info">Info</TabsTrigger>
            <TabsTrigger value="recorrido">Recorrido</TabsTrigger>
            <TabsTrigger value="horarios">Horarios</TabsTrigger>
          </TabsList>

          {twoWay && (
            <DirectionGroup
              route={route}
              directions={gtfsDirections}
              directionId={directionId}
              onChange={onDirectionChange}
            />
          )}
        </div>

        <TabsContent value="info" className="mt-0 min-h-0 flex-1">
          <ScrollArea className="h-full pr-2 scroll-fade-y">
            <InfoTab
              route={route}
              directions={directions}
              activeKey={twoWay ? activeKey : null}
              schedule={schedule}
              now={now}
              routeKm={routeKm}
              onShowDirection={showDirection}
              onShowRecharge={onShowRecharge}
            />
          </ScrollArea>
        </TabsContent>

        <TabsContent value="recorrido" className="mt-0 min-h-0 flex-1">
          <ScrollArea className="h-full pr-2 scroll-fade-y">
            <StopsTab
              route={route}
              directions={directions}
              activeKey={activeKey}
              onPickDirection={pickDirection}
              routeKm={routeKm}
              onSelectStop={onSelectStop}
            />
          </ScrollArea>
        </TabsContent>

        <TabsContent value="horarios" className="mt-0 min-h-0 flex-1">
          <ScrollArea className="h-full pr-2 scroll-fade-y">
            <ScheduleTab
              route={route}
              directions={directions}
              activeKey={twoWay ? activeKey : null}
              schedule={schedule}
              now={now}
            />
          </ScrollArea>
        </TabsContent>
      </Tabs>
    </FloatingInfoPanel>
  );
}

/** "No está en tu mapa" / "Fuera de horario ahora": por qué el mapa la dibuja como la dibuja. */
function MembershipChips({ onMap, hiddenByFilter }: { onMap: boolean; hiddenByFilter: boolean }) {
  if (onMap && !hiddenByFilter) return null;
  return (
    <span className="ml-1.5 inline-flex flex-wrap gap-1 align-middle">
      {!onMap && <StatusChip tone="dashed">No está en tu mapa</StatusChip>}
      {hiddenByFilter && (
        <StatusChip
          tone="stale"
          icon={<Clock aria-hidden />}
          title="«Operando ahora» la saca de la red; se dibuja igual mientras está abierta"
        >
          Fuera de horario ahora
        </StatusChip>
      )}
    </span>
  );
}

/**
 * Acciones de la ficha. En móvil van en una sola fila que se desliza de lado
 * y lo secundario (wiki, reportar) queda tras "⋯"; en escritorio, a la vista.
 */
function RouteActions({
  route,
  membership,
  onFocusRoute,
}: {
  route: Route;
  membership: RouteDetailSheetProps['membership'];
  onFocusRoute: () => void;
}) {
  const [moreOpen, setMoreOpen] = useState(false);
  const moreId = useId();

  return (
    <div>
      <div className="flex items-center gap-1.5">
        <div className="-mx-1 flex min-w-0 flex-1 gap-1.5 overflow-x-auto px-1 py-0.5 [scrollbar-width:none] sm:flex-wrap sm:overflow-visible [&::-webkit-scrollbar]:hidden">
          {/* En el teléfono, padding más corto: con "Más acciones" (40 px) al
              lado, "Centrar en el mapa" cabe entero en 390 px. Más angosto
              (un plegable de 280 px) queda su ícono, con el mismo nombre. */}
          {membership.onMap ? (
            <Button size="sm" variant="outline" className="shrink-0 max-sm:gap-1.5 max-sm:px-2" onClick={membership.onRemove}>
              <EyeOff className="size-3.5" />
              Quitar del mapa
            </Button>
          ) : (
            <Button size="sm" className="shrink-0 max-sm:gap-1.5 max-sm:px-2" onClick={membership.onAdd}>
              <Plus className="size-3.5" />
              Agregar al mapa
            </Button>
          )}
          <Button
            size="sm"
            variant="outline"
            className="shrink-0 max-sm:gap-1.5 max-sm:px-2 max-[389px]:min-w-10"
            onClick={onFocusRoute}
          >
            <Crosshair className="size-3.5" />
            <span className="max-[389px]:sr-only">Centrar en el mapa</span>
          </Button>
          <span className="hidden sm:contents">
            <WikiLinkButton kind="route" code={route.code} />
            <Button
              asChild
              size="iconSm"
              variant="ghost"
              className="text-muted-foreground hover:text-foreground"
              title="Reportar un problema con este recorrido"
            >
              <a href={REPORT_URL} target="_blank" rel="noopener noreferrer">
                <Github className="size-4" aria-hidden />
                <span className="sr-only">Reportar un problema con este recorrido (abre en otra pestaña)</span>
              </a>
            </Button>
          </span>
        </div>
        <Button
          size="iconSm"
          variant="outline"
          className="shrink-0 sm:hidden"
          aria-label="Más acciones"
          aria-expanded={moreOpen}
          aria-controls={moreOpen ? moreId : undefined}
          onClick={() => setMoreOpen((open) => !open)}
        >
          <Ellipsis className="size-4" />
        </Button>
      </div>
      {moreOpen && (
        <div id={moreId} className="mt-2 flex flex-wrap gap-1.5 sm:hidden">
          <WikiLinkButton kind="route" code={route.code} />
          <Button asChild size="sm" variant="outline">
            <a href={REPORT_URL} target="_blank" rel="noopener noreferrer">
              <Github className="size-3.5" aria-hidden />
              Reportar un problema
              <span className="sr-only"> (abre en otra pestaña)</span>
            </a>
          </Button>
        </div>
      )}
    </div>
  );
}
