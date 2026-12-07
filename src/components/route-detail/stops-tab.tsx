import { AlertTriangle, ChevronRight, Info } from 'lucide-react';
import { useState } from 'react';
import { Pictogram } from '@/components/brand/pictogram';
import { Notice } from '@/components/ui/notice';
import { SectionLabel } from '@/components/ui/section-label';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { DirectionSign } from '@/components/route-detail/direction-group';
import { formatKm, stopsNoun, type DirectionView } from '@/components/route-detail/schedule-data';
import { routeColorVars } from '@/lib/route-colors';
import { cn } from '@/lib/utils';
import type { Route, Stop } from '@/types/transport';

export function StopsTab({
  route,
  directions,
  activeKey,
  onPickDirection,
  routeKm,
  onSelectStop,
}: {
  route: Route;
  directions: DirectionView[];
  /** null con "Ambos" en una micro de dos sentidos: un desplegable por sentido. */
  activeKey: string | null;
  onPickDirection: (key: string) => void;
  routeKm: number;
  onSelectStop: (id: string) => void;
}) {
  const direction = directions.find((d) => d.key === activeKey) ?? null;
  // Patrones de Biotrén: se eligen aquí (no cambian el mapa).
  const patterns = directions.filter((d) => d.directionId === null);
  const stops = direction?.stops ?? (directions.length === 0 ? route.stops : []);
  const km = direction?.km ?? routeKm;
  const place = route.type === 'biotren' ? 'una estación' : 'un paradero';

  return (
    <div className="space-y-3">
      {route.digitized && (
        // Este trazado se digitalizó desde la descripción oficial del servicio y
        // waypoints OSM citados; no es un shape GTFS verificado. Los urbanos y
        // Biotrén no lo necesitan porque vienen de GTFS / OSM directos.
        <Notice tone="warning" icon={<AlertTriangle />}>
          Trazado aproximado: se reconstruyó a partir de la descripción oficial del
          recorrido y calles de OpenStreetMap, no de un trazado oficial georreferenciado.
        </Notice>
      )}

      {patterns.length > 1 && (
        <SegmentedControl
          variant="toggle"
          label="Sentido"
          value={activeKey}
          onChange={onPickDirection}
          options={patterns.map((d) => ({ value: d.key, label: <DirectionSign route={route} direction={d} /> }))}
        />
      )}

      {!direction && directions.length > 1 ? (
        // "Ambos": el mapa sigue con los dos sentidos y la URL sin `dir`.
        <section aria-label={route.type === 'biotren' ? 'Estaciones por sentido' : 'Paraderos por sentido'}>
          <p className="mb-1 text-[11px] text-muted-foreground">Toca {place} para ver su ficha.</p>
          <div className="divide-y">
            {directions.map((d, i) => (
              <DirectionStops key={d.key} route={route} direction={d} defaultOpen={i === 0} onSelectStop={onSelectStop} />
            ))}
          </div>
        </section>
      ) : stops.length === 0 ? (
        <Notice icon={<Info />}>
          Este recorrido viene de OpenStreetMap sin lista de paraderos. Largo total:{' '}
          <span className="font-semibold text-foreground">{formatKm(km)}</span>.
          Los paraderos cercanos se ven al acercar el mapa (capa Paraderos).
        </Notice>
      ) : (
        <section>
          <SectionLabel
            icon={<Pictogram kind={route.type === 'biotren' ? 'biotren' : 'paradero'} />}
            aside={`${stops.length} · ${formatKm(km)}`}
          >
            {direction
              ? `${route.type === 'biotren' ? 'Estaciones' : 'Paraderos'} hacia ${direction.destination}`
              : route.type === 'biotren'
                ? 'Estaciones en orden'
                : 'Paraderos en orden'}
          </SectionLabel>
          <p className="mb-2 text-[11px] text-muted-foreground">
            {route.directions?.length === 1 && 'El GTFS oficial publica un solo sentido. '}
            Toca {place} para ver su ficha.
          </p>
          <ExtraStopsNote count={direction?.extraStopIds?.length ?? 0} />
          <StopList route={route} stops={stops} extra={direction?.extraStopIds} onSelectStop={onSelectStop} />
        </section>
      )}
    </div>
  );
}

