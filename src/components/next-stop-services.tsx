import { Fragment, useMemo, useState, type ReactNode } from 'react';
import { AlertTriangle, ChevronRight } from 'lucide-react';
import { LineRow } from '@/components/line-row';
import { routeSymbolsNode, useRouteSymbols, useRouteSymbolsOf } from '@/components/route-access-mark';
import { useStopDetouredDirections } from '@/components/service-notice';
import { LINE_COLUMNS, List } from '@/components/ui/list';
import { Notice } from '@/components/ui/notice';
import { SectionLabel } from '@/components/ui/section-label';
import { Skeleton } from '@/components/ui/skeleton';
import { HeadwayTicks } from '@/components/ui/headway-ticks';
import { StatusChip } from '@/components/ui/status-chip';
import { useResolvedAnomalies } from '@/hooks/use-anomalies';
import { noPassByDirection, noPassFor, noPassGapLabel, type LineAnomaly } from '@/lib/anomalies';
import {
  formatServiceClock,
  getLastStopServices,
  getNextStopServices,
  type LastStopServices,
  type MeasuredEdges,
  type NextStopService,
} from '@/lib/stop-services';
import { directionKey } from '@/lib/measured-frequency';
import { measuredStopEdges } from '@/lib/measured-edges';
import { gtfsStopPlace } from '@/lib/stop-index';
import { chileClock } from '@/lib/chile-time';
import { routeLiveryName, routeRowText } from '@/lib/route-labels';
import {
  lastsNotBeforeLive,
  SOON_MINUTES,
  stopScheduleList,
  type LiveDirections,
  type StopDetourKind,
  type StopLineEntry,
} from '@/lib/stop-schedule-list';
import { directionMatches } from '@/lib/stop-line-filter';
import { cn } from '@/lib/utils';
import { afterLastSentence, followingDetail, isApproxPass, lastServiceDetail, nextServiceDetail } from '@/lib/stop-service-labels';
import type { StopWindowsState } from '@/hooks/use-stop-service-windows';
import { measuredHeadwayAt, serviceMoment, useMeasuredFrequency, type MeasuredHeadway } from '@/realtime/frequency';
import type { Route } from '@/types/transport';
import type { DirectionId } from '@/types/ui-contracts';

interface Props {
  stopId: string;
  /** Recorridos que pasan por el paradero (con sus sentidos). */
  routes: Route[];
  /** Ventanas del programa del paradero (useStopServiceWindows). */
  windows: StopWindowsState;
  /**
   * Reloj de la ficha (useClock): con la ficha abierta las pasadas se vuelven
   * a calcular a cada tic, así «en 10 min» no se queda atrás de la hora y la
   * regla de las 20:00 de «Últimas de hoy» se vuelve a mirar.
   */
  now: number;
  /** Abre la ficha de la línea en ese sentido. */
  onSelectRoute: (routeId: string, directionId?: DirectionId) => void;
  /**
   * Sentidos («routeId#directionId») que ya van arriba, en las llegadas en
   * vivo (useLiveDirections): no se repiten, la sección pasa a «Más tarde» y
   * una «última de hoy» que una de ellas desmiente no se dice.
   */
  live?: LiveDirections;
  /** Lo que se busca en la ficha (stop-line-filter.ts): quedan solo las líneas que calzan, sin plegar. */
  query?: string;
}

/** Una lista (o grupo) que toma las columnas de la sección en vez de las suyas. */
const SHARED_COLUMNS = 'col-span-full grid grid-cols-subgrid';

/** "ahora", "en 12 min", "en 1 h 05 min". */
function formatWait(minutesUntil: number): string {
  if (minutesUntil === 0) return 'ahora';
  if (minutesUntil < 60) return `en ${minutesUntil} min`;
  const minutes = minutesUntil % 60;
  return `en ${Math.floor(minutesUntil / 60)} h${minutes ? ` ${String(minutes).padStart(2, '0')} min` : ''}`;
}

