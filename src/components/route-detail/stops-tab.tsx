import { AlertTriangle, ChevronRight, Gauge, Info } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useRouteAnomalies } from '@/components/anomaly-notice';
import { Pictogram } from '@/components/brand/pictogram';
import { VehicleSwatch } from '@/components/map/map-swatches';
import { Notice } from '@/components/ui/notice';
import { SectionLabel } from '@/components/ui/section-label';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { StatusChip } from '@/components/ui/status-chip';
import { DirectionSign } from '@/components/route-detail/direction-group';
import { formatKm, stopsNoun, type DirectionView } from '@/components/route-detail/schedule-data';
import { useRouteMapVehicles } from '@/hooks/use-route-map-vehicles';
import { useCurrentTheme } from '@/hooks/use-theme';
import { tacoMinutes, tacoSpans, tacoSpeedLabel, type TacoSpan } from '@/lib/anomalies';
import type { BusSpeeds } from '@/lib/bus-speeds';
import { SEVERITY_COLOR } from '@/lib/map-theme';
import { plural } from '@/lib/micros-meta';
import { routeColorVars } from '@/lib/route-colors';
import { stopMinutes, type StopMinutes } from '@/lib/stop-minutes';
import { TODAY_SHOWN_DELTA_S } from '@/lib/today-traffic';
import { cn } from '@/lib/utils';
import { useBusSpeeds } from '@/realtime/segment-speeds';
import { travelDayType, useTravelTimes, type TravelTimes } from '@/realtime/travel-times';
import { vehiclesOnStops, type VehicleOnStops } from '@/realtime/vehicles-on-stops';
import type { Route, Stop } from '@/types/transport';
import type { MapVehicle } from '@/types/ui-contracts';

