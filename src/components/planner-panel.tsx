import { lazy, Suspense, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react';
import { AlertTriangle, ArrowRight, ArrowUpDown, ChevronDown, ChevronRight, Clock, Hourglass, Locate, LocateFixed, MapPin, Moon, Navigation2, Repeat, Search, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { LINE_SUBGRID, List } from '@/components/ui/list';
import { Notice } from '@/components/ui/notice';
import { SectionLabel } from '@/components/ui/section-label';
import { SegmentedControl, type SegmentedOption } from '@/components/ui/segmented-control';
import { StatusChip } from '@/components/ui/status-chip';
import { JourneyBar } from '@/components/journey-bar';
import { StatTile } from '@/components/ui/stat-tile';
import { LineRowContent } from '@/components/line-row';
import { RouteAccessMark, RouteAccessSymbol, useRouteAccessLabel } from '@/components/route-access-mark';
import { RouteBadge } from '@/components/route-badge';
import { GTFS_STOPS } from '@/data/gtfs-stops';
import { AIRPORT } from '@/data/airport';
import { POIS } from '@/data/pois.generated';
import { TERMINALS } from '@/data/terminals.generated';
import { useClock } from '@/hooks/use-clock';
import { useStopServiceWindows } from '@/hooks/use-stop-service-windows';
import { busPaymentPhase, type BusPaymentPhase } from '@/lib/bus-payment';
import { formatClp, routeFare, type FareKind } from '@/lib/fares';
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
  type RecommendationReason,
} from '@/lib/journey-order';
import type { Journey, JourneyLeg } from '@/lib/journeys';
import { walkingMinutes } from '@/lib/nearby';
import { describePoint } from '@/lib/point-name';
import { oppositeOnlySentence, plannerPoolLabel, ridesWord, type PlannedTrip } from '@/lib/planner';
import { getTripGuide, stopTripGuide, subscribeTripGuide, type GuideStage, type TripGuide } from '@/lib/trip-guide';
import { routeColorVars } from '@/lib/route-colors';
import { directionCode, routeLiveryName } from '@/lib/route-labels';
import { formatDistanceMeters, formatDurationSeconds, type RoutingResult } from '@/lib/routing';
import { plannerNextLabel } from '@/lib/stop-service-labels';
import { nextPassOf } from '@/lib/stop-services';
import { TODAY_SHOWN_DELTA_S } from '@/lib/today-traffic';
import { PlannerAboutData } from '@/components/planner-about';
import type { LegTime, LiveWait, TripTime } from '@/lib/trip-times';
import { useResolvedAnomalies } from '@/hooks/use-anomalies';
import { tacosLead, tacosOnLeg, tacosTitle, type Taco } from '@/lib/anomalies';
import { stopName as gtfsStopName } from '@/lib/gps-detours';
import type { FareAmounts, TripFarePart } from '@/lib/trip-fares';
import { cn } from '@/lib/utils';
import type { Route } from '@/types/transport';
import type { LatLng, PlannerPanelProps, PlannerWalkTrace } from '@/types/ui-contracts';
import { Pictogram } from '@/components/brand/pictogram';
import { useSheet } from '@/components/sheet-context';
import { SheetActions } from '@/components/sheet-actions';
import { StreetStretch } from '@/components/street-stretch';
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
  onGo,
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
  const { journeys, oppositeOnly, notRunning, skipping, bypassing, onFoot, streets, timed } = plan;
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

      {a && b && (
        <>
          <section ref={resultsRef} aria-label="Recorridos que sirven" className="scroll-mt-2">
            <PlannerWhenControls when={when} onWhenChange={onWhenChange} />
            <JourneysHeader
              journeys={journeys}
              notRunning={notRunning}
              skipping={skipping}
              bypassing={bypassing}
              onFoot={onFoot}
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
                    onGo={onGo}
                  />
                ))}
              </List>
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
 * Lo de debajo de la barra, en su mismo orden y cada cifra con su pictograma:
 * [a pie] 620 m, [espera] ~4 min, [micro] 34 min (el total va arriba a la
 * derecha). Sin medición, los metros y las paradas. Cada parte no se corta: la
 * fila parte entre partes. El lector de pantalla oye «620 m a pie, espera ~4
 * min, micro 34 min»: la barra es muda.
 */
function factParts(journey: Journey, clock: string | null): FactPart[] {
  const parts = factPartsOf(journey);
  return clock ? [clock, ...parts] : parts;
}

/** Una pieza de la línea de datos: texto, una cifra con su pictograma o, si nombra una línea, su insignia y lo que dice («[62M] no pasa hace 38 min»). */
type FactPart =
  | string
  | { code: string; color: string; text: string }
  | { kind: 'walk' | 'wait' | 'ride'; value: string; spoken: string; modes?: readonly ('micro' | 'biotren')[] };

/** En qué se va, en el orden del viaje: micro, tren o los dos. */
function rideModes(time: TripTime): ('micro' | 'biotren')[] {
  return [...new Set(time.legs.map((leg) => (leg.source === 'horario' && leg.schedule === 'efe' ? ('biotren' as const) : ('micro' as const))))];
}

function factPartsOf(journey: Journey): FactPart[] {
  const walk: FactPart =
    journey.walkMeters < 15
      ? { kind: 'walk', value: 'sin caminar', spoken: '' }
      : { kind: 'walk', value: walkMeters(journey.walkMeters), spoken: 'a pie' };
  const { time } = journey;
  if (!time) {
    const stops = journey.legs.reduce((sum, leg) => sum + leg.trip.stopsBetween, 0);
    return [walk, stops === 1 ? '1 parada' : `${stops} paradas`];
  }
  const waits = time.legs.length > 1 ? 'esperas' : 'espera';
  // Una espera que no se sabe porque la línea no pasa ahora lo dice en vez de «sin medir».
  const stalled = journey.legs.find((leg) => leg.time.stalledMin != null && leg.time.waitS == null);
  const wait: FactPart =
    time.waitMin != null
      ? { kind: 'wait', value: `~${time.waitMin} min`, spoken: waits }
      : stalled
        ? { code: legCode(stalled), color: stalled.trip.route.color, text: noPassIn(stalled.time.stalledMin!) }
        : { kind: 'wait', value: 'sin medir', spoken: waits };
  const modes = rideModes(time);
  return [walk, wait, { kind: 'ride', value: `${time.rideMin} min`, spoken: rideNoun(time), modes }];
}