/**
 * Debajo de las llegadas en vivo, las líneas del paradero que no vienen en
 * ellas: «Más tarde», con cada cuánto pasan según el GPS, la próxima salida
 * de las que tienen hora fija (201, interurbanos, Biotrén) y la primera y la
 * última que el GPS vio por aquí; el programa queda solo donde no hay
 * medición. Sin nada en vivo (la fuente no responde, no sigue esas líneas o
 * no trae micros), «Próximas pasadas» con todas. Una sola lista
 * (stop-schedule-list.ts): arriba lo de los próximos 30 min, después las que
 * no pasan por aquí (un desvío de hoy o sus micros van por otra calle) y,
 * plegado, el resto. Cada fila abre su línea. Al final, «Últimas de hoy».
 */
export function NextStopServicesBlock({ stopId, routes, windows, now, onSelectRoute, live, query = '' }: Props) {
  const ready = !windows.loading && !windows.error;
  const stopWindows = windows.windows;
  // Cada cuánto pasan según el GPS a esta hora y la primera y la última que vio por aquí; el programa queda solo donde no hay medición.
  const moment = serviceMoment(new Date(now));
  const frequency = useMeasuredFrequency(routes.some((route) => route.id.startsWith('gtfs-route-')) ? moment.dayType : null);
  const measuredEdges = useMemo<MeasuredEdges | null>(() => {
    if (!frequency) return null;
    const codes = new Map(routes.map((route) => [route.id, route.code] as const));
    return {
      dayType: frequency.dayType,
      at: (routeId, directionId) => {
        const code = codes.get(routeId);
        return code ? measuredStopEdges(frequency, directionKey(code, directionId), stopId, gtfsStopPlace) : null;
      },
    };
  }, [frequency, routes, stopId]);
  const state = useMemo(() => {
    if (!ready) return null;
    const input = { stopId, routes, windows: stopWindows, measuredEdges, now: new Date(now) };
    // Todas las líneas, no solo las 8 más próximas: la lista tiene una fila por línea y sentido.
    return { snapshot: getNextStopServices({ ...input, limit: Infinity }), lasts: getLastStopServices(input) };
  }, [ready, stopId, routes, stopWindows, measuredEdges, now]);
  const detouredDirections = useStopDetouredDirections(stopId, routes, now);
  // Las líneas del paradero que los detectores dicen que no pasan: su fila lo dice en lugar de la espera de siempre.
  const anomalies = useResolvedAnomalies();
  const noPass = useMemo(() => noPassByDirection(noPassFor(anomalies.lines, { kind: 'stop', stopId }, routes)), [anomalies, stopId, routes]);

  const services = state?.snapshot.services ?? [];
  const routeById = new Map(routes.map((route) => [route.id, route] as const));
  const filtering = query.trim() !== '';
  const list = useMemo(() => {
    if (!state) return null;
    const full = stopScheduleList(stopId, routes, state.snapshot.services, detouredDirections, live);
    if (!filtering) return full;
    const byId = new Map(routes.map((route) => [route.id, route] as const));
    const matches = (entry: StopLineEntry) => {
      const route = byId.get(entry.routeId);
      return route != null && directionMatches(route, entry.directionId, query);
    };
    return { soon: full.soon.filter(matches), detoured: full.detoured.filter(matches), later: full.later.filter(matches) };
  }, [state, stopId, routes, detouredDirections, live, filtering, query]);
  // Con micros en vivo arriba, esto es lo que viene después de ellas.
  const later = live != null && live.size > 0;
  const title = later ? 'Más tarde' : 'Próximas pasadas';
  const [laterOpen, setLaterOpen] = useState<boolean | null>(null);
  // Si nada pasa pronto, lo de más tarde se ve sin tocar: si no, la sección quedaría vacía. Si ahí solo
  // quedan líneas que ya van en vivo arriba, plegado: abiertas no dirían nada nuevo.
  const showLater =
    filtering ||
    (laterOpen ?? (list ? list.soon.length === 0 && list.detoured.length === 0 && list.later.some((entry) => !entry.live) : false));
  const mixedDetour = list ? new Set(list.detoured.map((entry) => entry.detour)).size > 1 : false;
  const measuredOf = (entry: StopLineEntry): MeasuredHeadway | null => {
    const route = routeById.get(entry.routeId);
    return route && entry.directionId != null ? measuredHeadwayAt(frequency, route.code, entry.directionId, moment.hour) : null;
  };
  // De dónde sale «cada cuánto pasa», una vez en el título y no en cada fila: «con GPS», o el programa si no se
  // midió ninguna. Si hay de los dos, la fila del programa es la excepción y lo dice ella.
  const shown = list == null ? [] : [...list.soon, ...list.later];
  const measuredAny = shown.some((entry) => measuredRow(entry, measuredOf(entry), noPass.get(entry.key)));
  const program = !measuredAny && shown.some((entry) => programHeadway(entry, measuredOf(entry), noPass.get(entry.key)));
  const row = (entry: StopLineEntry) => (
    <ScheduleLineRow
      key={entry.key}
      entry={entry}
      route={routeById.get(entry.routeId)}
      measured={measuredOf(entry)}
      noPass={noPass.get(entry.key)}
      mixedDetour={mixedDetour}
      tellProgram={measuredAny}
      onSelectRoute={onSelectRoute}
    />
  );

  let content: ReactNode;
  if (windows.loading) {
    content = (
      <div className="space-y-1.5" aria-label="Cargando próximas pasadas programadas" role="status">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-[58px] w-full rounded-md" />
        ))}
      </div>
    );
  } else if (windows.error) {
    content = <Notice tone="danger">No se pudo cargar el horario: {windows.error}</Notice>;
  } else if (list) {
    // Las listas de la sección (lo próximo, las que no pasan y lo plegado) comparten columnas (subgrid): las
    // insignias miden lo que la más ancha de todas y el destino empieza a la misma altura en todas las filas.
    content = (
      <div className={LINE_COLUMNS}>
        {services.length === 0 && !later && (
          <Notice className="col-span-full mb-2">Sin próximas pasadas en el horario.</Notice>
        )}
        {/* Con desviadas arriba no se dice «nada»: el horario sí trae pasadas, pero esas líneas hoy no paran aquí.
            Bajo las llegadas en vivo, «Más tarde» ya lo dice. */}
        {services.length > 0 && !later && !filtering && list.soon.length === 0 && list.detoured.length === 0 && (
          <p className="col-span-full mb-1 text-detalle leading-snug text-muted-foreground">
            Sin pasadas en los próximos {SOON_MINUTES} min.
          </p>
        )}
        {list.soon.length > 0 && (
          <List lines className={cn(SHARED_COLUMNS, '-mt-1')}>
            {list.soon.map(row)}
          </List>
        )}
        {list.detoured.length > 0 && (
          <div data-detoured-lines className={SHARED_COLUMNS}>
            <p className={cn('col-span-full flex items-start gap-1.5 text-detalle leading-snug text-muted-foreground', list.soon.length > 0 && 'mt-2')}>
              <AlertTriangle aria-hidden className="mt-px size-3.5 shrink-0 text-stale" />
              {detouredHeading(list.detoured)}
            </p>
            <List lines className={SHARED_COLUMNS}>
              {list.detoured.map(row)}
            </List>
          </div>
        )}
        {list.later.length > 0 && (
          <>
            {!filtering && (
              <button
                type="button"
                onClick={() => setLaterOpen(!showLater)}
                aria-expanded={showLater}
                className="col-span-full mt-1 inline-flex min-h-10 items-center gap-1 justify-self-start rounded-sm text-detalle font-medium text-muted-foreground underline-offset-2 hover:text-foreground hover:underline focus-ring md:min-h-0 md:py-1"
                data-later-lines
              >
                <ChevronRight aria-hidden className={cn('size-3.5 transition-transform', showLater && 'rotate-90')} />
                {laterLabel(list.later, later)}
              </button>
            )}
            {showLater && (
              <List lines className={SHARED_COLUMNS}>
                {list.later.map(row)}
              </List>
            )}
          </>
        )}
      </div>
    );
  }

  const clock = state ? formatServiceClock(chileClock(state.snapshot.generatedAt).minutes) : null;
  const lasts = useMemo(() => {
    if (!state) return null;
    if (!later && !filtering) return state.lasts;
    const inTime = later && live ? lastsNotBeforeLive(stopId, routes, state.lasts.pending, live, now) : state.lasts.pending;
    const byId = new Map(routes.map((route) => [route.id, route] as const));
    const pending = filtering
      ? inTime.filter((service) => {
          const route = byId.get(service.routeId);
          const here = route?.directions?.find((d) => (d.destination ?? d.headsign) === service.destination);
          return route != null && directionMatches(route, here?.directionId, query);
        })
      : inTime;
    // «Ya pasó la última de todas» no se dice con micros en camino arriba ni de una sola línea buscada.
    return { ...state.lasts, pending, show: state.lasts.show && pending.length > 0 };
  }, [state, later, live, stopId, routes, now, filtering, query]);
  const empty = (later || filtering) && list != null && list.soon.length + list.detoured.length + list.later.length === 0;
  return (
    <>
      {!empty && (
        <section aria-label={title} data-stop-schedule={later ? 'later' : 'next'}>
          <SectionLabel
            aside={
              program || measuredAny || clock ? (
                <span className="inline-flex items-center gap-2" data-program-headway={program || undefined}>
                  {program && <StatusChip tone="dashed">frecuencia programada</StatusChip>}
                  {measuredAny && <StatusChip tone="muted">con GPS</StatusChip>}
                  {clock && <span title="Hora de Chile">{clock}</span>}
                </span>
              ) : undefined
            }
          >
            {title}
          </SectionLabel>

          {content}
        </section>
      )}
      {lasts?.show && (lasts.pending.length > 0 || lasts.passed > 0) && (
        <LastServicesSection lasts={lasts} next={services[0] ?? null} routeById={routeById} />
      )}
    </>
  );
}

