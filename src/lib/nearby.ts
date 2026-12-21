// "Cerca de ti": los paraderos más cercanos a "Mi ubicación", uno para la
// tarjeta, el mapa (pines y micros que vienen) y App, y la estación del
// Biotrén más cercana si queda a una caminata (STATION_RADIUS_M). Se recalcula solo al
// moverse unos 25 m (una celda de la grilla) y la identidad del estado cambia
// solo entonces: una posición nueva no vuelve a renderizar a nadie. Cerrar la
// tarjeta lo apaga hasta el próximo encendido de la ubicación.
//
// Como la ubicación, nada de esto sale del equipo ni va a la URL.

import { BIOTREN_L1_STOPS, BIOTREN_L2_STOPS } from '@/data/biotren.generated';
import { GTFS_STOPS } from '@/data/gtfs-stops';
import { getMyLocation, inGranConcepcion, subscribeMyLocation } from '@/lib/my-location';
import { nearestPoints } from '@/lib/nearest-stop';
import type { LatLng } from '@/types/ui-contracts';
import type { Paradero, Stop } from '@/types/transport';

export const NEARBY_RADIUS_M = 800;
/** Una estación del Biotrén se ofrece hasta unos 20 min a pie: más lejos que un paradero, porque el tren va más lejos y más seguido que una micro. */
export const STATION_RADIUS_M = 1_500;
const NEARBY_LIMIT = 3;
/** Caminando a ~4,5 km/h. */
export const WALK_M_PER_MIN = 75;
/** Grilla de ~25 m: moverse dentro de la misma celda no recalcula. */
const GRID = 4_000;

/** Las estaciones de las dos líneas, una vez cada una (Concepción está en las dos). */
const STATIONS: readonly Stop[] = [...new Map([...BIOTREN_L1_STOPS, ...BIOTREN_L2_STOPS].map((s) => [s.id, s] as const)).values()];

export interface NearbyStop {
  stop: Paradero;
  /** En línea recta desde el centro de la celda. */
  meters: number;
}

export interface NearbyStation {
  station: Stop;
  /** En línea recta desde el centro de la celda. */
  meters: number;
}

export interface NearbyState {
  /** La de my-location: sube con cada encendido. */
  session: number;
  at: LatLng;
  /** Del más cercano al más lejano; puede venir vacío (no hay paraderos a 800 m). */
  stops: NearbyStop[];
  /** La estación del Biotrén más cercana, a STATION_RADIUS_M o menos; null si no hay. */
  station: NearbyStation | null;
}

let dismissedSession: number | null = null;
let state: NearbyState | null = null;
let stateKey = '';
let unsubscribeLocation: (() => void) | null = null;
const listeners = new Set<() => void>();

/** Rehace el estado si cambió la celda, la sesión o el cierre; true si cambió. */
function refresh(): boolean {
  const loc = getMyLocation();
  const fix = loc.status === 'on' ? loc.fix : null;
  const active = !!fix && inGranConcepcion(fix.lat, fix.lng) && dismissedSession !== loc.session;
  const latCell = fix ? Math.round(fix.lat * GRID) : 0;
  const lngCell = fix ? Math.round(fix.lng * GRID) : 0;
  const key = active ? `${loc.session}|${latCell},${lngCell}` : '';
  if (key === stateKey) return false;
  stateKey = key;
  if (!active) {
    state = null;
  } else {
    const at = { lat: latCell / GRID, lng: lngCell / GRID };
    state = {
      session: loc.session,
      at,
      stops: nearestPoints(at, GTFS_STOPS, NEARBY_RADIUS_M, NEARBY_LIMIT).map(({ item, meters }) => ({
        stop: item,
        meters,
      })),
      station: nearestPoints(at, STATIONS, STATION_RADIUS_M, 1).map(({ item, meters }) => ({ station: item, meters }))[0] ?? null,
    };
  }
  return true;
}

function notify(): void {
  if (refresh()) for (const listener of listeners) listener();
}

export function getNearby(): NearbyState | null {
  refresh();
  return state;
}

export function subscribeNearby(listener: () => void): () => void {
  listeners.add(listener);
  unsubscribeLocation ??= subscribeMyLocation(notify);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && unsubscribeLocation) {
      unsubscribeLocation();
      unsubscribeLocation = null;
    }
  };
}

/** Cierra "Cerca de ti" (tarjeta y mapa) hasta que se vuelva a encender la ubicación. */
export function dismissNearby(): void {
  dismissedSession = getMyLocation().session;
  notify();
}

/** Minutos a pie en línea recta, al menos 1. */
export function walkingMinutes(meters: number): number {
  return Math.max(1, Math.ceil(meters / WALK_M_PER_MIN));
}

/** «250 m · 4 min a pie» (redondeado a 10 m; desde 1 km, «1,2 km»), en línea recta. */
export function walkLabel(meters: number): string {
  const distance = meters < 1_000 ? `${Math.round(meters / 10) * 10} m` : `${(meters / 1_000).toFixed(1).replace('.', ',')} km`;
  return `${distance} · ${walkingMinutes(meters)} min a pie`;
}