/** Los minutos del GPS desde el origen de un sentido, a esta hora y con el taco de hoy; null en el Biotrén o sin medición. */
function minutesOf(
  travel: TravelTimes | null,
  speeds: BusSpeeds | null,
  route: Route,
  direction: DirectionView | null,
  now: Date,
): StopMinutes | null {
  if (direction?.directionId == null) return null;
  const path = route.directions?.find((d) => d.directionId === direction.directionId)?.path ?? [];
  return stopMinutes(travel, route, direction.directionId, direction.stops, now, { speeds, path });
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
  const micros = directions.some((d) => d.directionId != null);
  // Cuánto se tarda hasta cada paradero según el GPS a esta hora y el taco de la última hora: solo las micros, solo con esta pestaña abierta.
  const travel = useTravelTimes(micros ? travelDayType(now) : null);
  const speeds = useBusSpeeds(micros);
  const minutesByKey = useMemo(
    () => new Map(directions.map((d) => [d.key, minutesOf(travel, speeds, route, d, now)])),
    [travel, speeds, route, directions, now],
  );
  const minutesFor = (d: DirectionView | null) => (d ? (minutesByKey.get(d.key) ?? null) : null);
  // Las micros que dibuja el mapa, sobre la línea de la lista donde van.
  const vehicles = useRouteMapVehicles(micros ? route.id : null);
  const placedByKey = useMemo(() => new Map(directions.map((d) => [d.key, placedOn(route, d, vehicles)])), [route, directions, vehicles]);
  const placed = (d: DirectionView | null) => (d ? (placedByKey.get(d.key) ?? []) : []);
  // Los tacos fuera de lo común que dicen los detectores, sobre los tramos de la lista donde están.
  const { tacos } = useRouteAnomalies(route);
  const tacosByKey = useMemo(
    () =>
      new Map(
        directions.map((d) => [d.key, d.directionId == null ? [] : tacoSpans(tacos, route.id, { directionId: d.directionId, stops: d.stops })]),
      ),
    [tacos, route, directions],
  );
  const tacosOn = (d: DirectionView | null) => (d ? (tacosByKey.get(d.key) ?? []) : []);
  const minutes = minutesFor(direction);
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
                minutes={minutesFor(d)}
                placed={placed(d)}
                tacos={tacosOn(d)}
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
          <TodayLine minutes={minutes} />
          <StopList
            route={route}
            stops={stops}
            minutes={minutes}
            placed={placed(direction)}
            tacos={tacosOn(direction)}
            onSelectStop={onSelectStop}
          />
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
  tacos,
  defaultOpen,
  onSelectStop,
}: {
  route: Route;
  direction: DirectionView;
  minutes: StopMinutes | null;
  placed: VehicleOnStops[];
  tacos: TacoSpan[];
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
            {todayDiff(minutes) != null && (
              <>
                {' '}
                <TodayChip diff={todayDiff(minutes)!} />
              </>
            )}
            {placed.length > 0 && (
              <>
                {' · '}
                <MicrosCount placed={placed} />
              </>
            )}
          </span>
        </span>
      </summary>
      <StopList route={route} stops={direction.stops} minutes={minutes} placed={placed} tacos={tacos} onSelectStop={onSelectStop} />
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
 * Minutos que suma (o resta) el taco de la última hora de punta a punta, en
 * los minutos enteros que muestra la lista; null si no llega a
 * TODAY_SHOWN_DELTA_S (como el pase del planificador) o sin velocidades de hoy.
 */
function todayDiff(minutes: StopMinutes | null): number | null {
  const delta = minutes?.todayDeltaS;
  if (!minutes || delta == null || Math.abs(delta) < TODAY_SHOWN_DELTA_S) return null;
  const diff = minutes.totalMin - minutes.typicalTotalMin;
  return diff === 0 ? null : diff;
}

/** «hoy +4 min» en un chip: lo que cambia hoy el viaje entero contra lo común a esta hora. */
function TodayChip({ diff }: { diff: number }) {
  return (
    <StatusChip tone={diff > 0 ? 'stale' : 'live'} icon={<Gauge aria-hidden />} className="whitespace-nowrap align-middle">
      <span data-stops-today={diff}>
        hoy {diff > 0 ? '+' : '−'}
        {Math.abs(diff)} min
      </span>
    </StatusChip>
  );
}

/** Sobre la lista de un sentido: «106 min de punta a punta · hoy +4 min», solo si el taco de hoy lo cambia. */
function TodayLine({ minutes }: { minutes: StopMinutes | null }) {
  const diff = todayDiff(minutes);
  if (!minutes || diff == null) return null;
  return (
    <p className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-detalle text-muted-foreground">
      <span>
        <span className="font-semibold text-foreground tabular-nums">{minutes.totalMin} min</span> de punta a punta
      </span>
      <TodayChip diff={diff} />
    </p>
  );
}

/** «Taco · +20 min» al comienzo del trecho; si en minutos enteros da lo mismo (un trecho corto), sus km/h y los comunes. */
function tacoTag(span: TacoSpan): string {
  const { now, usual } = tacoMinutes(span.taco);
  return now > usual ? `Taco · +${now - usual} min` : `Taco · ${tacoSpeedLabel(span.taco)}`;
}

/**
 * Paraderos en orden, unidos por la línea del recorrido; con medición, los
 * minutos desde el origen en vez del número. Las micros que dibuja el mapa van
 * sobre la línea, entre los paraderos donde van y a la altura del tramo que
 * llevan; los tacos fuera de lo común, en la línea entre sus dos puntas, del
 * color con que los dibuja el mapa, y cuánto suman al comienzo de cada uno.
 */
function StopList({
  route,
  stops,
  minutes,
  placed,
  tacos,
  onSelectStop,
}: {
  route: Route;
  stops: Stop[];
  minutes: StopMinutes | null;
  placed: VehicleOnStops[];
  tacos: TacoSpan[];
  onSelectStop: (id: string) => void;
}) {
  const theme = useCurrentTheme();
  const tacoColor = SEVERITY_COLOR[theme][4];
  const last = stops.length - 1;
  const byStop = new Map<number, VehicleOnStops[]>();
  for (const vehicle of placed) byStop.set(vehicle.stopIndex, [...(byStop.get(vehicle.stopIndex) ?? []), vehicle]);
  // El tramo de cada fila a la siguiente que cae en un taco, y dónde empieza cada uno.
  const tacoAfter = new Map<number, TacoSpan>();
  const tacoStarts = new Map<number, TacoSpan[]>();
  for (const span of tacos) {
    for (let i = span.from; i < span.to; i++) if (!tacoAfter.has(i)) tacoAfter.set(i, span);
    tacoStarts.set(span.from, [...(tacoStarts.get(span.from) ?? []), span]);
  }
  return (
    <ol style={routeColorVars(route.color)}>
      {stops.map((stop, i) => {
        const endpoint = i === 0 ? 'Origen' : i === last ? 'Destino' : null;
        const taco = tacoAfter.get(i);
        return (
          <li key={`${stop.id}-${i}`} className="relative" data-stops-taco={taco?.taco.id}>
            {i < last &&
              (taco ? (
                <span aria-hidden className="absolute left-[12px] top-4 h-full w-1 rounded-full" style={{ backgroundColor: tacoColor }} />
              ) : (
                <span
                  aria-hidden
                  className="absolute left-[13px] top-4 h-full w-0.5 bg-[var(--route)] opacity-45 dark:bg-[var(--route-dark)]"
                />
              ))}
            <button
              type="button"
              onClick={() => onSelectStop(stop.id)}
              className="relative flex min-h-10 w-full items-start gap-2.5 rounded-md px-1.5 py-1.5 text-left transition-colors hover:bg-muted focus-ring md:min-h-0 md:coarse:min-h-10"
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
                {tacoStarts.get(i)?.map((span) => (
                  <span
                    key={span.taco.id}
                    data-stops-taco-tag={span.taco.id}
                    className="mt-0.5 flex items-center gap-1 text-nota font-medium leading-tight text-foreground"
                  >
                    {/* El granate del taco, solo en el ícono: en oscuro, como letra de 11 px no llega a 4,5:1. */}
                    <Gauge aria-hidden className="size-3 shrink-0" style={{ color: tacoColor }} />
                    {tacoTag(span)}
                  </span>
                ))}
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
