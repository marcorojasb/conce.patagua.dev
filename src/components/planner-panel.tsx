import { useEffect, useId, useMemo, useRef, useSyncExternalStore, type ReactNode } from 'react';
import { ArrowRight, ChevronDown, Clock, Locate, LocateFixed, MapPin, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { LINE_SUBGRID, List } from '@/components/ui/list';
import { Notice } from '@/components/ui/notice';
import { SectionLabel } from '@/components/ui/section-label';
import { StatTile } from '@/components/ui/stat-tile';
import { LineRowContent } from '@/components/line-row';
import { RouteBadge } from '@/components/route-badge';
import { GTFS_STOPS } from '@/data/gtfs-stops';
import { AIRPORT } from '@/data/airport';
import { POIS } from '@/data/pois.generated';
import { TERMINALS } from '@/data/terminals.generated';
import { useClock } from '@/hooks/use-clock';
import { useStopServiceWindows } from '@/hooks/use-stop-service-windows';
import { busPaymentPhase, type BusPaymentPhase } from '@/lib/bus-payment';
import { biotrenFare, type BiotrenFare } from '@/lib/biotren-fares';
import { URBAN_FARES, formatClp, routeFare, type Fare } from '@/lib/fares';
import { followStop, getFollowedStop, subscribeFollowedStop, unfollowStop } from '@/lib/followed-stop';
import { walkingMinutes } from '@/lib/nearby';
import { describePoint } from '@/lib/point-name';
import {
  PLANNER_WIDE_RADIUS_M,
  TRANSFER_RADIUS_M,
  oppositeOnlySentence,
  plannerPoolLabel,
  type PlannedTransfer,
  type PlannedTrip,
} from '@/lib/planner';
import { directionCode, routeLiveryName, routeMode } from '@/lib/route-labels';
import { formatDistanceMeters, formatDurationSeconds, type RoutingResult } from '@/lib/routing';
import { plannerNextLabel } from '@/lib/stop-service-labels';
import { nextPassOf } from '@/lib/stop-services';
import { cn } from '@/lib/utils';
import { liveStopCode, onlyUntrackedLines } from '@/realtime/live-arrivals';
import type { LatLng, PlannerPanelProps } from '@/types/ui-contracts';
import { Pictogram } from '@/components/brand/pictogram';
import { useSheet } from '@/components/sheet-context';
import { REDUCED_MOTION_QUERY, matchesMedia } from '@/lib/breakpoints';

const MAX_LISTED = 10;
/** Sin directo: cuántos de los que piden caminar más se muestran. */
const MAX_WIDER = 5;

export function PlannerPanel({
  a,
  b,
  pick,
  plan,
  searchAll,
  onSearchAllChange,
  linesOnMap,
  onPick,
  onUseMyLocation,
  onCancelPick,
  onClear,
  onSelectRoute,
  onSelectStop,
  openTrip,
  onOpenTripChange,
  midpoint,
  midpointLoading,
  midpointError,
  onComputeMidpoint,
  onClearMidpoint,
}: PlannerPanelProps) {
  const phase = busPaymentPhase(new Date());
  const { trips, oppositeOnly, wider = [], transfers = [] } = plan;
  const tripRow = (trip: PlannedTrip) => (
    <TripRow
      key={trip.route.id}
      trip={trip}
      phase={phase}
      open={openTrip === trip.route.id}
      onToggle={() => onOpenTripChange(openTrip === trip.route.id ? null : trip.route.id)}
      onSelectRoute={onSelectRoute}
      onSelectStop={onSelectStop}
    />
  );
  const resultsRef = useRevealResults(a && b ? `${a.lat},${a.lng}|${b.lat},${b.lng}` : null);
  return (
    <div className="min-w-0 space-y-3">
      <div className="space-y-1">
        <PointRow
          target="a"
          point={a}
          active={pick === 'a'}
          onPick={onPick}
          onUseMyLocation={onUseMyLocation}
          onCancel={onCancelPick}
        />
        <PointRow
          target="b"
          point={b}
          active={pick === 'b'}
          onPick={onPick}
          onUseMyLocation={onUseMyLocation}
          onCancel={onCancelPick}
        />
      </div>

      {(a || b) && (
        <Button type="button" size="sm" variant="ghost" className="px-2" onClick={onClear}>
          <X className="size-3.5" />
          Limpiar
        </Button>
      )}

      {!a || !b ? (
        <p className="text-detalle leading-snug text-muted-foreground">
          Elige el origen (A) y el destino (B) tocando el mapa: aquí aparecen los recorridos que
          van de A a B, en el sentido que sirve, subiendo y bajando a 400 m o menos.
        </p>
      ) : (
        <>
          <section ref={resultsRef} aria-label="Recorridos que sirven" className="scroll-mt-2">
            <TripsHeader
              count={trips.length}
              fallback={wider.length + transfers.length}
              searchAll={searchAll}
              linesOnMap={linesOnMap}
              onSearchAllChange={onSearchAllChange}
            />
            {trips.length > 0 && (
              <>
                <List lines className="-mt-1">
                  {trips.slice(0, MAX_LISTED).map(tripRow)}
                </List>
                {trips.length > MAX_LISTED && (
                  <p className="pt-1 text-center text-nota text-muted-foreground">+ {trips.length - MAX_LISTED} más</p>
                )}
              </>
            )}
            {wider.length > 0 && (
              <section aria-label="Caminando más" className="mt-2" data-planner-wider>
                <SectionLabel>Caminando hasta {PLANNER_WIDE_RADIUS_M} m</SectionLabel>
                <List lines className="-mt-1">
                  {wider.slice(0, MAX_WIDER).map(tripRow)}
                </List>
                {wider.length > MAX_WIDER && (
                  <p className="pt-1 text-center text-nota text-muted-foreground">+ {wider.length - MAX_WIDER} más</p>
                )}
              </section>
            )}
            {transfers.length > 0 && (
              <section aria-label="Con un cambio de micro" className="mt-2" data-planner-transfers>
                <SectionLabel>Con un cambio de micro</SectionLabel>
                <List className="-mt-1">
                  {transfers.map((transfer) => (
                    <TransferRow
                      key={transfer.key}
                      transfer={transfer}
                      phase={phase}
                      open={openTrip === transfer.key}
                      onToggle={() => onOpenTripChange(openTrip === transfer.key ? null : transfer.key)}
                      onSelectRoute={onSelectRoute}
                      onSelectStop={onSelectStop}
                    />
                  ))}
                </List>
              </section>
            )}
            {trips.length + wider.length + transfers.length > 0 && (
              <p className="mt-1.5 text-nota leading-snug text-muted-foreground">
                Pasaje adulto de una micro. En las urbanas, estudiante con TNE{' '}
                {formatClp(URBAN_FARES.student.amount)} y persona mayor con su tarjeta{' '}
                {formatClp(URBAN_FARES.senior.amount)}. Sin transbordo: si combinas, pagas cada una.
              </p>
            )}
            {/* Los que pasan en el otro sentido no sirven: van al final, después de los que sí. */}
            {oppositeOnly.length > 0 && (
              <p className="mt-1.5 text-nota leading-snug text-muted-foreground" data-planner-opposite>
                {oppositeOnlySentence(oppositeOnly.length)}.
              </p>
            )}
          </section>

          <MidpointSection
            midpoint={midpoint}
            loading={midpointLoading}
            error={midpointError}
            onCompute={onComputeMidpoint}
            onClear={onClearMidpoint}
          />
        </>
      )}
    </div>
  );
}

/**
 * En la hoja del teléfono, al quedar elegidos A y B los recorridos aparecían
 * bajo el borde de la media altura, después de las filas de A y B: la hoja
 * se desplaza hasta ellos, sin subirla entera, para que A y B sigan a la
 * vista en el mapa. Una vez por cada par de puntos.
 */
function useRevealResults(pairKey: string | null) {
  const { snap } = useSheet();
  const ref = useRef<HTMLElement>(null);
  const revealed = useRef<string | null>(null);
  useEffect(() => {
    if (!pairKey || revealed.current === pairKey) return;
    if (snap == null || snap === 'peek') return;
    const frame = requestAnimationFrame(() => {
      revealed.current = pairKey;
      const section = ref.current;
      const viewport = section?.closest('[data-radix-scroll-area-viewport]');
      if (!section || !viewport) return;
      const top = section.getBoundingClientRect().top - viewport.getBoundingClientRect().top;
      if (top < viewport.clientHeight * 0.5) return;
      viewport.scrollTo({
        top: viewport.scrollTop + top - 8,
        behavior: matchesMedia(REDUCED_MOTION_QUERY) ? 'auto' : 'smooth',
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [pairKey, snap]);
  return ref;
}

/** «sube a 40 m de A · baja a 0 m de B · 12 paradas». */
function tripSummary(trip: PlannedTrip): string {
  const stops = trip.stopsBetween === 1 ? '1 parada' : `${trip.stopsBetween} paradas`;
  return `sube a ${Math.round(trip.boardMeters)} m de A · baja a ${Math.round(trip.alightMeters)} m de B · ${stops}`;
}

/** Kilómetros con coma decimal: «4,3 km». */
function formatKm(km: number): string {
  return `${km.toLocaleString('es-CL', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km`;
}

function TripRow({
  trip,
  phase,
  open,
  onToggle,
  onSelectRoute,
  onSelectStop,
}: {
  trip: PlannedTrip;
  phase: BusPaymentPhase;
  open: boolean;
  onToggle: () => void;
  onSelectRoute: PlannerPanelProps['onSelectRoute'];
  onSelectStop: PlannerPanelProps['onSelectStop'];
}) {
  const passId = useId();
  const { route } = trip;
  const fare = routeFare(route, phase);
  // Biotrén: el pasaje del tramo (zona de subida y de bajada); si no se sabe, el rango de la red.
  const pair = route.type === 'biotren' ? biotrenFare(trip.board.id, trip.alight.id) : null;
  const value = pair ? formatClp(pair.adult) : fare.value;
  return (
    <li data-planner-match={route.id} data-planner-direction={trip.directionKey} className="col-span-full grid grid-cols-subgrid">
      {/* Toda la fila abre el pase; ir a la ficha del recorrido es una acción del pase. */}
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={open ? passId : undefined}
        className={cn(
          LINE_SUBGRID,
          '-mx-2 min-h-11 rounded-md px-2 py-2 text-left transition-colors duration-150 hover:bg-muted/60 focus-ring motion-reduce:transition-none md:min-h-0',
        )}
      >
        {/* La fila de línea; el resumen puede ir en dos líneas: las paradas no se cortan detrás de la tarifa. */}
        <LineRowContent
          code={directionCode(route, trip.directionId)}
          color={route.color}
          destination={trip.destination}
          livery={routeLiveryName(route)}
          detail={
            <span className="min-w-0">
              <Pictogram kind={routeMode(route)} className="mr-1 inline size-3 align-[-1px]" />
              {tripSummary(trip)}
            </span>
          }
          trailing={
            <>
              {/* Solo las tarifas con monto: "Tarifa propia" o "Sin tarifa única" se leen en la ficha. */}
              {value.startsWith('$') && (
                <span className="shrink-0 text-detalle font-medium tabular-nums" data-planner-fare>
                  {value}
                </span>
              )}
              <ChevronDown
                aria-hidden
                className={cn('size-3.5 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none', open && 'rotate-180')}
              />
            </>
          }
        />
      </button>
      {open && (
        <div className="col-span-full">
          <TripPass id={passId} trip={trip} fare={fare} pair={pair} onSelectRoute={onSelectRoute} onSelectStop={onSelectStop} />
        </div>
      )}
    </li>
  );
}

/**
 * Pase de un viaje: dónde subir y bajar, cuánto recorre, la próxima pasada
 * por la subida con su fuente y la tarifa. Sin minutos de viaje en micro (el
 * programa no los trae fiables) ni transbordos.
 */
function TripPass({
  id,
  trip,
  fare,
  pair,
  onSelectRoute,
  onSelectStop,
}: {
  id: string;
  trip: PlannedTrip;
  fare: Fare;
  pair: BiotrenFare | null;
  onSelectRoute: PlannerPanelProps['onSelectRoute'];
  onSelectStop: PlannerPanelProps['onSelectStop'];
}) {
  const { route, board, alight } = trip;
  const next = useNextPass(trip);
  const live = liveStopCode(board.id) != null && !onlyUntrackedLines([route]);
  const followed = useSyncExternalStore(subscribeFollowedStop, getFollowedStop, getFollowedStop);
  const following = followed?.stopId === board.id;
  const stops = trip.stopsBetween === 1 ? '1 parada' : `${trip.stopsBetween} paradas`;
  return (
    <div id={id} className="space-y-2 pb-3" data-planner-pass={route.id}>
      <dl className="divide-y text-cuerpo leading-5">
        <PassRow label="Sube en" icon={<Pictogram kind={route.type === 'biotren' ? 'biotren' : 'paradero'} />}>
          {board.name}
          <span className="block text-detalle text-muted-foreground">{walkingMinutes(trip.boardMeters)} min a pie desde A</span>
        </PassRow>
        <PassRow label="Baja en" icon={<Pictogram kind={route.type === 'biotren' ? 'biotren' : 'paradero'} />}>{alight.name}</PassRow>
        <PassRow label="Trayecto" icon={<Pictogram kind={routeMode(route)} />}>
          {stops} · {formatKm(trip.km)}
        </PassRow>
        <PassRow label="Próxima" icon={<Clock />}>
          <span data-planner-next>{next}</span>
        </PassRow>
        <PassRow label="Tarifa" icon={<Pictogram kind="tarjeta" />}>
          {pair ? (
            <>
              {formatClp(pair.adult)} <span className="text-muted-foreground">CLP adulto, este tramo</span>
              {reducedFares(pair) && <span className="block text-detalle text-muted-foreground">{reducedFares(pair)}</span>}
            </>
          ) : (
            <>
              {fare.value} <span className="text-muted-foreground">{fare.unit}</span>
            </>
          )}
        </PassRow>
      </dl>
      <div className="flex flex-wrap gap-2">
        {/* El nombre del paradero puede ser largo: el botón ocupa el ancho y lo corta. */}
        <Button type="button" size="sm" variant="outline" className="w-full min-w-0 justify-start" onClick={() => onSelectStop(board.id)}>
          {/* La ficha abre en la vista del modo del mapa (Horario o GPS en vivo): el botón no promete una. */}
          <Pictogram kind={route.type === 'biotren' ? 'biotren' : 'paradero'} className="size-3.5 shrink-0" />
          <span className="truncate">
            Ver {route.type === 'biotren' ? 'la estación' : 'el paradero'} {board.name}
          </span>
        </Button>
        {/* La isla sobre el mapa sigue las micros de la subida al cerrar el planificador. */}
        {live && (
          <Button
            type="button"
            size="sm"
            variant={following ? 'secondary' : 'outline'}
            aria-pressed={following}
            onClick={() => (following ? unfollowStop() : followStop(board.id))}
          >
            {following ? 'Siguiendo este paradero' : 'Seguir este paradero'}
          </Button>
        )}
        <Button type="button" size="sm" variant="ghost" className="px-2" onClick={() => onSelectRoute(route.id, trip.directionId ?? undefined)}>
          Ver el recorrido
        </Button>
      </div>
    </div>
  );
}

/** «Estudiante $180 · persona mayor $280», con lo que EFE publica para ese tramo. */
function reducedFares(pair: BiotrenFare): string | null {
  const parts = [
    pair.student != null ? `estudiante ${formatClp(pair.student)}` : null,
    pair.senior != null ? `persona mayor ${formatClp(pair.senior)}` : null,
  ].filter((part) => part != null);
  const text = parts.join(' · ');
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : null;
}

function PassRow({ label, icon, children }: { label: string; icon?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5">
      <dt className="flex shrink-0 items-center gap-1 self-start pt-px text-detalle text-muted-foreground [&_svg]:size-3 [&_svg]:shrink-0">
        {icon}
        {label}
      </dt>
      <dd className="min-w-0 text-right text-cuerpo tabular-nums">{children}</dd>
    </div>
  );
}

/** Reloj del pase: la próxima pasada sigue a la hora mientras está abierto. */
const PASS_CLOCK_MS = 30_000;

/** «cada ~6 min según el programa», «08:35 · lista del operador», …, con las fuentes de la ficha de paradero. */
function useNextPass(trip: PlannedTrip): string {
  const { route, board } = trip;
  // Las ventanas del programa solo existen para paraderos del GTFS con micros del GTFS.
  const windows = useStopServiceWindows(board.id.startsWith('gtfs-stop-') && route.id.startsWith('gtfs-route-') ? board.id : null);
  const now = useClock(PASS_CLOCK_MS);
  return useMemo(() => {
    if (windows.loading) return 'Cargando…';
    if (windows.error) return 'No se pudo cargar el horario';
    const direction = trip.directionId == null ? (trip.directionKey as 'forward' | 'reverse') : { directionId: trip.directionId };
    const service = nextPassOf({ stopId: board.id, routes: [route], windows: windows.windows, now: new Date(now) }, route, direction);
    return service ? plannerNextLabel(service, route.type) : 'Sin horario publicado para hoy ni mañana';
  }, [windows, trip.directionId, trip.directionKey, board.id, route, now]);
}

/** El aeropuerto, los centros de atracción y los terminales: nombran A o B cuando están más cerca que un paradero. */
const PLACES = [AIRPORT, ...POIS, ...TERMINALS];

function PointRow({
  target,
  point,
  active,
  onPick,
  onUseMyLocation,
  onCancel,
}: {
  target: 'a' | 'b';
  point: LatLng | null;
  active: boolean;
  onPick: (target: 'a' | 'b') => void;
  onUseMyLocation: (target: 'a' | 'b') => void;
  onCancel: () => void;
}) {
  const isOrigin = target === 'a';
  const noun = isOrigin ? 'origen' : 'destino';
  const described = useMemo(() => (point ? describePoint(point, GTFS_STOPS, PLACES) : null), [point]);
  return (
    <div
      className={cn(
        // Sin caja con borde: eligiendo en el mapa, la fila se marca con fondo y
        // una barra del color del pin (el fondo solo mide 1,1:1 sobre blanco).
        '-mx-2 flex min-w-0 items-center gap-2 rounded-md px-2 py-1.5 transition-colors duration-150 motion-reduce:transition-none',
        active && 'bg-muted',
        active && (isOrigin ? 'shadow-[inset_3px_0_0_hsl(var(--origin))]' : 'shadow-[inset_3px_0_0_hsl(var(--destination))]'),
      )}
      data-planner-point={target}
    >
      <span
        className={cn(
          // Redondo, como el pin A/B del mapa y de la leyenda.
          'inline-flex size-7 shrink-0 items-center justify-center rounded-full text-detalle font-semibold text-white',
          isOrigin ? 'bg-origin' : 'bg-destination',
        )}
        aria-hidden
      >
        {isOrigin ? 'A' : 'B'}
      </span>
      <div className="min-w-0 flex-1">
        <div className="text-nota leading-tight text-muted-foreground">{isOrigin ? 'Origen' : 'Destino'}</div>
        {active ? (
          <div className="flex items-center gap-1 text-cuerpo font-medium">
            <LocateFixed className="size-3.5 shrink-0" aria-hidden />
            Toca el mapa…
          </div>
        ) : described ? (
          <div
            // Las coordenadas quedan al pasar el puntero; sin paradero cerca son el título.
            className={cn('text-balance break-words text-cuerpo font-medium', !described.detail && 'tabular-nums')}
            title={described.detail ?? described.label}
          >
            {described.label}
          </div>
        ) : (
          <div className="text-cuerpo text-muted-foreground">Sin elegir</div>
        )}
      </div>
      {active ? (
        <Button type="button" size="sm" variant="outline" className="shrink-0" onClick={onCancel}>
          Cancelar
        </Button>
      ) : (
        <div className="flex shrink-0 items-center gap-1">
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="size-8 px-0 max-md:size-10"
            onClick={() => onUseMyLocation(target)}
            aria-label={`Usar mi ubicación como ${noun}`}
            title={`Usar mi ubicación como ${noun}`}
          >
            <Locate className="size-3.5" />
          </Button>
          {/* Elegido el punto, el botón queda solo con su ícono: el nombre del lugar necesita el ancho. */}
          <Button
            type="button"
            size="sm"
            variant={point ? 'ghost' : 'outline'}
            className={cn('shrink-0', point && 'size-8 px-0 max-md:size-10')}
            onClick={() => onPick(target)}
            aria-label={point ? `Elegir ${noun}` : undefined}
            title={point ? `Elegir otro ${noun}` : undefined}
          >
            <MapPin className="size-3.5" />
            {!point && <>Elegir {noun}</>}
          </Button>
        </div>
      )}
    </div>
  );
}

function TripsHeader({
  count,
  fallback,
  searchAll,
  linesOnMap,
  onSearchAllChange,
}: {
  count: number;
  /** Sin directo: cuántas opciones caminando más o con un cambio. */
  fallback: number;
  searchAll: boolean;
  linesOnMap: number;
  onSearchAllChange: (value: boolean) => void;
}) {
  const pool = searchAll ? 'todas las líneas' : plannerPoolLabel(linesOnMap);
  // Sin líneas en el mapa no hay a qué volver: «Solo las del mapa» no daría nada.
  const toggle = searchAll && linesOnMap === 0 ? null : (
    <button
      type="button"
      onClick={() => onSearchAllChange(!searchAll)}
      className="inline-flex min-h-10 shrink-0 items-center rounded-sm font-medium text-foreground underline underline-offset-2 hover:opacity-80 focus-ring md:min-h-0"
    >
      {searchAll ? 'Solo las del mapa' : 'Buscar en todas'}
    </button>
  );
  if (count === 0) {
    // Sin directo, se dice y se ofrece lo que hay: caminar más o combinar dos micros.
    const what = searchAll
      ? 'Ninguna micro va directo de A a B subiendo y bajando a 400 m o menos'
      : linesOnMap === 0
        ? 'No tienes líneas en el mapa'
        : `Ninguna va directo de A a B en ${pool}`;
    const then =
      fallback > 0
        ? ': estas sirven caminando más o con un cambio.'
        : `. Tampoco caminando hasta ${PLANNER_WIDE_RADIUS_M} m ni con un cambio de micro a ${TRANSFER_RADIUS_M} m a pie.`;
    return (
      <Notice className="mb-2">
        <span>
          {what}
          {linesOnMap === 0 && !searchAll ? '.' : then}
        </span>{' '}
        {!searchAll && <>· {toggle}</>}
      </Notice>
    );
  }
  return (
    <div className="mb-1.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-nota text-muted-foreground">
      <span>
        {count} {count === 1 ? 'recorrido va' : 'recorridos van'} de A a B · en {pool}
      </span>
      {toggle}
    </div>
  );
}

/** «cambia en Carrera - Serrano, 143 m a pie · sube a 269 m de A · baja a 34 m de B». */
function transferSummary({ first, second, transferMeters }: PlannedTransfer): string {
  const change = transferMeters < 15 ? `cambia en ${first.alight.name}` : `cambia en ${first.alight.name}, ${Math.round(transferMeters)} m a pie`;
  return `${change} · sube a ${Math.round(first.boardMeters)} m de A · baja a ${Math.round(second.alightMeters)} m de B`;
}

function TransferRow({
  transfer,
  phase,
  open,
  onToggle,
  onSelectRoute,
  onSelectStop,
}: {
  transfer: PlannedTransfer;
  phase: BusPaymentPhase;
  open: boolean;
  onToggle: () => void;
  onSelectRoute: PlannerPanelProps['onSelectRoute'];
  onSelectStop: PlannerPanelProps['onSelectStop'];
}) {
  const passId = useId();
  const { first, second } = transfer;
  return (
    <li data-planner-transfer={transfer.key}>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={open ? passId : undefined}
        className="-mx-2 flex w-[calc(100%+1rem)] min-h-11 flex-col gap-1 rounded-md px-2 py-2 text-left transition-colors duration-150 hover:bg-muted/60 focus-ring motion-reduce:transition-none"
      >
        <span className="flex w-full min-w-0 items-center gap-1.5">
          <RouteBadge code={directionCode(first.route, first.directionId)} color={first.route.color} livery={routeLiveryName(first.route)} />
          <ArrowRight aria-label="y luego" className="size-3.5 shrink-0 text-muted-foreground" />
          <RouteBadge code={directionCode(second.route, second.directionId)} color={second.route.color} livery={routeLiveryName(second.route)} />
          <ChevronDown
            aria-hidden
            className={cn('ml-auto size-3.5 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none', open && 'rotate-180')}
          />
        </span>
        <span className="text-detalle leading-snug text-muted-foreground">{transferSummary(transfer)}</span>
      </button>
      {open && (
        <TransferPass id={passId} transfer={transfer} phase={phase} onSelectRoute={onSelectRoute} onSelectStop={onSelectStop} />
      )}
    </li>
  );
}

/** «o 304», «o 30M, 42U y 7 más». */
function alsoLabel(routes: readonly PlannedTrip['route'][]): string | null {
  if (routes.length === 0) return null;
  const codes = routes.map((route) => route.code);
  const shown = codes.slice(0, 3).join(', ');
  return codes.length > 3 ? `o ${shown} y ${codes.length - 3} más` : `o ${shown}`;
}

// El pasaje de un tramo: «$580 en la 41C»; sin monto, «según el tramo en la 302»
// o «tarifa propia en la 2101» (la ficha de la línea dice por qué).
function legFare(fare: Fare, code: string, first: boolean): string {
  const text = fare.value.startsWith('$')
    ? `${fare.value} en la ${code}`
    : fare.value === 'Sin tarifa única'
      ? `según el tramo en la ${code}`
      : `tarifa propia en la ${code}`;
  return first ? text.charAt(0).toUpperCase() + text.slice(1) : text;
}

/**
 * Pase de una combinación: dónde subir, dónde cambiar y dónde bajar, con la
 * próxima pasada de la primera, los dos pasajes y las otras líneas que hacen
 * lo mismo. Sin esperas ni tiempos de viaje: el visor no los inventa.
 */
function TransferPass({
  id,
  transfer,
  phase,
  onSelectRoute,
  onSelectStop,
}: {
  id: string;
  transfer: PlannedTransfer;
  phase: BusPaymentPhase;
  onSelectRoute: PlannerPanelProps['onSelectRoute'];
  onSelectStop: PlannerPanelProps['onSelectStop'];
}) {
  const { first, second, transferMeters } = transfer;
  const next = useNextPass(first);
  const fares = [routeFare(first.route, phase), routeFare(second.route, phase)];
  const stopKind = (trip: PlannedTrip) => (trip.route.type === 'biotren' ? 'biotren' : 'paradero');
  const leg = (trip: PlannedTrip, also: string | null) => (
    <>
      {directionCode(trip.route, trip.directionId)} a {trip.destination}
      <span className="block text-detalle text-muted-foreground">
        {trip.stopsBetween === 1 ? '1 parada' : `${trip.stopsBetween} paradas`} · {formatKm(trip.km)}
        {also && <> · {also}</>}
      </span>
    </>
  );
  return (
    <div id={id} className="space-y-2 pb-3" data-planner-pass={transfer.key}>
      <dl className="divide-y text-cuerpo leading-5">
        <PassRow label="Sube en" icon={<Pictogram kind={stopKind(first)} />}>
          {first.board.name}
          <span className="block text-detalle text-muted-foreground">{walkingMinutes(first.boardMeters)} min a pie desde A</span>
        </PassRow>
        <PassRow label="Primera" icon={<Pictogram kind={routeMode(first.route)} />}>
          {leg(first, alsoLabel(transfer.alsoFirst))}
        </PassRow>
        <PassRow label="Próxima" icon={<Clock />}>
          <span data-planner-next>{next}</span>
        </PassRow>
        <PassRow label="Cambia en" icon={<Pictogram kind="peaton" />}>
          {first.alight.name}
          <span className="block text-detalle text-muted-foreground">
            {transferMeters < 15 ? 'y sube ahí mismo' : `${Math.round(transferMeters)} m a pie hasta ${second.board.name}`}
          </span>
        </PassRow>
        <PassRow label="Luego" icon={<Pictogram kind={routeMode(second.route)} />}>
          {leg(second, alsoLabel(transfer.alsoSecond))}
        </PassRow>
        <PassRow label="Baja en" icon={<Pictogram kind={stopKind(second)} />}>
          {second.alight.name}
          <span className="block text-detalle text-muted-foreground">{walkingMinutes(second.alightMeters)} min a pie hasta B</span>
        </PassRow>
        <PassRow label="Tarifa" icon={<Pictogram kind="tarjeta" />}>
          {/* Dos pasajes: con el código de cada uno, porque una puede no tener monto («Sin tarifa única»). */}
          {legFare(fares[0], directionCode(first.route, first.directionId), true)} +{' '}
          {legFare(fares[1], directionCode(second.route, second.directionId), false)}
          <span className="block text-detalle text-muted-foreground">dos pasajes, sin transbordo</span>
        </PassRow>
      </dl>
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" variant="outline" className="w-full min-w-0 justify-start" onClick={() => onSelectStop(first.board.id)}>
          <Pictogram kind={stopKind(first)} className="size-3.5 shrink-0" />
          <span className="truncate">
            Ver {first.route.type === 'biotren' ? 'la estación' : 'el paradero'} {first.board.name}
          </span>
        </Button>
        {[first, second].map((trip) => (
          <Button
            key={trip.route.id}
            type="button"
            size="sm"
            variant="ghost"
            className="px-2"
            onClick={() => onSelectRoute(trip.route.id, trip.directionId ?? undefined)}
          >
            Ver la {directionCode(trip.route, trip.directionId)}
          </Button>
        ))}
      </div>
    </div>
  );
}

function MidpointSection({
  midpoint,
  loading,
  error,
  onCompute,
  onClear,
}: {
  midpoint: RoutingResult | null;
  loading: boolean;
  error: string | null;
  onCompute: () => void;
  onClear: () => void;
}) {
  return (
    <section aria-label="Punto medio caminando" className="space-y-2 border-t pt-3">
      <SectionLabel
        className="mb-0"
        aside={
          midpoint && (
            <button
              type="button"
              onClick={onClear}
              className="inline-flex min-h-10 items-center rounded-sm px-1 text-nota text-muted-foreground hover:text-foreground focus-ring md:min-h-0"
            >
              Quitar
            </button>
          )
        }
      >
        Punto medio caminando
      </SectionLabel>

      {!midpoint && !loading && (
        <Button type="button" size="sm" variant="outline" className="w-full justify-center" onClick={onCompute}>
          <Pictogram kind="peaton" className="size-3.5" />
          Calcular trazado por calles
        </Button>
      )}

      {loading && (
        <div role="status">
          <Notice>Consultando OSRM (ruteo peatonal)…</Notice>
        </div>
      )}

      {error && !loading && <Notice tone="danger">{error}</Notice>}

      {midpoint && !loading && (
        <>
          <div className="grid grid-cols-2 gap-2">
            <StatTile compact label="Distancia" value={formatDistanceMeters(midpoint.distanceMeters)} />
            <StatTile compact label="Tiempo a pie" value={formatDurationSeconds(midpoint.durationSeconds)} />
            <StatTile compact label="A → M" value={formatDistanceMeters(midpoint.distanceFromAMeters)} />
            <StatTile compact label="M → B" value={formatDistanceMeters(midpoint.distanceToBMeters)} />
          </div>
          <div className="text-nota text-muted-foreground">
            Punto medio:{' '}
            <span className="font-mono tabular-nums">
              {midpoint.midpoint[0].toFixed(5)}, {midpoint.midpoint[1].toFixed(5)}
            </span>
          </div>
          <div className="text-nota leading-snug text-muted-foreground">
            El punto medio es exacto sobre la mitad del recorrido a pie, no la línea recta entre A y B.
          </div>
        </>
      )}
    </section>
  );
}
