// "Cerca de ti": con "Mi ubicación" encendida, los paraderos más cercanos (a
// un toque de sus llegadas en vivo), el punto de recarga BusApp más cercano y
// planificar desde aquí. Los paraderos salen de src/lib/nearby.ts, el mismo
// estado con que el mapa los marca y destaca las micros que vienen (la
// leyenda lo explica); cambia solo al moverse unos 25 m. Las distancias son en
// línea recta.
//
// Bajo el paradero más cercano van sus próximas micros según el GPS: App
// consulta ese paradero (uno solo, como al abrir su ficha) mientras la
// tarjeta está a la vista y no hay ficha abierta. Sin dato en vivo no se
// muestra una estimación en su lugar.

import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { Radio, X } from 'lucide-react';
import { RouteBadge } from '@/components/route-badge';
import { ROUTES, useRoutesVersion } from '@/data/routes';
import { useClock } from '@/hooks/use-clock';
import type { LiveArrivalsSnapshot } from '@/hooks/use-live-arrivals';
import {
  formatAge,
  indexLiveServices,
  isUniversalAccessService,
  LIVE_CLOCK_TICK_MS,
  liveServiceLabel,
  liveStopCode,
  liveView,
  departureLabel,
  minutesUntil,
  type LiveArrival,
} from '@/realtime/live-arrivals';
import { getMyLocation, setMyLocationFollow, subscribeMyLocation } from '@/lib/my-location';
import { dismissNearby, getNearby, NEARBY_RADIUS_M, subscribeNearby, walkingMinutes } from '@/lib/nearby';
import { nearestPoints } from '@/lib/nearest-stop';
import { loadRechargeData, rechargeDataNow, tidyAddress, type RechargeData } from '@/lib/recharge-points';
import { cn } from '@/lib/utils';
import { nearbyPassLabel } from '@/lib/vehicle-labels';
import type { LatLng } from '@/types/ui-contracts';

const RECHARGE_RADIUS_M = 3_000;
/** Líneas y pasadas por línea que caben bajo el paradero más cercano. */
const LINES_SHOWN = 3;
const TIMES_PER_LINE = 2;
const NEUTRAL_COLOR = '#71717a';

function walk(meters: number): string {
  const rounded = meters < 1_000 ? `${Math.round(meters / 10) * 10} m` : `${(meters / 1_000).toFixed(1).replace('.', ',')} km`;
  return `${rounded} · ${walkingMinutes(meters)} min a pie`;
}

function round5(value: number): number {
  return Math.round(value * 1e5) / 1e5;
}

interface Props {
  /** Llegadas en vivo que consulta App; solo cuentan si son del paradero más cercano. */
  live: LiveArrivalsSnapshot;
  onSelectStop: (id: string) => void;
  onShowRecharge: (point: LatLng) => void;
  onPlanFrom: (point: LatLng) => void;
}

const ROW =
  'flex min-h-11 w-full flex-col justify-center rounded-md px-2 py-1 text-left transition-colors hover:bg-accent focus-ring md:min-h-9';