/**
 * Encabezado de las desviadas, dicho una vez para todas: «28 líneas desviadas
 * hoy por un aviso de desvío: no pasan por aquí», o «pasan menos por aquí» si
 * el GPS ve que de sus últimas micros algunas siguen pasando. Si hay de más
 * de un motivo, cada fila dice el suyo. Ir por otra calle no es de hoy: viene
 * de días.
 */
export function detouredHeading(detoured: readonly Pick<StopLineEntry, 'detour'>[]): string {
  const n = detoured.length;
  const kinds = new Set(detoured.map((entry) => entry.detour));
  const fewer = kinds.has('fewer');
  if (kinds.has('bypass')) {
    if (kinds.size > 1) return `${n} líneas no pasan${fewer ? ' o pasan menos' : ''} por aquí.`;
    return n === 1 ? '1 línea no pasa por aquí: va por otra calle.' : `${n} líneas no pasan por aquí: van por otra calle.`;
  }
  const lines = n === 1 ? '1 línea desviada hoy' : `${n} líneas desviadas hoy`;
  if (kinds.size === 1 && fewer) return `${lines} según el GPS: ${n === 1 ? 'pasa' : 'pasan'} menos por aquí.`;
  const here = n === 1 ? 'no pasa por aquí.' : `no pasan${fewer ? ' o pasan menos' : ''} por aquí.`;
  if (kinds.size > 1) return `${lines}: ${here}`;
  return `${lines} ${kinds.has('gps') ? 'según el GPS' : 'por un aviso de desvío'}: ${here}`;
}

