// "Cerca de ti": con "Mi ubicación" encendida, los paraderos más cercanos (a
// un toque de sus llegadas en vivo), el punto de recarga BusApp más cercano y
// planificar desde aquí. Se suscribe por su cuenta a la ubicación, así una
// posición nueva no vuelve a renderizar App; y recalcula solo al moverse unos
// 25 m. Las distancias son en línea recta.

import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { CreditCard, Footprints, MapPin, Route as RouteIcon, X } from 'lucide-react';
import { GTFS_STOPS } from '@/data/gtfs-stops.generated';
import { getMyLocation, inGranConcepcion, setMyLocationFollow, subscribeMyLocation } from '@/lib/my-location';
import { nearestPoints } from '@/lib/nearest-stop';
import { loadRechargeData, rechargeDataNow, type RechargeData } from '@/lib/recharge-points';
import { cn } from '@/lib/utils';
import type { LatLng } from '@/types/ui-contracts';

const STOPS_RADIUS_M = 800;
const STOPS_LISTED = 3;
const RECHARGE_RADIUS_M = 3_000;
/** Caminando a ~4,5 km/h. */
const WALK_M_PER_MIN = 75;
/** Grilla de ~25 m: moverse dentro de la misma celda no recalcula. */
const GRID = 4_000;

function walk(meters: number): string {
  const rounded = meters < 1_000 ? `${Math.round(meters / 10) * 10} m` : `${(meters / 1_000).toFixed(1).replace('.', ',')} km`;
  return `${rounded} · ${Math.max(1, Math.ceil(meters / WALK_M_PER_MIN))} min a pie`;
}

function round5(value: number): number {
  return Math.round(value * 1e5) / 1e5;
}

interface Props {
  onSelectStop: (id: string) => void;
  onShowRecharge: (point: LatLng) => void;
  onPlanFrom: (point: LatLng) => void;
}

const ROW =
  'flex min-h-10 w-full items-center gap-2 rounded-md px-1.5 text-left transition-colors hover:bg-accent focus-ring md:min-h-8';

export function NearbyCard({ onSelectStop, onShowRecharge, onPlanFrom }: Props) {
  const loc = useSyncExternalStore(subscribeMyLocation, getMyLocation, getMyLocation);
  const [dismissedSession, setDismissedSession] = useState<number | null>(null);
  const [recharge, setRecharge] = useState<RechargeData | null>(rechargeDataNow);
  const fix = loc.status === 'on' ? loc.fix : null;
  const visible = !!fix && inGranConcepcion(fix.lat, fix.lng) && dismissedSession !== loc.session;
  const cell = fix ? `${Math.round(fix.lat * GRID)},${Math.round(fix.lng * GRID)}` : null;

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
    if (!cell) return null;
    const [latCell, lngCell] = cell.split(',').map(Number);
    const at = { lat: latCell / GRID, lng: lngCell / GRID };
    const stops = nearestPoints(at, GTFS_STOPS, STOPS_RADIUS_M, STOPS_LISTED);
    const places = recharge
      ? [
          ...recharge.centers.map((c) => ({ lat: c.lat, lng: c.lng, label: c.name, detail: c.address })),
          ...recharge.points.map((p) => ({ lat: p.lat, lng: p.lng, label: p.address, detail: p.sellsCard ? 'también vende la tarjeta' : '' })),
        ]
      : [];
    const [rechargeHit] = nearestPoints(at, places, RECHARGE_RADIUS_M, 1);
    return { stops, recharge: rechargeHit ?? null };
  }, [cell, recharge]);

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
          onClick={() => setDismissedSession(loc.session)}
          aria-label="Cerrar Cerca de ti"
          className="-mr-1 grid size-10 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-ring md:size-8"
        >
          <X className="size-3.5" />
        </button>
      </div>
      {nearby.stops.length === 0 ? (
        <p className="px-1.5 pb-1 text-muted-foreground">No hay paraderos a {STOPS_RADIUS_M} m o menos.</p>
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
