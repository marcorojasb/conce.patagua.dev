import { lazy, Suspense, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import {
  Accessibility,
  ChevronRight,
  ExternalLink,
  Footprints,
  Info,
  Radio,
  Search,
  Share2,
} from 'lucide-react';
import type { StopShareCard } from '@/brand/share-card';
import { BiotrenFaresFromStation } from '@/components/biotren-fares-from-station';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { SHEET_TOOL, useSheet } from '@/components/sheet-context';
import { FilterField } from '@/components/ui/filter-field';
import { List } from '@/components/ui/list';
import { LineRow } from '@/components/line-row';
import { RouteBadge } from '@/components/route-badge';
import { routeSymbolsNode, useRouteSymbols } from '@/components/route-access-mark';
import { stopCode } from '@/lib/stop-lines';
import { Notice } from '@/components/ui/notice';
import { SectionLabel } from '@/components/ui/section-label';
import { Skeleton } from '@/components/ui/skeleton';
import { StatusChip } from '@/components/ui/status-chip';
import { StatusDot } from '@/components/ui/status-dot';
import { FloatingInfoPanel } from '@/components/floating-info-panel';
import { FavoriteButton } from '@/components/favorite-button';
import { LiveArrivalsBlock, useLiveDirections } from '@/components/live-arrivals-block';
import { PlanHereButtons } from '@/components/plan-here-buttons';
import { SheetActions } from '@/components/sheet-actions';
import { NextStopServicesBlock } from '@/components/next-stop-services';
import { NextArrivals } from '@/components/next-arrivals';
import { StopDetourNotice, useStopDetouredDirections } from '@/components/service-notice';
import { StopAnomalyNotice } from '@/components/anomaly-notice';
import { stopShareCard } from '@/components/stop-share-card';
import { WikiLinkButton } from '@/components/wiki-link';
import { AIRPORT } from '@/data/airport';
import { ROUTES_BY_ID, useRoutesVersion } from '@/data/routes';
import { BIOTREN_WIKIDATA } from '@/data/wikidata.generated';
import { useClock } from '@/hooks/use-clock';
import { useStopFrequency } from '@/hooks/use-stop-frequency';
import { useStopServiceWindows, type StopWindowsState } from '@/hooks/use-stop-service-windows';
import { HOLIDAY_PROGRAM_DAY, runsSundayOnHolidays } from '@/data/bus-feeds';
import { stopHolidayGroupsOf } from '@/data/holiday-service';
import { directionCode, ROUTE_MODE_LABEL, routeLiveryName, routeMode, routeOperatorNote, routePillCode, routeRowText } from '@/lib/route-labels';
import { isRouteOperatingNow } from '@/lib/operating-hours';
import { findOppositeStop, type OppositeStop } from '@/lib/opposite-stop';
import { directionsServing, endsAt, operatorListRoutesAt, serviceHoursOfDay } from '@/lib/stop-services';
import { hourPresenceLabel, scheduledHoursRange, SERVICE_DAY_HOURS, serviceDayHour } from '@/lib/stop-service-labels';
import { anyLineMatches, FILTER_MIN_LINES } from '@/lib/stop-line-filter';
import { liveStopCode, onlyUntrackedLines } from '@/realtime/live-arrivals';
import type { LiveDirections } from '@/lib/stop-schedule-list';
import { followStop, getFollowedStop, subscribeFollowedStop, unfollowStop } from '@/lib/followed-stop';
import { cn } from '@/lib/utils';
import type { Route, RouteDirection, StopWithRoutes } from '@/types/transport';
import type { DirectionId, StopDetailSheetProps } from '@/types/ui-contracts';
import { Pictogram } from '@/components/brand/pictogram';
import { FigureRow } from '@/components/ui/figure-row';

const SHEET_CLOCK_MS = 30_000;

// El diálogo y el dibujo de la pieza (con el QR) se cargan solo al abrirlo.
const ShareCardDialog = lazy(() => import('@/components/share-card-dialog'));

function stopSummary(stop: StopWithRoutes, routes: Route[], isBiotrenStation: boolean): ReactNode {
  const lines = routes.filter((r) => r.type === 'biotren').map((r) => r.code);
  if (isBiotrenStation && lines.length > 0) {
    return `${lines.length === 1 ? 'Línea' : 'Líneas'} ${lines.join(' y ')}`;
  }
  const n = stop.routes.length;
  const count = n === 0 ? 'sin recorridos asociados' : `${n} ${n === 1 ? 'recorrido' : 'recorridos'}`;
  const code = stopCode(stop.id);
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
  onShowMicros,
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
  const freqStopId = stopCode(stop.id) ? stop.id : null;
  const frequency = useStopFrequency(freqStopId);
  // Solo los paraderos GTFS con micros necesitan el chunk de ventanas.
  const windows = useStopServiceWindows(freqStopId && routes.some((r) => r.id.startsWith('gtfs-route-')) ? stop.id : null);
  // Un reloj para toda la ficha: las pasadas programadas y la hora de la tira
  // siguen a la hora mientras está abierta.
  const now = useClock(SHEET_CLOCK_MS);
  // Las líneas que no pasan por aquí (aviso, desvío del GPS u otra calle): la fuente en vivo puede anunciarlas igual.
  const detoured = useStopDetouredDirections(stop.id, routes, now);

  const isBiotrenStation = !!stop.wikidata || routes.some((r) => r.type === 'biotren');
  // Seguir solo tiene sentido donde la fuente en vivo responde: no en la 302/304.
  const liveTracked = !!liveStopCode(stop.id) && !onlyUntrackedLines(routes);
  const followable = liveTracked && routes.length > 0;
  // Una sola vista: arriba las llegadas en vivo y debajo, sin repetirlas, lo
  // que se sabe de las demás líneas (cada cuánto pasan según el GPS, salidas
  // de hora fija, primera y última). Sin pestañas.
  const liveLines = useLiveDirections(stop.id, live, now);
  const followed = useSyncExternalStore(subscribeFollowedStop, getFollowedStop, getFollowedStop);
  const following = followed?.stopId === stop.id;
  const hasRoutes = stop.routes.length > 0;
  const point = { lat: stop.lat, lng: stop.lng };
  const wikidata = stop.wikidata ? BIOTREN_WIKIDATA[stop.wikidata] : undefined;
  const hasAbout = !!wikidata && !!(wikidata.openedYear || wikidata.imageUrl || wikidata.wikipediaEs);
  const [shareCard, setShareCard] = useState<StopShareCard | null>(null);
  // Buscar una línea en esta ficha: null, el campo cerrado. Otro paradero parte sin búsqueda.
  const [search, setSearch] = useState<{ stopId: string; query: string } | null>(null);
  const searching = search?.stopId === stop.id ? search : null;
  const query = searching?.query ?? '';
  const found = query.trim() === '' || anyLineMatches(routes, stop.id, query);
  const linesProps: StopLinesViewProps = {
    stopId: stop.id,
    onSelectRoute,
    routes,
    hasRoutes,
    windows,
    now,
    hourly: frequency.hourly,
    hourlyLoading: frequency.loading,
    showEmptyHourly: !!freqStopId && hasRoutes,
    liveLines,
    query,
  };

  return (
    <FloatingInfoPanel
      chrome={chrome}
      title={stop.name}
      // Asomada en el teléfono: la próxima micro, como en «Cerca de ti».
      summary={liveTracked && hasRoutes ? <NextArrivals live={live} stopId={stop.id} lines={1} /> : undefined}
      eyebrow={
        <>
          <Pictogram kind={isBiotrenStation ? 'biotren' : stop.id === AIRPORT.stopId ? 'aeropuerto' : 'paradero'} />
          {isBiotrenStation ? 'Estación Biotrén' : stop.id === AIRPORT.stopId ? 'Paradero del aeropuerto Carriel Sur' : 'Paradero'}
        </>
      }
      description={stopSummary(stop, routes, isBiotrenStation)}
      headerTools={
        <>
          {routes.length >= FILTER_MIN_LINES && (
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className={SHEET_TOOL}
              title="Buscar una línea en este paradero"
              aria-pressed={searching != null}
              onClick={() => setSearch(searching ? null : { stopId: stop.id, query: '' })}
              data-stop-search
            >
              <Search className="size-[18px]" aria-hidden />
              <span className="sr-only">Buscar una línea en este paradero</span>
            </Button>
          )}
          <FavoriteButton stop={stop.id} />
          {routes.length > 0 && (
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className={SHEET_TOOL}
              title="Compartir: enlace o imagen para redes"
              onClick={() => setShareCard(stopShareCard(stop, routes, isBiotrenStation))}
              data-stop-share
            >
              <Share2 className="size-[18px]" aria-hidden />
              <span className="sr-only">Compartir</span>
            </Button>
          )}
          {isBiotrenStation && <WikiLinkButton kind="slug" slug="biotren" iconOnly />}
        </>
      }
      actions={
        <SheetActions>
          {followable && (
            <Button
              type="button"
              size="sm"
              variant={following ? 'secondary' : 'outline'}
              aria-pressed={following}
              title={following ? 'Dejar de seguir este paradero' : 'Ver sus próximas micros sobre el mapa al cerrar la ficha'}
              onClick={() => (following ? unfollowStop() : followStop(stop.id))}
            >
              <Radio className={cn('size-4 shrink-0', following && 'text-live')} />
              <span className="truncate">{following ? 'Siguiendo' : 'Seguir'}</span>
            </Button>
          )}
          <PlanHereButtons point={point} place="este paradero" onPlanFrom={onPlanFrom} onPlanTo={onPlanTo} />
        </SheetActions>
      }
      contentClassName="space-y-6"
    >
      {searching && <StopLineSearch query={query} onChange={(next) => setSearch({ stopId: stop.id, query: next })} onClose={() => setSearch(null)} />}
      <AccessibilityBadges stop={stop} />

      <StopDetourNotice stopId={stop.id} routes={routes} onSelectRoute={onSelectRoute} />
      <StopAnomalyNotice stopId={stop.id} onSelectRoute={onSelectRoute} />

      {/* Arriba: quien abre el paradero equivocado lo ve antes que las llegadas. */}
      {opposite && <OppositeStopRow opposite={opposite} lineCount={routes.length} onSelectStop={onSelectStop} />}

      {/* Arriba lo en vivo; en un paradero solo de la 302/304, el aviso de que la fuente no las sigue. */}
      {found ? (
        <>
          {liveStopCode(stop.id) && (
            <LiveArrivalsBlock live={live} routes={routes} micros={micros} onShowMicros={onShowMicros} detoured={detoured} query={query} />
          )}
          <StopLinesView {...linesProps} />
        </>
      ) : (
        <Notice data-stop-search-empty>Ninguna línea de este paradero con «{query.trim()}».</Notice>
      )}

      {/* La lista de abajo ya trae todas las líneas (stop-schedule-list.ts): esta va solo si no cargó. */}
      {hasRoutes && !!windows.error && <RoutesSection stopId={stop.id} routes={routes} onSelectRoute={onSelectRoute} />}

      {isBiotrenStation && <BiotrenFaresFromStation stopId={stop.id} />}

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
          <div className="flex flex-wrap items-center gap-1.5 text-detalle">
            {wikidata.openedYear && (
              <Badge variant="secondary">Inaugurada {wikidata.openedYear}</Badge>
            )}
            {wikidata.wikipediaEs && (
              <a
                href={wikidata.wikipediaEs}
                target="_blank"
                rel="noopener noreferrer"
                className="ml-auto inline-flex items-center gap-1 rounded-sm text-nota text-muted-foreground underline-offset-2 hover:text-foreground hover:underline focus-ring"
              >
                Wikipedia <ExternalLink className="size-3" />
              </a>
            )}
          </div>
        </section>
      )}

      {shareCard && (
        <Suspense fallback={null}>
          <ShareCardDialog card={shareCard} onClose={() => setShareCard(null)} />
        </Suspense>
      )}
    </FloatingInfoPanel>
  );
}

