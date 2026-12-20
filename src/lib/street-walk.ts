// Caminatas del planificador por calles y veredas (OpenStreetMap), sin
// mandar A ni B a ningún servicio: todo sale de src/data/walk-links.generated.ts
// (`npm run sync:walks`), un chunk aparte que baja al abrir el planificador.
//
// - Entre dos paraderos (un cambio de micro): los metros exactos por la red
//   peatonal, medidos al armar los datos, hasta 600 m. Dos paraderos sobre la
//   red sin un camino de 600 m o menos no sirven para cambiar, aunque en línea
//   recta queden cerca (el Biobío, un cerro, una autopista).
// - De A o B a un paradero: la línea recta por el factor de rodeo del
//   paradero hacia el lado donde queda el punto y a esa distancia (medido hasta
//   2 km: un río o una vía sin paso salen ahí). Contra la caminata exacta, el
//   error típico es de ~20 m hasta 800 m (WALK_LINKS_META.check).
//
// Mientras el chunk no llega (o si no llega), la caminata es la línea recta
// por DEFAULT_WALK_FACTOR y el planificador no dice «por calles».

import { useEffect, useSyncExternalStore } from 'react';
import { distanceMeters, type LatLng } from '@/lib/geo';
import { decodeWalkTables, walkFactor, type WalkTables } from '@/lib/walk-codec';
import type { Stop } from '@/types/transport';

/**
 * Cuánto más que la línea recta se camina en el Gran Concepción (mediana de la
 * red; `walk-links.test.ts` lo compara con WALK_LINKS_META.defaultFactor).
 */
export const DEFAULT_WALK_FACTOR = 1.3;

type StopPoint = Pick<Stop, 'id' | 'lat' | 'lng'>;

export interface StreetWalk {
  /** true: por calles (datos de OSM); false: línea recta por el factor típico. */
  streets: boolean;
  /** Metros a pie de un punto (A o B) al paradero. */
  toStop(point: LatLng, stop: StopPoint): number;
  /** Metros a pie entre dos paraderos; Infinity si por calles no hay camino corto. */
  between(a: StopPoint, b: StopPoint): number;
}

const toLatLng = (stop: StopPoint): LatLng => [stop.lat, stop.lng];

/** Sin datos de calles: la línea recta por el factor típico. */
export const ESTIMATED_WALK: StreetWalk = {
  streets: false,
  toStop: (point, stop) => distanceMeters(point, toLatLng(stop)) * DEFAULT_WALK_FACTOR,
  between: (a, b) => (a.id === b.id ? 0 : distanceMeters(toLatLng(a), toLatLng(b)) * DEFAULT_WALK_FACTOR),
};

/** Rumbo del paradero al punto, en radianes desde el norte en el sentido del reloj. */
function bearing(from: StopPoint, to: LatLng): number {
  const dy = to[0] - from.lat;
  const dx = (to[1] - from.lng) * Math.cos((from.lat * Math.PI) / 180);
  return Math.atan2(dx, dy);
}

export function streetWalkFrom(tables: WalkTables, defaultFactor: number): StreetWalk {
  return {
    streets: true,
    toStop(point, stop) {
      const straight = distanceMeters(point, toLatLng(stop));
      const i = tables.index.get(stop.id);
      const factor = i === undefined ? Number.NaN : walkFactor(tables, i, bearing(stop, point), straight, defaultFactor);
      // Nunca menos que la línea recta (el factor bajo 1 es el borde de la grilla).
      return straight * Math.max(1, Number.isNaN(factor) ? defaultFactor : factor);
    },
    between(a, b) {
      if (a.id === b.id) return 0;
      const i = tables.index.get(a.id);
      const j = tables.index.get(b.id);
      if (i !== undefined && j !== undefined && tables.onNetwork[i] && tables.onNetwork[j]) {
        return tables.links[i].get(j) ?? Infinity;
      }
      return distanceMeters(toLatLng(a), toLatLng(b)) * defaultFactor;
    },
  };
}

// ── Carga del chunk (una vez por sesión) ────────────────────────────────────
let current: StreetWalk = ESTIMATED_WALK;
let requested = false;
let version = 0;
const listeners = new Set<() => void>();

function load(): void {
  if (requested) return;
  requested = true;
  import('@/data/walk-links.generated')
    .then(({ WALK_STOP_IDS, WALK_FACTORS, WALK_LINKS, WALK_LINKS_META }) => {
      current = streetWalkFrom(decodeWalkTables(WALK_STOP_IDS, WALK_FACTORS, WALK_LINKS), WALK_LINKS_META.defaultFactor);
      version++;
      listeners.forEach((listener) => listener());
    })
    .catch(() => {
      // Sin el chunk (sin conexión): queda la estimación; se reintenta al volver a abrir.
      requested = false;
    });
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
const getVersion = () => version;

/** Las caminatas por calles; pide el chunk la primera vez que `enabled` es true. */
export function useStreetWalk(enabled: boolean): StreetWalk {
  useEffect(() => {
    if (enabled) load();
  }, [enabled]);
  useSyncExternalStore(subscribe, getVersion, getVersion);
  return current;
}
