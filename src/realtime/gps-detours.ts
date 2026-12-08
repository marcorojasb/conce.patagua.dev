// Desvíos que ve el GPS (/api/detours): paraderos que una línea se está
// saltando hoy según el recolector propio. El recolector la rehace una vez por
// hora y el Worker la guarda 5 min: se pide al abrir el visor y de nuevo
// pasados GPS_DETOURS_REFRESH_MS con la pestaña a la vista. Todos los que la
// leen (tarjeta del mapa, ficha de línea y de paradero) comparten una sola
// copia y una sola consulta. Si falla, no hay desvíos del GPS: quedan los
// avisos curados.

import { useEffect, useSyncExternalStore } from 'react';

export const GPS_DETOURS_REFRESH_MS = 15 * 60_000;

/** Un sentido de una línea que se está saltando paraderos, como lo manda /api/detours. */
export interface GpsDetourItem {
  /** Código de la línea en el GTFS ("14ZU"), el `code` del recorrido en el visor. */
  route: string;
  directionId: 0 | 1;
  /** stop_id del GTFS, sin el prefijo del visor, en orden. */
  stops: string[];
  micros: number;
  since: string;
  lastJump: string;
}

const EMPTY: readonly GpsDetourItem[] = [];

let items: readonly GpsDetourItem[] = EMPTY;
let loadedAt = 0;
let inFlight: Promise<void> | null = null;
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

/** Lo que llega, validado: lo que no calza se deja fuera. */
export function parseGpsDetours(raw: unknown): GpsDetourItem[] | null {
  if (typeof raw !== 'object' || raw === null || !Array.isArray((raw as { detours?: unknown }).detours)) return null;
  const out: GpsDetourItem[] = [];
  for (const d of (raw as { detours: unknown[] }).detours) {
    if (typeof d !== 'object' || d === null) continue;
    const r = d as Record<string, unknown>;
    if (typeof r.route !== 'string' || (r.directionId !== 0 && r.directionId !== 1)) continue;
    if (!Array.isArray(r.stops) || typeof r.micros !== 'number') continue;
    if (typeof r.since !== 'string' || !Number.isFinite(Date.parse(r.since))) continue;
    if (typeof r.lastJump !== 'string' || !Number.isFinite(Date.parse(r.lastJump))) continue;
    const stops = r.stops.filter((s): s is string => typeof s === 'string');
    if (stops.length === 0) continue;
    out.push({ route: r.route, directionId: r.directionId, stops, micros: r.micros, since: r.since, lastJump: r.lastJump });
  }
  return out;
}

function load(): Promise<void> {
  inFlight ??= fetch('/api/detours', { headers: { accept: 'application/json' } })
    .then(async (res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const parsed = parseGpsDetours(await res.json());
      if (!parsed) throw new Error('respuesta ilegible');
      items = parsed.length > 0 ? parsed : EMPTY;
      emit();
    })
    .catch(() => {})
    .finally(() => {
      loadedAt = Date.now();
      inFlight = null;
    });
  return inFlight;
}

function refreshIfOld(): void {
  if (!document.hidden && Date.now() - loadedAt >= GPS_DETOURS_REFRESH_MS) void load();
}

let users = 0;
let timer: number | undefined;

function startRefreshing(): () => void {
  users += 1;
  if (users === 1) {
    refreshIfOld();
    timer = window.setInterval(refreshIfOld, 60_000);
    document.addEventListener('visibilitychange', refreshIfOld);
  }
  return () => {
    users -= 1;
    if (users === 0) {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refreshIfOld);
    }
  };
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const getItems = () => items;

/** Los desvíos que ve el GPS; vacío mientras no llegan o si la consulta falla. */
export function useGpsDetourItems(): readonly GpsDetourItem[] {
  useEffect(startRefreshing, []);
  return useSyncExternalStore(subscribe, getItems, getItems);
}
