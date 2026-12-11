import { useMemo, useState, type ReactNode } from 'react';
import { AlertTriangle, ChevronRight } from 'lucide-react';
import { LineRow } from '@/components/line-row';
import { useStopDetouredDirections } from '@/components/service-notice';
import { List } from '@/components/ui/list';
import { Notice } from '@/components/ui/notice';
import { SectionLabel } from '@/components/ui/section-label';
import { Skeleton } from '@/components/ui/skeleton';
import {
  formatServiceClock,
  getLastStopServices,
  getNextStopServices,
  type LastStopServices,
  type MeasuredEdges,
  type NextStopService,
} from '@/lib/stop-services';
import { directionKey, measuredStopEdges } from '@/lib/measured-frequency';
import { chileClock } from '@/lib/chile-time';
import { routeLiveryName, routeRowText } from '@/lib/route-labels';
import { SOON_MINUTES, stopScheduleList, type StopDetourKind, type StopLineEntry } from '@/lib/stop-schedule-list';
import { cn } from '@/lib/utils';
import { afterLastSentence, isApproxPass, lastServiceDetail, nextServiceDetail } from '@/lib/stop-service-labels';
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
}

/** "ahora", "en 12 min", "en 1 h 05 min". */
function formatWait(minutesUntil: number): string {
  if (minutesUntil === 0) return 'ahora';
  if (minutesUntil < 60) return `en ${minutesUntil} min`;
  const minutes = minutesUntil % 60;
  return `en ${Math.floor(minutesUntil / 60)} h${minutes ? ` ${String(minutes).padStart(2, '0')} min` : ''}`;
}

/**
 * Próximas pasadas y últimas de hoy según el horario; las llegadas en vivo
 * van en su propia pestaña. Una sola lista con todas las líneas del paradero
 * (stop-schedule-list.ts): arriba lo de los próximos 30 min, después las que
 * no pasan por aquí (un desvío de hoy o sus micros van por otra calle) y,
 * plegado, el resto. Cada fila abre su línea.
 */
export function NextStopServicesBlock({ stopId, routes, windows, now, onSelectRoute }: Props) {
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
        return code ? measuredStopEdges(frequency, directionKey(code, directionId), stopId) : null;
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

  const services = state?.snapshot.services ?? [];
  const routeById = new Map(routes.map((route) => [route.id, route] as const));
  const list = state ? stopScheduleList(stopId, routes, services, detouredDirections) : null;
  const [laterOpen, setLaterOpen] = useState<boolean | null>(null);
  // Si nada pasa pronto, lo de más tarde se ve sin tocar: si no, la sección quedaría vacía.
  const showLater = laterOpen ?? (list ? list.soon.length === 0 && list.detoured.length === 0 : false);
  const mixedDetour = list ? new Set(list.detoured.map((entry) => entry.detour)).size > 1 : false;
  const measuredOf = (entry: StopLineEntry): MeasuredHeadway | null => {
    const route = routeById.get(entry.routeId);
    return route && entry.directionId != null ? measuredHeadwayAt(frequency, route.code, entry.directionId, moment.hour) : null;
  };
  const row = (entry: StopLineEntry) => (
    <ScheduleLineRow
      key={entry.key}
      entry={entry}
      route={routeById.get(entry.routeId)}
      measured={measuredOf(entry)}
      mixedDetour={mixedDetour}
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
    content = (
      <>
        {services.length === 0 && (
          <Notice className="mb-2">Sin próximas pasadas en el horario.</Notice>
        )}
        {/* Con desviadas arriba no se dice «nada»: el horario sí trae pasadas, pero esas líneas hoy no paran aquí. */}
        {services.length > 0 && list.soon.length === 0 && list.detoured.length === 0 && (
          <p className="mb-1 text-detalle leading-snug text-muted-foreground">
            Sin pasadas en los próximos {SOON_MINUTES} min.
          </p>
        )}
        {list.soon.length > 0 && (
          <List lines className="-mt-1">
            {list.soon.map(row)}
          </List>
        )}
        {list.detoured.length > 0 && (
          <div data-detoured-lines>
            <p className={cn('flex items-start gap-1.5 text-detalle leading-snug text-muted-foreground', list.soon.length > 0 && 'mt-2')}>
              <AlertTriangle aria-hidden className="mt-px size-3.5 shrink-0 text-stale" />
              {detouredHeading(list.detoured)}
            </p>
            <List lines>{list.detoured.map(row)}</List>
          </div>
        )}
        {list.later.length > 0 && (
          <>
            <button
              type="button"
              onClick={() => setLaterOpen(!showLater)}
              aria-expanded={showLater}
              className="mt-1 inline-flex min-h-10 items-center gap-1 rounded-sm text-detalle font-medium text-muted-foreground underline-offset-2 hover:text-foreground hover:underline focus-ring md:min-h-0 md:py-1"
              data-later-lines
            >
              <ChevronRight aria-hidden className={cn('size-3.5 transition-transform', showLater && 'rotate-90')} />
              {laterLabel(list.later)}
            </button>
            {showLater && <List lines>{list.later.map(row)}</List>}
          </>
        )}
      </>
    );
  }

  const clock = state ? formatServiceClock(chileClock(state.snapshot.generatedAt).minutes) : null;
  const lasts = state?.lasts;

  return (
    <>
      <section aria-label="Próximas pasadas según el horario">
        <SectionLabel
          aside={clock ? <span title="Hora de Chile">{clock}</span> : undefined}
        >
          Próximas pasadas
        </SectionLabel>

        {content}
      </section>
      {lasts?.show && (lasts.pending.length > 0 || lasts.passed > 0) && (
        <LastServicesSection lasts={lasts} next={services[0] ?? null} routeById={routeById} />
      )}
    </>
  );
}

