// "Cerca de ti": con "Mi ubicación" encendida, los paraderos más cercanos (a
// un toque de sus llegadas en vivo), el punto de recarga BusApp más cercano y
// planificar desde aquí. Los paraderos salen de src/lib/nearby.ts, el mismo
// estado con que el mapa los marca y destaca las micros que vienen; cambia
// solo al moverse unos 25 m. Las distancias son en línea recta.

import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { CreditCard, Footprints, MapPin, Route as RouteIcon, X } from 'lucide-react';
import { getMyLocation, setMyLocationFollow, subscribeMyLocation } from '@/lib/my-location';
import { dismissNearby, getNearby, NEARBY_RADIUS_M, subscribeNearby, walkingMinutes } from '@/lib/nearby';
import { nearestPoints } from '@/lib/nearest-stop';
import { loadRechargeData, rechargeDataNow, type RechargeData } from '@/lib/recharge-points';
import { cn } from '@/lib/utils';
import type { LatLng, MicrosMode } from '@/types/ui-contracts';

const RECHARGE_RADIUS_M = 3_000;

function walk(meters: number): string {
  const rounded = meters < 1_000 ? `${Math.round(meters / 10) * 10} m` : `${(meters / 1_000).toFixed(1).replace('.', ',')} km`;
  return `${rounded} · ${walkingMinutes(meters)} min a pie`;
}

/** Qué destaca el mapa mientras la tarjeta está a la vista. */
const COMING_TEXT: Record<MicrosMode, string | null> = {
  schedule: 'Destacadas en el mapa: las micros que vienen (estimadas, no GPS).',
  gps: 'Destacadas en el mapa: las micros con GPS que vienen.',
  off: null,
};

function round5(value: number): number {
  return Math.round(value * 1e5) / 1e5;
}

interface Props {
  micros: MicrosMode;
  onSelectStop: (id: string) => void;
  onShowRecharge: (point: LatLng) => void;
  onPlanFrom: (point: LatLng) => void;
}

const ROW =
  'flex min-h-10 w-full items-center gap-2 rounded-md px-1.5 text-left transition-colors hover:bg-accent focus-ring md:min-h-8';

export function NearbyCard({ micros, onSelectStop, onShowRecharge, onPlanFrom }: Props) {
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
          ...recharge.centers.map((c) => ({ lat: c.lat, lng: c.lng, label: c.name, detail: c.address })),
          ...recharge.points.map((p) => ({ lat: p.lat, lng: p.lng, label: p.address, detail: p.sellsCard ? 'también vende la tarjeta' : '' })),
        ]
      : [];
    const [rechargeHit] = nearestPoints(at, places, RECHARGE_RADIUS_M, 1);
    return { stops, recharge: rechargeHit ?? null };
  }, [nearbyState, recharge]);

  if (!visible || !fix || !nearby) return null;
  const rechargeHit = nearby.recharge;

  return (
    <section
      aria-label="Cerca de ti"
      data-nearby-card
      className="surface-control w-[min(20rem,calc(100vw-4.5rem))] px-2 pb-1.5 pt-1 text-[12px] animate-fade-in"
    >
      <div className="flex items-center justify-between gap-2 pl-1.5">
        <h2 className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">Cerca de ti</h2>
        <button
          type="button"
          onClick={dismissNearby}
          aria-label="Cerrar Cerca de ti"
          className="-mr-1 grid size-10 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-ring md:size-8"
        >
          <X className="size-3.5" />
        </button>
      </div>
      {nearby.stops.length === 0 ? (
        <p className="px-1.5 pb-1 text-muted-foreground">No hay paraderos a {NEARBY_RADIUS_M} m o menos.</p>
      ) : (
        // En el teléfono, dos paraderos: la tarjeta no tapa medio mapa.
        <ul className="max-sm:[&>li:nth-child(3)]:hidden">
          {nearby.stops.map(({ item, meters }) => (
            <li key={item.id}>
              <button
                type="button"
                className={ROW}
                onClick={() => {
                  setMyLocationFollow(false);
                  onSelectStop(item.id);
                }}
              >
                <MapPin className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{item.name ?? 'Paradero'}</span>
                  <span className="block text-[11px] text-muted-foreground">{walk(meters)} · llegadas en vivo</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {rechargeHit && (
        <button
          type="button"
          className={cn(ROW, 'border-t pt-1')}
          onClick={() => {
            setMyLocationFollow(false);
            onShowRecharge({ lat: rechargeHit.item.lat, lng: rechargeHit.item.lng });
          }}
        >
          <CreditCard className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
          <span className="min-w-0 flex-1">
            <span className="block truncate font-medium">Recarga BusApp: {rechargeHit.item.label}</span>
            <span className="block truncate text-[11px] text-muted-foreground">
              {walk(rechargeHit.meters)}
              {rechargeHit.item.detail ? ` · ${rechargeHit.item.detail}` : ''}
            </span>
          </span>
        </button>
      )}
      {nearby.stops.length > 0 && COMING_TEXT[micros] && (
        <p data-nearby-coming className="border-t px-1.5 py-1 text-[11px] leading-snug text-muted-foreground">
          {COMING_TEXT[micros]}
        </p>
      )}
      <div className="flex items-center justify-between gap-2 border-t pl-1.5 pt-1">
        <span className="flex min-w-0 items-center gap-1 text-[11px] text-muted-foreground">
          <Footprints className="size-3 shrink-0" aria-hidden />
          <span className="truncate">En línea recta · ±{Math.round(fix.accuracy)} m</span>
        </span>
        <button
          type="button"
          onClick={() => onPlanFrom({ lat: round5(fix.lat), lng: round5(fix.lng) })}
          className="-my-1 inline-flex min-h-10 shrink-0 items-center gap-1 rounded-md px-1.5 font-medium underline decoration-foreground/30 underline-offset-2 transition-colors hover:decoration-foreground focus-ring md:min-h-8"
        >
          <RouteIcon className="size-3.5" aria-hidden />
          Salir desde aquí
        </button>
      </div>
    </section>
  );
}
