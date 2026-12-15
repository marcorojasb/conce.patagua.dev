// Isla «próxima micro» del paradero seguido, primera en la columna sobre el
// mapa: el nombre y hasta dos pasadas según la fuente en vivo (en verde con
// GPS, con «~» sin GPS, «sale 08:42» si la micro espera en la cabecera y el
// símbolo de accesibilidad si la fuente la da como bus con acceso universal;
// el rayo encima si es eléctrica, SymbolStack).
// Nunca muestra horas del programa: sin micros en vivo lo dice. Con la ficha
// de otro paradero abierta queda «En pausa» (App consulta en vivo un
// paradero a la vez); con la ficha del mismo, App no la muestra.

import { useMemo } from 'react';
import { X } from 'lucide-react';
import { AccessSymbol } from '@/components/access-symbol';
import { SymbolStack } from '@/components/symbol-stack';
import { RouteBadge } from '@/components/route-badge';
import { ROUTES, useRoutesVersion } from '@/data/routes';
import { useClock } from '@/hooks/use-clock';
import { useAppMinutesCorrection } from '@/hooks/use-app-minutes-correction';
import { useLiveLines } from '@/hooks/use-live-lines';
import type { LiveArrivalsSnapshot } from '@/hooks/use-live-arrivals';
import { touchFollowedStop, unfollowStop } from '@/lib/followed-stop';
import { cn } from '@/lib/utils';
import {
  departureLabel,
  formatDistance,
  indexLiveServices,
  LIVE_CLOCK_TICK_MS,
  liveServiceLabel,
  liveServiceLook,
  liveStopCode,
  liveView,
  minutesUntil,
  type LiveArrival,
  type LiveLineLook,
  type LiveServiceMatch,
} from '@/realtime/live-arrivals';
import type { StopWithRoutes } from '@/types/transport';
import { ElectricSymbol, Pictogram } from '@/components/brand/pictogram';

const PASSES_SHOWN = 2;
const NEUTRAL_COLOR = '#71717a';
/** La primera micro a esta distancia o menos se anuncia a cada minuto. */
const ANNOUNCE_WITHIN_MIN = 3;

interface Props {
  stop: StopWithRoutes;
  /** La ficha de otro paradero está abierta: no se consulta este. */
  paused: boolean;
  live: LiveArrivalsSnapshot;
  onOpen: (stopId: string) => void;
}

/** Una micro que viene, como la muestran las islas: su insignia y sus minutos (o «sale 08:42»). */
export interface IslandPass {
  code: string;
  color: string;
  arrival: LiveArrival;
  minutes: number;
  departure: string | null;
  /** La fuente la da como bus con acceso universal. */
  universal: boolean;
  /** Eléctrica (su modelo en el registro o la fuente). */
  electric: boolean;
}

export type StopIslandState = 'paused' | 'loading' | 'live' | 'stale' | 'empty' | 'down';

