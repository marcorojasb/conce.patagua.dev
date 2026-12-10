import { Fragment, lazy, Suspense, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react';
import { ArrowRight, ArrowUpDown, ChevronDown, Locate, LocateFixed, MapPin, Search, Timer, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { LINE_SUBGRID, List } from '@/components/ui/list';
import { Notice } from '@/components/ui/notice';
import { SectionLabel } from '@/components/ui/section-label';
import { SegmentedControl, type SegmentedOption } from '@/components/ui/segmented-control';
import { StatusChip } from '@/components/ui/status-chip';
import { JourneyBar } from '@/components/journey-bar';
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
import { formatClp, routeFare, type FareKind } from '@/lib/fares';
import { followStop, getFollowedStop, subscribeFollowedStop, unfollowStop } from '@/lib/followed-stop';
import { barScale, journeyBar, type JourneyBar as Bar } from '@/lib/journey-bar';
import {
  JOURNEY_LABEL_TEXT,
  JOURNEY_ORDER_TEXT,
  formatKm,
  formatWalkMeters as walkMeters,
  journeyLabels,
  recommendationReason,
  sortJourneys,
  type JourneyLabel,
  type JourneyOrder,
} from '@/lib/journey-order';
import { ACCESS_MAX_M, MAX_RIDES, TRANSFER_MAX_M, type Journey, type JourneyLeg } from '@/lib/journeys';
import { walkingMinutes } from '@/lib/nearby';
import { describePoint } from '@/lib/point-name';
import { oppositeOnlySentence, plannerPoolLabel, walkLimitLabel, type PlannedTrip } from '@/lib/planner';
import { routeColorVars } from '@/lib/route-colors';
import { directionCode, routeLiveryName } from '@/lib/route-labels';
import { formatDistanceMeters, formatDurationSeconds, type RoutingResult } from '@/lib/routing';
import { plannerNextLabel } from '@/lib/stop-service-labels';
import { nextPassOf } from '@/lib/stop-services';
import { PlannerAboutData } from '@/components/planner-about';
import type { LegTime, LiveWait, TripTime } from '@/lib/trip-times';
import type { FareAmounts, TripFarePart } from '@/lib/trip-fares';
import { cn } from '@/lib/utils';
import { liveStopCode, onlyUntrackedLines } from '@/realtime/live-arrivals';
import type { Route } from '@/types/transport';
import type { LatLng, PlannerPanelProps, PlannerWalkTrace } from '@/types/ui-contracts';
import { Pictogram } from '@/components/brand/pictogram';
import { useSheet } from '@/components/sheet-context';
import { REDUCED_MOTION_QUERY, matchesMedia } from '@/lib/breakpoints';

import { PlannerWhenControls } from '@/components/planner-when';
import { ceilMinute, floorMinute, instantText, whenInstant, type JourneyClock, type WhenMode } from '@/lib/journey-when';

// cmdk, el diálogo y el índice de esquinas bajan recién al tocar A o B para escribir.
const PointSearchDialog = lazy(() => import('@/components/point-search-dialog'));

export function PlannerPanel({
  a,
  b,
  pick,
  plan,
  measurement,
  searchAll,
  onSearchAllChange,
  order,
  onOrderChange,
  fareKind,
  onFareKindChange,
  linesOnMap,
  onPick,
  onUseMyLocation,
  onCancelPick,
  onClear,
  onChoosePoint,
  pointLabels,
  onSwap,
  when,
  onWhenChange,
  clocks,
  onSelectRoute,
  onSelectStop,
  openTrip,
  onOpenTripChange,
  walkTrace,
  onWalkTraceToggle,
  onShowWalk,
  midpoint,
  midpointLoading,
  midpointError,
  onComputeMidpoint,
  onClearMidpoint,
}: PlannerPanelProps) {
  // Qué punto se está escribiendo; el diálogo queda montado después de la primera vez.
  const [searching, setSearching] = useState<'a' | 'b' | null>(null);
  const [searchTarget, setSearchTarget] = useState<'a' | 'b'>('a');
  const [searchedOnce, setSearchedOnce] = useState(false);
  const openSearch = (target: 'a' | 'b') => {
    setSearchTarget(target);
    setSearching(target);
    setSearchedOnce(true);
  };
  const phase = busPaymentPhase(new Date());
  const { journeys, oppositeOnly, notRunning, skipping, bypassing, streets, timed } = plan;
  const unmeasured = journeys.some((journey) => journey.time == null);
  const rows = useMemo(() => {
    const sorted = sortJourneys(journeys, order, fareKind);
    const bars = new Map(sorted.map((journey) => [journey.key, journeyBar(journey)]));
    return {
      sorted,
      bars,
      scale: barScale([...bars.values()]),
      labels: journeyLabels(journeys, fareKind),
      reason: recommendationReason(journeys, fareKind),
    };
  }, [journeys, order, fareKind]);
  const resultsRef = useRevealResults(a && b ? `${a.lat},${a.lng}|${b.lat},${b.lng}` : null);
  return (
    <div className="min-w-0 space-y-3">
      <div className="space-y-1">
        <PointRow
          target="a"
          point={a}
          label={pointLabels.a}
          active={pick === 'a'}
          onSearch={openSearch}
          onPick={onPick}
          onUseMyLocation={onUseMyLocation}
          onCancel={onCancelPick}
        />
        <PointRow
          target="b"
          point={b}
          label={pointLabels.b}
          active={pick === 'b'}
          onSearch={openSearch}
          onPick={onPick}
          onUseMyLocation={onUseMyLocation}
          onCancel={onCancelPick}
        />
      </div>

      {(a || b) && (
        <div className="flex flex-wrap items-center gap-1">
          <Button type="button" size="sm" variant="ghost" className="px-2" onClick={onSwap} aria-label="Invertir origen y destino">
            <ArrowUpDown className="size-3.5" />
            Invertir
          </Button>
          <Button type="button" size="sm" variant="ghost" className="px-2" onClick={onClear}>
            <X className="size-3.5" />
            Limpiar
          </Button>
        </div>
      )}

      <Suspense fallback={null}>
        {searchedOnce && (
          <PointSearchDialog
            open={searching !== null}
            target={searchTarget}
            onOpenChange={(open) => {
              if (!open) setSearching(null);
            }}
            onChoose={(target, point, label) => {
              onChoosePoint(target, point, label);
              // Elegido uno sin el otro: sigue con el otro, como en una app de viajes.
              const other = target === 'a' ? 'b' : 'a';
              if (!(other === 'a' ? a : b)) window.setTimeout(() => openSearch(other), 0);
            }}
            onUseMyLocation={onUseMyLocation}
            onPickOnMap={onPick}
          />
        )}
      </Suspense>

      {!a || !b ? (
        <p className="text-detalle leading-snug text-muted-foreground">
          Escribe el origen (A) y el destino (B), o elígelos en el mapa: aquí aparecen las formas de ir de A a B, con hasta{' '}
          {ridesWord(MAX_RIDES)} micros o trenes, caminando hasta {walkLimitLabel(ACCESS_MAX_M)} a los paraderos, ordenadas
          por lo que demoran.
        </p>
      ) : (
        <>
          <section ref={resultsRef} aria-label="Recorridos que sirven" className="scroll-mt-2">
            <PlannerWhenControls when={when} onWhenChange={onWhenChange} />
            <JourneysHeader
              journeys={journeys}
              notRunning={notRunning}
              skipping={skipping}
              bypassing={bypassing}
              live={when.mode === 'now'}
              searchAll={searchAll}
              linesOnMap={linesOnMap}
              onSearchAllChange={onSearchAllChange}
            />
            {journeys.length > 0 && (
              <JourneyControls
                sortable={journeys.length > 1}
                order={order}
                onOrderChange={onOrderChange}
                fareKind={fareKind}
                onFareKindChange={onFareKindChange}
              />
            )}
            {journeys.length > 0 && (
              <List lines>
                {rows.sorted.map((journey) => (
                  <JourneyRow
                    key={journey.key}
                    journey={journey}
                    bar={rows.bars.get(journey.key) ?? null}
                    scale={rows.scale}
                    labels={rows.labels.get(journey.key) ?? []}
                    reason={rows.labels.get(journey.key)?.includes('recomendada') ? rows.reason : null}
                    clock={clocks.get(journey.key) ?? null}
                    mode={when.mode}
                    departAt={when.mode === 'depart' ? whenInstant(when).getTime() : null}
                    fareKind={fareKind}
                    phase={phase}
                    streets={streets}
                    open={openTrip === journey.key}
                    onToggle={() => onOpenTripChange(openTrip === journey.key ? null : journey.key)}
                    walkTrace={walkTrace}
                    onWalkTraceToggle={onWalkTraceToggle}
                    onShowWalk={onShowWalk}
                    onSelectRoute={onSelectRoute}
                    onSelectStop={onSelectStop}
                  />
                ))}
              </List>
            )}
            {unmeasured && (
              <p className="mt-1.5 text-nota leading-snug text-muted-foreground" data-planner-unmeasured-note>
                «Sin medición»: van en micros que el GPS no sigue (la 302 y la 304) o que casi no midió a {when.mode === 'now' ? 'esta' : 'esa'} hora. No tienen minutos
                {when.mode === 'arrive' ? ' ni hora de salida' : ''} y, por tiempo, van al final.
              </p>
            )}
            {journeys.some((journey) => journey.legs.length > 1) && (
              <p className="mt-1.5 text-nota leading-snug text-muted-foreground" data-planner-fare-note>
                Sin transbordo entre micros: si combinas, pagas cada una. L2 con L1 del Biotrén es un solo pasaje.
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

          <PlannerAboutData measurement={measurement} streets={streets} timed={timed} mode={when.mode} />
        </>
      )}
    </div>
  );
}

const NUMBER_WORDS = ['cero', 'una', 'dos', 'tres', 'cuatro'];

/** «tres»: los números chicos de los textos, con letras. */
function ridesWord(count: number): string {
  return NUMBER_WORDS[count] ?? String(count);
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

/** Un rango solo si se separa: «48–58 min», «48 min». */
function minutesRange(low: number, high: number): string {
  return high - low >= 2 ? `${low}–${high} min` : `${low} min`;
}

/** El total de la fila: «48–58 min» (normal a lento); con una espera sin medir, «48+ min». */
function totalLabel(time: TripTime): string {
  return time.waitMin == null ? `${time.totalMin}+ min` : minutesRange(time.totalMin, time.slowTotalMin);
}


/** En qué se va: «micro», «tren» o «tren y micro», en el orden del viaje. */
function rideNoun(time: TripTime): string {
  const nouns = [...new Set(time.legs.map((leg) => (leg.source === 'horario' && leg.schedule === 'efe' ? 'tren' : 'micro')))];
  return nouns.join(' y ');
}

/**
 * Lo de debajo de la barra, en su mismo orden: «620 m a pie · espera ~4 ·
 * micro 34» (el total con «min» va arriba a la derecha). Sin medición, los
 * metros y las paradas. Cada parte no se corta: la fila parte entre partes.
 */
function factParts(journey: Journey, clock: string | null): string[] {
  const parts = factPartsOf(journey);
  return clock ? [clock, ...parts] : parts;
}

function factPartsOf(journey: Journey): string[] {
  const walk = journey.walkMeters < 15 ? 'sin caminar' : `${walkMeters(journey.walkMeters)} a pie`;
  const { time } = journey;
  if (!time) {
    const stops = journey.legs.reduce((sum, leg) => sum + leg.trip.stopsBetween, 0);
    return [walk, stops === 1 ? '1 parada' : `${stops} paradas`];
  }
  const waits = time.legs.length > 1 ? 'esperas' : 'espera';
  return [walk, time.waitMin == null ? `${waits} sin medir` : `${waits} ~${time.waitMin}`, `${rideNoun(time)} ${time.rideMin}`];
}

/** Partes separadas por «·» que no se cortan por dentro: la fila parte después del «·». */
function Parts({ parts }: { parts: readonly string[] }) {
  return (
    <>
      {parts.map((part, i) => (
        <span key={part}>
          <span className="whitespace-nowrap">
            {part}
            {i < parts.length - 1 && ' ·'}
          </span>
          {i < parts.length - 1 && ' '}
        </span>
      ))}
    </>
  );
}

/** La espera de un tramo: «~4 min · pasa cada ~8 min a esta hora», «9 min hasta el próximo tren». */
function waitText(leg: JourneyLeg, live: boolean): { main: string; note: string | null; live?: string } {
  const { time } = leg;
  const hour = live ? 'esta hora' : 'esa hora';
  if (time.waitS == null) return { main: 'Sin medir', note: `el GPS casi no la ve pasar a ${hour}` };
  const minutes = Math.max(1, Math.round(time.waitS / 60));
  if (time.live) {
    const error = Math.max(1, Math.round(time.live.typicalErrorMin));
    return {
      main: `${minutes} min`,
      note: `a ese plazo la app suele errar ±${error} min; un día lento cuenta que llegue más tarde`,
      live: `La ${time.live.code} ${passIn(time.live)}, en vivo según la app`,
    };
  }
  if (time.source === 'horario') {
    const at = time.departure != null ? clockLabel(time.departure) : null;
    if (time.schedule === 'operador') {
      return { main: `${minutes} min`, note: at ? `la salida de las ${at}, según la lista del operador` : 'hasta la próxima salida, según la lista del operador' };
    }
    return { main: `${minutes} min`, note: at ? `el tren de las ${at}, según el itinerario` : 'hasta el próximo tren, según el itinerario' };
  }
  const together = leg.also.length > 0;
  const every =
    time.headwayS != null ? `${together ? 'entre todas pasan' : 'pasa'} cada ~${Math.max(1, Math.round(time.headwayS / 60))} min` : null;
  const when = time.waitOtherBand ? 'medida en otra hora del día' : `en promedio a ${hour}`;
  return { main: `~${minutes} min`, note: every ? `${every}, ${when}` : when };
}

/** «08:05»: un minuto del día de Chile (pasada la medianoche vuelve a 00:00). */
function clockLabel(minuteOfDay: number): string {
  const minutes = Math.round(minuteOfDay) % 1440;
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

/** «08:52–09:01» de un día normal a uno lento (una sola hora si casi no cambia). */
function clockRange(from: number, to: number): string {
  const first = instantText(ceilMinute(from));
  const last = instantText(ceilMinute(to));
  return first === last ? first : `${first}–${last}`;
}

/** El reloj en la fila: a qué hora salir con «Llegar a las»; a qué hora se llega con «Salir a las». */
function clockPart(clock: JourneyClock | null, mode: WhenMode, departAt: number | null): string | null {
  if (!clock || mode === 'now') return null;
  const leave = `sal a las ${instantText(floorMinute(clock.leave))}`;
  if (mode === 'arrive') return leave;
  const arrive = `llegas ${clockRange(clock.arrive, clock.arriveSlow)}`;
  // Con un tren o la 201 primero, se sale de casa más tarde que la hora elegida: se dice cuándo.
  return departAt != null && floorMinute(clock.leave) - departAt >= 2 * 60_000 ? `${leave} · ${arrive}` : arrive;
}

/** De dónde salen los minutos arriba de la micro. */
function rideSource(leg: LegTime, live: boolean): string {
  if (leg.source === 'horario') return leg.schedule === 'operador' ? 'según la lista de salidas del operador' : 'según el itinerario de EFE';
  if (leg.quality === 'linea') return `según el GPS de esta línea a ${live ? 'esta' : 'esa'} hora`;
  if (leg.quality === 'par') return 'según el GPS de las líneas que van por los mismos paraderos';
  return 'según el GPS de esta línea en otras horas o días';
}

/** Lo que cambia el taco de hoy, si es de 2 min o más: «hoy ~4 min más por el taco, según la velocidad de la última hora». */
function todayText(leg: LegTime): string | null {
  const delta = leg.todayDeltaS;
  if (delta == null || Math.abs(delta) < 120) return null;
  const minutes = Math.round(Math.abs(delta) / 60);
  return delta > 0
    ? `hoy ~${minutes} min más por el taco, según la velocidad de la última hora`
    : `hoy ~${minutes} min menos que lo usual, según la velocidad de la última hora`;
}

/** «34–45 min · 49 paradas · 14,2 km»; sin minutos, solo paradas y kilómetros. */
function rideText(trip: PlannedTrip, leg: LegTime | null): string {
  const stops = trip.stopsBetween === 1 ? '1 parada' : `${trip.stopsBetween} paradas`;
  const minutes = leg ? `${minutesRange(Math.max(1, Math.round(leg.rideS / 60)), Math.max(1, Math.round(leg.slowS / 60)))} · ` : '';
  return `${minutes}${stops} · ${formatKm(trip.km)}`;
}

/** «o 304», «o 30M, 42U y 7 más». */
function alsoLabel(routes: readonly Route[]): string | null {
  if (routes.length === 0) return null;
  const codes = routes.map((route) => route.code);
  const shown = codes.slice(0, 3).join(', ');
  return codes.length > 3 ? `o ${shown} y ${codes.length - 3} más` : `o ${shown}`;
}

/** «la 11E tarda ~8 min más», «la 11E y la 16H tardan unos 8 min más». */
function slowerLabel(slower: JourneyLeg['slower']): string | null {
  if (slower.length === 0) return null;
  const extra = Math.max(...slower.map((s) => s.extraMin));
  if (slower.length === 1) return `la ${slower[0].route.code} tarda ~${extra} min más`;
  const codes = slower.slice(0, 3).map((s) => s.route.code);
  const named = slower.length > 3 ? `${codes.join(', ')} y ${slower.length - 3} más` : `${codes.slice(0, -1).join(', ')} y ${codes.at(-1)}`;
  return `${named} tardan hasta ~${extra} min más`;
}

/** «cambia en Carrera - Serrano» o, con dos cambios, «cambia en Carrera - Serrano y en Estación Concepción». */
function changesText(journey: Journey): string {
  const places = journey.legs.slice(0, -1).map((leg) => leg.trip.alight.name);
  return `cambia en ${places.join(' y en ')}`;
}

/** Lo de la derecha de la fila: el total arriba y el pasaje debajo, se comparan los dos de una mirada. */
function RowTotals({ journey, fareKind }: { journey: Journey; fareKind: FareKind }) {
  const { time } = journey;
  const fare = journey.fare.total[fareKind];
  return (
    <span className="flex shrink-0 flex-col items-end">
      {time ? (
        <span className="whitespace-nowrap text-cuerpo font-semibold tabular-nums" data-planner-total>
          {totalLabel(time)}
        </span>
      ) : (
        <span className="whitespace-nowrap text-detalle text-muted-foreground" data-planner-unmeasured>
          sin medición
        </span>
      )}
      {fare != null && (
        <span className={cn('shrink-0 text-detalle tabular-nums', time ? 'text-muted-foreground' : 'font-medium')} data-planner-fare>
          {formatClp(fare)}
        </span>
      )}
    </span>
  );
}

/**
 * El piso de abajo de una opción, a todo el ancho: la barra de tiempo (en la
 * escala de la lista) y, debajo, las etiquetas y lo que suma el total.
 */
function JourneyFacts({
  journey,
  bar,
  scale,
  labels,
  reason,
  clock,
}: {
  journey: Journey;
  bar: Bar | null;
  scale: number;
  labels: readonly JourneyLabel[];
  /** En la recomendada, qué gana contra la más rápida. */
  reason: string | null;
  /** «sal a las 07:12» o «llegas 08:52–09:01», al comienzo. */
  clock: string | null;
}) {
  const liveWait = journey.time?.legs[0].live;
  return (
    <span className="col-span-full mt-1.5 flex min-w-0 flex-col gap-1.5">
      {bar && <JourneyBar bar={bar} scale={scale} />}
      <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1 text-detalle leading-snug text-muted-foreground">
        {labels.map((label) => (
          <span key={label} className="inline-flex" data-planner-label={label}>
            <StatusChip tone="muted">{JOURNEY_LABEL_TEXT[label]}</StatusChip>
          </span>
        ))}
        {reason && (
          <span className="min-w-0 font-medium text-foreground" data-planner-why>
            {reason}
          </span>
        )}
        {liveWait && <LiveFact live={liveWait} />}
        <span className="min-w-0">
          <Parts parts={factParts(journey, clock)} />
        </span>
      </span>
    </span>
  );
}

/** «la 80Z pasa en 9 min», en verde y con el símbolo de en vivo: la micro anunciada que se alcanza. */
function LiveFact({ live }: { live: LiveWait }) {
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap font-medium text-live" data-planner-live={live.code}>
      <Pictogram kind="en-vivo" className="size-3.5 shrink-0" />
      la {live.code} {passIn(live)}
      <span className="sr-only">, en vivo</span>
    </span>
  );
}

/** «pasa en 9 min», «está pasando». */
function passIn(live: LiveWait): string {
  return live.passInMin <= 0 ? 'está llegando' : `pasa en ${live.passInMin} min`;
}

function Chevron({ open, className }: { open: boolean; className?: string }) {
  return (
    <ChevronDown
      aria-hidden
      className={cn('size-3.5 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none', open && 'rotate-180', className)}
    />
  );
}

const ROW_BUTTON =
  '-mx-2 min-h-11 rounded-md px-2 py-2.5 text-left transition-colors duration-150 hover:bg-muted/60 focus-ring motion-reduce:transition-none';

/**
 * Una forma de ir, en dos pisos. Arriba, con una sola micro, la fila de línea
 * de siempre (insignia, «a destino» y las que hacen lo mismo); con cambios,
 * las insignias en orden y dónde se cambia; a la derecha, el total y el
 * pasaje. Abajo, a todo el ancho, la barra de tiempo, las etiquetas («Llega
 * antes»…) y lo que suma el total. Toda la fila abre el pase.
 */
function JourneyRow({
  journey,
  bar,
  scale,
  labels,
  reason,
  clock,
  mode,
  departAt,
  fareKind,
  phase,
  streets,
  open,
  onToggle,
  walkTrace,
  onWalkTraceToggle,
  onShowWalk,
  onSelectRoute,
  onSelectStop,
}: {
  journey: Journey;
  bar: Bar | null;
  /** Minutos que ocupan todo el ancho de la barra: los de la opción más larga. */
  scale: number;
  labels: readonly JourneyLabel[];
  /** En la recomendada, qué gana contra la más rápida. */
  reason: string | null;
  /** A qué hora salir y llegar (sin minutos, null). */
  clock: JourneyClock | null;
  mode: WhenMode;
  /** Con «Salir a las», ese instante (ms). */
  departAt: number | null;
  fareKind: FareKind;
  phase: BusPaymentPhase;
  /** Metros a pie por calles (o estimados en línea recta). */
  streets: boolean;
  open: boolean;
  onToggle: () => void;
  /** La caminata de la opción abierta en el mapa (solo cuenta en la abierta). */
  walkTrace: PlannerWalkTrace;
  onWalkTraceToggle: () => void;
  onShowWalk: (index: number) => void;
  onSelectRoute: PlannerPanelProps['onSelectRoute'];
  onSelectStop: PlannerPanelProps['onSelectStop'];
}) {
  const passId = useId();
  const { legs } = journey;
  const pass = open && (
    <JourneyPass
      id={passId}
      journey={journey}
      clock={clock}
      mode={mode}
      fareKind={fareKind}
      phase={phase}
      streets={streets}
      walkTrace={walkTrace}
      onWalkTraceToggle={onWalkTraceToggle}
      onShowWalk={onShowWalk}
      onSelectRoute={onSelectRoute}
      onSelectStop={onSelectStop}
    />
  );
  const facts = (
    <JourneyFacts journey={journey} bar={bar} scale={scale} labels={labels} reason={reason} clock={clockPart(clock, mode, departAt)} />
  );
  if (legs.length === 1) {
    const [{ trip, also }] = legs;
    const { route } = trip;
    const others = alsoLabel(also);
    return (
      <li
        data-planner-match={route.id}
        data-planner-direction={trip.directionKey}
        data-planner-journey={journey.key}
        className="col-span-full grid grid-cols-subgrid"
      >
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          aria-controls={open ? passId : undefined}
          className={cn(LINE_SUBGRID, ROW_BUTTON, 'md:min-h-0')}
        >
          <LineRowContent
            code={directionCode(route, trip.directionId)}
            color={route.color}
            destination={trip.destination}
            livery={routeLiveryName(route)}
            detail={others}
            trailing={
              <>
                <RowTotals journey={journey} fareKind={fareKind} />
                <Chevron open={open} />
              </>
            }
          />
          {facts}
        </button>
        {pass && <div className="col-span-full">{pass}</div>}
      </li>
    );
  }
  return (
    <li data-planner-transfer={journey.key} data-planner-journey={journey.key} className="col-span-full">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={open ? passId : undefined}
        className={cn(ROW_BUTTON, 'flex w-[calc(100%+1rem)] flex-col')}
      >
        <span className="flex w-full items-start gap-2">
          <span className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="flex min-w-0 flex-wrap items-center gap-1.5">
              {/* La flecha va pegada a la insignia que sigue: al partir de renglón no queda colgando al final. */}
              {legs.map(({ trip }, i) => (
                <span key={`${trip.route.id}-${i}`} className="inline-flex items-center gap-1.5">
                  {i > 0 && <ArrowRight aria-label="y luego" className="size-3.5 shrink-0 text-muted-foreground" />}
                  <RouteBadge code={directionCode(trip.route, trip.directionId)} color={trip.route.color} livery={routeLiveryName(trip.route)} />
                </span>
              ))}
            </span>
            <span className="text-detalle leading-snug text-muted-foreground">{changesText(journey)}</span>
          </span>
          <span className="flex shrink-0 items-center gap-2">
            <RowTotals journey={journey} fareKind={fareKind} />
            <Chevron open={open} />
          </span>
        </span>
        {facts}
      </button>
      {pass}
    </li>
  );
}

const ORDER_OPTIONS: readonly SegmentedOption<JourneyOrder>[] = (Object.keys(JOURNEY_ORDER_TEXT) as JourneyOrder[]).map((value) => ({
  value,
  label: JOURNEY_ORDER_TEXT[value],
}));

const KIND_OPTIONS: readonly SegmentedOption<FareKind>[] = [
  { value: 'adult', label: 'Adulto' },
  { value: 'student', label: 'Estudiante', name: 'Estudiante (TNE)' },
  { value: 'senior', label: 'Persona mayor' },
];

/** «adulto», «estudiante con TNE», «persona mayor»: para quién es un monto. */
const KIND_NOUN: Readonly<Record<FareKind, string>> = {
  adult: 'adulto',
  student: 'estudiante con TNE',
  senior: 'persona mayor',
};

/**
 * Cómo se ordena la lista y para qué pasajero son los pasajes. Con el ancho
 * de un teléfono chico, cada rótulo va arriba de su selector.
 */
function JourneyControls({
  sortable,
  order,
  onOrderChange,
  fareKind,
  onFareKindChange,
}: {
  /** Con una sola opción no hay nada que ordenar. */
  sortable: boolean;
  order: JourneyOrder;
  onOrderChange: (order: JourneyOrder) => void;
  fareKind: FareKind;
  onFareKindChange: (kind: FareKind) => void;
}) {
  return (
    <div
      className="mb-1 grid gap-x-2 gap-y-1 border-b pb-2 min-[360px]:grid-cols-[auto_minmax(0,1fr)] min-[360px]:items-center"
      data-planner-controls
    >
      {sortable && (
        <>
          <span aria-hidden className="text-nota text-muted-foreground">
            Ordenar
          </span>
          <SegmentedControl label="Ordenar por" variant="radio" size="sm" value={order} options={ORDER_OPTIONS} onChange={onOrderChange} />
        </>
      )}
      <span aria-hidden className="text-nota text-muted-foreground">
        Pasaje
      </span>
      {/* «Persona mayor» no cabe en un tercio del riel en un teléfono chico: cada opción mide lo que su texto. */}
      <SegmentedControl
        label="Pasaje de"
        variant="radio"
        size="sm"
        fit="content"
        value={fareKind}
        options={KIND_OPTIONS}
        onChange={onFareKindChange}
      />
    </div>
  );
}

/**
 * Pase de una forma de ir: el total arriba, el paso a paso (de A a B, con la
 * misma línea que la barra y el mapa: a pie punteado, la espera en gris y
 * cada micro en su color) y los pasajes. Cada micro o tren dice su espera y
 * lo que tarda (del GPS o del horario; nunca del programa, que no trae
 * tiempos fiables), y la subida, la próxima pasada con su fuente.
 */
function JourneyPass({
  id,
  journey,
  clock,
  mode,
  fareKind,
  phase,
  streets,
  walkTrace,
  onWalkTraceToggle,
  onShowWalk,
  onSelectRoute,
  onSelectStop,
}: {
  id: string;
  journey: Journey;
  clock: JourneyClock | null;
  mode: WhenMode;
  fareKind: FareKind;
  phase: BusPaymentPhase;
  streets: boolean;
  walkTrace: PlannerWalkTrace;
  onWalkTraceToggle: () => void;
  onShowWalk: (index: number) => void;
  onSelectRoute: PlannerPanelProps['onSelectRoute'];
  onSelectStop: PlannerPanelProps['onSelectStop'];
}) {
  const { legs, time } = journey;
  const first = legs[0];
  const single = legs.length === 1;
  const board = first.trip.board;
  const next = useNextPass(first.trip);
  const live = liveStopCode(board.id) != null && !onlyUntrackedLines([first.trip.route, ...first.also]);
  const followed = useSyncExternalStore(subscribeFollowedStop, getFollowedStop, getFollowedStop);
  const following = followed?.stopId === board.id;
  const firstTime = first.measured ? first.time : null;
  // Con horario, la espera ya dice qué salida se alcanza (la próxima desde ahora puede irse antes de llegar
  // al paradero); con la espera medida, el intervalo del programa (o la próxima de una sola de las juntas) diría otra cosa.
  // Con otra hora, la próxima pasada desde ahora no dice nada.
  const hideNext =
    mode !== 'now' ||
    firstTime?.live != null ||
    firstTime?.source === 'horario' ||
    (firstTime?.source === 'gps' && firstTime.waitS != null && (next.programFrequency || first.also.length > 0));
  const steps = useMemo(() => journeySteps(journey), [journey]);
  const walks = steps.some((step) => step.kind === 'walk');
  return (
    <div id={id} className="space-y-2 pb-3" data-planner-pass={journey.key}>
      {time && (
        <dl className="text-cuerpo leading-5">
          <TotalRow time={time} />
          {clock && mode !== 'now' && (
            <>
              <PassRow label="Sales de A">
                <span data-planner-pass-leave>{instantText(floorMinute(clock.leave))}</span>
              </PassRow>
              <PassRow label="Llegas a B">
                <span data-planner-pass-arrive>{clockRange(clock.arrive, clock.arriveSlow)}</span>
                {mode === 'arrive' && <span className="block text-detalle text-muted-foreground">a tiempo también un día lento</span>}
              </PassRow>
            </>
          )}
        </dl>
      )}
      <ol className="border-y py-1" data-planner-steps>
        {steps.map((_, i) => (
          <JourneyStepItem
            key={i}
            journey={journey}
            steps={steps}
            index={i}
            streets={streets}
            live={mode === 'now'}
            next={hideNext ? null : next.label}
            onShowWalk={onShowWalk}
          />
        ))}
      </ol>
      <dl className="text-cuerpo leading-5">
        <FareRow journey={journey} fareKind={fareKind} phase={phase} />
      </dl>
      {walks && walkTrace.state === 'error' && <Notice tone="danger">{walkTrace.error}</Notice>}
      <div className="flex flex-wrap gap-2">
        {/* El nombre del paradero puede ser largo: el botón ocupa el ancho y lo corta. */}
        <Button type="button" size="sm" variant="outline" className="w-full min-w-0 justify-start" onClick={() => onSelectStop(board.id)}>
          {/* La ficha abre en la vista del modo del mapa (Horario o GPS en vivo): el botón no promete una. */}
          <Pictogram kind={stopKind(first.trip.route)} className="size-3.5 shrink-0" />
          <span className="truncate">
            Ver {first.trip.route.type === 'biotren' ? 'la estación' : 'el paradero'} {board.name}
          </span>
        </Button>
        {/* En el mapa la caminata va en recta: por calles solo si se pide (sus puntas, A y B incluidos, van a routing.openstreetmap.de). */}
        {walks && <WalkTraceButton trace={walkTrace} onToggle={onWalkTraceToggle} />}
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
        {single ? (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="px-2"
            onClick={() => onSelectRoute(first.trip.route.id, first.trip.directionId ?? undefined)}
          >
            Ver el recorrido
          </Button>
        ) : (
          legs.map(({ trip }, i) => (
            <Button
              key={`${trip.route.id}-${i}`}
              type="button"
              size="sm"
              variant="ghost"
              className="px-2"
              onClick={() => onSelectRoute(trip.route.id, trip.directionId ?? undefined)}
            >
              Ver la {directionCode(trip.route, trip.directionId)}
            </Button>
          ))
        )}
      </div>
    </div>
  );
}

/**
 * «Trazar la caminata por calles»: pide el trazado de los trechos a pie de la
 * opción abierta y lo dibuja en el mapa; apretado otra vez, vuelve a la recta.
 */
function WalkTraceButton({ trace, onToggle }: { trace: PlannerWalkTrace; onToggle: () => void }) {
  const shown = trace.state === 'streets';
  const loading = trace.state === 'loading';
  return (
    <Button
      type="button"
      size="sm"
      variant={shown ? 'secondary' : 'outline'}
      aria-pressed={shown}
      aria-busy={loading || undefined}
      disabled={loading}
      onClick={onToggle}
      data-planner-walk-trace={trace.state}
    >
      <Pictogram kind="peaton" className="size-3.5 shrink-0" />
      {loading ? 'Trazando la caminata…' : shown ? 'Caminata por calles en el mapa' : 'Trazar la caminata por calles'}
    </Button>
  );
}

/** Un paso del viaje: los nodos (A, subir, cambiar, bajar, B) y entre ellos lo que se hace (caminar, esperar, ir arriba). */
type JourneyStep =
  | { kind: 'start' }
  | { kind: 'end' }
  | { kind: 'walk'; meters: number }
  | { kind: 'board' | 'wait' | 'ride' | 'alight'; leg: number }
  /** Se baja y se sube en el mismo paradero. */
  | { kind: 'change'; leg: number };

/** Menos que esto es el mismo punto: no hay paso a pie (como AT_STOP_M del motor). */
const SAME_SPOT_M = 15;

/** Los pasos de A a B, en orden. Sin medición no hay paso de espera: no se sabe. */
function journeySteps(journey: Journey): JourneyStep[] {
  const steps: JourneyStep[] = [{ kind: 'start' }];
  const last = journey.legs.length - 1;
  journey.legs.forEach((leg, i) => {
    const { trip } = leg;
    if (i === 0) {
      if (trip.boardMeters >= SAME_SPOT_M) steps.push({ kind: 'walk', meters: trip.boardMeters });
      steps.push({ kind: 'board', leg: 0 });
    } else {
      const meters = journey.transfers[i - 1] ?? 0;
      if (meters < SAME_SPOT_M && journey.legs[i - 1].trip.alight.id === trip.board.id) steps.push({ kind: 'change', leg: i });
      else {
        steps.push({ kind: 'alight', leg: i - 1 });
        if (meters >= SAME_SPOT_M) steps.push({ kind: 'walk', meters });
        steps.push({ kind: 'board', leg: i });
      }
    }
    if (leg.measured) steps.push({ kind: 'wait', leg: i });
    steps.push({ kind: 'ride', leg: i });
  });
  steps.push({ kind: 'alight', leg: last });
  if (journey.legs[last].trip.alightMeters >= SAME_SPOT_M) steps.push({ kind: 'walk', meters: journey.legs[last].trip.alightMeters });
  steps.push({ kind: 'end' });
  return steps;
}

/** El trecho de la línea del paso a paso: punteado a pie, gris la espera, la micro en su color (como la barra y el mapa). */
function railLine(journey: Journey, step: JourneyStep | undefined): { className: string; style?: CSSProperties } | null {
  if (!step) return null;
  if (step.kind === 'walk') return { className: 'w-0 border-l-2 border-dotted border-muted-foreground' };
  if (step.kind === 'wait') return { className: 'w-1 bg-muted-foreground/35' };
  if (step.kind === 'ride') {
    return {
      className: 'w-1 bg-[var(--route)] dark:bg-[var(--route-dark)]',
      style: routeColorVars(journey.legs[step.leg].trip.route.color) as CSSProperties,
    };
  }
  return null;
}

/** La línea a la izquierda de un paso: entera en un trecho; en un nodo, la mitad de arriba y la de abajo con el punto encima. */
function StepRail({ journey, steps, index }: { journey: Journey; steps: readonly JourneyStep[]; index: number }) {
  const step = steps[index];
  const own = railLine(journey, step);
  if (own) return <span aria-hidden className={cn('absolute inset-y-0 left-1/2 -translate-x-1/2', own.className)} style={own.style} />;
  const above = railLine(journey, steps[index - 1]);
  const below = railLine(journey, steps[index + 1]);
  const route = 'leg' in step ? journey.legs[step.leg].trip.route : null;
  return (
    <>
      {above && <span aria-hidden className={cn('absolute left-1/2 top-0 h-4 -translate-x-1/2', above.className)} style={above.style} />}
      {below && <span aria-hidden className={cn('absolute bottom-0 left-1/2 top-4 -translate-x-1/2', below.className)} style={below.style} />}
      {step.kind === 'start' || step.kind === 'end' ? (
        <span
          aria-hidden
          className={cn(
            'absolute left-1/2 top-1.5 inline-flex size-5 -translate-x-1/2 items-center justify-center rounded-full text-nota font-semibold text-white',
            step.kind === 'start' ? 'bg-origin' : 'bg-destination',
          )}
        >
          {step.kind === 'start' ? 'A' : 'B'}
        </span>
      ) : (
        <span
          aria-hidden
          className={cn(
            'absolute left-1/2 top-2.5 size-3 -translate-x-1/2 rounded-full border-[3px] bg-background',
            step.kind === 'change' || !route ? 'border-foreground' : 'border-[color:var(--route)] dark:border-[color:var(--route-dark)]',
          )}
          style={route && step.kind !== 'change' ? (routeColorVars(route.color) as CSSProperties) : undefined}
        />
      )}
    </>
  );
}

/** «Ignacio Díaz esq. Juan Macaya»; en el Biotrén, «la estación Coronel». */
function stopName(route: Route, name: string): string {
  return route.type === 'biotren' ? `la estación ${name}` : name;
}

/** «Camina 320 m por calles · 5 min»; sin los datos de calles, «Camina ~320 m · 5 min» (estimado). */
function walkStepText(meters: number, streets: boolean): string {
  return streets ? `Camina ${walkMeters(meters)} por calles · ${walkingMinutes(meters)} min` : `Camina ~${walkMeters(meters)} · ${walkingMinutes(meters)} min`;
}

/**
 * Un paso del pase, con su trecho de línea a la izquierda. `next`: la
 * próxima pasada por la primera subida (null si la espera ya dice cuál o
 * contradiría a la medida).
 */
function JourneyStepItem({
  journey,
  steps,
  index,
  streets,
  live,
  next,
  onShowWalk,
}: {
  journey: Journey;
  steps: readonly JourneyStep[];
  index: number;
  streets: boolean;
  /** Con «Ahora»: la espera es «a esta hora»; con otra, «a esa hora». */
  live: boolean;
  next: string | null;
  /** Lleva el mapa al trecho a pie N (contados en orden en el pase). */
  onShowWalk: (index: number) => void;
}) {
  const step = steps[index];
  const detail = (text: ReactNode) => <span className="block text-detalle text-muted-foreground">{text}</span>;
  let content: ReactNode;
  switch (step.kind) {
    case 'start':
      content = <span className="font-medium">Desde A</span>;
      break;
    case 'end':
      content = <span className="font-medium">Llegas a B</span>;
      break;
    case 'walk': {
      // El trecho N del pase es el N del mapa (journeyGeometry los cuenta igual).
      const walk = steps.slice(0, index).filter((candidate) => candidate.kind === 'walk').length;
      const text = walkStepText(step.meters, streets);
      content = (
        <button
          type="button"
          className="inline-flex items-center gap-1 rounded-sm text-left hover:underline focus-ring"
          aria-label={`${text}: ver en el mapa`}
          data-planner-walk-step={walk}
          onClick={() => onShowWalk(walk)}
        >
          {text}
          <MapPin aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
        </button>
      );
      break;
    }
    case 'board': {
      const { trip } = journey.legs[step.leg];
      content = (
        <>
          Sube en {stopName(trip.route, trip.board.name)}
          {steps[index - 1]?.kind === 'start' && detail('junto a A')}
          {step.leg === 0 && next && detail(<>Próxima pasada: <span data-planner-next>{next}</span></>)}
        </>
      );
      break;
    }
    case 'change': {
      const before = journey.legs[step.leg - 1].trip;
      content = (
        <>
          Cambia en {stopName(before.route, before.alight.name)}
          {detail('y sube ahí mismo')}
        </>
      );
      break;
    }
    case 'alight':
      content = (
        <>
          Baja en {stopName(journey.legs[step.leg].trip.route, journey.legs[step.leg].trip.alight.name)}
          {steps[index + 1]?.kind === 'end' && detail('junto a B')}
        </>
      );
      break;
    case 'wait': {
      const { main, note, live: liveText } = waitText(journey.legs[step.leg], live);
      content = (
        <>
          Espera {main === 'Sin medir' ? 'sin medir' : main}
          {liveText && (
            <span className="flex items-center gap-1 text-detalle font-medium text-live" data-planner-pass-live>
              <Pictogram kind="en-vivo" className="size-3.5 shrink-0" />
              {liveText}
            </span>
          )}
          {note && detail(note)}
        </>
      );
      break;
    }
    case 'ride': {
      const leg = journey.legs[step.leg];
      const { trip } = leg;
      const legTime = leg.measured ? leg.time : null;
      const others = alsoLabel(leg.also);
      const slower = slowerLabel(leg.slower);
      content = (
        <>
          <span className="inline-flex flex-wrap items-center gap-x-1.5">
            <RouteBadge code={directionCode(trip.route, trip.directionId)} color={trip.route.color} size="sm" />
            <span>a {trip.destination}</span>
          </span>
          {detail(rideText(trip, legTime))}
          {detail(legTime ? rideSource(legTime, live) : `sin medición del GPS a ${live ? 'esta' : 'esa'} hora`)}
          {legTime && todayText(legTime) && <span className="block text-detalle text-muted-foreground" data-planner-today>{todayText(legTime)}</span>}
          {others && detail(others)}
          {slower && detail(slower)}
        </>
      );
      break;
    }
  }
  return (
    <li className="grid grid-cols-[1.25rem_minmax(0,1fr)] gap-x-2" data-step={step.kind}>
      <span className="relative">
        <StepRail journey={journey} steps={steps} index={index} />
      </span>
      <div className="min-w-0 py-1.5 text-cuerpo leading-5">{content}</div>
    </li>
  );
}

const stopKind = (route: Route) => (route.type === 'biotren' ? 'biotren' : 'paradero');

/** «Adulto $580 · persona mayor $290»: los montos de los otros pasajeros, con lo publicado para ese pasaje. */
function otherFares(amounts: FareAmounts, kind: FareKind): string | null {
  const text = KIND_OPTIONS.filter((option) => option.value !== kind && amounts[option.value] != null)
    .map((option) => `${KIND_NOUN[option.value]} ${formatClp(amounts[option.value] as number)}`)
    .join(' · ');
  return text ? capitalize(text) : null;
}

/** Con qué se paga un pasaje: «la 41C», «la L1», «L2 y L1» (un solo pasaje en el Biotrén). */
function partLines(journey: Journey, part: TripFarePart): string {
  const codes = part.legs.map((i) => {
    const { trip } = journey.legs[i];
    return directionCode(trip.route, trip.directionId);
  });
  return codes.length > 1 ? `${codes.join(' y ')}` : `la ${codes[0]}`;
}

/** Un pasaje sin monto que depende del tramo: Lota (sin tarifa única) y un tramo de Tomé que no llega a Tomé. */
function byStretch(part: TripFarePart, journey: Journey, phase: BusPaymentPhase): boolean {
  return part.system === 'tome' || routeFare(journey.legs[part.legs[0]].trip.route, phase).value === 'Sin tarifa única';
}

/**
 * Un pasaje de una combinación: «$580 en la 41C»; sin monto, «según el tramo
 * en la 302», «tarifa propia en la 2101» (la ficha de la línea dice por qué)
 * o, si solo falta el de ese pasajero, «sin monto publicado para estudiante
 * con TNE en la 2101».
 */
function partFare(journey: Journey, part: TripFarePart, kind: FareKind, phase: BusPaymentPhase, first: boolean): string {
  const where = partLines(journey, part);
  const amount = part.amounts[kind];
  const text =
    amount != null
      ? `${formatClp(amount)} en ${where}`
      : part.amounts.adult != null
        ? `sin monto publicado para ${KIND_NOUN[kind]} en ${where}`
        : byStretch(part, journey, phase)
          ? `según el tramo en ${where}`
          : `tarifa propia en ${where}`;
  return first ? capitalize(text) : text;
}

/**
 * Los pasajes del pasajero elegido: con uno solo, el monto y los de los
 * otros pasajeros (o lo que diga la ficha si no tiene monto único); con
 * varios, cada uno con su línea y el total.
 */
function FareRow({ journey, fareKind, phase }: { journey: Journey; fareKind: FareKind; phase: BusPaymentPhase }) {
  const { parts, total } = journey.fare;
  const integrated = parts.some((part) => part.legs.length > 1);
  if (parts.length === 1) {
    const [part] = parts;
    const route = journey.legs[part.legs[0]].trip.route;
    const amount = part.amounts[fareKind];
    const fare = routeFare(route, phase);
    const others = part.amounts.adult != null ? otherFares(part.amounts, fareKind) : null;
    return (
      <PassRow label="Tarifa" icon={<Pictogram kind="tarjeta" />}>
        <span data-planner-pass-fare>
          {amount != null ? (
            <>
              {formatClp(amount)}{' '}
              <span className="text-muted-foreground">
                CLP {KIND_NOUN[fareKind]}
                {route.type === 'biotren' ? ', este tramo' : ''}
              </span>
            </>
          ) : part.amounts.adult != null ? (
            <>
              Sin monto publicado <span className="text-muted-foreground">para {KIND_NOUN[fareKind]}</span>
            </>
          ) : part.system === 'tome' ? (
            <>
              Según el tramo <span className="text-muted-foreground">sin monto publicado si no llega a Tomé</span>
            </>
          ) : (
            <>
              {fare.value} <span className="text-muted-foreground">{fare.unit}</span>
            </>
          )}
        </span>
        {others && <span className="block text-detalle text-muted-foreground">{others}</span>}
        {integrated && <span className="block text-detalle text-muted-foreground">L2 con L1, un solo pasaje</span>}
      </PassRow>
    );
  }
  const count = `${ridesWord(parts.length)} pasajes, sin transbordo`;
  const sum = total[fareKind];
  return (
    <PassRow label="Tarifa" icon={<Pictogram kind="tarjeta" />}>
      <span data-planner-pass-fare>
        {parts.map((part, i) => (
          <Fragment key={part.legs.join('-')}>
            {i > 0 && ' + '}
            {partFare(journey, part, fareKind, phase, i === 0)}
          </Fragment>
        ))}
      </span>
      <span className="block text-detalle text-muted-foreground">
        {sum != null ? `${formatClp(sum)} en total: ${count}` : count}
        {integrated && ' (L2 con L1, uno solo)'}
      </span>
    </PassRow>
  );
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

/** «48–58 min»: lo que suma va en las filas de abajo (a pie, espera, trayecto). */
function TotalRow({ time }: { time: TripTime }) {
  return (
    <PassRow label="Total" icon={<Timer />}>
      <span className="font-medium" data-planner-pass-total>
        {totalLabel(time)}
      </span>
      {time.slowTotalMin - time.totalMin >= 2 && (
        <span className="block text-detalle text-muted-foreground">un día normal y uno lento</span>
      )}
    </PassRow>
  );
}

/** Reloj del pase: la próxima pasada sigue a la hora mientras está abierto. */
const PASS_CLOCK_MS = 30_000;

/**
 * «cada ~6 min según el programa», «08:35 · lista del operador», …, con las
 * fuentes de la ficha de paradero. `programFrequency`: es solo el intervalo
 * del programa, sin hora (con la espera medida por el GPS no se muestra).
 */
function useNextPass(trip: PlannedTrip): { label: string; programFrequency: boolean } {
  const { route, board } = trip;
  // Las ventanas del programa solo existen para paraderos del GTFS con micros del GTFS.
  const windows = useStopServiceWindows(board.id.startsWith('gtfs-stop-') && route.id.startsWith('gtfs-route-') ? board.id : null);
  const now = useClock(PASS_CLOCK_MS);
  return useMemo(() => {
    if (windows.loading) return { label: 'Cargando…', programFrequency: false };
    if (windows.error) return { label: 'No se pudo cargar el horario', programFrequency: false };
    const direction = trip.directionId == null ? (trip.directionKey as 'forward' | 'reverse') : { directionId: trip.directionId };
    const service = nextPassOf({ stopId: board.id, routes: [route], windows: windows.windows, now: new Date(now) }, route, direction);
    if (!service) return { label: 'Sin horario publicado para hoy ni mañana', programFrequency: false };
    return { label: plannerNextLabel(service, route.type), programFrequency: service.source === 'gtfs-window' && !service.windowEdge };
  }, [windows, trip.directionId, trip.directionKey, board.id, route, now]);
}

/** El aeropuerto, los centros de atracción y los terminales: nombran A o B cuando están más cerca que un paradero. */
const PLACES = [AIRPORT, ...POIS, ...TERMINALS];

function PointRow({
  target,
  point,
  label,
  active,
  onSearch,
  onPick,
  onUseMyLocation,
  onCancel,
}: {
  target: 'a' | 'b';
  point: LatLng | null;
  /** Lo que se eligió escribiendo; sin él, el paradero o lugar más cerca. */
  label: string | null;
  active: boolean;
  onSearch: (target: 'a' | 'b') => void;
  onPick: (target: 'a' | 'b') => void;
  onUseMyLocation: (target: 'a' | 'b') => void;
  onCancel: () => void;
}) {
  const isOrigin = target === 'a';
  const noun = isOrigin ? 'origen' : 'destino';
  const described = useMemo(() => {
    if (!point) return null;
    const near = describePoint(point, GTFS_STOPS, PLACES);
    return label ? { label, detail: near.detail } : near;
  }, [point, label]);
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
      {active ? (
        <div className="min-w-0 flex-1">
          <div className="text-nota leading-tight text-muted-foreground">{isOrigin ? 'Origen' : 'Destino'}</div>
          <div className="flex items-center gap-1 text-cuerpo font-medium">
            <LocateFixed className="size-3.5 shrink-0" aria-hidden />
            Toca el mapa…
          </div>
        </div>
      ) : (
        // Todo el nombre es el campo para escribir A o B (paradero, lugar o esquina).
        <button
          type="button"
          className="-my-1 min-w-0 flex-1 rounded-md py-1 text-left outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring"
          onClick={() => onSearch(target)}
          title={described ? (described.detail ?? described.label) : `Buscar ${noun}`}
          data-planner-point-search={target}
        >
          <span className="block text-nota leading-tight text-muted-foreground">{isOrigin ? 'Origen' : 'Destino'}</span>
          {described ? (
            <span
              // Las coordenadas quedan al pasar el puntero; sin paradero cerca son el título.
              className={cn('block text-balance break-words text-cuerpo font-medium', !described.detail && 'tabular-nums')}
            >
              {described.label}
            </span>
          ) : (
            <span className="flex items-center gap-1 text-cuerpo text-muted-foreground">
              <Search className="size-3.5 shrink-0" aria-hidden />
              Paradero, lugar o esquina
            </span>
          )}
        </button>
      )}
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


/** «la 201», «la L1 y la L2». */
function linesNamed(routes: readonly Route[]): string {
  const named = routes.map((route) => `la ${route.code}`);
  return named.length > 1 ? `${named.slice(0, -1).join(', ')} y ${named.at(-1)}` : named[0];
}

/** «con un cambio», «con uno o dos cambios», «con dos cambios». */
function changesPhrase(journeys: readonly Journey[]): string {
  const counts = [...new Set(journeys.map((journey) => journey.legs.length - 1))].sort();
  const word = (n: number) => (n === 1 ? 'un' : ridesWord(n));
  if (counts.length === 1) return counts[0] === 1 ? 'con un cambio' : `con ${word(counts[0])} cambios`;
  return `con ${counts.map((n) => (n === 1 ? 'uno' : ridesWord(n))).join(' o ')} cambios`;
}

function JourneysHeader({
  journeys,
  notRunning,
  skipping,
  bypassing,
  live,
  searchAll,
  linesOnMap,
  onSearchAllChange,
}: {
  journeys: readonly Journey[];
  /** Líneas que van de A a B sin cambiar, pero que a esa hora no corren (ni salen en las próximas horas). */
  notRunning: readonly Route[];
  /** Con «Ahora»: las que irían directo pero hoy no pasan por ese paradero (desvío del GPS o aviso). */
  skipping: readonly Route[];
  /** Las que irían directo pero no pasan por ese paradero porque sus micros van por otra calle desde hace días. */
  bypassing: readonly Route[];
  /** «Ahora» (y no otra hora elegida). */
  live: boolean;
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
  const count = journeys.length;
  const hour = live ? 'esta hora' : 'esa hora';
  const one = notRunning.length === 1;
  const sleeping =
    notRunning.length > 0
      ? `${capitalize(sleepingNamed(notRunning))} ${one ? 'va' : 'van'} de A a B sin cambiar, pero a ${hour} no ${one ? 'corre' : 'corren'}.`
      : '';
  const detoured =
    skipping.length > 0
      ? `${capitalize(sleepingNamed(skipping))} ${skipping.length === 1 ? 'va' : 'van'} de A a B sin cambiar, pero hoy no ${skipping.length === 1 ? 'pasa' : 'pasan'} por ese paradero: ${skipping.length === 1 ? 'va desviada' : 'van desviadas'}.`
      : '';
  const otherStreet =
    bypassing.length > 0
      ? `${capitalize(sleepingNamed(bypassing))} ${bypassing.length === 1 ? 'va' : 'van'} de A a B sin cambiar, pero no ${bypassing.length === 1 ? 'pasa' : 'pasan'} por ese paradero: ${bypassing.length === 1 ? 'va' : 'van'} por otra calle.`
      : '';
  if (count === 0) {
    const what =
      linesOnMap === 0 && !searchAll
        ? 'No tienes líneas en el mapa.'
        : `Ninguna forma de ir de A a B ${searchAll ? `a ${hour}` : `en ${pool}`} con hasta ${ridesWord(MAX_RIDES)} micros o trenes, caminando hasta ${walkLimitLabel(ACCESS_MAX_M)} a los paraderos y ${walkLimitLabel(TRANSFER_MAX_M)} en cada cambio.`;
    return (
      <Notice className="mb-2">
        <span data-planner-none>
          {what}
          {sleeping && ` ${sleeping}`}
          {detoured && <span data-planner-skipping>{` ${detoured}`}</span>}
          {otherStreet && <span data-planner-bypassing>{` ${otherStreet}`}</span>}
        </span>{' '}
        {!searchAll && <>· {toggle}</>}
      </Notice>
    );
  }
  const direct = journeys.some((journey) => journey.legs.length === 1);
  return (
    <>
      {!direct && (
        <Notice className="mb-2">
          <span data-planner-no-direct>
            Ninguna {searchAll ? 'micro' : 'de las del mapa'} va directo de A a B: {count === 1 ? 'esta va' : 'estas van'} {changesPhrase(journeys)}.
          </span>
        </Notice>
      )}
      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-nota text-muted-foreground">
        <span>
          {count} {count === 1 ? 'forma de ir' : 'formas de ir'} de A a B · en {pool}
        </span>
        {toggle}
      </div>
      {sleeping && (
        <p className="mb-1.5 text-nota leading-snug text-muted-foreground" data-planner-not-running>
          {sleeping}
        </p>
      )}
      {detoured && (
        <p className="mb-1.5 text-nota leading-snug text-muted-foreground" data-planner-skipping>
          {detoured}
        </p>
      )}
      {otherStreet && (
        <p className="mb-1.5 text-nota leading-snug text-muted-foreground" data-planner-bypassing>
          {otherStreet}
        </p>
      )}
    </>
  );
}

/** Cuántas líneas que no corren se nombran; las demás, «y N más». */
const SLEEPING_NAMED = 4;

/** «la 302 y la 304», «la 10A, la 11E, la 16H, la 20T y 3 más». */
function sleepingNamed(routes: readonly Route[]): string {
  if (routes.length <= SLEEPING_NAMED) return linesNamed(routes);
  const named = routes.slice(0, SLEEPING_NAMED).map((route) => `la ${route.code}`);
  return `${named.join(', ')} y ${routes.length - SLEEPING_NAMED} más`;
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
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
