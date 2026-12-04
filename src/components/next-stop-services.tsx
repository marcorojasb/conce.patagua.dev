import { useEffect, useReducer, type ReactNode } from 'react';
import { ArrowRight } from 'lucide-react';
import { RouteBadge } from '@/components/route-badge';
import { List, ListRow } from '@/components/ui/list';
import { Notice } from '@/components/ui/notice';
import { SectionLabel } from '@/components/ui/section-label';
import { Skeleton } from '@/components/ui/skeleton';
import {
  formatServiceClock,
  getLastStopServices,
  getNextStopServices,
  type LastStopServices,
  type NextStopService,
  type StopServiceSnapshot,
} from '@/lib/stop-services';
import { chileClock } from '@/lib/chile-time';
import type { StopServiceWindow } from '@/data/gtfs-stop-services.generated';
import type { Route } from '@/types/transport';

interface Props {
  stopId: string;
  /** Recorridos que pasan por el paradero (con sus sentidos). */
  routes: Route[];
  enabled: boolean;
}

interface State {
  loading: boolean;
  error: string | null;
  snapshot: StopServiceSnapshot | null;
  lasts: LastStopServices | null;
}

type Action =
  | { type: 'loading' }
  | { type: 'success'; snapshot: StopServiceSnapshot; lasts: LastStopServices }
  | { type: 'error'; error: string };

const initialState: State = {
  loading: false,
  error: null,
  snapshot: null,
  lasts: null,
};

function reducer(state: State, action: Action): State {
  if (action.type === 'loading') {
    return { ...state, loading: true, error: null };
  }
  if (action.type === 'success') {
    return { loading: false, error: null, snapshot: action.snapshot, lasts: action.lasts };
  }
  return { loading: false, error: action.error, snapshot: null, lasts: null };
}

/** "ahora", "en 12 min", "en 1 h 05 min". */
function formatWait(minutesUntil: number): string {
  if (minutesUntil === 0) return 'ahora';
  if (minutesUntil < 60) return `en ${minutesUntil} min`;
  const minutes = minutesUntil % 60;
  return `en ${Math.floor(minutesUntil / 60)} h${minutes ? ` ${String(minutes).padStart(2, '0')} min` : ''}`;
}

/** De dónde sale la hora: dicho tal cual, sin presentar una estimación como dato publicado. */
function serviceDetail(service: NextStopService, route: Route | undefined): string {
  if (service.source === 'gtfs-window') {
    const passes = service.passesInDay ?? 0;
    if (service.windowEdge === 'first') {
      return passes > 1 ? 'primera pasada del día' : 'única pasada del día';
    }
    if (service.windowEdge === 'last') return 'última pasada del día';
    return service.headwayMin ? 'en servicio · intervalo según el programa' : 'aprox.';
  }
  const published = service.source === 'static-trips';
  if (service.origin) {
    const departure = `sale de ${service.origin.name} ${formatServiceClock(service.origin.departureMin)}`;
    return `${departure} · paso ${published ? 'aprox.' : 'estimado'}`;
  }
  if (!published) return 'estimada según frecuencia publicada';
  // Fuera del Biotrén, la única lista salida por salida es la del operador de la 201.
  return route?.type === 'biotren' ? 'sale de aquí · itinerario EFE' : 'sale de aquí · lista del operador';
}