/** El campo de «Buscar una línea»: arriba del contenido, con el foco puesto; en el teléfono sube la hoja, que el teclado tapa la mitad. */
function StopLineSearch({ query, onChange, onClose }: { query: string; onChange: (query: string) => void; onClose: () => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const { reveal } = useSheet();
  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
    reveal(ref.current?.closest('[data-radix-scroll-area-viewport]') ?? null, Infinity);
    // Solo al abrirse: después la altura la elige la persona.
  }, []);
  return (
    <div className="flex" data-stop-search-field>
      <FilterField
        ref={ref}
        value={query}
        onChange={onChange}
        placeholder="Línea o destino"
        aria-label="Buscar una línea en este paradero"
        alwaysClear
        clearLabel="Cerrar la búsqueda"
        onClear={onClose}
        onKeyDown={(event) => {
          if (event.key !== 'Escape') return;
          event.stopPropagation();
          onClose();
        }}
      />
    </div>
  );
}

interface StopLinesViewProps {
  stopId: string;
  onSelectRoute: (id: string, directionId?: DirectionId) => void;
  routes: Route[];
  hasRoutes: boolean;
  windows: StopWindowsState;
  now: number;
  hourly: number[] | null;
  hourlyLoading: boolean;
  showEmptyHourly: boolean;
  /** Sentidos que ya van en las llegadas en vivo (useLiveDirections): no se repiten. */
  liveLines: LiveDirections;
  /** Lo que se busca en la ficha: solo las líneas que calzan. */
  query: string;
}

