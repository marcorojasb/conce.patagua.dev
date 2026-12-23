// Isla de «Ir», primera en la columna sobre el mapa: la etapa del viaje en que
// vas, en grande y con su pictograma (camina, espera, ve arriba, bájate), lo
// que queda en cifras y, mientras caminas al paradero o esperas, las micros
// de tu tramo que vienen en vivo. Abajo, la tira del viaje entero con tu marca
// y ‹ › para pasar de etapa a mano. Con la bajada cerca se invierte y avisa una
// vez (role="alert", con la vibración del módulo). Tocarla centra el mapa en
// ti. El estado vive en src/lib/trip-guide.ts.

import { useMemo, type CSSProperties, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { Pictogram } from '@/components/brand/pictogram';
import { RouteBadge } from '@/components/route-badge';
import { IslandPasses, islandPasses } from '@/components/stop-island';
import { ROUTES, useRoutesVersion } from '@/data/routes';
import { useAppMinutesCorrection } from '@/hooks/use-app-minutes-correction';
import { useClock } from '@/hooks/use-clock';
import type { LiveArrivalsSnapshot } from '@/hooks/use-live-arrivals';
import { setMyLocationFollow, startMyLocation } from '@/lib/my-location';
import { walkingMinutes } from '@/lib/nearby';
import { routeColorVars } from '@/lib/route-colors';
import { stepTripGuide, stopTripGuide, type GuideLeg, type GuideStage, type TripGuide } from '@/lib/trip-guide';
import { cn } from '@/lib/utils';
import { indexLiveServices, LIVE_CLOCK_TICK_MS, liveStopCode, liveView } from '@/realtime/live-arrivals';

/** Las micros de tu tramo que se muestran. */
const PASSES_SHOWN = 2;

/** «250 m», «1,2 km» (con espacio que no parte): a 10 m, que el GPS del teléfono no da más. */
export function guideMeters(meters: number): string {
  const rounded = Math.round(meters / 10) * 10;
  return rounded < 1_000 ? `${rounded}\u00a0m` : `${(meters / 1_000).toFixed(1).replace('.', ',')}\u00a0km`;
}

function stopsText(n: number): string {
  return n === 1 ? 'falta 1 parada' : `faltan ${n} paradas`;
}

/** «Ignacio Díaz esq. Juan Macaya»; en el Biotrén, «la estación Coronel». */
function placeName(leg: GuideLeg, stop: 'board' | 'alight'): string {
  return leg.mode === 'biotren' ? `la estación ${leg[stop].name}` : leg[stop].name;
}

function clockOf(minuteOfDay: number): string {
  const m = ((Math.round(minuteOfDay) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

function stageOf(guide: TripGuide): GuideStage {
  return guide.stages[guide.stage];
}

/** El tramo de la etapa (null caminando a B). */
function legOf(guide: TripGuide): GuideLeg | null {
  return guide.trip.legs[stageOf(guide).leg] ?? null;
}

/** La instrucción: qué haces ahora, con el lugar. */
export function guideTitle(guide: TripGuide): string {
  const stage = stageOf(guide);
  const leg = legOf(guide);
  if (guide.phase === 'done') return 'Llegaste a B';
  if (!leg) return 'Camina a B';
  if (stage.kind === 'walk') return `Camina a ${placeName(leg, 'board')}`;
  if (stage.kind === 'wait') return `Espera en ${placeName(leg, 'board')}`;
  if (guide.phase === 'arrived') return `Llegaste a ${placeName(leg, 'alight')}`;
  if (guide.phase === 'near') return guide.stopsLeft != null && guide.stopsLeft > 1 ? `Bajas en ${guide.stopsLeft} paradas` : 'Bájate en la próxima';
  return `Bajas en ${placeName(leg, 'alight')}`;
}

/** Lo que dice la ubicación cuando no sirve para contar (sin ella, igual se sigue a mano). */
function locationText(guide: TripGuide): string | null {
  switch (guide.phase) {
    case 'locating':
      return 'Buscando tu ubicación';
    case 'no-location':
      return guide.locationError === 'unsupported' ? 'Sin ubicación en este navegador' : guide.locationError ? 'Sin acceso a tu ubicación' : 'Ubicación apagada';
    case 'imprecise':
      return 'Ubicación imprecisa';
    case 'lost':
      return 'Fuera del recorrido';
    default:
      return null;
  }
}

/** Lo que queda de la etapa en cifras: a pie, metros y minutos; arriba, paradas y metros. */
export function guideFigures(guide: TripGuide): string | null {
  const stage = stageOf(guide);
  const leg = legOf(guide);
  if (guide.phase === 'done') return null;
  if (stage.kind === 'walk') {
    const meters = guide.metersLeft ?? stage.meters;
    return `${guideMeters(meters)} · ${walkingMinutes(meters)} min`;
  }
  if (stage.kind === 'wait' || !leg) return null;
  if (guide.phase === 'arrived') {
    const next = guide.stages[guide.stage + 1];
    if (!next) return 'Fin del viaje';
    const nextLeg = guide.trip.legs[next.leg];
    if (next.kind === 'walk') return nextLeg ? `Camina a ${placeName(nextLeg, 'board')}` : 'Camina a B';
    return nextLeg ? `Sube en ${placeName(nextLeg, 'board')}` : null;
  }
  if (guide.phase === 'near') return `${placeName(leg, 'alight')}${guide.metersLeft != null ? ` · ${guideMeters(guide.metersLeft)}` : ''}`;
  if (guide.phase === 'going' && guide.stopsLeft != null && guide.metersLeft != null) return `${stopsText(guide.stopsLeft)} · ${guideMeters(guide.metersLeft)}`;
  // Sin ubicarte en el recorrido: lo que dice el pase del tramo entero.
  return `${leg.stops === 1 ? '1 parada' : `${leg.stops} paradas`} · ${guideMeters(leg.km * 1_000)}`;
}

/** Lo que se anuncia sin interrumpir: cambia con cada etapa, parada o minuto a pie, no con cada metro. */
function statusText(guide: TripGuide): string {
  const stage = stageOf(guide);
  if (guide.phase === 'near') return '';
  if (stage.kind === 'ride' && guide.phase === 'going' && guide.stopsLeft != null) return `${guideTitle(guide)}: ${stopsText(guide.stopsLeft)}`;
  if (stage.kind === 'walk' && guide.phase === 'going' && guide.metersLeft != null) return `${guideTitle(guide)}: ${walkingMinutes(guide.metersLeft)} min`;
  const figures = guideFigures(guide);
  return [guideTitle(guide), figures].filter(Boolean).join('. ');
}

/** El pictograma de la etapa: a pie, el paradero, el medio del tramo o la B del destino. */
function StageIcon({ guide, inverted }: { guide: TripGuide; inverted: boolean }) {
  const stage = stageOf(guide);
  const leg = legOf(guide);
  if (guide.phase === 'done' || (stage.kind === 'walk' && !leg && guide.phase === 'arrived')) {
    return (
      <span aria-hidden className="mt-px inline-flex size-[18px] shrink-0 items-center justify-center rounded-full bg-destination text-nota font-semibold text-white">
        B
      </span>
    );
  }
  const kind = stage.kind === 'walk' ? 'peaton' : stage.kind === 'wait' ? 'paradero' : (leg?.mode ?? 'micro');
  return <Pictogram kind={kind} className={cn('mt-px size-[18px] shrink-0', inverted ? 'text-background' : 'text-foreground')} />;
}

/**
 * Las micros de tu tramo que vienen al paradero, en vivo (el mismo dato que
 * su ficha y Cerca de ti); sin ellas, la salida con horario o cada cuánto pasa.
 */
function GuideArrivals({ leg, live, reachMin }: { leg: GuideLeg; live: LiveArrivalsSnapshot; reachMin: number | null }) {
  const now = useClock(LIVE_CLOCK_TICK_MS);
  const routesVersion = useRoutesVersion();
  const services = useMemo(() => {
    void routesVersion;
    return indexLiveServices(ROUTES);
  }, [routesVersion]);
  // Las del paradero de la subida (con la ficha de otro abierta, el visor consulta ese).
  const ours = live.stopCode != null && live.stopCode === liveStopCode(leg.board.id);
  const correct = useAppMinutesCorrection(ours ? leg.board.id : null, services);
  const view = ours ? liveView(live.state, now, live.loading, correct) : null;
  const ids = useMemo(() => new Set(leg.routeIds), [leg.routeIds]);
  const mine =
    view && (view.kind === 'live' || view.kind === 'stale')
      ? view.arrivals.filter((arrival) => {
          const id = services.get(arrival.route)?.route.id;
          return id != null && ids.has(id);
        })
      : [];
  if (mine.length > 0) {
    const stale = view?.kind === 'stale';
    return (
      <span className="flex items-center gap-1.5" data-guide-live={stale ? 'stale' : 'live'}>
        <Pictogram kind={stale ? 'dato-viejo' : 'en-vivo'} className={cn('size-3.5 shrink-0', stale ? 'text-stale' : 'text-live')} />
        <IslandPasses passes={islandPasses(mine, services, now, PASSES_SHOWN)} stale={stale} reachMin={reachMin} />
      </span>
    );
  }
  const plan = leg.departure != null ? `sale ${clockOf(leg.departure)}` : leg.headwayMin != null ? `cada ~${Math.max(1, Math.round(leg.headwayMin))} min` : null;
  if (!plan) return null;
  return (
    <span className="flex items-center gap-1.5 text-detalle leading-5 text-muted-foreground" data-guide-live="plan">
      <Pictogram kind="horario" className="size-3.5 shrink-0" />
      <RouteBadge size="sm" code={leg.code} color={leg.color} />
      <span className="tabular-nums">{plan}</span>
    </span>
  );
}

/** «[30Q] a Higueras o [70KH] [50SU]»: con qué subes. */
function LegBadges({ leg, children }: { leg: GuideLeg; children?: ReactNode }) {
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-detalle leading-5">
      <RouteBadge size="sm" code={leg.code} color={leg.color} />
      {children ?? (
        <>
          <span>a {leg.destination}</span>
          {leg.others.length > 0 && (
            <span className="inline-flex flex-wrap items-center gap-1">
              o
              {leg.others.slice(0, 2).map((other) => (
                <RouteBadge key={other.code} size="sm" code={other.code} color={other.color} />
              ))}
              {leg.others.length > 2 && <span className="tabular-nums">+{leg.others.length - 2}</span>}
            </span>
          )}
        </>
      )}
    </span>
  );
}

/** Dónde vas dentro de la etapa, de 0 a 1 (para la marca de la tira). */
function stageProgress(guide: TripGuide): number {
  const stage = stageOf(guide);
  if (guide.phase === 'done' || guide.phase === 'arrived') return 1;
  if (guide.metersLeft == null) return 0;
  if (stage.kind === 'walk') return stage.meters > 0 ? Math.min(1, Math.max(0, 1 - guide.metersLeft / stage.meters)) : 0;
  if (stage.kind === 'ride') {
    const leg = guide.trip.legs[stage.leg];
    return leg.km > 0 ? Math.min(1, Math.max(0, 1 - guide.metersLeft / (leg.km * 1_000))) : 0;
  }
  return 0;
}

/**
 * La tira del viaje entero, con los trazos de la barra de la opción (a pie en
 * puntos, la espera en gris, cada micro en su color), cada etapa tan larga
 * como sus minutos (iguales sin minutos medidos), lo hecho apagado y una
 * marca donde vas.
 */
export function GuideStrip({ guide, inverted = false }: { guide: TripGuide; inverted?: boolean }) {
  const weights = guide.trip.minutes ?? guide.stages.map(() => 1);
  const total = weights.reduce((sum, w) => sum + w, 0) || 1;
  const done = guide.phase === 'done';
  const before = weights.slice(0, guide.stage).reduce((sum, w) => sum + w, 0);
  const at = done ? 1 : (before + stageProgress(guide) * (weights[guide.stage] ?? 0)) / total;
  return (
    <span aria-hidden className="relative flex h-3 min-w-0 flex-1 items-center gap-0.5" data-guide-strip={guide.stage}>
      {guide.stages.map((stage, i) => {
        const grow: CSSProperties = { flexGrow: weights[i] ?? 1 };
        const past = done || i < guide.stage;
        const piece = cn('h-1.5 min-w-[6px] basis-0', past && 'opacity-35');
        if (stage.kind === 'walk') return <span key={i} className={cn(piece, 'walk-dots-x')} style={grow} data-strip-piece="walk" />;
        if (stage.kind === 'wait') return <span key={i} className={cn(piece, 'rounded-full bg-muted-foreground/40')} style={grow} data-strip-piece="wait" />;
        const leg = guide.trip.legs[stage.leg];
        return (
          <span
            key={i}
            className={cn(piece, 'rounded-full bg-[var(--route)] dark:bg-[var(--route-dark)]')}
            style={{ ...grow, ...(routeColorVars(leg.color) as CSSProperties) }}
            data-strip-piece="ride"
          />
        );
      })}
      <span
        className={cn(
          'absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px]',
          inverted ? 'border-background bg-foreground' : 'border-foreground bg-background',
        )}
        style={{ left: `${Math.min(100, Math.max(0, at * 100))}%` }}
        data-strip-here
      />
    </span>
  );
}

export function TripGuideIsland({ guide, live }: { guide: TripGuide; live: LiveArrivalsSnapshot }) {
  const stage = stageOf(guide);
  const leg = legOf(guide);
  const inverted = guide.phase === 'near' || guide.phase === 'arrived' || guide.phase === 'done';
  const title = guideTitle(guide);
  const figures = guideFigures(guide);
  const location = locationText(guide);
  // Las micros que vienen: caminando al paradero o esperando en él.
  const boarding = leg && (stage.kind === 'walk' || stage.kind === 'wait') && guide.phase !== 'done' ? leg : null;
  const reachMin = stage.kind === 'walk' && boarding ? walkingMinutes(guide.metersLeft ?? stage.meters) : null;
  const muted = inverted ? 'text-background' : 'text-muted-foreground';
  const iconButton = cn(
    'grid size-8 shrink-0 place-items-center rounded-md transition-colors focus-ring disabled:opacity-40',
    inverted ? 'text-background hover:bg-background/15' : 'text-muted-foreground hover:bg-accent hover:text-foreground',
  );
  return (
    <section
      aria-label="Ir paso a paso"
      data-guide-island={guide.phase}
      data-guide-stage={stage.kind}
      className={cn(
        'surface-control w-[min(20rem,calc(100vw-4.5rem))] text-cuerpo animate-fade-in',
        inverted && 'border-foreground bg-foreground text-background',
      )}
    >
      {/* La × va encima, en la esquina: lo de abajo del título usa todo el ancho. */}
      <div className="relative">
        <button
          type="button"
          onClick={() => {
            // Tocarla te muestra en el mapa (y vuelve a pedir la ubicación si estaba apagada).
            if (guide.phase === 'no-location') startMyLocation(true);
            else setMyLocationFollow(true);
          }}
          className={cn('block w-full min-w-0 space-y-1 rounded-md px-3 pb-1 pt-2 text-left transition-colors focus-ring', inverted ? 'hover:bg-background/15' : 'hover:bg-accent')}
        >
          {/* El nombre del lugar pasa de renglón: nunca se corta. */}
          <span className="flex min-w-0 items-start gap-2 pr-8">
            <StageIcon guide={guide} inverted={inverted} />
            <span className="min-w-0 break-words font-display text-destacado font-semibold leading-5" data-guide-title>
              {title}
            </span>
          </span>
          <span className="block space-y-1 pl-[26px]">
            {stage.kind === 'wait' && leg && guide.phase !== 'done' && <LegBadges leg={leg} />}
            {/* Arriba, la insignia del tramo; al llegar, la de la micro que sigue (al final, ninguna). */}
            {stage.kind === 'ride' && leg && figures && (guide.phase !== 'arrived' || guide.trip.legs[stage.leg + 1]) && (
              <LegBadges leg={guide.phase === 'arrived' ? guide.trip.legs[stage.leg + 1] : leg}>
                <span className={cn('min-w-0 break-words tabular-nums', muted)} data-guide-figures>
                  {figures}
                </span>
              </LegBadges>
            )}
            {stage.kind === 'ride' && figures && guide.phase === 'arrived' && !guide.trip.legs[stage.leg + 1] && (
              <span className={cn('block text-detalle leading-5', muted)} data-guide-figures>
                {figures}
              </span>
            )}
            {stage.kind === 'walk' && figures && (
              <span className={cn('block text-detalle font-medium leading-5 tabular-nums', inverted ? 'text-background' : 'text-foreground')} data-guide-figures>
                {figures}
              </span>
            )}
            {boarding && <GuideArrivals leg={boarding} live={live} reachMin={reachMin} />}
            {location && (
              <span className={cn('block text-nota leading-4', muted)} data-guide-location>
                {location}
              </span>
            )}
          </span>
        </button>
        <button type="button" onClick={stopTripGuide} aria-label="Terminar" title="Terminar" className={cn(iconButton, 'absolute right-1 top-1')}>
          <X className="size-4" />
        </button>
      </div>
      <div className="flex items-center gap-1 px-1 pb-1">
        <button
          type="button"
          onClick={() => stepTripGuide(-1)}
          disabled={guide.stage === 0 && guide.phase !== 'done'}
          aria-label="Etapa anterior"
          title="Etapa anterior"
          className={iconButton}
        >
          <ChevronLeft className="size-4" />
        </button>
        <GuideStrip guide={guide} inverted={inverted} />
        <button
          type="button"
          onClick={() => stepTripGuide(1)}
          disabled={guide.phase === 'done'}
          aria-label="Etapa siguiente"
          title="Etapa siguiente"
          className={iconButton}
        >
          <ChevronRight className="size-4" />
        </button>
      </div>
      <span role="status" className="sr-only">
        {statusText(guide)}
      </span>
      {/* Una vez por bajada: el texto entra al acercarse y no cambia hasta la etapa siguiente. */}
      <span role="alert" className="sr-only">
        {guide.warned && stage.kind === 'ride' && leg ? `Bajas pronto en ${leg.alight.name}` : ''}
      </span>
    </section>
  );
}
