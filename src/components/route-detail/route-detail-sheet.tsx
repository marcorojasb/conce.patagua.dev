import { Clock, EyeOff, Flag, Plus, Share2 } from 'lucide-react';
import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { LineShareCard } from '@/brand/share-card';
import { Button } from '@/components/ui/button';
import { FloatingInfoPanel } from '@/components/floating-info-panel';
import { FavoriteButton } from '@/components/favorite-button';
import { AccessSymbol, ACCESS_SYMBOL_NAME } from '@/components/access-symbol';
import { useRecurrentAccess } from '@/components/route-access-mark';
import { RouteBadge } from '@/components/route-badge';
import { CenterOnMapButton, SheetActions } from '@/components/sheet-actions';
import { SHEET_TOOL, useSheet } from '@/components/sheet-context';
import { ScrollArea } from '@/components/ui/scroll-area';
import { StatusChip } from '@/components/ui/status-chip';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { DirectionGroup } from '@/components/route-detail/direction-group';
import { InfoTab } from '@/components/route-detail/info-tab';
import { ScheduleTab } from '@/components/route-detail/schedule-tab';
import { pathKilometers, routeDirections } from '@/components/route-detail/schedule-data';
import { routeShareCard } from '@/components/route-detail/route-share-card';
import { StopsTab } from '@/components/route-detail/stops-tab';
import { useRouteSchedule } from '@/components/route-detail/use-route-schedule';
import { RouteGpsAlertNote } from '@/components/route-detail/gps-alert-note';
import { RouteAnomalyNote } from '@/components/anomaly-notice';
import { RouteDetourNotice } from '@/components/service-notice';
import { WikiLinkButton } from '@/components/wiki-link';
import { Pictogram } from '@/components/brand/pictogram';
import {
  fold,
  ROUTE_MODE_LABEL,
  routeLineName,
  routeLiveryName,
  routeMode,
  routeOperatorNote,
  routePillCode,
  routeShortName,
} from '@/lib/route-labels';
import { routeReportMailto } from '@/lib/contact';
import { recurrentAccessLabel } from '@/lib/universal-access';
import { cn } from '@/lib/utils';
import type { RouteDetailSheetProps, RouteTab } from '@/types/ui-contracts';

// El diálogo y el dibujo de la pieza se cargan solo al abrirlo.
const ShareCardDialog = lazy(() => import('@/components/share-card-dialog'));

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
  const now = useNow();
  const schedule = useRouteSchedule(route, now);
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

  const mode = routeMode(route);
  // La empresa, si la insignia no la dice ya: nada bajo «201 Santa Juana» si
  // es «Transportes Santa Juana», «EFE Sur» y no «EFE Sur · Biotrén».
  const operator = routeOperatorNote(route);
  // El medio, si la insignia no lo dice ya («L1 Biotrén»).
  const lineName = routeLineName(route);
  const modeLabel = lineName && fold(lineName) === fold(ROUTE_MODE_LABEL[mode]) ? null : ROUTE_MODE_LABEL[mode];
  const [shareCard, setShareCard] = useState<LineShareCard | null>(null);
  const access = useRecurrentAccess(route.code);

  return (
    <FloatingInfoPanel
      chrome={chrome}
      title={capitalize(routeShortName(route))}
      // Sin empresa que decir ni filtro que la oculte, no hay renglón: la ficha sube.
      description={
        operator || membership.hiddenByFilter ? (
          <>
            {operator}
            {membership.hiddenByFilter && <OutOfServiceChip first={!operator} />}
          </>
        ) : undefined
      }
      scroll={false}
      eyebrowLine="badge"
      eyebrow={
        // Una sola línea, la de la insignia (30 px), a la altura de los íconos de
        // la cabecera: si el medio no cabe al lado (teléfono de 390 px con la
        // estrella, Compartir, Reportar y la «×») baja a una segunda línea que
        // queda oculta, en vez de empujar el título. Lo dice igual la insignia
        // (color, «Biotrén», la red del interurbano) y el lector de pantalla lo lee.
        <div className="flex h-[30px] flex-wrap items-center gap-x-1.5 gap-y-4 overflow-hidden">
          <RouteBadge code={routePillCode(route)} color={route.color} livery={routeLiveryName(route)} />
          {/* El medio con su pictograma, juntos; la red de un interurbano ya va en la insignia («201 / Santa Juana»). */}
          {modeLabel && (
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <Pictogram kind={mode} />
              {modeLabel}
            </span>
          )}
          {/* Si no cabe junto al medio, baja con él a la línea oculta: lo dice igual la fila «Acceso universal» de Info. */}
          {access && (
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap" title={recurrentAccessLabel(access)} data-route-access>
              <span aria-hidden className="contents">
                <AccessSymbol className="size-3.5" />
              </span>
              {ACCESS_SYMBOL_NAME}
            </span>
          )}
        </div>
      }
      headerTools={<RouteHeaderTools code={route.code} onShare={() => setShareCard(routeShareCard(route, new Date()))} />}
      actions={<RouteActions membership={membership} onFocusRoute={onFocusRoute} />}
    >
      <SheetTabs value={tab} onValueChange={onTabChange}>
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
            <RouteDetourNotice route={route} directionId={twoWay ? directionId : null} onDirectionChange={onDirectionChange} className="mb-4" />
            <RouteGpsAlertNote route={route} className="mb-4" />
            <RouteAnomalyNote route={route} directionId={twoWay ? directionId : null} onDirectionChange={onDirectionChange} className="mb-4" />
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
            <RouteDetourNotice route={route} directionId={twoWay ? directionId : null} onDirectionChange={onDirectionChange} className="mb-4" />
            <RouteGpsAlertNote route={route} className="mb-4" />
            <RouteAnomalyNote route={route} directionId={twoWay ? directionId : null} onDirectionChange={onDirectionChange} className="mb-4" />
            <StopsTab
              route={route}
              directions={directions}
              activeKey={activeKey}
              onPickDirection={pickDirection}
              routeKm={routeKm}
              now={now}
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
      </SheetTabs>
      {shareCard && (
        <Suspense fallback={null}>
          <ShareCardDialog card={shareCard} onClose={() => setShareCard(null)} />
        </Suspense>
      )}
    </FloatingInfoPanel>
  );
}

