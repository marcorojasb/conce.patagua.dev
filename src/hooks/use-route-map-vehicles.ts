// Las micros de un recorrido tal como las dibuja el mapa (mapVehicleFeed),
// para la lista de paraderos de su ficha. El mapa las mueve en cada cuadro;
// la lista no necesita tanto: se renueva cada ROUTE_LIST_REFRESH_MS.

import { useEffect, useState } from 'react';
import { mapVehicleFeed } from '@/realtime/map-vehicle-feed';
import type { MapVehicle } from '@/types/ui-contracts';

export const ROUTE_LIST_REFRESH_MS = 5_000;

const NONE: readonly MapVehicle[] = [];

/** Las micros del mapa de este recorrido; [] sin recorrido (o con las micros ocultas). */
export function useRouteMapVehicles(routeId: string | null): readonly MapVehicle[] {
  const [vehicles, setVehicles] = useState<readonly MapVehicle[]>(NONE);
  useEffect(() => {
    if (!routeId) {
      setVehicles(NONE);
      return;
    }
    let latest: readonly MapVehicle[] = NONE;
    let shown: readonly MapVehicle[] | null = null;
    const show = () => {
      const mine = latest.filter((v) => v.routeId === routeId);
      const next = mine.length === 0 ? NONE : mine;
      if (shown && same(shown, next)) return;
      shown = next;
      setVehicles(next);
    };
    const off = mapVehicleFeed.subscribe((all) => {
      latest = all;
      // La primera vez, en el acto; después, al ritmo de la lista.
      if (shown === null) show();
    });
    const timer = window.setInterval(show, ROUTE_LIST_REFRESH_MS);
    return () => {
      off();
      window.clearInterval(timer);
    };
  }, [routeId]);
  return vehicles;
}

function same(a: readonly MapVehicle[], b: readonly MapVehicle[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const x = a[i];
    const y = b[i];
    if (x.id !== y.id || x.lat !== y.lat || x.lng !== y.lng || x.stale !== y.stale || x.directionId !== y.directionId) return false;
  }
  return true;
}