/** El código del sentido del tramo, como su insignia («62M»). */
const legCode = (leg: JourneyLeg): string => directionCode(leg.trip.route, leg.trip.directionId);

/** «no pasa hace 38 min» (los detectores del recolector, src/lib/anomalies.ts). */
const noPassIn = (minutes: number): string => `no pasa hace ${Math.max(1, Math.round(minutes))} min`;

const FACT_ICON = 'size-3.5 shrink-0 text-muted-foreground/80';

/** Una cifra con su pictograma; lo que es lo oye el lector de pantalla (después de los metros, antes de los minutos). */
function FactFigure({ part }: { part: Extract<FactPart, { kind: string }> }) {
  const icon =
    part.kind === 'walk' ? (
      <Pictogram kind="peaton" className={FACT_ICON} />
    ) : part.kind === 'wait' ? (
      <Hourglass aria-hidden className={FACT_ICON} />
    ) : (
      (part.modes ?? ['micro']).map((mode) => <Pictogram key={mode} kind={mode} className={FACT_ICON} />)
    );
  const spoken = part.spoken && <span className="sr-only">{part.kind === 'walk' ? ` ${part.spoken}` : `${part.spoken} `}</span>;
  return (
    <span className="inline-flex items-center gap-0.5 whitespace-nowrap" data-fact={part.kind}>
      {icon}
      {part.kind !== 'walk' && spoken}
      <span className="tabular-nums">{part.value}</span>
      {part.kind === 'walk' && spoken}
    </span>
  );
}

/** Las piezas de la línea de datos, separadas por aire: cada una no se corta por dentro. */
function Parts({ parts }: { parts: readonly FactPart[] }) {
  return (
    <span className="inline-flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-0.5">
      {parts.map((part) =>
        typeof part === 'string' ? (
          <span key={part} className="whitespace-nowrap">
            {part}
          </span>
        ) : 'kind' in part ? (
          <FactFigure key={part.kind} part={part} />
        ) : (
          <span key={`${part.code} ${part.text}`} className="inline-flex items-center gap-1 whitespace-nowrap">
            <RouteBadge code={part.code} color={part.color} size="sm" />
            {part.text}
          </span>
        ),
      )}
    </span>
  );
}

/** Un dato de la espera o del viaje, en un chip: cada cuánto pasa, la salida que se alcanza, el error de la app, de cuándo es la medición. */
interface StepChip {
  key: string;
  text: string;
  tone: 'muted' | 'estimate' | 'dashed' | 'stale';
  icon?: 'every' | 'clock' | 'today';
}

/**
 * La espera de un tramo y sus datos en chips: «~4 min» con «cada ~8 min»; con
 * horario, «9 min» con «la salida de las 08:35»; en vivo, la micro anunciada
 * y lo que suele errar la app. Sin medir, `main` es null; si no se sabe porque
 * la línea no pasa ahora, `stalledMin` dice cuánto lleva sin pasar. De dónde
 * sale cada una lo dice «Sobre estos datos».
 */