/**
 * Lo que va debajo de las llegadas en vivo: «Más tarde» (o «Próximas
 * pasadas» sin nada en vivo) y «Últimas de hoy», y el programa por hora.
 */
function StopLinesView({
  stopId,
  onSelectRoute,
  routes,
  hasRoutes,
  windows,
  now,
  hourly,
  hourlyLoading,
  showEmptyHourly,
  liveLines,
  query,
}: StopLinesViewProps) {
  // En un festivo, lo que cambia en el Biotrén y la 302/304 (holiday-service.ts).
  const { day, holiday } = serviceDayHour(new Date(now));
  const holidayGroups = holiday ? stopHolidayGroupsOf(routes, DAY_NAMES[day]) : [];
  return (
    <>
      {holidayGroups.length > 0 && (
        <Notice icon={<Info />} data-stop-holiday>
          <p className="font-semibold">Festivo</p>
          <ul className="mt-1 space-y-1">
            {holidayGroups.map((group) => (
              <li key={group.service} className="flex items-start gap-1.5">
                <span className="flex shrink-0 flex-wrap gap-1">
                  {group.routes.map((route) => (
                    <RouteBadge key={route.id} code={routePillCode(route)} color={route.color} size="sm" />
                  ))}
                </span>
                <span className="min-w-0 pt-px">{group.text}</span>
              </li>
            ))}
          </ul>
        </Notice>
      )}
      {hasRoutes ? (
        <NextStopServicesBlock stopId={stopId} routes={routes} windows={windows} now={now} onSelectRoute={onSelectRoute} live={liveLines} query={query} />
      ) : (
        <Notice icon={<Info />}>Sin recorridos asociados a este paradero.</Notice>
      )}
      {/* La tira es del paradero entero: buscando una línea, no dice nada de ella. */}
      {query.trim() === '' && (
        <FrequencyBlock
          stopId={stopId}
          routes={routes}
          hourly={hourly}
          loading={hourlyLoading}
          showEmpty={showEmptyHourly}
          windows={windows}
          now={now}
        />
      )}
    </>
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
  // Como en la barra lateral, solo se marca la excepción: las que están fuera de horario.
  const offCount = routes.reduce((acc, r) => acc + (isRouteOperatingNow(r) ? 0 : 1), 0);
  const rows = routes.flatMap((route): Array<{ route: Route; direction: RouteDirection | null }> => {
    const here = directionsServing(route, stopId);
    if (here.length === 0) return [{ route, direction: null }];
    return here.map((direction) => ({ route, direction }));
  });
  return (
    <section aria-label="Recorridos que pasan">
      <SectionLabel
        aside={
          offCount > 0 && (
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-full bg-muted-foreground/40" aria-hidden />
              {offCount} fuera de horario
            </span>
          )
        }
      >
        Recorridos que pasan
      </SectionLabel>
      <List lines className="-mt-1">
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
          <div className="truncate text-cuerpo leading-5 font-medium">Al frente: {opposite.stop.name}</div>
          <div className="text-nota leading-snug text-muted-foreground tabular-nums">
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
  const mode = routeMode(route);
  const active = isRouteOperatingNow(route);
  const ends = direction ? endsAt(direction.stops, stopId) : false;
  // Lo que la insignia no dice: la empresa si no es su nombre y, de un
  // interurbano, que lo es. «Micro» en cada fila no distinguía nada.
  const operator = routeOperatorNote(route);
  const note = operator ?? (mode === 'interurbano' ? ROUTE_MODE_LABEL[mode] : null);
  const symbols = useRouteSymbols(route);
  return (
    <LineRow
      code={direction ? directionCode(route, direction.directionId) : routePillCode(route)}
      color={route.color}
      destination={direction ? (!ends ? (direction.destination ?? direction.headsign) : undefined) : routeRowText(route).destination}
      name={direction ? undefined : routeRowText(route).name}
      ends={ends}
      livery={routeLiveryName(route)}
      routeMarks={routeSymbolsNode(symbols)}
      detail={
        note ? (
          <>
            <Pictogram
              kind={mode}
              className="size-[11px] shrink-0"
              aria-hidden={operator ? undefined : true}
              aria-label={operator ? ROUTE_MODE_LABEL[mode] : undefined}
            />
            <span className="min-w-0 break-words">{note}</span>
          </>
        ) : undefined
      }
      trailing={
        <>
          {/* Lo normal es que opere: solo la que no, con su punto. */}
          {!active && <StatusDot on={false} label="Fuera de horario o sin datos" />}
          <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" />
        </>
      }
      onClick={() => onSelectRoute(route.id, direction?.directionId)}
    />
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
  // La 201 va por la lista del operador (en festivo, la de los festivos), no
  // por el programa (que la trae cada 5 min, desde antes y hasta después que
  // la lista): ese día la tira sale de las mismas fuentes que «Próximas
  // pasadas» y «Últimas de hoy», para no contradecirlas.
  const listed = operatorListRoutesAt(routes, stopId, day, holiday).map(routePillCode);
  // En festivo, las líneas de Transapp salen como el domingo, la 302 y la 304
  // como su día y el Biotrén según EFE: la tira también sale de las fuentes,
  // recorrido por recorrido.
  const sundayHoliday = holiday && routes.some((route) => runsSundayOnHolidays(route));
  const bySource = listed.length > 0 || sundayHoliday;
  const fromSources = bySource && !windows.loading && !windows.error;
  const stopWindows = windows.windows;
  const programDay = sundayHoliday ? HOLIDAY_PROGRAM_DAY : day;
  const daySlice = useMemo(
    () =>
      fromSources
        ? serviceHoursOfDay({ stopId, routes, windows: stopWindows }, day, holiday)
        : (hourly?.slice(programDay * 24, programDay * 24 + 24) ?? null),
    [fromSources, stopId, routes, stopWindows, hourly, day, holiday, programDay],
  );
  const waiting = loading || (bySource && windows.loading);

  if (!waiting && !daySlice && !showEmpty) return null;

  const label = (
    <SectionLabel aside={daySlice ? `${DAY_NAMES[day]}${holiday ? ' festivo' : ''}` : undefined}>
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
        <Notice>Sin horario publicado.</Notice>
      </section>
    );
  }

  return (
    <section aria-label="Programa por hora">
      {label}
      <ScheduledHours range={scheduledHoursRange(daySlice)} />
      <HourStrip hourly={daySlice} currentHour={hourNow} />
      {/* De dónde sale el programa y qué no dice: una sola vez, en Condiciones de uso (Fuentes de datos). */}
    </section>
  );
}

/** De qué hora a qué hora hay servicio, como cifra con su rótulo; sin ninguna, dicho en tres palabras. */
function ScheduledHours({ range }: { range: string | null }) {
  if (!range) return <p className="mb-1 text-cuerpo">Sin servicio programado</p>;
  return <FigureRow className="mb-1" figures={[{ key: 'horas', value: range, label: 'con servicio programado' }]} data-scheduled-hours />;
}

/** Una celda por hora del día de servicio, llena si el programa trae pasadas; sin cifras. */
function HourStrip({ hourly, currentHour }: { hourly: number[]; currentHour: number }) {
  const currentIndex = SERVICE_DAY_HOURS.indexOf(currentHour);
  // «ahora» centrado sobre la celda de la hora actual; en las de los bordes, sin salirse.
  const edge = currentIndex === 0 ? 'left-0' : currentIndex === 23 ? 'right-0' : null;
  const nowLeft = edge ? undefined : `${((currentIndex + 0.5) / 24) * 100}%`;
  return (
    <div>
      <div className="relative h-4 text-nota leading-4 text-foreground" aria-hidden>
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
      <div className="mt-1 flex gap-[2px] text-nota tabular-nums text-muted-foreground" aria-hidden>
        {SERVICE_DAY_HOURS.map((hour) => (
          <span key={hour} className="min-w-0 flex-1 overflow-visible whitespace-nowrap">
            {HOUR_TICKS.has(hour) ? String(hour).padStart(2, '0') : ''}
          </span>
        ))}
      </div>
    </div>
  );
}