/**
 * Encabezado de las desviadas, dicho una vez para todas: «28 líneas desviadas
 * hoy por un aviso de desvío: no pasan por aquí». Si hay de más de un motivo,
 * cada fila dice el suyo. Ir por otra calle no es de hoy: viene de días.
 */
export function detouredHeading(detoured: readonly Pick<StopLineEntry, 'detour'>[]): string {
  const n = detoured.length;
  const kinds = new Set(detoured.map((entry) => entry.detour));
  if (kinds.has('bypass')) {
    if (kinds.size > 1) return `${n} líneas no pasan por aquí.`;
    return n === 1 ? '1 línea no pasa por aquí: va por otra calle.' : `${n} líneas no pasan por aquí: van por otra calle.`;
  }
  const lines = n === 1 ? '1 línea desviada hoy' : `${n} líneas desviadas hoy`;
  const here = n === 1 ? 'no pasa por aquí.' : 'no pasan por aquí.';
  if (kinds.size > 1) return `${lines}: ${here}`;
  return `${lines} ${kinds.has('gps') ? 'según el GPS' : 'por un aviso de desvío'}: ${here}`;
}

/** Lo que dice una fila que no pasa si en el grupo hay de más de un motivo. */
const DETOUR_DETAIL: Record<StopDetourKind, string> = {
  notice: 'Por un aviso de desvío',
  gps: 'Lo ve el GPS',
  bypass: 'Va por otra calle',
};

/** «Más tarde: 12 líneas», o «Más tarde y sin horario: 14 líneas» si alguna no tiene pasada. */
function laterLabel(later: readonly StopLineEntry[]): string {
  const n = later.length;
  const lines = n === 1 ? '1 línea' : `${n} líneas`;
  return later.some((entry) => !entry.service && !entry.ends) ? `Más tarde y sin horario: ${lines}` : `Más tarde: ${lines}`;
}

/** Una fila de la lista: con su hora, «desviada hoy», «sin horario» o «termina aquí». Abre la línea en ese sentido. */
function ScheduleLineRow({
  entry,
  route,
  measured,
  mixedDetour,
  onSelectRoute,
}: {
  entry: StopLineEntry;
  route: Route | undefined;
  /** Cada cuánto pasa ese sentido a esta hora según el GPS; null sin medición. */
  measured: MeasuredHeadway | null;
  /** Hay de más de un motivo (aviso, desvío del GPS, otra calle): cada fila dice el suyo. */
  mixedDetour: boolean;
  onSelectRoute: (routeId: string, directionId?: DirectionId) => void;
}) {
  const { service } = entry;
  const identity = {
    code: entry.variant ?? route?.code ?? entry.routeId,
    color: route?.color ?? '#71717a',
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
            {/* Ir por otra calle no es de hoy: viene de días. */}
            {entry.detour === 'bypass' ? 'no pasa' : 'no pasa hoy'}
          </span>
        }
        data-detoured={entry.detour}
      />
    );
  }
  if (entry.ends) return <LineRow {...identity} />;
  if (!service) {
    return <LineRow {...identity} time={<span className="whitespace-nowrap text-detalle text-muted-foreground">sin horario</span>} />;
  }
  // Dentro de una ventana la hora exacta sería una proyección
  // (primera + k × intervalo): se muestra el intervalo, no una hora inventada.
  // El del GPS si lo midió a esta hora, con la espera media; si no, el del
  // programa, rotulado «programada».
  const projected = service.source === 'gtfs-window' && !service.windowEdge && service.headwayMin != null;
  const headway = projected ? (measured?.headwayMin ?? service.headwayMin) : null;
  const detail = !projected
    ? nextServiceDetail(service)
    : measured
      ? measured.waitMin != null
        ? `con GPS · espera ~${measured.waitMin} min`
        : 'con GPS'
      : 'programada';
  return (
    <LineRow
      {...identity}
      detail={detail || undefined}
      // Dentro de una ventana, cada cuánto pasa y no cuánto falta: «cada ~5 min» no se lee como una espera.
      time={headway != null ? <span className="text-destacado leading-5 font-semibold tabular-nums">cada ~{headway} min</span> : <PassClock service={service} />}
      timeNote={projected ? undefined : passWait(service)}
      data-measured-headway={projected ? (measured ? 'gps' : 'program') : undefined}
      data-measured-edge={service.windowEdge ? (service.measured ? 'gps' : 'program') : undefined}
    />
  );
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
  const rows = showAll ? lasts.pending : lasts.pending.slice(0, LAST_ROWS);
  return (
    <section aria-label="Últimas de hoy">
      <SectionLabel>Últimas de hoy</SectionLabel>
      {lasts.pending.length === 0 ? (
        <p className="text-detalle leading-snug tabular-nums text-muted-foreground">
          {afterLastSentence(next, lasts.measured)}
        </p>
      ) : (
        <List lines className="-mt-1">
          {rows.map((service) => {
            const route = routeById.get(service.routeId);
            return (
              <LineRow
                key={`${service.routeId}-${service.destination}-${service.scheduledMin}`}
                code={service.variant ?? route?.code ?? service.routeId}
                color={route?.color ?? '#71717a'}
                destination={service.destination}
                livery={route ? routeLiveryName(route) : undefined}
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