function waitText(leg: JourneyLeg): { main: string | null; chips: StepChip[]; live?: LiveWait; stalledMin?: number } {
  const { time } = leg;
  if (time.waitS == null) return time.stalledMin != null ? { main: null, chips: [], stalledMin: time.stalledMin } : { main: null, chips: [] };
  const minutes = Math.max(1, Math.round(time.waitS / 60));
  if (time.live) {
    const error = Math.max(1, Math.round(time.live.typicalErrorMin));
    return { main: `${minutes} min`, chips: [{ key: 'error', text: `suele errar ±${error} min`, tone: 'muted' }], live: time.live };
  }
  if (time.source === 'horario') {
    const at = time.departure != null ? clockLabel(time.departure) : null;
    const what = time.schedule === 'operador' ? 'la salida' : 'el tren';
    const text = at ? `${what} de las ${at}` : time.schedule === 'operador' ? 'hasta la próxima salida' : 'hasta el próximo tren';
    return { main: `${minutes} min`, chips: [{ key: 'at', text, tone: 'muted', icon: 'clock' }] };
  }
  const chips: StepChip[] = [];
  if (time.headwayS != null) {
    const every = `cada ~${Math.max(1, Math.round(time.headwayS / 60))} min`;
    chips.push({ key: 'every', text: leg.also.length > 0 ? `entre todas, ${every}` : every, tone: 'muted', icon: 'every' });
  }
  if (time.waitOtherBand) chips.push({ key: 'band', text: 'medida a otra hora', tone: 'dashed' });
  return { main: `~${minutes} min`, chips };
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

/**
 * Solo cuando los minutos de arriba no son los de esta línea a esa hora (ni
 * de un horario): con qué otra medición se armaron. Lo común no se rotula.
 */
function rideSource(leg: LegTime): StepChip | null {
  if (leg.source === 'horario' || leg.quality === 'linea') return null;
  return { key: 'source', text: leg.quality === 'par' ? 'medido con otras líneas del tramo' : 'medido en otras horas o días', tone: 'estimate' };
}

/** Lo que cambia el taco de hoy (ya va en los minutos), si es de 2 min o más: «taco de hoy +4 min» o «hoy −3 min». */
function todayChip(leg: LegTime): StepChip | null {
  const delta = leg.todayDeltaS;
  if (delta == null || Math.abs(delta) < TODAY_SHOWN_DELTA_S) return null;
  const minutes = Math.round(Math.abs(delta) / 60);
  return delta > 0
    ? { key: 'today', text: `taco de hoy +${minutes} min`, tone: 'stale', icon: 'today' }
    : { key: 'today', text: `hoy −${minutes} min`, tone: 'muted', icon: 'today' };
}

const CHIP_ICON = { every: <Repeat aria-hidden />, clock: <Clock aria-hidden />, today: <Hourglass aria-hidden /> } as const;

/** Los datos de un paso en chips, en una fila que parte entre chips. */
function StepChips({ chips, ...data }: { chips: readonly (StepChip | null)[]; [data: `data-${string}`]: string | undefined }) {
  const shown = chips.filter((chip): chip is StepChip => chip != null);
  if (shown.length === 0) return null;
  return (
    <span className="mt-1 flex flex-wrap items-center gap-1" {...data}>
      {shown.map((chip) => (
        <StatusChip key={chip.key} tone={chip.tone} icon={chip.icon && CHIP_ICON[chip.icon]} className="whitespace-nowrap">
          {chip.text}
        </StatusChip>
      ))}
    </span>
  );
}

/** Los tacos fuera de lo común que cruza la micro: el chip y dónde (uno, su tramo dibujado; varios, los lugares). */
function LegTacos({ tacos }: { tacos: readonly Taco[] }) {
  if (tacos.length === 0) return null;
  return (
    <span className="mt-1 block text-detalle" data-planner-taco={tacos.length}>
      <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
        <StatusChip tone="stale" icon={<AlertTriangle aria-hidden />} className="whitespace-nowrap">
          {tacosTitle(tacos.length)}
        </StatusChip>
        {tacos.length > 1 && <span className="text-muted-foreground">{tacosLead(tacos, gtfsStopName)}</span>}
      </span>
      {tacos.length === 1 && <StreetStretch names={tacos[0].stopIds.map(gtfsStopName)} className="mt-1" />}
    </span>
  );
}

/** «34–45 min»: lo que tarda la micro o el tren, de un día normal a uno lento. */
function rideMinutes(leg: LegTime): string {
  return minutesRange(Math.max(1, Math.round(leg.rideS / 60)), Math.max(1, Math.round(leg.slowS / 60)));
}

/** «49 paradas · 14,2 km». */
function rideText(trip: PlannedTrip): string {
  const stops = trip.stopsBetween === 1 ? '1 parada' : `${trip.stopsBetween} paradas`;
  return `${stops} · ${formatKm(trip.km)}`;
}

/** Las insignias chicas de unas líneas, a lo más 3, y «+7» por las demás: una línea no va escrita en una oración. */
function SmallBadges({ routes }: { routes: readonly { code: string; color: string }[] }) {
  return (
    <>
      {routes.slice(0, 3).map((route) => (
        <RouteBadge key={route.code} code={route.code} color={route.color} size="sm" />
      ))}
      {routes.length > 3 && <span className="tabular-nums">+{routes.length - 3}</span>}
    </>
  );
}

/** «o [304]», «o [30M] [42U] [10B] +7»: las que hacen lo mismo, en sus insignias. */
function alsoLabel(routes: readonly Route[]): ReactNode {
  if (routes.length === 0) return null;
  return (
    <span className="inline-flex flex-wrap items-center gap-1" data-planner-also={routes.length}>
      o <SmallBadges routes={routes} />
    </span>
  );
}

/** «[11E] +8 min», «[11E] [16H] hasta +8 min»: las que hacen lo mismo pero tardan más, con la diferencia con signo. */
function slowerLabel(slower: JourneyLeg['slower']): ReactNode {
  if (slower.length === 0) return null;
  const extra = Math.max(...slower.map((s) => s.extraMin));
  return (
    <span className="inline-flex flex-wrap items-center gap-1" data-planner-slower={extra}>
      <SmallBadges routes={slower.map((s) => s.route)} />
      <span className="tabular-nums">
        {slower.length > 1 && 'hasta '}+{extra} min
      </span>
      <span className="sr-only">{slower.length > 1 ? ' tardan más' : ' tarda más'}</span>
    </span>
  );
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
  reason: RecommendationReason | null;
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
          <span className="inline-flex min-w-0 flex-wrap items-baseline gap-x-1.5" data-planner-why>
            contra la más rápida:
            {[reason.extra, ...reason.gains].map((part) => (
              <span key={part} className="whitespace-nowrap font-semibold tabular-nums text-foreground">
                {part}
              </span>
            ))}
          </span>
        )}
        {liveWait && <LiveFact live={liveWait} color={liveColorOf(journey.legs[0], liveWait.code)} />}
        <span className="min-w-0">
          <Parts parts={factParts(journey, clock)} />
        </span>
      </span>
    </span>
  );
}

/** «[80Z] pasa en 9 min», en verde y con el símbolo de en vivo: la micro anunciada que se alcanza, en su insignia. */
function LiveFact({ live, color }: { live: LiveWait; color: string }) {
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap font-medium text-live" data-planner-live={live.code}>
      <Pictogram kind="en-vivo" className="size-3.5 shrink-0" />
      <RouteBadge code={live.code} color={color} size="sm" />
      {passIn(live)}
      <span className="sr-only">, en vivo</span>
    </span>
  );
}

