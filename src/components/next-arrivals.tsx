// Las próximas micros de un paradero según la fuente en vivo, en la misma
// fila con hora que la ficha del paradero (ArrivalRow compacta): una por
// línea y sentido, en un renglón, con la insignia chica, su destino, sus
// minutos (en verde con GPS; «~» y «sin GPS» sin él) y los símbolos de esa
// micro. Las usan «Cerca de ti» (bajo el paradero más cercano) y la ficha del
// paradero asomada en el teléfono (la primera). Antes eran insignias sueltas
// con la hora al lado y una leyenda «verde: con GPS»: un tercer formato de
// llegada. Si la fuente está caída o no está activada no se dice nada: la
// ficha del paradero lo explica. Una línea que no pasa por el paradero (un
// desvío de hoy, o sus micros van por otra calle) lo dice junto a su hora.

import { useMemo } from 'react';
import { Pictogram } from '@/components/brand/pictogram';
import { ArrivalRow, groupByLineAndDirection, stopDetourOf } from '@/components/live-arrivals-block';
import { useStopDetouredDirections } from '@/components/service-notice';
import { List } from '@/components/ui/list';
import { ROUTES, useRoutesVersion } from '@/data/routes';
import { useAppMinutesCorrection } from '@/hooks/use-app-minutes-correction';
import { useClock } from '@/hooks/use-clock';
import type { LiveArrivalsSnapshot } from '@/hooks/use-live-arrivals';
import { formatAge, indexLiveServices, LIVE_CLOCK_TICK_MS, liveView } from '@/realtime/live-arrivals';
import { cn } from '@/lib/utils';

export function NextArrivals({
  live,
  stopId,
  lines,
  className,
  listClassName,
}: {
  /** Llegadas en vivo que consulta App, ya del paradero `stopId`. */
  live: LiveArrivalsSnapshot;
  stopId: string;
  /** Cuántas filas (línea y sentido) se muestran. */
  lines: number;
  className?: string;
  listClassName?: string;
}) {
  const now = useClock(LIVE_CLOCK_TICK_MS);
  const routesVersion = useRoutesVersion();
  const services = useMemo(() => {
    void routesVersion;
    return indexLiveServices(ROUTES);
  }, [routesVersion]);
  const detoured = useStopDetouredDirections(stopId, ROUTES, now);
  const correct = useAppMinutesCorrection(stopId, services);
  // La lista de otro paradero (recién se cambió de ficha) no cuenta: se espera la de este.
  const view = liveView(live.state, now, live.loading || live.stopId !== stopId, correct);

  if (view.kind === 'live' || view.kind === 'stale') {
    const stale = view.kind === 'stale';
    const groups = groupByLineAndDirection(view.arrivals, services).slice(0, lines);
    return (
      <div className={className} data-next-live={view.kind} aria-label="Próximas micros en este paradero">
        <List lines className={listClassName}>
          {groups.map((group) => (
            <ArrivalRow
              key={`${group.next.route}-${group.next.direction ?? ''}`}
              group={group}
              match={services.get(group.next.route)}
              detour={stopDetourOf(detoured, services.get(group.next.route))}
              onShowOnMap={undefined}
              now={now}
              fetchedAt={view.fetchedAt}
              stale={stale}
              compact
            />
          ))}
        </List>
        {stale && view.ageMs != null && (
          <p className="text-nota leading-4 text-muted-foreground">
            <Pictogram kind="dato-viejo" className="mr-1 inline size-3 align-[-2px] text-stale" />
            Dato de {formatAge(view.ageMs)}
          </p>
        )}
      </div>
    );
  }
  const text =
    view.kind === 'loading'
      ? 'Consultando micros en camino…'
      : view.kind === 'empty'
        ? 'Sin micros en camino.'
        : view.kind === 'no-live-data'
          ? 'Ninguna micro con GPS en camino ahora.'
          : null;
  if (!text) return null;
  return (
    <p className={cn('text-detalle text-muted-foreground', className)} data-next-live={view.kind}>
      {text}
    </p>
  );
}
