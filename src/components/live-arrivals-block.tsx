import { useMemo, type MouseEvent } from 'react';
import { AlertTriangle, BellOff, MapPinned, WifiOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { RouteBadge } from '@/components/route-badge';
import { LineRow } from '@/components/line-row';
import { AccessSymbol } from '@/components/access-symbol';
import { OnMapMark, UnlistedMark } from '@/components/on-map-mark';
import { List } from '@/components/ui/list';
import { Notice } from '@/components/ui/notice';
import { SectionLabel } from '@/components/ui/section-label';
import { Skeleton } from '@/components/ui/skeleton';
import { DetailText } from '@/components/ui/detail-text';
import { StatusChip } from '@/components/ui/status-chip';
import { ROUTES, useRoutesVersion } from '@/data/routes';
import { useClock } from '@/hooks/use-clock';
import { useOnline } from '@/hooks/use-online';
import { useAppMinutesCorrection } from '@/hooks/use-app-minutes-correction';
import { useLiveLines } from '@/hooks/use-live-lines';
import { retryLiveArrivals, type LiveArrivalsSnapshot } from '@/hooks/use-live-arrivals';
import {
  DIRECTION_LABEL,
  LIVE_CLOCK_TICK_MS,
  STALE_AFTER_MS,
  departureLabel,
  formatAge,
  formatDistance,
  gpsMetersNow,
  groupArrivals,
  indexLiveServices,
  isUnannounced,
  isUniversalAccessService,
  liveServiceLabel,
  liveServiceLook,
  liveView,
  minutesUntil,
  onlyUntrackedLines,
  servicesWithoutGps,
  UNIVERSAL_ACCESS_LABEL,
  type ArrivalGroup,
  type LiveArrival,
  type LiveDirection,
  type LiveServiceMatch,
} from '@/realtime/live-arrivals';
import { stopArrivalVehicleId, stopGpsOnMap } from '@/realtime/gps-vehicle-feed';
import { focusVehicleOnMap } from '@/realtime/vehicle-focus';
import { useSheet } from '@/components/sheet-context';
import { matchesMedia, REDUCED_MOTION_QUERY } from '@/lib/breakpoints';
import { chileClock } from '@/lib/chile-time';
import { formatServiceClock } from '@/lib/stop-services';
import type { LiveDirections, StopDetourKind } from '@/lib/stop-schedule-list';
import type { Route } from '@/types/transport';
import type { MicrosMode } from '@/types/ui-contracts';
import { routeCodeKey } from '@/lib/route-code-key';
import { directionMatches } from '@/lib/stop-line-filter';
import { cn } from '@/lib/utils';
import { ElectricSymbol, Pictogram } from '@/components/brand/pictogram';
import { SymbolStack } from '@/components/symbol-stack';

interface Props {
  live: LiveArrivalsSnapshot;
  /** Recorridos del visor que pasan por el paradero. */
  routes: Route[];
  /** Con las micros ocultas el mapa no dibuja estas micros: se ofrece mostrarlas. */
  micros: MicrosMode;
  onShowMicros: () => void;
  /** Líneas y sentidos («routeId#directionId») que no pasan por este paradero (useStopDetouredDirections): la fuente puede anunciarlas igual y su fila lo dice. */
  detoured?: ReadonlyMap<string, StopDetourKind>;
  /** Lo que se busca en la ficha (stop-line-filter.ts): deja solo las líneas que calzan. */
  query?: string;
}

const NEUTRAL_COLOR = '#71717a';
/** La parte de una nota de la app que dice que la línea no trae micros con GPS (serviceNotes). */
const NO_LIVE_DATA = /sin datos en vivo/;
/** Micros que siguen a la próxima que se nombran en su fila («luego 11 y 18 min»). */
const LATER_SHOWN = 2;
/** La fila de una línea que no pasa por el paradero lo dice; el porqué va en el aviso de arriba. En Cerca de ti, más corto. */
const DETOUR_CHIP: Record<StopDetourKind, string> = { notice: 'desviada hoy', gps: 'desviada hoy', fewer: 'desviada hoy', bypass: 'va por otra calle' };
const DETOUR_MARK: Record<StopDetourKind, string> = { notice: 'desviada', gps: 'desviada', fewer: 'desviada', bypass: 'otra calle' };
/** Lo que tarda la hoja del teléfono en bajar (duration-300 de FloatingInfoPanel): el mapa se mide al final. */
const SHEET_SETTLE_MS = 320;
/** Aire bajo la fila tocada al dejarla a la vista: el degradado del borde de la ficha (scroll-fade-y). */
const ROW_MARGIN_PX = 28;

/**
 * La fila tocada sigue a la vista cuando la hoja baja a la mitad. Solo se
 * corre el viewport de la ficha: scrollIntoView movería también los ancestros
 * con overflow oculto (la hoja, el mapa).
 */
function keepRowInView(row: HTMLElement): void {
  const viewport = row.closest<HTMLElement>('[data-radix-scroll-area-viewport]');
  if (!viewport) return;
  const box = row.getBoundingClientRect();
  const view = viewport.getBoundingClientRect();
  const delta =
    box.bottom > view.bottom - ROW_MARGIN_PX
      ? box.bottom - view.bottom + ROW_MARGIN_PX
      : box.top < view.top + ROW_MARGIN_PX
        ? box.top - view.top - ROW_MARGIN_PX
        : 0;
  if (delta === 0) return;
  viewport.scrollTo({ top: viewport.scrollTop + delta, behavior: matchesMedia(REDUCED_MOTION_QUERY) ? 'auto' : 'smooth' });
}

/** La clave «routeId#directionId» del sentido del visor de un servicio de la fuente. */
function liveKeyOf(match: LiveServiceMatch | undefined): string | null {
  return match ? `${match.route.id}#${match.direction.directionId}` : null;
}

/** Sin un sentido que calce con el visor (y su destino): "Sentido ida"/"regreso". */
function directionFallback(direction: LiveDirection | null): string {
  return direction ? `Sentido ${DIRECTION_LABEL[direction]}` : 'Sentido no informado';
}

/** Una fila por línea y sentido del visor (la 201 y la 201 AU de un sentido, juntas): la ficha y Cerca de ti. */
export function groupByLineAndDirection(
  arrivals: readonly LiveArrival[],
  services: ReadonlyMap<string, LiveServiceMatch>,
): ArrivalGroup[] {
  return groupArrivals(arrivals, (arrival) => {
    const match = services.get(arrival.route);
    return match ? `${match.route.id}#${match.direction.directionId}` : `${arrival.route}|${arrival.direction ?? ''}`;
  });
}

/**
 * Líneas y sentidos del visor («routeId#directionId») que la lista en vivo del
 * paradero muestra ahora (en vivo o con el dato viejo destacado), con la
 * llegada de la última de sus micros. La ficha no los repite debajo, en «Más
 * tarde» (de una micro se dice una sola hora, la del GPS), y una «última de
 * hoy» que llega antes que una de ellas ya no es la última. Vacío mientras no
 * hay lista (consultando, sin respuesta, sin micros): entonces debajo van
 * todas las líneas.
 */
export function useLiveDirections(stopId: string, live: LiveArrivalsSnapshot, now: number): LiveDirections {
  const routesVersion = useRoutesVersion();
  const services = useMemo(() => {
    void routesVersion;
    return indexLiveServices(ROUTES);
  }, [routesVersion]);
  // Con las mismas horas que muestra la lista (corregidas con lo medido).
  const correct = useAppMinutesCorrection(live.stopId, services);
  return useMemo(() => {
    // Con el reloj de la ficha (cada 30 s) la lista ya puede ser más nueva: nunca se mira antes de su consulta.
    const at = Math.max(now, live.state.snapshot?.fetchedAt ?? 0);
    const view = liveView(live.state, at, live.loading || live.stopCode == null, correct);
    const keys = new Map<string, number>();
    // La lista de otro paradero (recién se cambió de ficha) no cuenta.
    if (live.stopId !== stopId || (view.kind !== 'live' && view.kind !== 'stale')) return keys;
    for (const arrival of view.arrivals) {
      const key = liveKeyOf(services.get(arrival.route));
      if (key) keys.set(key, Math.max(keys.get(key) ?? 0, arrival.arrivalAt));
    }
    return keys;
  }, [stopId, live.state, live.loading, live.stopId, live.stopCode, now, services, correct]);
}

export function LiveArrivalsBlock({ live, routes, micros, onShowMicros, detoured, query = '' }: Props) {
  // Paradero solo con líneas que la fuente no sigue (Coronel–Lota): App no
  // la consulta y aquí solo se avisa.
  if (onlyUntrackedLines(routes)) {
    return (
      <section aria-label="Llegadas en vivo" data-live-state="untracked">
        <SectionLabel icon={<Pictogram kind="en-vivo" className="text-live" />}>Llegadas en vivo</SectionLabel>
        <Notice>Sin llegadas en vivo para las líneas de este paradero.</Notice>
      </section>
    );
  }
  return <TrackedLiveArrivals live={live} micros={micros} onShowMicros={onShowMicros} detoured={detoured} query={query} />;
}

function TrackedLiveArrivals({
  live,
  micros,
  onShowMicros,
  detoured,
  query,
}: {
  live: LiveArrivalsSnapshot;
  micros: MicrosMode;
  onShowMicros: () => void;
  detoured: ReadonlyMap<string, StopDetourKind> | undefined;
  query: string;
}) {
  const now = useClock(LIVE_CLOCK_TICK_MS);
  // La fuente puede anunciar líneas que el GTFS de 2025 no hace pasar por
  // este paradero: el calce se busca en toda la red, no solo en `routes`.
  const routesVersion = useRoutesVersion();
  const services = useMemo(() => {
    void routesVersion;
    return indexLiveServices(ROUTES);
  }, [routesVersion]);
  const lines = useLiveLines();
  // Los minutos de la app que quedan y los del visor con el GPS van corregidos con lo medido.
  const correct = useAppMinutesCorrection(live.stopId, services);
  // Sin paradero en consulta todavía (App espera a conocer sus recorridos): se
  // muestra como cargando, nunca como "sin micros".
  const view = liveView(live.state, now, live.loading || live.stopCode == null, correct);
  // Sin red (el navegador lo sabe) el último dato se queda en pantalla: se
  // dice por qué y sus horas dejan de verse en vivo aunque tenga menos de 2 min.
  const online = useOnline();
  const offline = !online && view.kind !== 'unconfigured';
  // La hora del dato que se ve (en vivo o viejo), para decirla cuando no se pudo actualizar.
  const dataClock = view.fetchedAt != null ? formatServiceClock(chileClock(new Date(view.fetchedAt)).minutes) : null;
  const showsArrivals = view.kind === 'live' || view.kind === 'stale';
  const updateFailed = dataClock != null && view.lastFailure != null && view.lastFailure !== 'unconfigured' && !offline;
  // Una fila por línea y sentido: en un paradero grande la fuente anuncia
  // hasta ~30 micros (27 en Rotonda Aeropuerto, la 60M seis veces). La 201 y
  // la 201 AU de un sentido calzan con el mismo sentido del visor: van juntas.
  const all = groupByLineAndDirection(view.arrivals, services);
  // Una que el visor no conoce calza por el código que anuncia la fuente.
  const matches = (service: string) => {
    const match = services.get(service);
    if (match) return directionMatches(match.route, match.direction.directionId, query);
    return routeCodeKey(service).startsWith(routeCodeKey(query));
  };
  const filtering = query.trim() !== '';
  const groups = filtering ? all.filter((group) => matches(group.next.route)) : all;
  const unlisted = groups.filter((group) => group.next.unlisted).length;
  const ageIsOld = view.ageMs != null && view.ageMs > STALE_AFTER_MS;
  // Las alertas "Servicio X no está enviando información en tiempo real" ya
  // quedan como nota "sin datos en vivo" en su línea: no se repiten.
  const otherAlerts = view.alerts.filter((alert) => servicesWithoutGps([alert]).size === 0);
  // De las notas de la app queda lo de ahora, que la línea no trae micros con
  // GPS. Su «pasa cada 30 minutos aprox.» es el programa: cada cuánto pasan
  // según el GPS lo dice la fila de la línea, más abajo en la ficha. Tampoco
  // va si ese sentido ya trae una micro en la lista (la 201 sin GPS y la 201 AU
  // de un sentido son el mismo sentido del visor).
  const listed = new Set(all.flatMap((group) => liveKeyOf(services.get(group.next.route)) ?? []));
  const notes = view.notes.flatMap((note) => {
    if (filtering && !matches(note.route)) return [];
    const key = liveKeyOf(services.get(note.route));
    return NO_LIVE_DATA.test(note.text) && !(key && listed.has(key)) ? [{ ...note, text: 'sin datos en vivo' }] : [];
  });
  // Micros de esta lista que el mapa dibuja con su GPS: con GPS y posición, de
  // un dato de hasta 5 min. Es la misma regla del mapa; pasado eso la lista las
  // sigue mostrando, el mapa no.
  const onMap = stopGpsOnMap(view);
  const withPosition = onMap?.arrivals.length ?? 0;
  // Tocar una de esas micros lleva el mapa a ella y abre su globo (con las
  // micros ocultas, las muestra). En el teléfono la hoja baja a la mitad si tapaba
  // el mapa; el mapa la encuadra en lo que queda a la vista.
  const sheet = useSheet();
  const showOnMap = (arrival: LiveArrival, match: LiveServiceMatch | undefined) => {
    if (!onMap || !match || !arrival.realtime || !arrival.position) return undefined;
    const { position } = arrival;
    return (event: MouseEvent<HTMLButtonElement>) => {
      const row = event.currentTarget;
      if (micros === 'off') onShowMicros();
      const request = {
        id: stopArrivalVehicleId(arrival, match),
        plate: arrival.plate,
        lat: position.lat,
        lng: position.lng,
        touch: matchesMedia('(pointer: coarse)'),
      };
      if (!sheet.lower()) {
        focusVehicleOnMap(request);
        return;
      }
      window.setTimeout(() => {
        keepRowInView(row);
        focusVehicleOnMap(request);
      }, SHEET_SETTLE_MS);
    };
  };

  return (
    <section aria-label="Llegadas en vivo" data-live-state={view.kind} data-offline={offline || undefined}>
      <SectionLabel
        icon={<Pictogram kind="en-vivo" className={cn(offline || view.kind === 'stale' || view.lastFailure ? 'text-muted-foreground' : 'text-live')} />}
        aside={
          offline ? (
            <StatusChip tone="stale" icon={<WifiOff className="size-3" />}>
              sin conexión
            </StatusChip>
          ) : updateFailed ? (
            <StatusChip tone="stale" icon={<WifiOff className="size-3" />}>
              sin actualizar
            </StatusChip>
          ) : view.ageMs == null ? undefined : ageIsOld ? (
            <StatusChip tone="stale">{formatAge(view.ageMs)}</StatusChip>
          ) : (
            <span className="flex items-center gap-2">
              {unlisted > 0 && (
                <span data-unlisted-count={unlisted}>
                  <StatusChip tone="muted" icon={<BellOff aria-hidden />} title="La app no las anuncia; su GPS las ve venir.">
                    {unlisted}
                    <span className="max-[359px]:sr-only"> sin anunciar</span>
                    <span className="sr-only"> en la app</span>
                  </StatusChip>
                </span>
              )}
              {formatAge(view.ageMs)}
            </span>
          )
        }
      >
        Llegadas en vivo
      </SectionLabel>

      <div className="space-y-2">
        {view.kind === 'loading' && !offline && (
          <div className="space-y-1.5" role="status" aria-label="Consultando llegadas en vivo">
            {[0, 1].map((i) => (
              <Skeleton key={i} className="h-14 w-full rounded-md" />
            ))}
          </div>
        )}

        {showsArrivals && groups.length > 0 && (
          <List lines className="-mt-1">
            {groups.map((group) => {
              const match = services.get(group.next.route);
              return (
                <ArrivalRow
                  key={`${group.next.route}-${group.next.direction ?? ''}`}
                  group={group}
                  match={match}
                  detour={stopDetourOf(detoured, match)}
                  onShowOnMap={showOnMap(group.next, match)}
                  now={now}
                  fetchedAt={view.fetchedAt}
                  stale={view.kind === 'stale' || offline || view.lastFailure != null}
                />
              );
            })}
          </List>
        )}

        {offline && (
          <Notice tone="warning" icon={<WifiOff />} data-live-offline>
            {showsArrivals && dataClock ? <>Sin conexión: datos de las {dataClock}.</> : <>Sin conexión.</>}
          </Notice>
        )}

        {/* El equipo cree tener red pero la consulta falló (señal que se cae, red sin salida): antes la
            ficha seguía igual, sin aviso, hasta que el dato se ponía viejo. */}
        {updateFailed && (
          <Notice tone="warning" icon={<WifiOff />} data-live-update-failed>
            No se pudo actualizar: datos de las {dataClock}.
          </Notice>
        )}

        {view.kind === 'stale' && !offline && !view.lastFailure && (
          <Notice tone="warning">Sin datos nuevos desde {formatAge(view.ageMs ?? 0)}.</Notice>
        )}

        {/* Con las micros a la vista, cada fila que el mapa dibuja ya es un botón que lleva a su micro. */}
        {withPosition > 0 && micros === 'off' && (
          <Button type="button" size="sm" variant="outline" className="w-full justify-center" onClick={onShowMicros}>
            <MapPinned className="size-3.5 text-live" />
            Mostrar las micros en el mapa
          </Button>
        )}

        {view.kind === 'no-live-data' && (
          <Notice>Ninguna micro con GPS en camino ahora.</Notice>
        )}

        {(view.kind === 'empty' || (filtering && showsArrivals && groups.length === 0)) && (
          <Notice>Sin micros en camino en los próximos 30 min.</Notice>
        )}

        {view.kind === 'down' && !offline && (
          <Notice tone="danger" icon={<WifiOff />}>
            Las llegadas en vivo no responden.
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
          <Notice>Llegadas en vivo no disponibles.</Notice>
        )}

        {notes.length > 0 && (
          <ul className="space-y-1">
            {notes.map((note) => {
              const match = services.get(note.route);
              return (
                <li key={note.route} className="flex items-center gap-2 text-detalle leading-snug">
                  <RouteBadge
                    code={liveServiceLabel(note.route, match)}
                    color={liveServiceLook(note.route, match, lines)?.color ?? NEUTRAL_COLOR}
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

    </section>
  );
}

/** Por qué la línea y sentido de esta fila no pasa por el paradero, si no pasa. */
export function stopDetourOf(
  detoured: ReadonlyMap<string, StopDetourKind> | undefined,
  match: LiveServiceMatch | undefined,
): StopDetourKind | undefined {
  return match ? detoured?.get(`${match.route.id}#${match.direction.directionId}`) : undefined;
}

/**
 * Lo que le falta ahora por el recorrido a una micro con los minutos del
 * visor (gpsMetersNow): es una estimación, con «unos» y de a 10 m.
 */
function gpsDistanceNow(meters: number): string {
  if (meters < 50) return 'a menos de 50 m';
  return `a unos ${formatDistance(meters < 1000 ? Math.round(meters / 10) * 10 : meters)}`;
}

/**
 * La próxima micro de una línea y sentido: arriba la insignia, el destino y
 * sus minutos; abajo su distancia y patente y, bajo los minutos, los de las
 * que la siguen (fila con hora, line-row.tsx). `compact` (Cerca de ti): un
 * renglón, con la insignia chica y «sin GPS» junto a la hora si es estimada;
 * sin distancia, patente ni las que siguen. «sale 19:20» ya dice que espera
 * en la cabecera. Una que el GPS de su línea ve venir va con su distancia por
 * el recorrido y, si la mayor parte del camino tiene velocidad medida, los
 * minutos que estima el visor («Minutos con el GPS», live-arrivals.ts) y la
 * distancia que le falta ahora según esos minutos («a unos 250 m»,
 * gpsMetersNow); una que la fuente no anuncia, además con su marca,
 * UnlistedMark (sin velocidad medida, la distancia en lugar de los minutos). Una
 * línea que no pasa por el paradero (un desvío de hoy, o sus micros van por
 * otra calle) lo dice primero: la fuente la anuncia igual.
 */
export function ArrivalRow({
  group,
  match,
  detour,
  onShowOnMap,
  now,
  fetchedAt,
  stale,
  compact = false,
}: {
  group: ArrivalGroup;
  match: LiveServiceMatch | undefined;
  /** No pasa por este paradero, y por qué (stopDetourOf). */
  detour?: StopDetourKind;
  /** Solo las que el mapa dibuja con su GPS: tocarla lleva el mapa a ella. */
  onShowOnMap: ((event: MouseEvent<HTMLButtonElement>) => void) | undefined;
  now: number;
  /** Consulta del dato: una micro que la fuente ya no anuncia es de antes. */
  fetchedAt: number | null;
  stale: boolean;
  compact?: boolean;
}) {
  const arrival = group.next;
  const lines = useLiveLines();
  const minutes = minutesUntil(arrival, now);
  // La fuente da minutos también a las que esperan en la cabecera: se muestra
  // su hora de salida, no esos minutos (ver tripDeparture).
  const departure = departureLabel(arrival, now);
  const { gps } = arrival;
  const positionAge = gps ? Math.max(0, now - gps.positionAt) : 0;
  // Minutos que estima el visor con su GPS («Minutos con el GPS», live-arrivals.ts).
  const byVisor = gps?.timed === true;
  // Una que la fuente no anuncia, sin velocidad medida: la distancia va en lugar de la hora.
  const untimed = gps != null && arrival.unlisted === true && !byVisor;
  // La fuente dejó de anunciarla sin que pasara (carryUnannounced) y el GPS
  // no la ve: su distancia es de la última vez que la anunció y se dice de cuándo.
  const distanceAge = !gps && fetchedAt != null && isUnannounced(arrival, fetchedAt) ? ` ${formatAge(now - arrival.seenAt)}` : '';
  // Cada dato entero en su renglón: «a 155 m hace 40 s» y «patente FXVS87»
  // bajan juntos si no caben, nunca la cifra lejos de su unidad.
  const details = (
    gps
      ? [
          // Sin minutos, la distancia ya va en el lugar de la hora.
          untimed ? null : byVisor ? gpsDistanceNow(gpsMetersNow(arrival, now) ?? gps.alongM) : `a ${formatDistance(gps.alongM)}`,
          positionAge >= 60_000 ? `GPS de ${formatAge(positionAge)}` : null,
          arrival.plate ? `patente ${arrival.plate}` : null,
        ]
      : [
          arrival.distanceM != null ? `a ${formatDistance(arrival.distanceM)}${distanceAge}` : null,
          arrival.plate ? `patente ${arrival.plate}` : null,
        ]
  ).filter((text): text is string => text != null);
  const destination = match?.direction.destination;
  const look = liveServiceLook(arrival.route, match, lines);
  // Sin chips, marca del mapa, distancia ni patente, la fila queda en un renglón (una que no pasa por aquí lo dice).
  const bare = !detour && arrival.realtime && !arrival.unlisted && !departure && !onShowOnMap && details.length === 0;
  return (
    <LineRow
      onClick={onShowOnMap}
      code={liveServiceLabel(arrival.route, match)}
      color={look?.color ?? NEUTRAL_COLOR}
      destination={destination}
      name={destination ? undefined : directionFallback(arrival.direction)}
      livery={look?.livery}
      badgeSize={compact ? 'sm' : undefined}
      marks={
        arrival.universalAccess || arrival.electric || (compact && (!arrival.realtime || detour)) ? (
          <>
            {compact && detour && <span className="text-detalle font-normal text-stale">{DETOUR_MARK[detour]}</span>}
            {compact && !arrival.realtime && <span className="text-detalle font-normal text-muted-foreground">sin GPS</span>}
            {/* Los atributos de la micro, uno sobre otro y la eléctrica arriba (SymbolStack). */}
            <SymbolStack>
              {arrival.electric && <ElectricSymbol className={arrival.universalAccess ? 'size-3.5' : undefined} />}
              {arrival.universalAccess && <AccessSymbol className={arrival.electric ? 'size-3.5' : undefined} />}
            </SymbolStack>
          </>
        ) : undefined
      }
      detail={
        compact || bare ? undefined : (
        // Que no pasa por aquí va primero, y después sin GPS: es lo que distingue la fila.
        <>
          {detour && (
            <StatusChip tone="stale" icon={<AlertTriangle />}>
              {DETOUR_CHIP[detour]}
            </StatusChip>
          )}
          {!arrival.realtime && <StatusChip tone="estimate">estimado, sin GPS</StatusChip>}
          {departure && (
            <StatusChip
              tone="muted"
              title="La fuente le da minutos de llegada como si ya viniera; hasta que sale se muestra su hora de salida."
            >
              en cabecera
            </StatusChip>
          )}
          {/* La micro que el mapa dibuja lleva su marca dentro del primer dato. */}
          {details.length === 0 && (onShowOnMap || arrival.unlisted) && (
            <span>
              {onShowOnMap && <OnMapMark />}
              {arrival.unlisted && <UnlistedMark />}
            </span>
          )}
          {details.length > 0 && <DetailText parts={details} lead={onShowOnMap && <OnMapMark />} tail={arrival.unlisted && <UnlistedMark />} />}
        </>
        )
      }
      arrival={
        gps && (byVisor || untimed)
          ? {
              minutes,
              live: true,
              stale: stale || positionAge > STALE_AFTER_MS,
              byVisor: true,
              label: untimed ? formatDistance(gps.alongM) : undefined,
              corrected: (gps.shiftMs ?? 0) !== 0,
            }
          : { minutes, live: arrival.realtime, stale, label: departure ?? undefined, corrected: arrival.corrected }
      }
      timeNote={!compact && group.later.length > 0 ? <LaterPasses later={group.later} now={now} /> : undefined}
      data-realtime={arrival.realtime ? 'gps' : 'estimate'}
      data-by-gps={byVisor ? 'timed' : untimed ? 'distance' : undefined}
      data-corrected={arrival.corrected || undefined}
      data-visor-shift={byVisor && gps?.shiftMs ? Math.round(gps.shiftMs / 1000) : undefined}
      data-detoured={detour}
      data-unlisted={arrival.unlisted || undefined}
      data-universal-access={arrival.universalAccess || undefined}
      data-electric={arrival.electric || undefined}
    />
  );
}

/**
 * «luego 11 y ~18 min»: las micros que siguen a la próxima en la misma línea
 * y sentido, hasta LATER_SHOWN. Como en ArrivalTime, «~» es sin GPS, una que
 * espera en la cabecera va con su hora de salida («luego sale 13:40»), no con
 * los minutos que le da la fuente, y una que la fuente no anuncia y el GPS ve
 * venir sin velocidad medida, con su distancia («luego otra a 9,8 km»). El
 * símbolo marca las de acceso universal.
 */
function LaterPasses({ later, now }: { later: readonly LiveArrival[]; now: number }) {
  const passes = later.slice(0, LATER_SHOWN).map((arrival) => {
    const departure = departureLabel(arrival, now);
    const minutes = minutesUntil(arrival, now);
    const untimed = arrival.unlisted === true && arrival.gps != null && !arrival.gps.timed;
    return { arrival, departure, minutes: departure == null && !untimed && minutes > 0 ? minutes : null };
  });
  return (
    <span className="whitespace-nowrap" data-later-passes>
      luego{' '}
        {passes.map(({ arrival, departure, minutes }, i) => {
          const next = passes[i + 1];
          const previous = passes[i - 1];
          const separator = i === 0 ? '' : i === passes.length - 1 ? ' y ' : ', ';
          let text: string;
          if (minutes != null) {
            // «11 y 18 min»: la unidad va al final de cada tramo de minutos.
            text = `${minutes}${next?.minutes != null ? '' : ' min'}`;
          } else if (departure != null) {
            // «sale 13:40 y 14:00»: «sale» una vez.
            text = previous?.departure?.startsWith('sale ') && departure.startsWith('sale ') ? departure.slice(5) : departure;
          } else if (arrival.unlisted && arrival.gps && !arrival.gps.timed) {
            text = `otra a ${formatDistance(arrival.gps.alongM)}`;
          } else {
            text = 'llegando';
          }
          const byVisor = arrival.gps?.timed === true;
          const estimate = minutes != null && !arrival.realtime;
          return (
            <span key={`${arrival.arrivalAt}-${arrival.tripId ?? arrival.plate ?? i}`}>
              {separator}
              {estimate && <span aria-hidden>~</span>}
              {text}
              {estimate && <span className="sr-only"> sin GPS</span>}
              {minutes != null && byVisor && <span className="sr-only"> según su GPS</span>}
              {arrival.unlisted && arrival.gps && !arrival.gps.timed && <span className="sr-only"> por el recorrido, según su GPS</span>}
              {(arrival.universalAccess || arrival.electric) && (
                <>
                  {' '}
                  {/* Como junto a la hora: uno sobre otro, la eléctrica arriba (SymbolStack), más chicos si van los dos. */}
                  <SymbolStack className="gap-px align-middle">
                    {arrival.electric && <ElectricSymbol className={cn('inline-block align-[-2px]', arrival.universalAccess ? 'size-2.5' : 'size-3')} />}
                    {arrival.universalAccess && <AccessSymbol className={cn('inline-block align-[-2px]', arrival.electric ? 'size-2.5' : 'size-3')} />}
                  </SymbolStack>
                </>
              )}
            </span>
          );
        })}
    </span>
  );
}

