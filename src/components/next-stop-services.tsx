import { useMemo, useState, type ReactNode } from 'react';
import { ArrowRight } from 'lucide-react';
import { RouteBadge } from '@/components/route-badge';
import { List, ListRow, ListRowText } from '@/components/ui/list';
import { Notice } from '@/components/ui/notice';
import { SectionLabel } from '@/components/ui/section-label';
import { Skeleton } from '@/components/ui/skeleton';
import {
  formatServiceClock,
  getLastStopServices,
  getNextStopServices,
  type LastStopServices,
  type NextStopService,
} from '@/lib/stop-services';
import { chileClock } from '@/lib/chile-time';
import { afterLastSentence, isApproxPass, lastServiceDetail, nextServiceDetail } from '@/lib/stop-service-labels';
import type { StopWindowsState } from '@/hooks/use-stop-service-windows';
import type { Route } from '@/types/transport';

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
}

/** "ahora", "en 12 min", "en 1 h 05 min". */
function formatWait(minutesUntil: number): string {
  if (minutesUntil === 0) return 'ahora';
  if (minutesUntil < 60) return `en ${minutesUntil} min`;
  const minutes = minutesUntil % 60;
  return `en ${Math.floor(minutesUntil / 60)} h${minutes ? ` ${String(minutes).padStart(2, '0')} min` : ''}`;
}

export function NextStopServicesBlock({ stopId, routes, windows, now }: Props) {
  const ready = !windows.loading && !windows.error;
  const stopWindows = windows.windows;
  const state = useMemo(() => {
    if (!ready) return null;
    const input = { stopId, routes, windows: stopWindows, now: new Date(now) };
    return { snapshot: getNextStopServices(input), lasts: getLastStopServices(input) };
  }, [ready, stopId, routes, stopWindows, now]);

  const services = state?.snapshot.services ?? [];
  const routeById = new Map(routes.map((route) => [route.id, route] as const));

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
                  {/* Sin cortar: la fuente va al final y no puede quedar oculta. */}
                  <div className="text-[11px] leading-snug text-muted-foreground">
                    {nextServiceDetail(service, route?.type)}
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
                      <PassClock service={service} />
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
          una hora exacta; las marcadas aprox. se calculan desde la salida de la cabecera.
        </p>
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

/** La hora de la fila; la que calcula el visor, con «aprox.» en gris delante. */
function PassClock({ service }: { service: NextStopService }) {
  return (
    <div className="text-sm font-semibold tabular-nums">
      {isApproxPass(service) && <span className="text-[12px] font-normal text-muted-foreground">aprox. </span>}
      {formatServiceClock(service.scheduledMin)}
    </div>
  );
}

// De noche un paradero grande tiene más de 40 últimas: se ven las más
// próximas y el resto con «Mostrar», para no empujar «Recorridos que pasan».
const LAST_ROWS = 8;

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
  const [showAll, setShowAll] = useState(false);
  const rows = showAll ? lasts.pending : lasts.pending.slice(0, LAST_ROWS);
  return (
    <section aria-label="Últimas de hoy">
      <SectionLabel>Últimas de hoy</SectionLabel>
      {lasts.pending.length === 0 ? (
        <p className="text-[12px] leading-snug tabular-nums text-muted-foreground">
          {afterLastSentence(next, next ? routeById.get(next.routeId)?.type : undefined)}
        </p>
      ) : (
        <List className="-mt-1">
          {rows.map((service) => {
            const route = routeById.get(service.routeId);
            return (
              <ListRow key={`${service.routeId}-${service.destination}-${service.scheduledMin}`}>
                <RouteBadge code={service.variant ?? route?.code ?? service.routeId} color={route?.color ?? '#71717a'} />
                <ListRowText
                  title={
                    <span className="flex min-w-0 items-center gap-1">
                      <ArrowRight className="size-3.5 shrink-0 text-muted-foreground" aria-label="hacia" />
                      <span className="truncate">{service.destination}</span>
                    </span>
                  }
                >
                  {/* Sin cortar: la fuente va al final y no puede quedar oculta. */}
                  <span>{lastServiceDetail(service, route?.type)}</span>
                </ListRowText>
                <div className="shrink-0 text-right">
                  <PassClock service={service} />
                  <div className="text-[11px] tabular-nums text-muted-foreground">{formatWait(service.minutesUntil)}</div>
                </div>
              </ListRow>
            );
          })}
        </List>
      )}
      {lasts.pending.length > LAST_ROWS && (
        <button
          type="button"
          onClick={() => setShowAll((v) => !v)}
          aria-expanded={showAll}
          className="inline-flex min-h-10 items-center rounded-sm text-[12px] font-medium text-muted-foreground underline-offset-2 hover:text-foreground hover:underline focus-ring md:min-h-0 md:py-1"
        >
          {showAll ? 'Mostrar menos' : `Mostrar las ${lasts.pending.length}`}
        </button>
      )}
    </section>
  );
}