export function StopIsland({ stop, paused, live, onOpen }: Props) {
  const now = useClock(LIVE_CLOCK_TICK_MS);
  const routesVersion = useRoutesVersion();
  const services = useMemo(() => {
    void routesVersion;
    return indexLiveServices(ROUTES);
  }, [routesVersion]);
  const lines = useLiveLines();

  // El dato en vivo es de este paradero solo si App lo está consultando.
  const ours = !paused && live.stopCode != null && live.stopCode === liveStopCode(stop.id);
  const correct = useAppMinutesCorrection(ours ? stop.id : null, services);
  const view = ours ? liveView(live.state, now, live.loading, correct) : null;
  let state: StopIslandState;
  if (paused) state = 'paused';
  else if (!view || view.kind === 'loading') state = 'loading';
  else if (view.kind === 'live' || view.kind === 'stale') state = view.kind;
  else if (view.kind === 'down' || view.kind === 'unconfigured') state = 'down';
  else state = 'empty';

  const passes = view && (state === 'live' || state === 'stale') ? islandPasses(view.arrivals, services, now, PASSES_SHOWN, lines) : [];

  // Lo que se anuncia: la línea de la primera micro, y sus minutos solo
  // cuando está a 3 o menos. Así el lector de pantalla no repite cada tic.
  const first = passes[0];
  const firstLine = first ? `${first.code}${first.universal ? ' con acceso universal' : ''}` : '';
  // Sin minutos (la ve solo el GPS, sin velocidad medida) no se anuncian los que solo ordenan.
  const firstUntimed = first != null && first.arrival.unlisted === true && first.arrival.gps?.timed === false;
  const announcement = first
    ? first.departure
      ? `${stop.name}: próxima ${firstLine}, ${first.departure}`
      : !firstUntimed && first.minutes <= ANNOUNCE_WITHIN_MIN
        ? `${stop.name}: ${firstLine} ${first.minutes === 0 ? 'llegando' : `en ${first.minutes} min`}`
        : `${stop.name}: próxima ${firstLine}`
    : STATE_TEXT[state]
      ? `${stop.name}: ${STATE_TEXT[state]}`
      : '';

  return (
    <section
      aria-label={`Paradero seguido: ${stop.name}`}
      data-stop-island={state}
      className="surface-control flex w-[min(20rem,calc(100vw-4.5rem))] items-stretch text-cuerpo animate-fade-in"
    >
      <button
        type="button"
        onClick={() => {
          touchFollowedStop();
          onOpen(stop.id);
        }}
        className="min-w-0 flex-1 rounded-md px-3 py-1.5 text-left transition-colors hover:bg-accent focus-ring"
      >
        <span className="flex min-w-0 items-center gap-1.5">
          <Pictogram
            kind={state === 'stale' ? 'dato-viejo' : 'en-vivo'}
            className={cn('size-3 shrink-0', state === 'live' ? 'text-live' : state === 'stale' ? 'text-stale' : 'text-muted-foreground')}
          />
          <span className="truncate font-medium" title={stop.name}>
            {stop.name}
          </span>
        </span>
        <IslandLine state={state} passes={passes} />
      </button>
      <button
        type="button"
        onClick={unfollowStop}
        aria-label={`Dejar de seguir ${stop.name}`}
        title="Dejar de seguir"
        className="grid w-10 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-ring md:w-8"
      >
        <X className="size-4" />
      </button>
      <span role="status" className="sr-only">
        {announcement}
      </span>
    </section>
  );
}

/**
 * Las primeras `limit` micros que vienen, en el orden del dato: una que espera
 * en la cabecera va según su salida, no según sus minutos de llegada, que no
 * valen hasta que sale.
 */
/** Sin líneas que pintar: las micros del viaje del planificador son siempre de recorridos conocidos. */
const NO_LINES: ReadonlyMap<string, LiveLineLook> = new Map();

export function islandPasses(
  arrivals: readonly LiveArrival[],
  services: ReadonlyMap<string, LiveServiceMatch>,
  now: number,
  limit: number,
  lines: ReadonlyMap<string, LiveLineLook> = NO_LINES,
): IslandPass[] {
  return arrivals.slice(0, limit).map((arrival) => {
    const match = services.get(arrival.route);
    return {
      code: liveServiceLabel(arrival.route, match),
      // Una línea que el visor aún no tiene va con el color de su línea o su empresa, no en gris.
      color: liveServiceLook(arrival.route, match, lines)?.color ?? NEUTRAL_COLOR,
      arrival,
      minutes: minutesUntil(arrival, now),
      departure: departureLabel(arrival, now),
      universal: arrival.universalAccess,
      electric: arrival.electric,
    };
  });
}

const STATE_TEXT: Partial<Record<StopIslandState, string>> = {
  paused: 'En pausa',
  empty: 'Sin micros con GPS ahora',
  down: 'Llegadas en vivo no disponibles',
};