/** El color de la insignia de la micro anunciada: la del tramo o una de las que hacen lo mismo («30Q» de la 30Q/E). */
function liveColorOf(leg: JourneyLeg, code: string): string {
  const route = [leg.trip.route, ...leg.also].find(
    (candidate) => candidate.code === code || candidate.directions?.some((d) => directionCode(candidate, d.directionId) === code),
  );
  return (route ?? leg.trip.route).color;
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
  onGo,
}: {
  journey: Journey;
  bar: Bar | null;
  /** Minutos que ocupan todo el ancho de la barra: los de la opción más larga. */
  scale: number;
  labels: readonly JourneyLabel[];
  /** En la recomendada, qué gana contra la más rápida. */
  reason: RecommendationReason | null;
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
  onGo: PlannerPanelProps['onGo'];
}) {
  const passId = useId();
  const { legs } = journey;
  // Hooks antes de las ramas: el recorrido del viaje directo, si lo hay.
  const singleAccess = useRouteAccessLabel(legs.length === 1 ? legs[0].trip.route : null);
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
      onGo={onGo}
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
            routeMarks={singleAccess && <RouteAccessSymbol label={singleAccess} />}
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
                  <RouteAccessMark route={trip.route} />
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
 * Pase de una forma de ir: el paso a paso (de A a B, con los trazos de la
 * barra y del mapa: puntos a pie, la espera en gris y cada micro en su
 * color; a la derecha, lo que dura cada trecho), el total y los pasajes.
 * Cada micro o tren dice su espera y lo que tarda (del GPS o del horario;
 * nunca del programa, que no trae tiempos fiables), y la subida, la próxima
 * pasada con su fuente.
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
  onGo,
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
  onGo: PlannerPanelProps['onGo'];
}) {
  const { legs, time } = journey;
  const first = legs[0];
  const next = useNextPass(first.trip);
  // «Ir» con esta opción: el pase marca la etapa en que vas.
  const guide = useSyncExternalStore(subscribeTripGuide, getTripGuide, getTripGuide);
  const going = guide?.trip.key === journey.key ? guide : null;
  const firstTime = first.measured ? first.time : null;
  // Con horario, la espera ya dice qué salida se alcanza (la próxima desde ahora puede irse antes de llegar
  // al paradero); con la espera medida, el intervalo del programa (o la próxima de una sola de las juntas) diría otra cosa.
  // Con otra hora, la próxima pasada desde ahora no dice nada. Tampoco el intervalo de siempre de una línea que no pasa ahora.
  const hideNext =
    mode !== 'now' ||
    firstTime?.live != null ||
    firstTime?.source === 'horario' ||
    (first.time.stalledMin != null && next.programFrequency) ||
    (firstTime?.source === 'gps' && firstTime.waitS != null && (next.programFrequency || first.also.length > 0));
  const steps = useMemo(() => journeySteps(journey), [journey]);
  // Con «Ahora», los tacos fuera de lo común que cruza cada micro (los detectores del recolector, src/lib/anomalies.ts).
  const anomalies = useResolvedAnomalies(mode === 'now');
  const legTacos = useMemo(
    () =>
      legs.map((leg) => {
        const direction = leg.trip.route.directions?.find((d) => d.directionId === leg.trip.directionId);
        return direction ? tacosOnLeg(anomalies.tacos, leg.trip.route.id, direction, leg.trip.board.id, leg.trip.alight.id) : [];
      }),
    [legs, anomalies],
  );
  const walks = steps.some((step) => step.kind === 'walk');
  // Con otra hora, las puntas del paso a paso dicen cuándo se sale de A y cuándo se llega a B (de un día normal a uno lento).
  const ends =
    time && clock && mode !== 'now'
      ? { leave: instantText(floorMinute(clock.leave)), arrive: clockRange(clock.arrive, clock.arriveSlow) }
      : null;
  return (
    <div id={id} className="space-y-2 pb-3" data-planner-pass={journey.key}>
      <ol className="border-y py-1" data-planner-steps>
        {steps.map((_, i) => (
          <JourneyStepItem
            key={i}
            journey={journey}
            steps={steps}
            index={i}
            streets={streets}
            next={hideNext ? null : next.label}
            ends={ends}
            tacos={legTacos}
            guide={going ? guideMarkOf(steps, i, going) : null}
            onShowWalk={onShowWalk}
            onSelectRoute={onSelectRoute}
            onSelectStop={onSelectStop}
          />
        ))}
      </ol>
      {/* Lo que se paga, si la fila de arriba no lo dice entero (un pasaje sin monto o varios pasajes). */}
      <FareRow journey={journey} fareKind={fareKind} phase={phase} />
      {walks && walkTrace.state === 'error' && <Notice tone="danger">{walkTrace.error}</Notice>}
      {/* Las acciones del viaje, como en las fichas: «Ir», relleno, completa el planificador; ver un paradero o una micro se toca en su paso. */}
      <SheetActions>
        <GoButton going={going != null} onGo={() => onGo(journey)} />
        {/* En el mapa la caminata va en recta: por calles solo si se pide (sus puntas, A y B incluidos, van a routing.openstreetmap.de). */}
        {walks && <WalkTraceButton trace={walkTrace} onToggle={onWalkTraceToggle} />}
      </SheetActions>
    </div>
  );
}

/**
 * «Ir»: el viaje paso a paso sobre el mapa (src/lib/trip-guide.ts), con tu
 * ubicación y las llegadas en vivo de cada subida; ya en camino, «Terminar».
 */
function GoButton({ going, onGo }: { going: boolean; onGo: () => void }) {
  const name = going ? 'Terminar el viaje paso a paso' : 'Ir paso a paso';
  return (
    <Button
      type="button"
      size="sm"
      variant={going ? 'outline' : 'default'}
      aria-label={name}
      title={name}
      onClick={going ? stopTripGuide : onGo}
      data-planner-go={going ? 'on' : 'off'}
    >
      {going ? <X className="size-3.5 shrink-0" /> : <Navigation2 className="size-3.5 shrink-0 fill-current" />}
      <span className="truncate">{going ? 'Terminar' : 'Ir'}</span>
    </Button>
  );
}

/** La etapa de «Ir» de cada paso del pase: de A a la subida, a pie; subir y esperar; ir arriba y bajar. */
function stepStage(steps: readonly JourneyStep[], index: number, guide: TripGuide): number | 'end' | 'start' {
  const step = steps[index];
  if (step.kind === 'start') return 'start';
  if (step.kind === 'end') return 'end';
  const find = (kind: GuideStage['kind'], leg: number) => guide.stages.findIndex((stage) => stage.kind === kind && stage.leg === leg);
  if (step.kind === 'walk') {
    // El trecho a pie va antes de la subida que sigue (o de B).
    const next = steps.slice(index + 1).find((candidate) => candidate.kind === 'board' || candidate.kind === 'change' || candidate.kind === 'end');
    return find('walk', next && 'leg' in next ? next.leg : guide.trip.legs.length);
  }
  if (step.kind === 'board' || step.kind === 'wait' || step.kind === 'change') return find('wait', step.leg);
  return find('ride', step.leg);
}