/** Lo que dice una fila que no pasa si en el grupo hay de más de un motivo. */
const DETOUR_DETAIL: Record<StopDetourKind, string> = {
  notice: 'Por un aviso de desvío',
  gps: 'Lo ve el GPS',
  fewer: 'Lo ve el GPS',
  bypass: 'Va por otra calle',
};

/** Lo que dice la fila en lugar de la hora. Ir por otra calle no es de hoy: viene de días. */
const DETOUR_TIME: Record<StopDetourKind, string> = {
  notice: 'no pasa hoy',
  gps: 'no pasa hoy',
  fewer: 'pasa menos hoy',
  bypass: 'no pasa',
};

/**
 * «Más tarde: 12 líneas», o «Más tarde y sin horario: 14 líneas» si alguna no
 * tiene pasada. Dentro de «Más tarde» (bajo las llegadas en vivo), «12 líneas
 * más».
 */
function laterLabel(later: readonly StopLineEntry[], underLive: boolean): string {
  const n = later.length;
  const lines = n === 1 ? '1 línea' : `${n} líneas`;
  if (underLive) return `${lines} más`;
  return later.some((entry) => !entry.service && !entry.ends && !entry.live) ? `Más tarde y sin horario: ${lines}` : `Más tarde: ${lines}`;
}