export function NearbyCard({ live, onSelectStop, onShowRecharge, onPlanFrom }: Props) {
  const nearbyState = useSyncExternalStore(subscribeNearby, getNearby, getNearby);
  const loc = useSyncExternalStore(subscribeMyLocation, getMyLocation, getMyLocation);
  const [recharge, setRecharge] = useState<RechargeData | null>(rechargeDataNow);
  const fix = loc.status === 'on' ? loc.fix : null;
  const visible = !!nearbyState;

  useEffect(() => {
    if (!visible || recharge) return undefined;
    let cancelled = false;
    // Sin el chunk de recarga la tarjeta igual sirve: solo falta esa fila.
    loadRechargeData()
      .then((data) => {
        if (!cancelled) setRecharge(data);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [visible, recharge]);

  const nearby = useMemo(() => {
    if (!nearbyState) return null;
    const { at } = nearbyState;
    const stops = nearbyState.stops.map(({ stop, meters }) => ({ item: stop, meters }));
    const places = recharge
      ? [
          ...recharge.centers.map((c) => ({ lat: c.lat, lng: c.lng, label: c.name, sellsCard: true })),
          ...recharge.points.map((p) => ({ lat: p.lat, lng: p.lng, label: tidyAddress(p.address), sellsCard: p.sellsCard })),
        ]
      : [];
    const [rechargeHit] = nearestPoints(at, places, RECHARGE_RADIUS_M, 1);
    return { stops, recharge: rechargeHit ?? null };
  }, [nearbyState, recharge]);

  if (!visible || !fix || !nearby) return null;
  const rechargeHit = nearby.recharge;
  const nearestCode = nearby.stops[0] ? liveStopCode(nearby.stops[0].item.id) : null;
  const liveHere = nearestCode != null && live.stopCode === nearestCode;

  return (
    <section
      aria-labelledby="nearby-title"
      data-nearby-card
      className="surface-control w-[min(20rem,calc(100vw-4.5rem))] text-[13px] animate-fade-in"
    >
      <div className="flex items-center justify-between gap-2 pl-3 pr-1 pt-1">
        <h2 id="nearby-title" className="font-semibold">
          Cerca de ti
        </h2>
        <button
          type="button"
          onClick={dismissNearby}
          aria-label="Cerrar Cerca de ti"
          className="grid size-10 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-ring md:size-8"
        >
          <X className="size-4" />
        </button>
      </div>
      <div className="px-1 pb-1">
        {nearby.stops.length === 0 ? (
          <p className="px-2 pb-1 text-muted-foreground">No hay paraderos a {NEARBY_RADIUS_M} m o menos.</p>
        ) : (
          // En el teléfono, dos paraderos: la tarjeta no tapa medio mapa.
          <ul className="max-sm:[&>li:nth-child(3)]:hidden">
            {nearby.stops.map(({ item, meters }, index) => (
              <li key={item.id}>
                <button
                  type="button"
                  className={ROW}
                  onClick={() => {
                    setMyLocationFollow(false);
                    onSelectStop(item.id);
                  }}
                >
                  <span className="block w-full truncate font-medium">{item.name ?? 'Paradero'}</span>
                  <span className="block text-[12px] tabular-nums text-muted-foreground">{walk(meters)}</span>
                </button>
                {index === 0 && liveHere && <NearbyArrivals live={live} />}
              </li>
            ))}
          </ul>
        )}
        {rechargeHit && (
          <div className="mt-1 border-t pt-1">
            <button
              type="button"
              className={ROW}
              data-nearby-recharge
              onClick={() => {
                setMyLocationFollow(false);
                onShowRecharge({ lat: rechargeHit.item.lat, lng: rechargeHit.item.lng });
              }}
            >
              <span className="block w-full truncate font-medium">Recarga BusApp · {rechargeHit.item.label}</span>
              <span className="block w-full truncate text-[12px] tabular-nums text-muted-foreground">
                {walk(rechargeHit.meters)}
                {rechargeHit.item.sellsCard ? ' · vende la tarjeta' : ''}
              </span>
            </button>
          </div>
        )}
      </div>
      <div className="flex items-center justify-between gap-2 border-t py-0.5 pl-3 pr-1">
        <span className="truncate text-[12px] tabular-nums text-muted-foreground">
          En línea recta · ±{Math.round(fix.accuracy)} m
        </span>
        <button
          type="button"
          onClick={() => onPlanFrom({ lat: round5(fix.lat), lng: round5(fix.lng) })}
          className="inline-flex min-h-10 shrink-0 items-center rounded-md px-2 text-[13px] font-medium text-foreground transition-colors hover:bg-accent focus-ring md:min-h-8"
        >
          Salir desde aquí
        </button>
      </div>
    </section>
  );
}

interface LineArrivals {
  code: string;
  color: string;
  arrivals: LiveArrival[];
}

/**
 * Las próximas micros del paradero más cercano según la fuente en vivo, una
 * por una con la insignia de su línea ([62H] 1 min, [62H] ~6 min): en verde
 * las que vienen con GPS, con "~" las que la fuente da sin GPS, y la leyenda
 * al pie. Si la fuente está caída o no está activada no se dice nada: la
 * ficha del paradero lo explica.
 */
function NearbyArrivals({ live }: { live: LiveArrivalsSnapshot }) {
  const now = useClock(LIVE_CLOCK_TICK_MS);
  const routesVersion = useRoutesVersion();
  const services = useMemo(() => {
    void routesVersion;
    return indexLiveServices(ROUTES);
  }, [routesVersion]);
  const view = liveView(live.state, now, live.loading);

  if (view.kind === 'live' || view.kind === 'stale') {
    const stale = view.kind === 'stale';
    const lines: LineArrivals[] = [];
    for (const arrival of view.arrivals) {
      const match = services.get(arrival.route);
      const code = liveServiceLabel(arrival.route, match);
      const line = lines.find((l) => l.code === code);
      if (line) {
        if (line.arrivals.length < TIMES_PER_LINE) line.arrivals.push(arrival);
      } else if (lines.length < LINES_SHOWN) {
        lines.push({ code, color: match?.route.color ?? NEUTRAL_COLOR, arrivals: [arrival] });
      }
    }
    // Las que esperan en la cabecera van con su hora de salida, no con los
    // minutos que les da la fuente (ver tripDeparture).
    // Cada pasada va suelta con su insignia: en orden de llegada, no agrupadas por línea.
    const passes = lines
      .flatMap((line) =>
        line.arrivals.map((arrival, i) => ({ line, arrival, i, departure: departureLabel(arrival, now) })),
      )
      .sort((a, b) => minutesUntil(a.arrival, now) - minutesUntil(b.arrival, now));
    // La leyenda solo explica las marcas que se ven.
    const showsGps = !stale && passes.some((p) => !p.departure && p.arrival.realtime);
    const showsEstimate = passes.some((p) => !p.departure && !p.arrival.realtime);
    return (
      <div
        className="flex items-start gap-2 px-2 pb-1.5 text-[12px] leading-6"
        data-nearby-live={view.kind}
        aria-label="Próximas micros en este paradero"
      >
        <Radio className={cn('mt-1.5 size-3 shrink-0', stale ? 'text-stale' : 'text-live')} aria-hidden />
        <div className="min-w-0">
          <ul className="flex flex-wrap gap-x-3">
            {passes.map(({ line, arrival, i, departure }) => {
              const label = nearbyPassLabel({ minutes: minutesUntil(arrival, now), realtime: arrival.realtime, departure });
              return (
                <li
                  key={`${line.code}-${arrival.arrivalAt}-${arrival.tripId ?? arrival.plate ?? i}`}
                  className="inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <RouteBadge size="sm" code={line.code} color={line.color} />
                  <span
                    data-realtime={departure ? 'waiting' : arrival.realtime ? 'gps' : 'estimate'}
                    className={cn(
                      'font-semibold tabular-nums',
                      !departure && arrival.realtime && !stale ? 'text-live' : 'text-foreground',
                    )}
                  >
                    {label}
                  </span>
                  {isUniversalAccessService(arrival.route) && (
                    <abbr title="Acceso universal" className="text-[11px] text-muted-foreground no-underline">
                      AU
                    </abbr>
                  )}
                  {!departure && !arrival.realtime && <span className="sr-only"> (estimado, sin GPS)</span>}
                </li>
              );
            })}
            {stale && view.ageMs != null && <li className="text-muted-foreground">dato de {formatAge(view.ageMs)}</li>}
          </ul>
          {(showsGps || showsEstimate) && (
            <p className="text-[11px] leading-4 text-muted-foreground" aria-hidden>
              {showsGps && (
                <>
                  <span className="font-semibold text-live">verde</span>: con GPS
                </>
              )}
              {showsGps && showsEstimate && ' · '}
              {showsEstimate && (
                <>
                  <span className="font-semibold text-foreground">~</span>: sin GPS
                </>
              )}
            </p>
          )}
        </div>
      </div>
    );
  }
  const text =
    view.kind === 'loading'
      ? 'Consultando micros en camino…'
      : view.kind === 'empty'
        ? 'Sin micros en camino según el GPS.'
        : view.kind === 'no-live-data'
          ? 'Ninguna micro con GPS en camino ahora.'
          : null;
  if (!text) return null;
  return (
    <p className="px-2 pb-1.5 text-[12px] text-muted-foreground" data-nearby-live={view.kind}>
      {text}
    </p>
  );
}
