// "Cerca de ti": con "Mi ubicación" encendida, los paraderos más cercanos (a
// un toque de sus llegadas en vivo), la estación del Biotrén a una caminata
// con sus próximos trenes (nearby-station.tsx), el punto de recarga BusApp más
// cercano y planificar desde aquí. Los paraderos salen de src/lib/nearby.ts, el mismo
// estado con que el mapa los marca y destaca las micros que vienen (la
// leyenda lo explica); cambia solo al moverse unos 25 m. Las distancias son en
// línea recta.
//
// Bajo el paradero más cercano van sus próximas micros según el GPS, en la
// fila con hora de la ficha del paradero: App consulta ese paradero (uno
// solo, como al abrir su ficha) mientras la tarjeta está a la vista y no hay
// ficha abierta. Sin dato en vivo no se muestra una estimación en su lugar.

import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { X } from 'lucide-react';
import { Pictogram } from '@/components/brand/pictogram';
import { ArrivalRow, groupByLineAndDirection, stopDetourOf } from '@/components/live-arrivals-block';
import { NearbyStation } from '@/components/nearby-station';
import { useStopDetouredDirections } from '@/components/service-notice';
import { StopRow } from '@/components/stop-row';
import { List, ListRow } from '@/components/ui/list';
import { ROUTES, useRoutesVersion } from '@/data/routes';
import { useClock } from '@/hooks/use-clock';
import { useAppMinutesCorrection } from '@/hooks/use-app-minutes-correction';
import type { LiveArrivalsSnapshot } from '@/hooks/use-live-arrivals';
import { formatAge, indexLiveServices, LIVE_CLOCK_TICK_MS, liveStopCode, liveView } from '@/realtime/live-arrivals';
import { getMyLocation, setMyLocationFollow, subscribeMyLocation } from '@/lib/my-location';
import { dismissNearby, getNearby, NEARBY_RADIUS_M, subscribeNearby, walkLabel } from '@/lib/nearby';
import { linesAtStop, stopCode } from '@/lib/stop-lines';
import { nearestPoints } from '@/lib/nearest-stop';
import { loadRechargeData, rechargeDataNow, tidyAddress, type RechargeData } from '@/lib/recharge-points';
import type { LatLng } from '@/types/ui-contracts';
import { cn } from '@/lib/utils';

const RECHARGE_RADIUS_M = 3_000;
/** Filas (línea y sentido) que caben bajo el paradero más cercano. */
const LINES_SHOWN = 3;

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
      className="surface-control w-[min(20rem,calc(100vw-4.5rem))] text-cuerpo animate-fade-in"
    >
      <div className="flex items-center justify-between gap-2 pl-3 pr-1 pt-1">
        <h2 id="nearby-title" className="font-display font-bold">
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
          // En el teléfono, dos paraderos (uno si va la estación): la tarjeta no tapa medio mapa.
          <List className={cn('px-2', nearbyState.station ? 'max-sm:[&>li:nth-child(n+2)]:hidden' : 'max-sm:[&>li:nth-child(3)]:hidden')}>
            {nearby.stops.map(({ item, meters }, index) => (
              <StopRow
                key={item.id}
                name={item.name ?? 'Paradero'}
                code={stopCode(item.id)}
                meters={meters}
                lines={linesAtStop(item.id)}
                maxBadges={5}
                onClick={() => {
                  setMyLocationFollow(false);
                  onSelectStop(item.id);
                }}
                after={index === 0 && liveHere ? <NearbyArrivals live={live} stopId={item.id} /> : undefined}
              />
            ))}
          </List>
        )}
        {nearbyState.station && (
          <List className="mt-1 border-t px-2">
            <NearbyStation
              nearby={nearbyState.station}
              onSelect={() => {
                setMyLocationFollow(false);
                onSelectStop(nearbyState.station!.station.id);
              }}
            />
          </List>
        )}
        {rechargeHit && (
          <List className="mt-1 border-t px-2">
            <ListRow
              className="items-start"
              data-nearby-recharge
              onClick={() => {
                setMyLocationFollow(false);
                onShowRecharge({ lat: rechargeHit.item.lat, lng: rechargeHit.item.lng });
              }}
            >
              <Pictogram kind="recarga" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="break-words text-balance text-cuerpo font-medium leading-5">{rechargeHit.item.label}</span>
                <span className="text-detalle leading-4 tabular-nums text-muted-foreground">
                  Recarga BusApp · <span className="whitespace-nowrap">{walkLabel(rechargeHit.meters)}</span>
                  {rechargeHit.item.sellsCard ? ' · vende la tarjeta' : ''}
                </span>
              </span>
            </ListRow>
          </List>
        )}
      </div>
      <div className="flex items-center justify-between gap-2 border-t py-0.5 pl-3 pr-1">
        <span className="truncate text-detalle tabular-nums text-muted-foreground">
          Precisión ±{Math.round(fix.accuracy)} m
        </span>
        <button
          type="button"
          onClick={() => onPlanFrom({ lat: round5(fix.lat), lng: round5(fix.lng) })}
          className="inline-flex min-h-10 shrink-0 items-center rounded-md px-2 text-cuerpo font-medium text-foreground transition-colors hover:bg-accent focus-ring md:min-h-8"
        >
          Salir desde aquí
        </button>
      </div>
    </section>
  );
}

/**
 * Las próximas micros del paradero más cercano según la fuente en vivo, en la
 * misma fila con hora que la ficha del paradero (ArrivalRow compacta): una por
 * línea y sentido, en un renglón, con la insignia chica, su destino, sus
 * minutos (en verde con GPS; «~» y «sin GPS» sin él) y los símbolos de esa
 * micro. Así cabe con el pie de la tarjeta en un teléfono. Antes eran insignias sueltas
 * con la hora al lado y una leyenda «verde: con GPS»: un tercer formato de
 * llegada. Si la fuente está caída o no está activada no se dice nada: la
 * ficha del paradero lo explica. Una línea que no pasa por el paradero (un
 * desvío de hoy, o sus micros van por otra calle) lo dice junto a su hora.
 */
function NearbyArrivals({ live, stopId }: { live: LiveArrivalsSnapshot; stopId: string }) {
  const now = useClock(LIVE_CLOCK_TICK_MS);
  const routesVersion = useRoutesVersion();
  const services = useMemo(() => {
    void routesVersion;
    return indexLiveServices(ROUTES);
  }, [routesVersion]);
  const detoured = useStopDetouredDirections(stopId, ROUTES, now);
  const correct = useAppMinutesCorrection(stopId, services);
  const view = liveView(live.state, now, live.loading, correct);

  if (view.kind === 'live' || view.kind === 'stale') {
    const stale = view.kind === 'stale';
    const groups = groupByLineAndDirection(view.arrivals, services).slice(0, LINES_SHOWN);
    return (
      <div className="pb-1" data-nearby-live={view.kind} aria-label="Próximas micros en este paradero">
        <List lines className="border-t">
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
    <p className="pb-1.5 text-detalle text-muted-foreground" data-nearby-live={view.kind}>
      {text}
    </p>
  );
}