/** Un sentido plegable con sus paraderos (Recorrido con "Ambos"); plegarlo no toca la URL ni el mapa. */
function DirectionStops({
  route,
  direction,
  defaultOpen,
  onSelectStop,
}: {
  route: Route;
  direction: DirectionView;
  defaultOpen: boolean;
  onSelectStop: (id: string) => void;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <details
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
      className="py-1"
      data-stops-direction={direction.code}
    >
      {/* El conteo bajo el sentido: al lado, en 390 px cortaba el destino («Penco C…»). */}
      <summary className="flex cursor-pointer list-none items-start gap-2 rounded-md py-2 focus-ring [&::-webkit-details-marker]:hidden">
        <ChevronRight
          aria-hidden
          className={cn('mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform', open && 'rotate-90')}
        />
        <span className="min-w-0 flex-1">
          <DirectionSign route={route} direction={direction} className="text-sm font-semibold" />
          <span className="mt-0.5 block text-[12px] tabular-nums text-muted-foreground">
            {direction.stops.length} {stopsNoun(route, direction.stops.length)} · {formatKm(direction.km)}
          </span>
        </span>
      </summary>
      <ExtraStopsNote count={direction.extraStopIds?.length ?? 0} />
      <StopList route={route} stops={direction.stops} extra={direction.extraStopIds} onSelectStop={onSelectStop} />
    </details>
  );
}

/** Paraderos que el GTFS no le da al sentido y se suman (src/data/stop-line-additions.ts). */
function ExtraStopsNote({ count }: { count: number }) {
  if (count === 0) return null;
  return (
    <p className="mb-2 text-[11px] leading-snug text-muted-foreground">
      {count === 1 ? 'Un paradero sumado: no viene' : `${count} paraderos sumados: no vienen`} en el GTFS oficial, pero
      la fuente en vivo anuncia la línea ahí y el GPS de las micros la ve pasar.
    </p>
  );
}

/** Paraderos en orden, unidos por la línea del recorrido. */
function StopList({
  route,
  stops,
  extra,
  onSelectStop,
}: {
  route: Route;
  stops: Stop[];
  /** Los que el GTFS no trae: «sumado» bajo el nombre. */
  extra?: readonly string[];
  onSelectStop: (id: string) => void;
}) {
  const last = stops.length - 1;
  return (
    <ol style={routeColorVars(route.color)}>
      {stops.map((stop, i) => {
        const endpoint = i === 0 ? 'Origen' : i === last ? 'Destino' : null;
        return (
          <li key={`${stop.id}-${i}`} className="relative">
            {i < last && (
              <span
                aria-hidden
                className="absolute left-[13px] top-4 h-full w-0.5 bg-[var(--route)] opacity-45 dark:bg-[var(--route-dark)]"
              />
            )}
            <button
              type="button"
              onClick={() => onSelectStop(stop.id)}
              className="relative flex min-h-10 w-full items-start gap-2.5 rounded-md px-1.5 py-1.5 text-left transition-colors hover:bg-muted focus-ring md:min-h-0"
            >
              <span className="flex w-4 shrink-0 justify-center pt-1" aria-hidden>
                <span
                  className={cn(
                    'rounded-full border-2 border-[color:var(--route)] dark:border-[color:var(--route-dark)]',
                    endpoint
                      ? 'size-3.5 -mt-px bg-[var(--route)] dark:bg-[var(--route-dark)]'
                      : 'size-3 bg-background',
                  )}
                />
              </span>
              <span className="min-w-0 flex-1">
                {endpoint && <span className="block text-[11px] text-muted-foreground">{endpoint}</span>}
                <span className={cn('block text-sm leading-tight', endpoint ? 'font-semibold' : 'font-medium')}>
                  {stop.name}
                </span>
                {extra?.includes(stop.id) && (
                  <span className="block text-[11px] text-muted-foreground">sumado, no viene en el GTFS</span>
                )}
              </span>
              <span aria-hidden className="shrink-0 pt-0.5 text-[11px] text-muted-foreground tabular-nums">
                {i + 1}
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}
