import { AlertTriangle, ChevronRight, Info } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Pictogram } from '@/components/brand/pictogram';
import { VehicleSwatch } from '@/components/map/map-swatches';
import { Notice } from '@/components/ui/notice';
import { SectionLabel } from '@/components/ui/section-label';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { DirectionSign } from '@/components/route-detail/direction-group';
import { formatKm, stopsNoun, type DirectionView } from '@/components/route-detail/schedule-data';
import { useRouteMapVehicles } from '@/hooks/use-route-map-vehicles';
import { plural } from '@/lib/micros-meta';
import { routeColorVars } from '@/lib/route-colors';
import { stopMinutes, type StopMinutes } from '@/lib/stop-minutes';
import { cn } from '@/lib/utils';
import { travelDayType, useTravelTimes, type TravelTimes } from '@/realtime/travel-times';
import { vehiclesOnStops, type VehicleOnStops } from '@/realtime/vehicles-on-stops';
import type { Route, Stop } from '@/types/transport';
import type { MapVehicle } from '@/types/ui-contracts';

/** Los minutos del GPS desde el origen de un sentido, a esta hora; null en el Biotrén o sin medición. */
function minutesOf(travel: TravelTimes | null, route: Route, direction: DirectionView | null, now: Date): StopMinutes | null {
  return direction?.directionId == null ? null : stopMinutes(travel, route, direction.directionId, direction.stops, now);
}

/** Las micros del mapa de un sentido, sobre sus paraderos; [] en los patrones del Biotrén. */
function placedOn(route: Route, direction: DirectionView | null, vehicles: readonly MapVehicle[]): VehicleOnStops[] {
  if (direction?.directionId == null || vehicles.length === 0) return [];
  const own = route.directions?.find((d) => d.directionId === direction.directionId);
  return own ? vehiclesOnStops(own, direction.stops, vehicles) : [];
}

/** «· 52 min» de punta a punta para el resumen de un sentido plegable (la columna de minutos dice «con GPS»). */
function totalLabel(minutes: StopMinutes | null): string {
  return minutes ? ` · ${minutes.totalMin} min` : '';
}

export function StopsTab({
  route,
  directions,
  activeKey,
  onPickDirection,
  routeKm,
  now,
  onSelectStop,
}: {
  route: Route;
  directions: DirectionView[];
  /** null con "Ambos" en una micro de dos sentidos: un desplegable por sentido. */
  activeKey: string | null;
  onPickDirection: (key: string) => void;
  routeKm: number;
  now: Date;
  onSelectStop: (id: string) => void;
}) {
  const direction = directions.find((d) => d.key === activeKey) ?? null;
  // Cuánto se tarda hasta cada paradero según el GPS a esta hora: solo las micros, solo con esta pestaña abierta.
  const travel = useTravelTimes(directions.some((d) => d.directionId != null) ? travelDayType(now) : null);
  const minutes = minutesOf(travel, route, direction, now);
  // Las micros que dibuja el mapa, sobre la línea de la lista donde van.
  const vehicles = useRouteMapVehicles(directions.some((d) => d.directionId != null) ? route.id : null);
  const placedByKey = useMemo(() => new Map(directions.map((d) => [d.key, placedOn(route, d, vehicles)])), [route, directions, vehicles]);
  const placed = (d: DirectionView | null) => (d ? (placedByKey.get(d.key) ?? []) : []);
  // Patrones de Biotrén: se eligen aquí (no cambian el mapa).
  const patterns = directions.filter((d) => d.directionId === null);
  const stops = direction?.stops ?? (directions.length === 0 ? route.stops : []);
  const km = direction?.km ?? routeKm;

  return (
    <div className="space-y-3">
      {route.digitized && (
        // Este trazado se digitalizó desde la descripción oficial del servicio y
        // waypoints OSM citados; no es un shape GTFS verificado. Los urbanos y
        // Biotrén no lo necesitan porque vienen de GTFS / OSM directos.
        <Notice tone="warning" icon={<AlertTriangle />}>
          Trazado aproximado.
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
          <div className="divide-y">
            {directions.map((d, i) => (
              <DirectionStops
                key={d.key}
                route={route}
                direction={d}
                minutes={minutesOf(travel, route, d, now)}
                placed={placed(d)}
                defaultOpen={i === 0}
                onSelectStop={onSelectStop}
              />
            ))}
          </div>
        </section>
      ) : stops.length === 0 ? (
        <Notice icon={<Info />}>
          Sin lista de paraderos · <span className="font-semibold text-foreground">{formatKm(km)}</span> de largo
        </Notice>
      ) : (
        <section>
          <SectionLabel
            icon={<Pictogram kind={route.type === 'biotren' ? 'biotren' : 'paradero'} />}
            aside={<ListAside placed={placed(direction)} text={`${stops.length} · ${formatKm(km)}`} />}
          >
            {direction
              ? `${route.type === 'biotren' ? 'Estaciones' : 'Paraderos'} hacia ${direction.destination}`
              : route.type === 'biotren'
                ? 'Estaciones en orden'
                : 'Paraderos en orden'}
          </SectionLabel>
          <StopList route={route} stops={stops} minutes={minutes} placed={placed(direction)} onSelectStop={onSelectStop} />
        </section>
      )}
    </div>
  );
}

