import { AlertTriangle, ChevronRight, Info } from 'lucide-react';
import { Notice } from '@/components/ui/notice';
import { SectionLabel } from '@/components/ui/section-label';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { DirectionSign } from '@/components/route-detail/direction-group';
import { formatKm, stopsNoun, type DirectionView } from '@/components/route-detail/schedule-data';
import { routeColorVars } from '@/lib/route-colors';
import { cn } from '@/lib/utils';
import type { Route } from '@/types/transport';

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
  /** null con "Ambos" en una micro de dos sentidos: se pide elegir uno. */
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
  const last = stops.length - 1;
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
        <section aria-label="Elegir sentido">
          <p className="mb-2 text-[12px] leading-snug text-muted-foreground">
            El mapa muestra los dos sentidos. Elige uno para ver sus paraderos en orden (el mapa
            dibuja solo ese).
          </p>
          <ul className="divide-y">
            {directions.map((d) => (
              <li key={d.key}>
                <button
                  type="button"
                  onClick={() => onPickDirection(d.key)}
                  className="group flex w-full items-center gap-2 py-2.5 text-left focus-ring"
                >
                  <div className="min-w-0 flex-1">
                    <DirectionSign route={route} direction={d} className="text-sm font-medium" />
                    <div className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">
                      {d.stops.length} {stopsNoun(route, d.stops.length)} · {formatKm(d.km)}
                    </div>
                  </div>
                  <ChevronRight className="size-3.5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-foreground" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : stops.length === 0 ? (
        <Notice icon={<Info />}>
          Este recorrido viene de OpenStreetMap sin lista de paraderos. Largo total:{' '}
          <span className="font-semibold text-foreground">{formatKm(km)}</span>.
          Activa la capa de paraderos para ver los puntos cercanos.
        </Notice>
      ) : (
        <section>
          <SectionLabel aside={`${stops.length} · ${formatKm(km)}`}>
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
                      {endpoint && (
                        <span className="block text-[11px] text-muted-foreground">
                          {endpoint}
                        </span>
                      )}
                      <span
                        className={cn(
                          'block text-sm leading-tight',
                          endpoint ? 'font-semibold' : 'font-medium',
                        )}
                      >
                        {stop.name}
                      </span>
                    </span>
                    <span aria-hidden className="shrink-0 pt-0.5 text-[11px] text-muted-foreground tabular-nums">
                      {i + 1}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </section>
      )}
    </div>
  );
}