/**
 * Una fila de la lista: con su hora, «desviada hoy», «sin horario» o «termina
 * aquí». Abre la línea en ese sentido. Una línea que los detectores dicen que
 * no pasa (y que no viene en las llegadas en vivo) dice cuánto lleva sin pasar
 * en lugar de la espera media: con 38 min sin pasar, «espera ~8 min» ya no vale.
 */
function ScheduleLineRow({
  entry,
  route,
  measured,
  noPass,
  mixedDetour,
  tellProgram,
  onSelectRoute,
}: {
  entry: StopLineEntry;
  route: Route | undefined;
  /** Cada cuánto pasa ese sentido a esta hora según el GPS; null sin medición. */
  measured: MeasuredHeadway | null;
  /** Lo que dicen los detectores si ese sentido no pasa (`entry.key` es su sentido). */
  noPass?: LineAnomaly;
  /** Hay de más de un motivo (aviso, desvío del GPS, otra calle): cada fila dice el suyo. */
  mixedDetour: boolean;
  /** El título de la sección dice «con GPS»: una frecuencia del programa lo dice en su fila. */
  tellProgram: boolean;
  onSelectRoute: (routeId: string, directionId?: DirectionId) => void;
}) {
  const { service } = entry;
  // Del recorrido, no de una micro: tras el destino, no junto a la hora.
  const symbols = useRouteSymbols(route);
  const identity = {
    code: entry.variant ?? route?.code ?? entry.routeId,
    color: route?.color ?? '#71717a',
    routeMarks: routeSymbolsNode(symbols),
    // Sin el destino de la pasada, el de la línea: «a X» si va en un solo sentido, sus puntas si no.
    destination: entry.ends ? undefined : (entry.destination ?? (route ? routeRowText(route).destination : undefined)),
    name: entry.destination == null && route ? routeRowText(route).name : undefined,
    ends: entry.ends,
    livery: route ? routeLiveryName(route) : undefined,
    onClick: () => onSelectRoute(entry.routeId, entry.directionId),
  };
  if (entry.detour) {
    // El porqué va una vez en el encabezado del grupo; la fila, solo si hay de más de un motivo.
    return (
      <LineRow
        {...identity}
        detail={mixedDetour ? DETOUR_DETAIL[entry.detour] : undefined}
        time={
          <span className="inline-flex items-center gap-1 whitespace-nowrap text-detalle text-muted-foreground">
            <AlertTriangle aria-hidden className="size-3.5 text-stale" />
            {DETOUR_TIME[entry.detour]}
          </span>
        }
        data-detoured={entry.detour}
      />
    );
  }
  if (entry.ends) return <LineRow {...identity} />;
  // Ya en las llegadas en vivo: su hora es la del GPS, arriba. La fila queda para abrir la línea.
  if (entry.live) {
    return <LineRow {...identity} time={<span className="whitespace-nowrap text-detalle text-muted-foreground">en vivo</span>} data-live-line />;
  }
  const stalled = noPass ? (
    <StatusChip tone="stale" icon={<AlertTriangle />}>
      {noPassGapLabel(noPass)}
    </StatusChip>
  ) : undefined;
  if (!service) {
    return (
      <LineRow
        {...identity}
        detail={stalled}
        time={<span className="whitespace-nowrap text-detalle text-muted-foreground">sin horario</span>}
        data-stalled={noPass ? noPass.minutes : undefined}
      />
    );
  }
  // Dentro de una ventana la hora exacta sería una proyección
  // (primera + k × intervalo): se muestra el intervalo, no una hora inventada.
  // El del GPS si lo midió a esta hora, con la espera media; si no, el del
  // programa, rotulado «programada».
  // De dónde sale va una vez, en la cabecera de la sección, no en cada fila.
  const projected = isProjected(service);
  const headway = projected ? (measured?.headwayMin ?? service.headwayMin) : null;
  // De una lista publicada (Biotrén, la 201), también las dos salidas que siguen.
  const detail = !projected
    ? joinDetails([nextServiceDetail(service), followingDetail(service)])
    : measured?.waitMin != null
      ? `espera ~${measured.waitMin} min`
      : '';
  return (
    <LineRow
      {...identity}
      detail={stalled ?? (detail || undefined)}
      // Dentro de una ventana, cada cuánto pasa y no cuánto falta: «cada ~5 min» no se lee como una espera.
      time={headway != null ? <span className="text-destacado leading-5 font-semibold tabular-nums">cada ~{headway} min</span> : <PassClock service={service} />}
      // Bajo la frecuencia que midió el GPS, sus rayas en una hora: de un vistazo se ve cuál pasa más seguido.
      timeNote={
        !projected ? (
          passWait(service)
        ) : measured && headway != null ? (
          <HeadwayTicks minutes={headway} className="inline-block" />
        ) : tellProgram ? (
          'programada'
        ) : undefined
      }
      data-measured-headway={projected ? (measured ? 'gps' : 'program') : undefined}
      data-measured-edge={service.windowEdge ? (service.measured ? 'gps' : 'program') : undefined}
      data-stalled={noPass ? noPass.minutes : undefined}
    />
  );
}