export function NextStopServicesBlock({ stopId, routes, enabled }: Props) {
  const [state, dispatch] = useReducer(reducer, initialState);

  useEffect(() => {
    if (!enabled || !stopId) return;
    let cancelled = false;
    dispatch({ type: 'loading' });
    const success = (windows: StopServiceWindow[] | undefined) => {
      const now = new Date();
      dispatch({
        type: 'success',
        snapshot: getNextStopServices({ stopId, routes, windows, now }),
        lasts: getLastStopServices({ stopId, routes, windows, now }),
      });
    };
    // Solo los paraderos GTFS con micros necesitan el chunk de ventanas.
    if (!stopId.startsWith('gtfs-stop-') || !routes.some((r) => r.id.startsWith('gtfs-route-'))) {
      success(undefined);
      return;
    }
    void import('@/data/gtfs-stop-services.generated')
      .then((mod) => {
        if (cancelled) return;
        success(mod.STOP_SERVICE_WINDOWS[stopId]);
      })
      .catch((err) => {
        if (cancelled) return;
        dispatch({
          type: 'error',
          error: err instanceof Error ? err.message : 'No se pudo cargar el horario',
        });
      });
    return () => {
      cancelled = true;
    };
  }, [enabled, stopId, routes]);

  const services = state.snapshot?.services ?? [];
  const routeById = new Map(routes.map((route) => [route.id, route] as const));

  let content: ReactNode;
  if (state.loading) {
    content = (
      <div className="space-y-1.5" aria-label="Cargando próximas pasadas programadas" role="status">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-[58px] w-full rounded-md" />
        ))}
      </div>
    );
  } else if (state.error) {
    content = <Notice tone="danger">No se pudo cargar el horario: {state.error}</Notice>;
  } else if (services.length === 0) {
    content = (
      <Notice>
        Sin próximas pasadas en el horario publicado para estos recorridos. Si una línea no
        publica horario, el visor no inventa una hora.
      </Notice>
    );
  } else {
    content = (
      <>
        <ul className="-mt-1 divide-y">
          {services.map((service) => {
            const route = routeById.get(service.routeId);
            // Dentro de una ventana la hora exacta sería una proyección
            // (primera + k × intervalo): se muestra el intervalo, no una hora inventada.
            const projected =
              service.source === 'gtfs-window' && !service.windowEdge && service.headwayMin != null;
            return (
              <li
                key={`${service.routeId}-${service.destination}-${service.scheduledMin}`}
                className="grid grid-cols-[auto_1fr_auto] items-center gap-2.5 py-2"
              >
                <RouteBadge
                  code={service.variant ?? route?.code ?? service.routeId}
                  color={route?.color ?? '#71717a'}
                />
                <div className="min-w-0">
                  <div className="flex min-w-0 items-center gap-1 text-sm font-medium">
                    <ArrowRight className="size-3.5 shrink-0 text-muted-foreground" aria-label="hacia" />
                    <span className="truncate">{service.destination}</span>
                  </div>
                  <div className="truncate text-[11px] text-muted-foreground">
                    {serviceDetail(service, route)}
                  </div>
                </div>
                <div className="text-right">
                  {projected ? (
                    <>
                      <div className="text-sm font-semibold tabular-nums">~{service.headwayMin} min</div>
                      <div className="text-[11px] text-muted-foreground">entre pasadas</div>
                    </>
                  ) : (
                    <>
                      <div className="text-sm font-semibold tabular-nums">
                        {formatServiceClock(service.scheduledMin)}
                      </div>
                      <div className="text-[11px] tabular-nums text-muted-foreground">
                        {/* Pasada la medianoche y a más de una hora, la primera de mañana. */}
                        {service.scheduledMin >= 1440 && service.minutesUntil >= 60 ? 'mañana' : formatWait(service.minutesUntil)}
                      </div>
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
        <p className="mt-2 text-[11px] leading-snug text-muted-foreground">
          Según el programa publicado (GTFS de la DTPR, itinerario de EFE y, de lunes a viernes, la
          lista del operador en la 201), no el GPS. Con la línea en servicio va cada cuánto pasa, no
          una hora exacta; las marcadas aprox. o estimado se calculan desde la cabecera.
        </p>
      </>
    );
  }

  const clock = state.snapshot ? formatServiceClock(chileClock(state.snapshot.generatedAt).minutes) : null;
  const lasts = state.loading ? null : state.lasts;

  return (
    <>
      <section aria-label="Próximas pasadas según el horario">
        <SectionLabel
          aside={clock && !state.loading ? <span title="Hora de Chile">{clock}</span> : undefined}
        >
          Próximas pasadas · horario
        </SectionLabel>

        {content}
      </section>
      {lasts?.show && (lasts.pending.length > 0 || lasts.passed > 0) && (
        <LastServicesSection lasts={lasts} next={services[0] ?? null} routeById={routeById} />
      )}
    </>
  );
}

/** La fuente de la última, con «aprox.» y la salida desde la cabecera cuando se interpola. */
function lastDetail(service: NextStopService, route: Route | undefined): string {
  if (service.source === 'gtfs-window') return 'según el programa';
  const source =
    service.source === 'static-frequency'
      ? 'estimada según frecuencia publicada'
      : route?.type === 'biotren'
        ? 'itinerario EFE'
        : 'lista del operador';
  return service.origin
    ? `sale de ${service.origin.name} ${formatServiceClock(service.origin.departureMin)} · ${source}`
    : source;
}

// Una fila por recorrido y sentido con su última pasada de hoy, sin acción y
// aparte de las llegadas en vivo: horas del programa, de la lista del operador
// o del itinerario EFE, cada una con su fuente.
function LastServicesSection({
  lasts,
  next,
  routeById,
}: {
  lasts: LastStopServices;
  next: NextStopService | null;
  routeById: ReadonlyMap<string, Route>;
}) {
  return (
    <section aria-label="Últimas de hoy">
      <SectionLabel>Últimas de hoy</SectionLabel>
      {lasts.pending.length === 0 ? (
        <p className="text-[12px] leading-snug text-muted-foreground">
          Ya pasó la última programada de todas las líneas
          {next ? (
            <>
              ; la próxima es <span className="tabular-nums">{formatServiceClock(next.scheduledMin)}</span>.
            </>
          ) : (
            '.'
          )}
        </p>
      ) : (
        <List className="-mt-1">
          {lasts.pending.map((service) => {
            const route = routeById.get(service.routeId);
            const approx = service.origin != null || service.source === 'static-frequency';
            return (
              <ListRow
                key={`${service.routeId}-${service.destination}-${service.scheduledMin}`}
                leading={
                  <RouteBadge code={service.variant ?? route?.code ?? service.routeId} color={route?.color ?? '#71717a'} />
                }
                title={
                  <span className="flex min-w-0 items-center gap-1">
                    <ArrowRight className="size-3.5 shrink-0 text-muted-foreground" aria-label="hacia" />
                    <span className="truncate">{service.destination}</span>
                  </span>
                }
                // Sin cortar: la fuente va al final y no puede quedar oculta.
                meta={<span>{lastDetail(service, route)}</span>}
                trailing={
                  <div className="shrink-0 text-right">
                    <div className="text-sm font-semibold tabular-nums">
                      {approx && <span className="mr-1 text-[12px] font-normal text-muted-foreground">aprox.</span>}
                      {formatServiceClock(service.scheduledMin)}
                    </div>
                    <div className="text-[11px] tabular-nums text-muted-foreground">{formatWait(service.minutesUntil)}</div>
                  </div>
                }
              />
            );
          })}
        </List>
      )}
    </section>
  );
}
