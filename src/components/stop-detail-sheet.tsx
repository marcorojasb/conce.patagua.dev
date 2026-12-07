import { lazy, Suspense, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import {
  Accessibility,
  ArrowDownToDot,
  ArrowRight,
  ArrowUpFromDot,
  ChevronRight,
  ExternalLink,
  Footprints,
  Info,
  Radio,
  Share2,
} from 'lucide-react';
import type { StopShareCard } from '@/brand/share-card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { List, ListRow, ListRowText } from '@/components/ui/list';
import { Notice } from '@/components/ui/notice';
import { SectionLabel } from '@/components/ui/section-label';
import { Skeleton } from '@/components/ui/skeleton';
import { StatusChip } from '@/components/ui/status-chip';
import { FloatingInfoPanel } from '@/components/floating-info-panel';
import { LiveArrivalsBlock } from '@/components/live-arrivals-block';
import { NextStopServicesBlock } from '@/components/next-stop-services';
import { RouteBadge } from '@/components/route-badge';
import { stopShareCard } from '@/components/stop-share-card';
import { WikiLinkButton } from '@/components/wiki-link';
import { ROUTES_BY_ID, ROUTE_TYPES, useRoutesVersion } from '@/data/routes';
import { BIOTREN_WIKIDATA } from '@/data/wikidata.generated';
import { useClock } from '@/hooks/use-clock';
import { useStopFrequency } from '@/hooks/use-stop-frequency';
import { useStopServiceWindows, type StopWindowsState } from '@/hooks/use-stop-service-windows';
import { directionCode, routePillCode, routeShortName } from '@/lib/route-labels';
import { isRouteOperatingNow } from '@/lib/operating-hours';
import { findOppositeStop, type OppositeStop } from '@/lib/opposite-stop';
import { directionsServing, endsAt, operatorListRoutesAt, serviceHoursOfDay } from '@/lib/stop-services';
import { hourPresenceLabel, scheduledHoursSentence, SERVICE_DAY_HOURS, serviceDayHour } from '@/lib/stop-service-labels';
import { liveStopCode, onlyUntrackedLines } from '@/realtime/live-arrivals';
import { followStop, getFollowedStop, subscribeFollowedStop, unfollowStop } from '@/lib/followed-stop';
import { cn } from '@/lib/utils';
import type { Route, RouteDirection, StopWithRoutes } from '@/types/transport';
import type { DirectionId, StopDetailSheetProps } from '@/types/ui-contracts';
import { Pictogram } from '@/components/brand/pictogram';

const SHEET_CLOCK_MS = 30_000;

// El diálogo y el dibujo de la pieza (con el QR) se cargan solo al abrirlo.
const ShareCardDialog = lazy(() => import('@/components/share-card-dialog'));

/** stop_id del GTFS ("gtfs-stop-37520" → "37520"); Biotrén y paraderos OSM no tienen. */
function gtfsStopCode(stopId: string): string | null {
  return /^gtfs-stop-(.+)$/.exec(stopId)?.[1] ?? null;
}

function stopSummary(stop: StopWithRoutes, routes: Route[], isBiotrenStation: boolean): ReactNode {
  const lines = routes.filter((r) => r.type === 'biotren').map((r) => r.code);
  if (isBiotrenStation && lines.length > 0) {
    return `${lines.length === 1 ? 'Línea' : 'Líneas'} ${lines.join(' y ')}`;
  }
  const n = stop.routes.length;
  const count = n === 0 ? 'sin recorridos asociados' : `${n} ${n === 1 ? 'recorrido' : 'recorridos'}`;
  const code = gtfsStopCode(stop.id);
  return code ? (
    <>
      Código <span className="font-mono font-medium">{code}</span> · {count}
    </>
  ) : (
    count
  );
}

export function StopDetailSheet({
  chrome,
  stop,
  live,
  micros,
  onShowGpsOnMap,
  onSelectRoute,
  onSelectStop,
  onPlanFrom,
  onPlanTo,
}: StopDetailSheetProps) {
  // `ROUTES_BY_ID` se muta in-place al llegar el chunk de micros: sin la versión
  // en las deps, un deep link abierto antes de esa carga se queda con la lista
  // de recorridos incompleta.
  const routesVersion = useRoutesVersion();
  const routes = useMemo(() => {
    void routesVersion;
    const linkedRoutes = [];
    for (const id of stop.routes) {
      const route = ROUTES_BY_ID.get(id);
      if (route) linkedRoutes.push(route);
    }
    return linkedRoutes;
  }, [stop, routesVersion]);
  const opposite = useMemo(() => findOppositeStop(stop.id, routes), [stop.id, routes]);

  // La frecuencia por hora solo existe para paraderos del GTFS.
  const freqStopId = gtfsStopCode(stop.id) ? stop.id : null;
  const frequency = useStopFrequency(freqStopId);
  // Solo los paraderos GTFS con micros necesitan el chunk de ventanas.
  const windows = useStopServiceWindows(freqStopId && routes.some((r) => r.id.startsWith('gtfs-route-')) ? stop.id : null);
  // Un reloj para toda la ficha: las pasadas programadas y la hora de la tira
  // siguen a la hora mientras está abierta.
  const now = useClock(SHEET_CLOCK_MS);

  const isBiotrenStation = !!stop.wikidata || routes.some((r) => r.type === 'biotren');
  // Seguir solo tiene sentido donde la fuente en vivo responde: no en la 302/304.
  const followable = !!liveStopCode(stop.id) && routes.length > 0 && !onlyUntrackedLines(routes);
  const followed = useSyncExternalStore(subscribeFollowedStop, getFollowedStop, getFollowedStop);
  const following = followed?.stopId === stop.id;
  const hasRoutes = stop.routes.length > 0;
  const point = { lat: stop.lat, lng: stop.lng };
  const wikidata = stop.wikidata ? BIOTREN_WIKIDATA[stop.wikidata] : undefined;
  const hasAbout = !!wikidata && !!(wikidata.openedYear || wikidata.imageUrl || wikidata.wikipediaEs);
  const [shareCard, setShareCard] = useState<StopShareCard | null>(null);

  return (
    <FloatingInfoPanel
      chrome={chrome}
      title={stop.name}
      eyebrow={
        <>
          <Pictogram kind={isBiotrenStation ? 'biotren' : 'paradero'} />
          {isBiotrenStation ? 'Estación Biotrén' : 'Paradero'}
        </>
      }
      description={stopSummary(stop, routes, isBiotrenStation)}
      headerTools={
        routes.length > 0 && (
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="text-muted-foreground hover:text-foreground"
            title="Imagen para compartir"
            onClick={() => setShareCard(stopShareCard(stop, routes, isBiotrenStation))}
            data-stop-share
          >
            <Share2 className="size-[18px]" aria-hidden />
            <span className="sr-only">Imagen para compartir</span>
          </Button>
        )
      }
      actions={
        // En el teléfono, con el rótulo corto, los botones crecen hasta llenar
        // la fila y bajan a otra si no caben (el del wiki en una estación): en
        // una fila que se deslizaba, «Ir hasta aquí» quedaba cortado a 390 px.
        // El nombre accesible sigue siendo el largo (lo contiene).
        <div className="flex flex-wrap gap-1.5 [&>*]:min-w-0 max-sm:[&>*]:flex-auto max-sm:[&>*]:gap-1 max-sm:[&>*]:px-2">
          {followable && (
            <Button
              type="button"
              size="sm"
              variant={following ? 'secondary' : 'outline'}
              className="shrink-0"
              aria-pressed={following}
              title={following ? 'Dejar de seguir este paradero' : 'Ver sus próximas micros sobre el mapa al cerrar la ficha'}
              onClick={() => (following ? unfollowStop() : followStop(stop.id))}
            >
              <Radio className={cn('size-4 shrink-0', following && 'text-live')} />
              <span className="truncate">{following ? 'Siguiendo' : 'Seguir'}</span>
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="shrink-0"
            title="Abrir el planificador con este paradero como origen (A)"
            aria-label="Salir desde aquí"
            onClick={() => onPlanFrom(point)}
          >
            <ArrowUpFromDot className="size-4 shrink-0 text-origin" />
            <span className="truncate sm:hidden">Desde aquí</span>
            <span className="max-sm:hidden">Salir desde aquí</span>
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="shrink-0"
            title="Abrir el planificador con este paradero como destino (B)"
            aria-label="Ir hasta aquí"
            onClick={() => onPlanTo(point)}
          >
            <ArrowDownToDot className="size-4 shrink-0 text-destination" />
            <span className="truncate sm:hidden">Hasta aquí</span>
            <span className="max-sm:hidden">Ir hasta aquí</span>
          </Button>
          {isBiotrenStation && <WikiLinkButton kind="slug" slug="biotren" className="shrink-0" />}
        </div>
      }
      contentClassName="space-y-6"
    >
      <AccessibilityBadges stop={stop} />

      {/* Arriba: quien abre el paradero equivocado lo ve antes que las llegadas. */}
      {opposite && <OppositeStopRow opposite={opposite} lineCount={routes.length} onSelectStop={onSelectStop} />}

      {/* Todo paradero GTFS tiene bloque: si sus líneas no se siguen en vivo, App no consulta y el bloque lo dice. */}
      {liveStopCode(stop.id) && (
        <LiveArrivalsBlock live={live} routes={routes} micros={micros} onShowGpsOnMap={onShowGpsOnMap} />
      )}

      {hasRoutes ? (
        <>
          <NextStopServicesBlock stopId={stop.id} routes={routes} windows={windows} now={now} />
          <RoutesSection stopId={stop.id} routes={routes} onSelectRoute={onSelectRoute} />
        </>
      ) : (
        <Notice icon={<Info />}>
          Ningún recorrido del visor está asociado a este paradero. Figura en el listado oficial
          de paraderos (GTFS), pero no en los viajes que usamos para dibujar los recorridos, así
          que no podemos decir qué líneas se detienen aquí ni a qué hora. Igual puedes salir desde
          aquí o llegar hasta aquí con el planificador.
        </Notice>
      )}

      <FrequencyBlock
        stopId={stop.id}
        routes={routes}
        hourly={frequency.hourly}
        loading={frequency.loading}
        showEmpty={!!freqStopId && hasRoutes}
        windows={windows}
        now={now}
      />

      {hasAbout && wikidata && (
        <section aria-label="Sobre la estación">
          <SectionLabel>Sobre la estación</SectionLabel>
          {wikidata.imageUrl && (
            <img
              src={wikidata.imageUrl}
              alt={stop.name}
              className="mb-2 aspect-video w-full rounded-md border object-cover"
              loading="lazy"
            />
          )}
          <div className="flex flex-wrap items-center gap-1.5 text-[12px]">
            {wikidata.openedYear && (
              <Badge variant="secondary" className="font-mono">
                Inaugurada {wikidata.openedYear}
              </Badge>
            )}
            {wikidata.wikipediaEs && (
              <a
                href={wikidata.wikipediaEs}
                target="_blank"
                rel="noopener noreferrer"
                className="ml-auto inline-flex items-center gap-1 rounded-sm text-[11px] text-muted-foreground underline-offset-2 hover:text-foreground hover:underline focus-ring"
              >
                Wikipedia <ExternalLink className="size-3" />
              </a>
            )}
          </div>
        </section>
      )}

      <p className="font-mono text-[11px] text-muted-foreground">
        Ubicación {stop.lat.toFixed(5)}, {stop.lng.toFixed(5)}
      </p>
      {shareCard && (
        <Suspense fallback={null}>
          <ShareCardDialog card={shareCard} onClose={() => setShareCard(null)} />
        </Suspense>
      )}
    </FloatingInfoPanel>
  );
}

function AccessibilityBadges({ stop }: { stop: StopWithRoutes }) {
  if (!stop.wheelchair && !stop.tactilePaving) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {stop.wheelchair === 'yes' && (
        <StatusChip tone="muted" icon={<Accessibility />}>
          Accesible
        </StatusChip>
      )}
      {stop.wheelchair === 'limited' && (
        <StatusChip tone="dashed" icon={<Accessibility />}>
          Acceso limitado
        </StatusChip>
      )}
      {stop.tactilePaving && (
        <StatusChip tone="muted" icon={<Footprints />}>
          Pavimento podotáctil
        </StatusChip>
      )}
    </div>
  );
}

/** Una fila por línea y sentido que se detiene aquí: su letrero ("30E") y hacia dónde va. */
function RoutesSection({
  stopId,
  routes,
  onSelectRoute,
}: {
  stopId: string;
  routes: Route[];
  onSelectRoute: (id: string, directionId?: DirectionId) => void;
}) {
  const activeCount = routes.reduce((acc, r) => acc + (isRouteOperatingNow(r) ? 1 : 0), 0);
  const rows = routes.flatMap((route): Array<{ route: Route; direction: RouteDirection | null }> => {
    const here = directionsServing(route, stopId);
    if (here.length === 0) return [{ route, direction: null }];
    return here.map((direction) => ({ route, direction }));
  });
  return (
    <section aria-label="Recorridos que pasan">
      <SectionLabel
        aside={
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-live" aria-hidden />
            {activeCount} de {routes.length} operando ahora
          </span>
        }
      >
        Recorridos que pasan
      </SectionLabel>
      <List className="-mt-1">
        {rows.map(({ route, direction }) => (
          <RouteRow
            key={`${route.id}#${direction?.directionId ?? ''}`}
            stopId={stopId}
            route={route}
            direction={direction}
            onSelectRoute={onSelectRoute}
          />
        ))}
      </List>
    </section>
  );
}

/** "Al frente": el paradero del sentido contrario de estas líneas, para quien quiere ir hacia el otro lado. */
function OppositeStopRow({
  opposite,
  lineCount,
  onSelectStop,
}: {
  opposite: OppositeStop;
  lineCount: number;
  onSelectStop: (id: string) => void;
}) {
  const codes = opposite.lines.map((l) => routePillCode(l.route));
  const destinations = new Set(opposite.lines.map((l) => l.destination));
  const destination = destinations.size === 1 ? [...destinations][0] : null;
  const which =
    opposite.lines.length === lineCount
      ? lineCount === 1
        ? 'La misma línea'
        : 'Las mismas líneas'
      : codes.length <= 3
        ? codes.join(', ')
        : `${codes.slice(0, 3).join(', ')} y ${codes.length - 3} más`;
  return (
    <section aria-label="Paradero de enfrente">
      <button
        type="button"
        onClick={() => onSelectStop(opposite.stop.id)}
        className="group -mt-2 flex w-full items-center gap-2 border-b pb-2.5 text-left focus-ring"
      >
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium">Al frente: {opposite.stop.name}</div>
          <div className="text-[11px] leading-snug text-muted-foreground tabular-nums">
            {which} en el otro sentido{destination ? `, hacia ${destination}` : ''} ·{' '}
            <span className="whitespace-nowrap">a {Math.round(opposite.distanceM)} m</span>
          </div>
        </div>
        <ChevronRight className="size-3.5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-foreground" />
      </button>
    </section>
  );
}

function RouteRow({
  stopId,
  route,
  direction,
  onSelectRoute,
}: {
  stopId: string;
  route: Route;
  direction: RouteDirection | null;
  onSelectRoute: (id: string, directionId?: DirectionId) => void;
}) {
  const Icon = ROUTE_TYPES[route.type].Icon;
  const active = isRouteOperatingNow(route);
  const ends = direction ? endsAt(direction.stops, stopId) : false;
  return (
    <ListRow onClick={() => onSelectRoute(route.id, direction?.directionId)}>
      <RouteBadge
        code={direction ? directionCode(route, direction.directionId) : routePillCode(route)}
        color={route.color}
      />
      <ListRowText
        title={
          !direction ? (
            routeShortName(route)
          ) : ends ? (
            <span className="font-normal text-muted-foreground">termina aquí</span>
          ) : (
            <span className="flex min-w-0 items-center gap-1">
              <ArrowRight className="size-3.5 shrink-0 text-muted-foreground" aria-label="hacia" />
              <span className="truncate">{direction.destination ?? direction.headsign}</span>
            </span>
          )
        }
      >
        <Icon className="size-[11px] shrink-0" aria-label={ROUTE_TYPES[route.type].short} />
        <span className="truncate">{route.operator}</span>
      </ListRowText>
      <span
        className={cn('size-2 shrink-0 rounded-full', active ? 'bg-live' : 'bg-muted-foreground/40')}
        title={active ? 'Operando ahora' : 'Fuera de horario o sin datos'}
        aria-hidden
      />
      <span className="sr-only">{active ? 'Operando ahora' : 'Fuera de horario o sin datos'}</span>
      <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" />
    </ListRow>
  );
}

const DAY_NAMES = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
/** Horas rotuladas bajo la tira (las 00 van casi al final: el día de servicio parte a las 04). */
const HOUR_TICKS = new Set([6, 12, 18, 0]);

function FrequencyBlock({
  stopId,
  routes,
  hourly,
  loading,
  showEmpty,
  windows,
  now,
}: {
  stopId: string;
  routes: Route[];
  hourly: number[] | null;
  loading: boolean;
  /** Avisar que falta el dato (paradero GTFS con recorridos) en vez de omitir la sección. */
  showEmpty: boolean;
  windows: StopWindowsState;
  now: number;
}) {
  const { day, holiday, hour: hourNow } = serviceDayHour(new Date(now));
  // La 201 (salvo en festivo) va por la lista del operador, no
  // por el programa (que la trae cada 5 min, desde antes y hasta después que
  // la lista): ese día la tira sale de las mismas fuentes que «Próximas
  // pasadas» y «Últimas de hoy», para no contradecirlas.
  const listed = operatorListRoutesAt(routes, stopId, day, holiday).map(routePillCode);
  const fromSources = listed.length > 0 && !windows.loading && !windows.error;
  const stopWindows = windows.windows;
  const daySlice = useMemo(
    () =>
      fromSources
        ? serviceHoursOfDay({ stopId, routes, windows: stopWindows }, day)
        : (hourly?.slice(day * 24, day * 24 + 24) ?? null),
    [fromSources, stopId, routes, stopWindows, hourly, day],
  );
  const waiting = loading || (listed.length > 0 && windows.loading);

  if (!waiting && !daySlice && !showEmpty) return null;

  const label = (
    <SectionLabel aside={daySlice ? DAY_NAMES[day] : undefined}>
      Programa por hora
    </SectionLabel>
  );

  if (waiting) {
    return (
      <section aria-label="Programa por hora">
        {label}
        <div role="status" aria-label="Cargando programa por hora">
          <Skeleton className="mb-2 h-4 w-48" />
          <Skeleton className="h-3 w-full" />
        </div>
      </section>
    );
  }

  if (!daySlice) {
    return (
      <section aria-label="Programa por hora">
        {label}
        <Notice>
          Sin frecuencia por hora: los recorridos de este paradero no traen horario en el GTFS
          oficial de la DTPR.
        </Notice>
      </section>
    );
  }

  const lines = listed.join(' y la ');
  return (
    <section aria-label="Programa por hora">
      {label}
      <p className="mb-1 text-[13px] tabular-nums">{scheduledHoursSentence(daySlice)}</p>
      <HourStrip hourly={daySlice} currentHour={hourNow} />
      <p className="mt-2 text-[11px] leading-snug text-muted-foreground">
        {fromSources
          ? `Según el programa de la DTPR y, hoy en la ${lines}, la lista del operador: muestra a qué horas hay servicio, no cuántas micros pasan.`
          : 'Según el programa de la DTPR: muestra a qué horas hay servicio, no cuántas micros pasan.'}
        {listed.length > 0 &&
          !fromSources &&
          ` Hoy la ${lines} sale según la lista del operador, no según este programa: sus horas están en Próximas pasadas.`}
      </p>
    </section>
  );
}

/** Una celda por hora del día de servicio, llena si el programa trae pasadas; sin cifras. */
function HourStrip({ hourly, currentHour }: { hourly: number[]; currentHour: number }) {
  const currentIndex = SERVICE_DAY_HOURS.indexOf(currentHour);
  // «ahora» centrado sobre la celda de la hora actual; en las de los bordes, sin salirse.
  const edge = currentIndex === 0 ? 'left-0' : currentIndex === 23 ? 'right-0' : null;
  const nowLeft = edge ? undefined : `${((currentIndex + 0.5) / 24) * 100}%`;
  return (
    <div>
      <div className="relative h-4 text-[11px] leading-4 text-foreground" aria-hidden>
        <span className={cn('absolute top-0 font-medium', edge ?? '-translate-x-1/2')} style={{ left: nowLeft }}>
          ahora
        </span>
      </div>
      {/* Con servicio, la celda entera al 55 % (contra el fondo, 4,4:1 en claro y
          6:1 en oscuro; la hora actual, sobre 3:1 contra ella); sin servicio, solo
          una línea al pie, así que también se lee por el alto. */}
      <ol className="flex h-3 gap-[2px]" aria-label="Horas con servicio programado">
        {SERVICE_DAY_HOURS.map((hour) => {
          const on = (hourly[hour] ?? 0) > 0;
          const isCurrent = hour === currentHour;
          const name = hourPresenceLabel(hour, on, isCurrent);
          return (
            <li
              key={hour}
              title={name}
              className={cn(
                'relative flex min-w-0 flex-1 items-end rounded-[2px]',
                isCurrent && !on && 'ring-1 ring-inset ring-foreground/70',
              )}
            >
              <span
                aria-hidden
                className={cn(
                  'w-full rounded-[2px]',
                  !on ? 'h-1 bg-foreground/25' : isCurrent ? 'h-full bg-foreground' : 'h-full bg-foreground/55',
                )}
              />
              <span className="sr-only">{name}</span>
            </li>
          );
        })}
      </ol>
      <div className="mt-1 flex gap-[2px] text-[11px] tabular-nums text-muted-foreground" aria-hidden>
        {SERVICE_DAY_HOURS.map((hour) => (
          <span key={hour} className="min-w-0 flex-1 overflow-visible whitespace-nowrap">
            {HOUR_TICKS.has(hour) ? String(hour).padStart(2, '0') : ''}
          </span>
        ))}
      </div>
    </div>
  );
}