/** «sale de Coronel 08:05 · luego 08:44 y 08:55»: si no cabe, corta entre los dos datos y no dentro de uno. */
function joinDetails(parts: readonly string[]): ReactNode {
  const shown = parts.filter(Boolean);
  if (shown.length < 2) return shown[0] ?? '';
  return shown.map((text, i) => (
    <Fragment key={text}>
      <span className="whitespace-nowrap">
        {text}
        {i < shown.length - 1 && ' ·'}
      </span>{' '}
    </Fragment>
  ));
}

/** Dentro de una ventana del horario: la fila dice cada cuánto pasa, no una hora. */
function isProjected(service: NextStopService): boolean {
  return service.source === 'gtfs-window' && !service.windowEdge && service.headwayMin != null;
}

/**
 * Una fila que dirá cada cuánto pasa según el programa (sin medición del GPS a
 * esta hora): la sección lo dice una vez en su cabecera, «frecuencia programada».
 */
function programHeadway(entry: StopLineEntry, measured: MeasuredHeadway | null, noPass: LineAnomaly | undefined): boolean {
  return entry.service != null && !entry.detour && !entry.ends && !entry.live && !noPass && measured == null && isProjected(entry.service);
}

/** Una fila que dirá algo que midió el GPS: cada cuánto pasa, o su primera o última pasada. */
function measuredRow(entry: StopLineEntry, measured: MeasuredHeadway | null, noPass: LineAnomaly | undefined): boolean {
  if (entry.service == null || entry.detour || entry.ends || entry.live) return false;
  return isProjected(entry.service) ? measured != null && !noPass : entry.service.measured === true;
}