// Todo en <span>: va dentro del botón de la isla, que solo admite texto en línea.
function IslandLine({ state, passes }: { state: StopIslandState; passes: IslandPass[] }) {
  if (state === 'loading') {
    return (
      <span className="mt-1 block h-4 w-36 animate-shimmer rounded-md bg-[linear-gradient(110deg,hsl(var(--muted))_8%,hsl(var(--muted-foreground)/0.15)_18%,hsl(var(--muted))_33%)] bg-[length:200%_100%] motion-reduce:animate-none">
        <span className="sr-only">Consultando micros en camino</span>
      </span>
    );
  }
  if (passes.length === 0) {
    return <span className="mt-0.5 block text-detalle text-muted-foreground">{STATE_TEXT[state] ?? STATE_TEXT.empty}</span>;
  }
  return <IslandPasses passes={passes} stale={state === 'stale'} className="mt-0.5" />;
}

/**
 * Las micros que vienen, en una fila: insignia y minutos, en verde las con
 * GPS. Con `reachMin` (lo que te falta a pie hasta el paradero), las que pasan
 * antes de que llegues van en gris: esa no la alcanzas.
 */
export function IslandPasses({
  passes,
  stale,
  reachMin = null,
  className,
}: {
  passes: readonly IslandPass[];
  stale: boolean;
  reachMin?: number | null;
  className?: string;
}) {
  return (
    <span className={cn('flex flex-wrap items-center gap-x-1.5 text-detalle leading-5', className)} data-island-passes>
      {passes.map(({ code, color, arrival, minutes, departure, universal, electric }, i) => {
        // Minutos que estima el visor con su GPS; una que la fuente no anuncia y sin velocidad medida, su distancia.
        const byVisor = arrival.gps?.timed === true;
        const untimed = arrival.unlisted === true && arrival.gps != null && !arrival.gps.timed;
        const gps = !departure && arrival.realtime && !untimed;
        const missed = reachMin != null && !departure && !untimed && minutes < reachMin;
        const label =
          departure ??
          (untimed && arrival.gps
            ? formatDistance(arrival.gps.alongM)
            : `${gps ? '' : '~'}${minutes === 0 ? 'ahora' : `${minutes} min`}`);
        return (
          <span
            key={`${code}-${arrival.arrivalAt}-${arrival.tripId ?? arrival.plate ?? i}`}
            className={cn('inline-flex items-center gap-1 whitespace-nowrap', missed && 'opacity-50')}
            data-missed={missed || undefined}
          >
            {i > 0 && (
              <span aria-hidden className="mr-0.5 text-muted-foreground">
                ·
              </span>
            )}
            <RouteBadge size="sm" code={code} color={color} />
            <span
              data-realtime={departure ? 'waiting' : untimed ? 'gps-distance' : gps ? 'gps' : 'estimate'}
              data-by-gps={departure ? undefined : byVisor ? 'timed' : untimed ? 'distance' : undefined}
              data-corrected={arrival.corrected || undefined}
              className={cn('font-semibold tabular-nums', gps && !stale && !missed ? 'text-live' : 'text-current')}
            >
              {label}
            </span>
            {missed && <span className="sr-only">, no la alcanzas</span>}
            <SymbolStack>
              {electric && <ElectricSymbol className={universal ? 'size-3' : 'size-3.5'} />}
              {universal && <AccessSymbol className={electric ? 'size-3' : 'size-3.5'} />}
            </SymbolStack>
            {!departure && !arrival.realtime && <span className="sr-only"> (estimado, sin GPS)</span>}
            {arrival.unlisted ? (
              <span className="sr-only"> (la app no la anuncia: según su GPS)</span>
            ) : byVisor ? (
              <span className="sr-only"> (según su GPS)</span>
            ) : (
              arrival.corrected && <span className="sr-only"> (la de la app, corregida)</span>
            )}
          </span>
        );
      })}
    </span>
  );
}