/**
 * Lo hecho y lo de ahora en el pase, mientras «Ir» sigue esta opción. Subir
 * es lo de ahora mientras se espera, salvo que el pase traiga la espera:
 * entonces ese paso es lo de ahora y llegar al paradero ya está hecho. Arriba
 * va la micro; con la bajada cerca o al llegar, la bajada.
 */
function guideMarkOf(steps: readonly JourneyStep[], index: number, guide: TripGuide): 'done' | 'now' | null {
  const stage = stepStage(steps, index, guide);
  if (stage === 'start') return 'done';
  if (stage === 'end') return guide.phase === 'done' ? 'now' : null;
  if (stage < 0) return null;
  if (guide.phase === 'done' || stage < guide.stage) return 'done';
  if (stage !== guide.stage) return null;
  const { kind } = steps[index];
  const alighting = guide.phase === 'near' || guide.phase === 'arrived';
  if (kind === 'ride') return alighting ? 'done' : 'now';
  if (kind === 'alight') return alighting ? 'now' : null;
  return (kind === 'board' || kind === 'change') && steps[index + 1]?.kind === 'wait' ? 'done' : 'now';
}

/**
 * «Por calles» («Trazar la caminata por calles»): pide el trazado de los
 * trechos a pie de la opción abierta y lo dibuja en el mapa; apretado otra
 * vez, vuelve a la recta.
 */