/** La hora de la fila; la que calcula el visor, con «aprox.» en gris delante. */
function PassClock({ service }: { service: NextStopService }) {
  return (
    <span className="whitespace-nowrap text-destacado leading-5 font-semibold tabular-nums">
      {isApproxPass(service) && <span className="text-detalle font-normal text-muted-foreground">aprox. </span>}
      {formatServiceClock(service.scheduledMin)}
    </span>
  );
}

/** Bajo la hora: cuánto falta o, pasada la medianoche y a más de una hora, que es la primera de mañana. */
function passWait(service: NextStopService): string {
  return service.scheduledMin >= 1440 && service.minutesUntil >= 60 ? 'mañana' : formatWait(service.minutesUntil);
}

// De noche un paradero grande tiene más de 40 últimas: se ven las más
// próximas y el resto con «Mostrar», para no empujar «Recorridos que pasan».
const LAST_ROWS = 8;

// Una fila por recorrido y sentido con su última pasada de hoy, sin acción y
// aparte de las llegadas en vivo: horas del programa, de la lista del operador,
// del itinerario EFE o la que midió el GPS, cada una con su fuente.
function LastServicesSection({
  lasts,
  next,
  routeById,
}: {
  lasts: LastStopServices;
  next: NextStopService | null;
  routeById: ReadonlyMap<string, Route>;
}) {
  const [showAll, setShowAll] = useState(false);
  const symbolsOf = useRouteSymbolsOf();
  const rows = showAll ? lasts.pending : lasts.pending.slice(0, LAST_ROWS);
  return (
    <section aria-label="Últimas de hoy">
      <SectionLabel aside={rows.some((service) => service.measured) ? <StatusChip tone="muted">con GPS</StatusChip> : undefined}>Últimas de hoy</SectionLabel>
      {lasts.pending.length === 0 ? (
        <p className="text-detalle leading-snug tabular-nums text-muted-foreground">
          {afterLastSentence(next, lasts.measured)}
        </p>
      ) : (
        <List lines className="-mt-1">
          {rows.map((service) => {
            const route = routeById.get(service.routeId);
            const symbols = symbolsOf(route);
            return (
              <LineRow
                key={`${service.routeId}-${service.destination}-${service.scheduledMin}`}
                code={service.variant ?? route?.code ?? service.routeId}
                color={route?.color ?? '#71717a'}
                destination={service.destination}
                livery={route ? routeLiveryName(route) : undefined}
                // Del recorrido, como en «Más tarde»: al lado de la insignia.
                routeMarks={routeSymbolsNode(symbols)}
                detail={lastServiceDetail(service) || undefined}
                time={<PassClock service={service} />}
                timeNote={formatWait(service.minutesUntil)}
                data-measured-edge={service.source === 'gtfs-window' ? (service.measured ? 'gps' : 'program') : undefined}
              />
            );
          })}
        </List>
      )}
      {lasts.pending.length > LAST_ROWS && (
        <button
          type="button"
          onClick={() => setShowAll((v) => !v)}
          aria-expanded={showAll}
          className="inline-flex min-h-10 items-center rounded-sm text-detalle font-medium text-muted-foreground underline-offset-2 hover:text-foreground hover:underline focus-ring md:min-h-0 md:py-1"
        >
          {showAll ? 'Mostrar menos' : `Mostrar las ${lasts.pending.length}`}
        </button>
      )}
    </section>
  );
}