/**
 * Pestañas de la ficha. En el teléfono, cambiar de pestaña (tocándola o desde
 * «Sentidos» en Info) sube la hoja si el contenido no se vería: a media altura
 * el encabezado, las pestañas y el sentido la llenan y el cambio no se notaba.
 */
function SheetTabs({
  value,
  onValueChange,
  children,
}: {
  value: RouteTab;
  onValueChange: (tab: RouteTab) => void;
  children: ReactNode;
}) {
  const { reveal } = useSheet();
  const rootRef = useRef<HTMLDivElement>(null);
  const shownTab = useRef(value);
  useEffect(() => {
    if (shownTab.current === value) return;
    shownTab.current = value;
    reveal(rootRef.current?.querySelector('[role="tabpanel"][data-state="active"]') ?? null);
  }, [value, reveal]);
  return (
    <Tabs
      ref={rootRef}
      value={value}
      onValueChange={(next) => {
        if (isRouteTab(next)) onValueChange(next);
      }}
      className="flex h-full min-h-0 flex-col px-5 pb-5 pt-4"
    >
      {children}
    </Tabs>
  );
}

/**
 * «Fuera de horario ahora» cuando el filtro «Operando ahora» la saca de la
 * red. Si está o no en tu mapa no lleva chip: lo dice el botón «Agregar al
 * mapa» / «Quitar del mapa».
 */
function OutOfServiceChip({ first }: { first: boolean }) {
  return (
    <span className={cn('inline-flex align-middle', !first && 'ml-1.5')}>
      <StatusChip
        tone="stale"
        icon={<Clock aria-hidden />}
        title="«Operando ahora» la saca de la red; se dibuja igual mientras está abierta"
      >
        Fuera de horario ahora
      </StatusChip>
    </span>
  );
}

/** Favorito, compartir (enlace o imagen), wiki y reportar: secundarios, como íconos junto a la "×". */
function RouteHeaderTools({ code, onShare }: { code: string; onShare: () => void }) {
  return (
    <>
      <FavoriteButton line={code} />
      <Button
        type="button"
        size="icon"
        variant="ghost"
        className={SHEET_TOOL}
        title="Compartir: enlace o imagen para redes"
        onClick={onShare}
        data-route-share
      >
        <Share2 className="size-[18px]" aria-hidden />
        <span className="sr-only">Compartir</span>
      </Button>
      <WikiLinkButton kind="route" code={code} iconOnly />
      <Button
        asChild
        size="icon"
        variant="ghost"
        className={SHEET_TOOL}
        title="Reportar un problema con este recorrido"
      >
        {/* Un correo con la línea y su enlace ya escritos: no hace falta cuenta en ningún sitio. */}
        <a href={routeReportMailto(code)} data-route-report>
          <Flag className="size-[18px]" aria-hidden />
          <span className="sr-only">Reportar un problema con este recorrido (abre el correo)</span>
        </a>
      </Button>
    </>
  );
}

/**
 * Acciones de la ficha: las de todas las fichas (SheetActions), con borde y
 * del mismo ancho. «Centrar» dice «Centrar en el mapa» en su nombre accesible.
 */
function RouteActions({
  membership,
  onFocusRoute,
}: {
  membership: RouteDetailSheetProps['membership'];
  onFocusRoute: () => void;
}) {
  return (
    <SheetActions>
      {membership.onMap ? (
        <Button size="sm" variant="outline" onClick={membership.onRemove}>
          <EyeOff className="size-3.5 shrink-0" aria-hidden />
          <span className="truncate">Quitar del mapa</span>
        </Button>
      ) : (
        <Button size="sm" variant="outline" onClick={membership.onAdd}>
          <Plus className="size-3.5 shrink-0" aria-hidden />
          <span className="truncate">Agregar al mapa</span>
        </Button>
      )}
      <CenterOnMapButton onClick={onFocusRoute} />
    </SheetActions>
  );
}