/** Un sentido plegable con sus paraderos (Recorrido con "Ambos"); plegarlo no toca la URL ni el mapa. */
function DirectionStops({
  route,
  direction,
  minutes,
  placed,
  defaultOpen,
  onSelectStop,
}: {
  route: Route;
  direction: DirectionView;
  minutes: StopMinutes | null;
  placed: VehicleOnStops[];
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
          <DirectionSign route={route} direction={direction} className="text-destacado leading-5 font-semibold" />
          <span className="mt-0.5 block text-detalle tabular-nums text-muted-foreground">
            {direction.stops.length} {stopsNoun(route, direction.stops.length)} · {formatKm(direction.km)}
            {totalLabel(minutes)}
            {placed.length > 0 && (
              <>
                {' · '}
                <MicrosCount placed={placed} />
              </>
            )}
          </span>
        </span>
      </summary>
      <StopList route={route} stops={direction.stops} minutes={minutes} placed={placed} onSelectStop={onSelectStop} />
    </details>
  );
}

const VEHICLE_LABEL: Record<VehicleOnStops['symbol'], string> = {
  gps: 'Micro con GPS',
  gpsStale: 'Micro con GPS · dato viejo',
  estimate: 'Micro estimada',
};

/** Cuántas micros van en el sentido, con el símbolo del mapa: «▣ 2 · ○ 1». */
function MicrosCount({ placed }: { placed: VehicleOnStops[] }) {
  const gps = placed.filter((v) => v.symbol !== 'estimate').length;
  const estimated = placed.length - gps;
  const label = [gps > 0 ? `${gps} con GPS` : null, estimated > 0 ? plural(estimated, 'estimada', 'estimadas') : null]
    .filter(Boolean)
    .join(' · ');
  return (
    <span data-stops-micros={placed.length} role="img" aria-label={label} className="inline-flex items-center gap-1 align-middle">
      {gps > 0 && (
        <>
          <VehicleSwatch kind="gps" size={14} />
          {gps}
        </>
      )}
      {estimated > 0 && (
        <>
          <VehicleSwatch kind="estimate" size={14} className={gps > 0 ? 'ml-1' : undefined} />
          {estimated}
        </>
      )}
    </span>
  );
}

/** Al lado del título de la lista: las micros que van y «54 · 14,3 km». */
function ListAside({ placed, text }: { placed: VehicleOnStops[]; text: string }) {
  return (
    <span className="inline-flex items-center gap-1">
      {placed.length > 0 && (
        <>
          <MicrosCount placed={placed} />
          {' · '}
        </>
      )}
      {text}
    </span>
  );
}

/**
 * Paraderos en orden, unidos por la línea del recorrido; con medición, los
 * minutos desde el origen en vez del número. Las micros que dibuja el mapa van
 * sobre la línea, entre los paraderos donde van y a la altura del tramo que
 * llevan.
 */
function StopList({
  route,
  stops,
  minutes,
  placed,
  onSelectStop,
}: {
  route: Route;
  stops: Stop[];
  minutes: StopMinutes | null;
  placed: VehicleOnStops[];
  onSelectStop: (id: string) => void;
}) {
  const last = stops.length - 1;
  const byStop = new Map<number, VehicleOnStops[]>();
  for (const vehicle of placed) byStop.set(vehicle.stopIndex, [...(byStop.get(vehicle.stopIndex) ?? []), vehicle]);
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
                {endpoint && <span className="block text-nota text-muted-foreground">{endpoint}</span>}
                <span className={cn('block text-cuerpo leading-tight', endpoint ? 'font-semibold' : 'font-medium')}>
                  {stop.name}
                </span>
              </span>
              {minutes ? (
                <span className="shrink-0 pt-0.5 text-nota text-muted-foreground tabular-nums" data-stop-minutes={minutes.minutes[i]}>
                  {/* En el origen, el rótulo de la columna. */}
                  {i === 0 ? 'con GPS' : `${minutes.minutes[i]} min`}
                </span>
              ) : (
                <span aria-hidden className="shrink-0 pt-0.5 text-nota text-muted-foreground tabular-nums">
                  {i + 1}
                </span>
              )}
            </button>
            {byStop.get(i)?.map((vehicle) => (
              // A la altura del tramo que lleva: del centro de este paradero (1rem) al del siguiente (una fila más abajo).
              <span
                key={vehicle.id}
                role="img"
                aria-label={VEHICLE_LABEL[vehicle.symbol]}
                data-stops-vehicle={vehicle.symbol}
                className="pointer-events-none absolute left-[5px] z-10 -translate-y-1/2"
                style={{ top: `calc(1rem + ${(vehicle.fraction * 100).toFixed(1)}%)` }}
              >
                <VehicleSwatch kind={vehicle.symbol} size={18} />
              </span>
            ))}
          </li>
        );
      })}
    </ol>
  );
}
