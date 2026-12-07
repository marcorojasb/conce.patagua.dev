import { useMemo } from 'react';
import { AlertTriangle, MapPinned, WifiOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { RouteBadge } from '@/components/route-badge';
import { ToDestination } from '@/components/to-destination';
import { AccessSymbol } from '@/components/access-symbol';
import { Notice } from '@/components/ui/notice';
import { SectionLabel } from '@/components/ui/section-label';
import { Skeleton } from '@/components/ui/skeleton';
import { StatusChip } from '@/components/ui/status-chip';
import { ROUTES, useRoutesVersion } from '@/data/routes';
import { useClock } from '@/hooks/use-clock';
import { retryLiveArrivals, type LiveArrivalsSnapshot } from '@/hooks/use-live-arrivals';
import {
  DIRECTION_LABEL,
  LIVE_CLOCK_TICK_MS,
  STALE_AFTER_MS,
  departureLabel,
  formatAge,
  indexLiveServices,
  isUniversalAccessService,
  liveServiceLabel,
  liveView,
  minutesUntil,
  onlyUntrackedLines,
  servicesWithoutGps,
  UNIVERSAL_ACCESS_LABEL,
  type LiveArrival,
  type LiveDirection,
  type LiveServiceMatch,
} from '@/realtime/live-arrivals';
import { stopGpsOnMap } from '@/realtime/gps-vehicle-feed';
import { cn } from '@/lib/utils';
import type { Route } from '@/types/transport';
import type { MicrosMode } from '@/types/ui-contracts';
import { ElectricSymbol, Pictogram } from '@/components/brand/pictogram';

interface Props {
  live: LiveArrivalsSnapshot;
  /** Recorridos del visor que pasan por el paradero. */
  routes: Route[];
  /** Fuera del modo GPS el mapa no dibuja estas micros: se ofrece cambiarlo. */
  micros: MicrosMode;
  onShowGpsOnMap: () => void;
}

const NEUTRAL_COLOR = '#71717a';

function formatDistance(meters: number): string {
  return meters < 1000 ? `${Math.round(meters)} m` : `${(meters / 1000).toFixed(1).replace('.', ',')} km`;
}

/** Sin un sentido que calce con el visor (y su destino): "Sentido ida"/"regreso". */
function directionFallback(direction: LiveDirection | null): string {
  return direction ? `Sentido ${DIRECTION_LABEL[direction]}` : 'Sentido no informado';
}

export function LiveArrivalsBlock({ live, routes, micros, onShowGpsOnMap }: Props) {
  // Paradero solo con líneas que la fuente no sigue (Coronel–Lota): App no
  // la consulta y aquí solo se avisa.
  if (onlyUntrackedLines(routes)) {
    return (
      <section aria-label="Llegadas en vivo" data-live-state="untracked">
        <SectionLabel icon={<Pictogram kind="en-vivo" className="text-live" />}>Llegadas en vivo · GPS</SectionLabel>
        <Notice>
          La fuente en vivo no sigue las líneas de este paradero (
          {routes.filter((r) => (r.directions ?? []).length > 0).map((r) => r.code).join(', ')});
          guíate por el horario.
        </Notice>
      </section>
    );
  }
  return <TrackedLiveArrivals live={live} micros={micros} onShowGpsOnMap={onShowGpsOnMap} />;
}

function TrackedLiveArrivals({
  live,
  micros,
  onShowGpsOnMap,
}: {
  live: LiveArrivalsSnapshot;
  micros: MicrosMode;
  onShowGpsOnMap: () => void;
}) {
  const now = useClock(LIVE_CLOCK_TICK_MS);
  // Sin paradero en consulta todavía (App espera a conocer sus recorridos): se
  // muestra como cargando, nunca como "sin micros".
  const view = liveView(live.state, now, live.loading || live.stopCode == null);
  // La fuente puede anunciar líneas que el GTFS de 2025 no hace pasar por
  // este paradero: el calce se busca en toda la red, no solo en `routes`.
  const routesVersion = useRoutesVersion();
  const services = useMemo(() => {
    void routesVersion;
    return indexLiveServices(ROUTES);
  }, [routesVersion]);
  const ageIsOld = view.ageMs != null && view.ageMs > STALE_AFTER_MS;
  // Las alertas "Servicio X no está enviando información en tiempo real" ya
  // quedan como nota "sin datos en vivo" en su línea: no se repiten.
  const otherAlerts = view.alerts.filter((alert) => servicesWithoutGps([alert]).size === 0);
  // Micros de esta lista que el mapa dibuja en modo GPS (estimadas y GPS nunca
  // se mezclan): con GPS y posición, de un dato de hasta 5 min. Es la misma
  // regla del mapa; pasado eso la lista las sigue mostrando, el mapa no.
  const onMap = stopGpsOnMap(view);
  const withPosition = onMap?.arrivals.length ?? 0;

  return (
    <section aria-label="Llegadas en vivo" data-live-state={view.kind}>
      <SectionLabel
        icon={<Pictogram kind="en-vivo" className="text-live" />}
        aside={
          view.ageMs == null ? undefined : ageIsOld ? (
            <StatusChip tone="stale">{formatAge(view.ageMs)}</StatusChip>
          ) : (
            formatAge(view.ageMs)
          )
        }
      >
        Llegadas en vivo · GPS
      </SectionLabel>

      <div className="space-y-2">
        {view.kind === 'loading' && (
          <div className="space-y-1.5" role="status" aria-label="Consultando llegadas en vivo">
            {[0, 1].map((i) => (
              <Skeleton key={i} className="h-14 w-full rounded-md" />
            ))}
          </div>
        )}

        {(view.kind === 'live' || view.kind === 'stale') && (
          <ul className="-mt-1 divide-y">
            {view.arrivals.map((arrival) => (
              <ArrivalRow
                key={`${arrival.route}-${arrival.arrivalAt}-${arrival.tripId ?? arrival.plate ?? ''}`}
                arrival={arrival}
                match={services.get(arrival.route)}
                now={now}
                stale={view.kind === 'stale'}
              />
            ))}
          </ul>
        )}

        {view.kind === 'stale' && (
          <Notice tone="warning">
            Dato viejo: la fuente no entrega nada nuevo desde {formatAge(view.ageMs ?? 0)}. Los
            minutos se descuentan desde entonces.
          </Notice>
        )}

        {withPosition > 0 &&
          (micros === 'gps' ? (
            <p className="flex items-start gap-1.5 text-[11px] leading-snug text-muted-foreground" data-gps-on-map>
              <MapPinned className="mt-px size-3.5 shrink-0 text-live" aria-hidden />
              El mapa dibuja {withPosition === 1 ? 'esta micro' : `estas ${withPosition} micros`} con su
              posición GPS (cuadradas,{' '}
              {onMap?.stale ? 'anillo ámbar: dato de hace más de 2 min' : 'anillo verde'}).
            </p>
          ) : (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="w-full justify-center"
              onClick={onShowGpsOnMap}
            >
              <MapPinned className="size-3.5 text-live" />
              Ver en el mapa con GPS en vivo
            </Button>
          ))}

        {view.lastFailure && view.lastFailure !== 'unconfigured' && view.ageMs != null && (
          <p className="text-[11px] text-muted-foreground">
            La última consulta falló; se muestra el último dato recibido.
          </p>
        )}

        {view.kind === 'no-live-data' && (
          <Notice>Ninguna micro con GPS en camino ahora.</Notice>
        )}

        {view.kind === 'empty' && (
          <Notice>
            Sin micros en camino según el GPS. La fuente solo informa las que llegan en los
            próximos ~30 min.
          </Notice>
        )}

        {view.kind === 'down' && (
          <Notice tone="danger" icon={<WifiOff />}>
            Fuente en vivo caída o sin respuesta. Se reintenta sola
            {live.state.failures >= 3 ? ' cada 5 min' : ' en 1 min'}; mientras tanto, guíate por
            el horario.
            {/* Sin esperar el próximo intento: quien acaba de recuperar la señal no sabe cuánto falta. */}
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="mt-2 flex bg-background"
              disabled={live.loading}
              onClick={retryLiveArrivals}
            >
              {live.loading ? 'Reintentando…' : 'Reintentar ahora'}
            </Button>
          </Notice>
        )}

        {view.kind === 'unconfigured' && (
          <Notice>Las llegadas en vivo no están activadas en este despliegue.</Notice>
        )}

        {view.notes.length > 0 && (
          <ul className="space-y-1">
            {view.notes.map((note) => {
              const match = services.get(note.route);
              return (
                <li key={note.route} className="flex items-center gap-2 text-[12px] leading-snug">
                  <RouteBadge
                    code={liveServiceLabel(note.route, match)}
                    color={match?.route.color ?? NEUTRAL_COLOR}
                  />
                  <span className="min-w-0 text-muted-foreground">
                    {match?.direction.destination
                      ? `a ${match.direction.destination} · `
                      : note.direction
                        ? `${DIRECTION_LABEL[note.direction]} · `
                        : ''}
                    {isUniversalAccessService(note.route) && `${UNIVERSAL_ACCESS_LABEL} · `}
                    {note.text}
                  </span>
                </li>
              );
            })}
          </ul>
        )}

        {otherAlerts.length > 0 && (
          <Notice tone="warning" icon={<AlertTriangle />}>
            <ul className="space-y-1">
              {otherAlerts.map((alert) => (
                <li key={alert}>{alert}</li>
              ))}
            </ul>
          </Notice>
        )}
      </div>

      <p className="mt-2 text-[11px] leading-snug text-muted-foreground">
        GPS de las micros vía Transapp/DTPR (fuente no oficial); distancias en línea recta.
      </p>
    </section>
  );
}

function ArrivalRow({
  arrival,
  match,
  now,
  stale,
}: {
  arrival: LiveArrival;
  match: LiveServiceMatch | undefined;
  now: number;
  stale: boolean;
}) {
  const minutes = minutesUntil(arrival, now);
  // La fuente da minutos también a las que esperan en la cabecera: se muestra
  // su hora de salida, no esos minutos (ver tripDeparture).
  const departure = departureLabel(arrival, now);
  const details = [
    match?.direction.destination && arrival.direction ? DIRECTION_LABEL[arrival.direction] : null,
    arrival.distanceM != null ? `a ${formatDistance(arrival.distanceM)}` : null,
    arrival.plate ? `patente ${arrival.plate}` : null,
  ].filter(Boolean);
  return (
    <li
      className="grid grid-cols-[auto_1fr_auto] items-center gap-2.5 py-2"
      data-realtime={arrival.realtime ? 'gps' : 'estimate'}
      data-universal-access={arrival.universalAccess || undefined}
      data-electric={arrival.electric || undefined}
    >
      <RouteBadge code={liveServiceLabel(arrival.route, match)} color={match?.route.color ?? NEUTRAL_COLOR} />
      <div className="min-w-0">
        <div className="flex items-center gap-1.5">
          {match?.direction.destination ? (
            <ToDestination destination={match.direction.destination} className="text-sm font-medium" />
          ) : (
            <span className="truncate text-sm font-medium">{directionFallback(arrival.direction)}</span>
          )}
          {arrival.universalAccess && <AccessSymbol />}
          {arrival.electric && <ElectricSymbol />}
        </div>
        {/* Sin GPS va primero y nunca se corta: es lo que distingue la fila. */}
        {(!arrival.realtime || departure) && (
          <div className="mt-0.5 flex flex-wrap gap-1">
            {!arrival.realtime && <StatusChip tone="estimate">estimado, sin GPS</StatusChip>}
            {departure && (
              <StatusChip
                tone="muted"
                title="La fuente le da minutos de llegada como si ya viniera; hasta que sale se muestra su hora de salida."
              >
                en cabecera
              </StatusChip>
            )}
          </div>
        )}
        {/* Puede ocupar dos líneas: la patente no se pierde en pantallas angostas. */}
        <div className="text-[11px] leading-snug text-muted-foreground">
          {details.length > 0 ? details.join(' · ') : 'sin distancia informada'}
        </div>
      </div>
      <div
        className={cn(
          'text-right text-[15px] font-semibold tabular-nums',
          arrival.realtime && !stale && !departure ? 'text-live' : 'text-foreground',
        )}
      >
        {departure ?? (minutes === 0 ? 'llegando' : `${minutes} min`)}
      </div>
    </li>
  );
}