function WalkTraceButton({ trace, onToggle }: { trace: PlannerWalkTrace; onToggle: () => void }) {
  const shown = trace.state === 'streets';
  const loading = trace.state === 'loading';
  const name = loading ? 'Trazando la caminata…' : shown ? 'Caminata por calles en el mapa' : 'Trazar la caminata por calles';
  return (
    <Button
      type="button"
      size="sm"
      variant={shown ? 'secondary' : 'outline'}
      aria-pressed={shown}
      aria-busy={loading || undefined}
      aria-label={name}
      title={name}
      disabled={loading}
      onClick={onToggle}
      data-planner-walk-trace={trace.state}
    >
      <Pictogram kind="peaton" className="size-3.5 shrink-0" />
      <span className="truncate">{loading ? 'Trazando…' : 'Por calles'}</span>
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

/** El carril del paso a paso: 4 px de ancho, al centro de su columna. */
const LANE = 'absolute left-1/2 w-1 -translate-x-1/2';

/**
 * El trecho de línea de un paso, con los trazos de la barra de tiempo y del
 * mapa: puntos a pie, gris la espera y la micro o el tren en el color de su
 * insignia.
 */
function railLine(journey: Journey, step: JourneyStep | undefined): { dots: boolean; className: string; style?: CSSProperties } | null {
  if (!step) return null;
  if (step.kind === 'walk') return { dots: true, className: 'walk-dots-y' };
  if (step.kind === 'wait') return { dots: false, className: 'bg-muted-foreground/35' };
  if (step.kind === 'ride') {
    return {
      dots: false,
      className: 'bg-[var(--route)] dark:bg-[var(--route-dark)]',
      style: routeColorVars(journey.legs[step.leg].trip.route.color) as CSSProperties,
    };
  }
  return null;
}

/**
 * La línea a la izquierda de un paso. En un trecho (caminar, esperar, ir
 * arriba) ocupa todo el alto; la espera termina redonda 2 px antes de la
 * micro, que empieza redonda: son dos piezas, como en la barra. En un nodo
 * (A, subir, cambiar, bajar, B) va la mitad de arriba y la de abajo con su
 * marca encima; los puntos de la caminata se detienen 2 px antes de la marca.
 */
function StepRail({ journey, steps, index }: { journey: Journey; steps: readonly JourneyStep[]; index: number }) {
  const step = steps[index];
  const own = railLine(journey, step);
  if (own) {
    const span = own.dots
      ? 'inset-y-0.5'
      : step.kind === 'wait'
        ? 'bottom-px top-0 rounded-b-full'
        : steps[index - 1]?.kind === 'wait'
          ? 'bottom-0 top-px rounded-t-full'
          : 'inset-y-0';
    return <span aria-hidden className={cn(LANE, span, own.className)} style={own.style} />;
  }
  const above = railLine(journey, steps[index - 1]);
  const below = railLine(journey, steps[index + 1]);
  const end = step.kind === 'start' || step.kind === 'end';
  const route = 'leg' in step ? journey.legs[step.leg].trip.route : null;
  return (
    <>
      {above && <span aria-hidden className={cn(LANE, 'top-0', above.dots ? (end ? 'h-1' : 'h-2') : 'h-4', above.className)} style={above.style} />}
      {below && <span aria-hidden className={cn(LANE, 'bottom-0', below.dots ? (end ? 'top-7' : 'top-6') : 'top-4', below.className)} style={below.style} />}
      {end ? (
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

/** «Camina 320 m», por calles; sin los datos de calles, «Camina ~320 m» (estimado). Sus minutos van en la columna de la derecha. */
function walkStepText(meters: number, streets: boolean): string {
  return `Camina ${streets ? '' : '~'}${walkMeters(meters)}`;
}

/** La columna de la derecha del paso a paso: lo que dura cada trecho (o la hora, en las puntas), alineado para sumarlo de una mirada. */
const STEP_SIDE = 'shrink-0 whitespace-nowrap tabular-nums';

/**
 * Un paso del pase, con su trecho de línea a la izquierda y, a la derecha,
 * lo que dura (caminar, esperar, ir arriba) o la hora (en A y en B, con
 * «Salir a las» o «Llegar a las»). Lo que lleva a otra parte se toca en su
 * fila: un trecho a pie, al mapa; un paradero, a su ficha; una micro, a su
 * recorrido. `next`: la próxima pasada por la primera subida (null si la
 * espera ya dice cuál o contradiría a la medida).
 */
function JourneyStepItem({
  journey,
  steps,
  index,
  streets,
  next,
  ends,
  tacos,
  guide,
  onShowWalk,
  onSelectRoute,
  onSelectStop,
}: {
  journey: Journey;
  steps: readonly JourneyStep[];
  index: number;
  /** Con «Ir» en esta opción: lo hecho (atenuado) y lo de ahora (resaltado). */
  guide: 'done' | 'now' | null;
  streets: boolean;
  next: string | null;
  /** A qué hora se sale de A y se llega a B; null con «Ahora» o sin minutos. */
  ends: { leave: string; arrive: string } | null;
  /** Los tacos fuera de lo común que cruza la micro de cada tramo (con «Ahora»). */
  tacos: readonly (readonly Taco[])[];
  /** Lleva el mapa al trecho a pie N (contados en orden en el pase). */
  onShowWalk: (index: number) => void;
  onSelectRoute: PlannerPanelProps['onSelectRoute'];
  onSelectStop: PlannerPanelProps['onSelectStop'];
}) {
  const step = steps[index];
  const detail = (text: ReactNode) => <span className="block text-detalle text-muted-foreground">{text}</span>;
  /** Lo que se hace y, a la derecha, lo que dura. */
  const row = (main: ReactNode, side: ReactNode = null) => (
    <span className="flex items-baseline justify-between gap-3">
      <span className="min-w-0">{main}</span>
      {side != null && <span className={STEP_SIDE}>{side}</span>}
    </span>
  );
  /** «Sube en …», «Cambia en …», «Baja en …»: el paradero abre su ficha (llegadas en vivo arriba y «Más tarde» debajo). */
  const stopRow = (verb: string, route: Route, stop: { id: string; name: string }) => {
    const text = `${verb} ${stopName(route, stop.name)}`;
    return (
      <button
        type="button"
        className="group inline-flex max-w-full items-center gap-1 rounded-sm text-left focus-ring"
        // El nombre empieza con lo que se lee en la fila, tal cual, como el de un trecho a pie.
        aria-label={`${text}: ver ${route.type === 'biotren' ? 'la estación' : 'el paradero'}`}
        data-planner-stop-step={stop.id}
        onClick={() => onSelectStop(stop.id)}
      >
        <span className="min-w-0 group-hover:underline">{text}</span>
        <ChevronRight aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
      </button>
    );
  };
  let content: ReactNode;
  switch (step.kind) {
    case 'start':
      content = row(<span className="font-medium">{ends ? 'Sales de A' : 'Desde A'}</span>, ends && <span data-planner-pass-leave>{ends.leave}</span>);
      break;
    case 'end':
      content = row(<span className="font-medium">Llegas a B</span>, ends && <span data-planner-pass-arrive>{ends.arrive}</span>);
      break;
    case 'walk': {
      // El trecho N del pase es el N del mapa (journeyGeometry los cuenta igual).
      const walk = steps.slice(0, index).filter((candidate) => candidate.kind === 'walk').length;
      const text = walkStepText(step.meters, streets);
      const minutes = `${walkingMinutes(step.meters)} min`;
      // Toda la fila lleva el mapa al trecho: los metros a la izquierda y los minutos en su columna.
      content = (
        <button
          type="button"
          className="group flex w-full items-baseline justify-between gap-3 rounded-sm text-left focus-ring"
          // El nombre empieza con lo que se lee en la fila, tal cual (quien dicta «Camina 350 m 5 min» la activa).
          aria-label={`${text} ${minutes}: ver en el mapa`}
          data-planner-walk-step={walk}
          onClick={() => onShowWalk(walk)}
        >
          <span className="inline-flex min-w-0 items-center gap-1 group-hover:underline">
            {text}
            <MapPin aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
          </span>{' '}
          <span className={STEP_SIDE}>{minutes}</span>
        </button>
      );
      break;
    }
    case 'board': {
      const { trip } = journey.legs[step.leg];
      content = (
        <>
          {stopRow('Sube en', trip.route, trip.board)}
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
          {stopRow('Cambia en', before.route, before.alight)}
          {detail('y sube ahí mismo')}
        </>
      );
      break;
    }
    case 'alight': {
      const { trip } = journey.legs[step.leg];
      content = (
        <>
          {stopRow('Baja en', trip.route, trip.alight)}
          {steps[index + 1]?.kind === 'end' && detail('junto a B')}
        </>
      );
      break;
    }
    case 'wait': {
      const { main, chips, live, stalledMin } = waitText(journey.legs[step.leg]);
      content = (
        <>
          {row('Espera', main ?? <span className="text-muted-foreground">{stalledMin != null ? 'no se sabe' : 'sin medir'}</span>)}
          {/* La línea no pasa ahora: su espera de siempre no vale. */}
          {stalledMin != null && (
            <span className="flex items-center gap-1 text-detalle font-medium text-stale" data-planner-no-pass={stalledMin}>
              <AlertTriangle aria-hidden className="size-3.5 shrink-0" />
              <RouteBadge code={legCode(journey.legs[step.leg])} color={journey.legs[step.leg].trip.route.color} size="sm" />
              <span>{noPassIn(stalledMin)}</span>
            </span>
          )}
          {/* La micro anunciada que se alcanza: en verde y con el símbolo de en vivo, como en la fila. */}
          {live && (
            <span className="flex items-center gap-1 text-detalle font-medium text-live" data-planner-pass-live>
              <Pictogram kind="en-vivo" className="size-3.5 shrink-0" />
              <RouteBadge code={live.code} color={liveColorOf(journey.legs[step.leg], live.code)} size="sm" />
              <span>
                {passIn(live)}
                <span className="sr-only">, en vivo</span>
              </span>
            </span>
          )}
          <StepChips chips={chips} data-planner-wait-chips="" />
        </>
      );
      break;
    }
    case 'ride': {
      const leg = journey.legs[step.leg];
      const { trip } = leg;
      const legTime = leg.measured ? leg.time : null;
      // «sin medición» distingue a esta micro de las que sí traen minutos; si ninguna los trae, ya lo dice la fila de la opción.
      const unmeasured = journey.legs.some((other) => other.measured && other.time) ? 'sin medición' : null;
      const minutes = legTime ? rideMinutes(legTime) : unmeasured;
      const code = directionCode(trip.route, trip.directionId);
      const others = alsoLabel(leg.also);
      const slower = slowerLabel(leg.slower);
      content = (
        <>
          {/* Toda la fila abre el recorrido de esa micro, en su sentido. */}
          <button
            type="button"
            className="group flex w-full items-baseline justify-between gap-3 rounded-sm text-left focus-ring"
            aria-label={`${code} a ${trip.destination}${minutes ? ` ${minutes}` : ''}: ver el recorrido`}
            data-planner-ride-step={step.leg}
            onClick={() => onSelectRoute(trip.route.id, trip.directionId ?? undefined)}
          >
            {/* Los espacios entre las piezas: el nombre accesible empieza con lo que se lee, tal cual (axe lo compara). */}
            <span className="inline-flex min-w-0 flex-wrap items-center gap-x-1.5">
              <RouteBadge code={code} color={trip.route.color} size="sm" />{' '}
              <span className="group-hover:underline">a {trip.destination}</span>
              <ChevronRight aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
            </span>{' '}
            {minutes && <span className={cn(STEP_SIDE, !legTime && 'text-muted-foreground')}>{minutes}</span>}
          </button>
          {detail(rideText(trip))}
          <StepChips chips={[legTime && todayChip(legTime), legTime && rideSource(legTime)]} data-planner-ride-chips="" />
          {/* Los tacos fuera de lo común por donde va: dónde, como en la ficha de avisos. */}
          <LegTacos tacos={tacos[step.leg]} />
          {others && detail(others)}
          {slower && detail(slower)}
        </>
      );
      break;
    }
  }
  return (
    <li
      className={cn('grid grid-cols-[1.25rem_minmax(0,1fr)] gap-x-2', guide === 'done' && 'opacity-50')}
      data-step={step.kind}
      data-guide-step={guide ?? undefined}
      aria-current={guide === 'now' ? 'step' : undefined}
    >
      <span className="relative">
        <StepRail journey={journey} steps={steps} index={index} />
      </span>
      {/* Lo de ahora, con «Ir»: la fila en el fondo de lo elegido, como la opción abierta. */}
      <div className={cn('min-w-0 py-1.5 text-cuerpo leading-5', guide === 'now' && '-mx-1.5 rounded-md bg-accent px-1.5')}>{content}</div>
    </li>
  );
}

/** «Adulto $580 · persona mayor $290»: los montos de los otros pasajeros, con lo publicado para ese pasaje. */
function otherFares(amounts: FareAmounts, kind: FareKind): string | null {
  const text = KIND_OPTIONS.filter((option) => option.value !== kind && amounts[option.value] != null)
    .map((option) => `${KIND_NOUN[option.value]} ${formatClp(amounts[option.value] as number)}`)
    .join(' · ');
  return text ? capitalize(text) : null;
}

/** Con qué se paga un pasaje, en sus insignias: la 41C, la L1 o L2 y L1 (un solo pasaje en el Biotrén). */
function PartBadges({ journey, part }: { journey: Journey; part: TripFarePart }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-1">
      {part.legs.map((i) => {
        const { trip } = journey.legs[i];
        return <RouteBadge key={i} code={directionCode(trip.route, trip.directionId)} color={trip.route.color} size="sm" />;
      })}
    </span>
  );
}

/** Un pasaje sin monto que depende del tramo: Lota (sin tarifa única) y un tramo de Tomé que no llega a Tomé. */
function byStretch(part: TripFarePart, journey: Journey, phase: BusPaymentPhase): boolean {
  return part.system === 'tome' || routeFare(journey.legs[part.legs[0]].trip.route, phase).value === 'Sin tarifa única';
}

/**
 * Un pasaje de una combinación, junto a la insignia de su línea: «$580»; sin
 * monto, «según el tramo» (302), «tarifa propia» (la ficha de la línea dice
 * por qué) o, si solo falta el de ese pasajero, «sin monto para estudiante
 * con TNE».
 */
function partFare(journey: Journey, part: TripFarePart, kind: FareKind, phase: BusPaymentPhase): string {
  const amount = part.amounts[kind];
  return amount != null
    ? formatClp(amount)
    : part.amounts.adult != null
      ? `sin monto para ${KIND_NOUN[kind]}`
      : byStretch(part, journey, phase)
        ? 'según el tramo'
        : 'tarifa propia';
}

/**
 * Los pasajes del pasajero elegido, solo si la fila de arriba no los dice
 * enteros: un pasaje con su monto ya va ahí (y el selector «Pasaje» dice de
 * quién). Sin monto publicado, qué dice la ficha y los de los otros
 * pasajeros; con varios pasajes, cada uno junto a la insignia de su línea y
 * cuántos son en chips; el Biotrén con combinación, «un solo pasaje».
 */
function FareRow({ journey, fareKind, phase }: { journey: Journey; fareKind: FareKind; phase: BusPaymentPhase }) {
  const { parts } = journey.fare;
  const integrated = parts.some((part) => part.legs.length > 1);
  const chips = (
    <span className="mt-1 flex flex-wrap justify-end gap-1">
      {parts.length > 1 && (
        <>
          <StatusChip tone="muted">{parts.length} pasajes</StatusChip>
          <StatusChip tone="muted">sin transbordo</StatusChip>
        </>
      )}
      {integrated && <StatusChip tone="muted">L2 con L1, un solo pasaje</StatusChip>}
    </span>
  );
  if (parts.length === 1) {
    const [part] = parts;
    const route = journey.legs[part.legs[0]].trip.route;
    const amount = part.amounts[fareKind];
    if (amount != null && !integrated) return null;
    const fare = routeFare(route, phase);
    // El selector «Pasaje» ya cambia el monto: los de los demás solo si el elegido no tiene uno publicado.
    const others = amount == null && part.amounts.adult != null ? otherFares(part.amounts, fareKind) : null;
    return (
      <dl className="text-cuerpo leading-5">
        <PassRow label="Tarifa" icon={<Pictogram kind="tarjeta" />}>
          <span data-planner-pass-fare>
            {amount != null ? (
              <span className="inline-flex items-center gap-1.5">
                <PartBadges journey={journey} part={part} />
                {formatClp(amount)}
              </span>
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
          {integrated && chips}
        </PassRow>
      </dl>
    );
  }
  return (
    <dl className="text-cuerpo leading-5">
      <PassRow label="Tarifa" icon={<Pictogram kind="tarjeta" />}>
        {/* Cada pasaje en su renglón, con la insignia de su línea a la izquierda del monto. */}
        <span className="flex flex-col items-end gap-1" data-planner-pass-fare>
          {parts.map((part) => (
            <span key={part.legs.join('-')} className="inline-flex items-center gap-1.5" data-planner-fare-part>
              <PartBadges journey={journey} part={part} />
              {partFare(journey, part, fareKind, phase)}
            </span>
          ))}
        </span>
        {chips}
      </PassRow>
    </dl>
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
            Eligiendo en el mapa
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
  onFoot,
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
  /** Ir todo a pie, si conviene tanto como una opción o más (`JourneyPlan.onFoot`). */
  onFoot: { meters: number; minutes: number } | null;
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
  // Las que irían directo pero no sirven: sus insignias y por qué, en un chip (una línea no va escrita en una oración).
  const blocked = <DirectButNot notRunning={notRunning} skipping={skipping} bypassing={bypassing} hour={hour} />;
  // A y B no se mandan a ningún servicio: es la línea recta por lo que se rodea en la red, por eso «~».
  const foot = onFoot && <OnFoot best={count === 0} meters={onFoot.meters} minutes={onFoot.minutes} />;
  if (count === 0) {
    // Los topes de la búsqueda (hasta cuántas micros, cuánto se camina) los dice «Sobre estos datos», no este aviso.
    const what = onFoot ? null : linesOnMap === 0 && !searchAll ? 'Ninguna línea en el mapa.' : `Sin opciones ${searchAll ? `a ${hour}` : `en ${pool}`}.`;
    return (
      <Notice className="mb-2">
        <span className="block space-y-1.5" data-planner-none>
          {foot ?? <span className="block">{what}</span>}
          {blocked}
        </span>{' '}
        {!searchAll && toggle}
      </Notice>
    );
  }
  const direct = journeys.some((journey) => journey.legs.length === 1);
  return (
    <>
      {!direct && (
        <Notice className="mb-2">
          <span data-planner-no-direct>
            Sin micro directa{searchAll ? '' : ' en el mapa'}: {changesPhrase(journeys)}.
          </span>
        </Notice>
      )}
      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-nota text-muted-foreground">
        <span data-planner-count>
          {count} {count === 1 ? 'opción' : 'opciones'} en {pool}
        </span>
        {toggle}
      </div>
      {foot && <div className="mb-1.5">{foot}</div>}
      {blocked && <div className="mb-1.5">{blocked}</div>}
    </>
  );
}

/** «Todo a pie 18 min ~1,3 km» con el peatón; sin ninguna opción, «Mejor todo a pie». */
function OnFoot({ best, meters, minutes }: { best: boolean; meters: number; minutes: number }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-x-1.5 text-nota text-muted-foreground" data-planner-on-foot>
      <Pictogram kind="peaton" className="size-3.5 shrink-0" />
      <span>{best ? 'Mejor todo a pie' : 'Todo a pie'}</span>
      <span className="font-semibold tabular-nums text-foreground">{minutes} min</span>
      <span className="tabular-nums">~{walkMeters(meters)}</span>
    </span>
  );
}

/**
 * Las líneas que van de A a B sin cambiar pero no sirven ahora, una fila por
 * motivo: sus insignias (las primeras y «+N») y un chip con el porqué. Sin
 * ninguna, nada.
 */
function DirectButNot({
  notRunning,
  skipping,
  bypassing,
  hour,
}: {
  notRunning: readonly Route[];
  skipping: readonly Route[];
  bypassing: readonly Route[];
  hour: string;
}) {
  const rows = [
    {
      key: 'not-running',
      routes: notRunning,
      chip: (
        <StatusChip tone="muted" icon={<Moon aria-hidden />}>
          {notRunning.length === 1 ? 'no corre' : 'no corren'} a {hour}
        </StatusChip>
      ),
    },
    {
      key: 'skipping',
      routes: skipping,
      chip: (
        <StatusChip tone="stale" icon={<AlertTriangle aria-hidden />}>
          {skipping.length === 1 ? 'desviada hoy' : 'desviadas hoy'}
        </StatusChip>
      ),
    },
    {
      key: 'bypassing',
      routes: bypassing,
      chip: (
        <StatusChip tone="stale" icon={<AlertTriangle aria-hidden />}>
          {bypassing.length === 1 ? 'va por otra calle' : 'van por otra calle'}
        </StatusChip>
      ),
    },
  ].filter((row) => row.routes.length > 0);
  if (rows.length === 0) return null;
  return (
    <span className="block space-y-1 text-nota text-muted-foreground" data-planner-direct-not>
      <span className="block">Directas de A a B:</span>
      {rows.map((row) => (
        <span key={row.key} className="flex flex-wrap items-center gap-1" {...{ [`data-planner-${row.key}`]: row.routes.length }}>
          <SmallBadges routes={row.routes.map((route) => ({ code: route.code, color: route.color }))} />
          {row.chip}
        </span>
      ))}
    </span>
  );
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
          <Notice>Calculando…</Notice>
        </div>
      )}

      {error && !loading && <Notice tone="danger">{error}</Notice>}

      {midpoint && !loading && (
        // El punto medio parte el trazado en dos mitades iguales: una sola casilla para las dos.
        <div className="grid grid-cols-3 gap-2">
          <StatTile compact label="De A a B" value={formatDistanceMeters(midpoint.distanceMeters)} />
          <StatTile compact label="A pie" value={formatDurationSeconds(midpoint.durationSeconds)} />
          <StatTile compact label="Al punto medio" value={formatDistanceMeters(midpoint.distanceFromAMeters)} />
        </div>
      )}
    </section>
  );
}
