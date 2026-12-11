// Paraderos por donde las micros de una línea no pasan porque van por otra
// calle (/api/bypassed-stops), del recolector propio: cada noche mira el día
// anterior y, por línea, sentido y paradero, cuenta las micros distintas que
// pasaron por el paradero y las que se fueron por otra calle (con el GPS cada
// 30 s: dos reportes o más lejos del recorrido entre el paradero de antes y el
// de después, y la línea entre ellos lejos del paradero). Un paradero sale si
// el último día con datos fue «por otra calle», con 2 días o más y 3 micros o
// más en los últimos 7 días con datos; se quita solo el primer día en que
// vuelven a pasar. Lo que dice no es un desvío de hoy (eso es /api/detours):
// es el recorrido oficial que ya no calza con la calle, y vale a cualquier
// hora. Los casos que lo destaparon (9-12-2026): la 401 y la 411 por San
// Martín y Serrano, siete líneas en Diego Portales, la 72K, la 41C...
//
// El Worker la guarda una hora: se pide al abrir una ficha de paradero o de
// línea, o al planificar, y de nuevo pasada BYPASSED_REFRESH_MS con la
// pestaña a la vista. Todos los que la leen comparten una sola copia y una
// sola consulta. Si falla, no hay aviso: el visor sigue con el recorrido
// oficial.

import { useEffect, useSyncExternalStore } from 'react';

export const BYPASSED_REFRESH_MS = 60 * 60_000;

/** Un paradero por donde un sentido no pasa, con lo que lo muestra. */
export interface BypassedStopItem {
  /** stop_id del GTFS, sin el prefijo del visor. */
  stop: string;
  /** Días en que sus micros fueron por otra calle… */
  days: number;
  /** …de los días con datos (2 micros o más) que miró. */
  of: number;
  /** Micros que fueron por otra calle en esos días. */
  micros: number;
  /** Micros que pasaron por el paradero en los días que miró. */
  passed: number;
  /** El último día en que fueron por otra calle (YYYY-MM-DD, de Chile). */
  last: string;
}

/** Un sentido de una línea con paraderos por donde no pasa, como lo manda /api/bypassed-stops. */
export interface BypassedLineItem {
  /** Código de la línea en el GTFS ("401", "14ZU"), el `code` del recorrido en el visor. */
  route: string;
  directionId: 0 | 1;
  stops: BypassedStopItem[];
}

export interface BypassedStops {
  /** Cuándo la armó el recolector (ms); 0 si no hay una reciente. */
  at: number;
  /** Los días que miró, del más viejo al más nuevo (YYYY-MM-DD). */
  days: string[];
  lines: BypassedLineItem[];
}

const whole = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const isDay = (value: unknown): value is string => typeof value === 'string' && DAY.test(value);

function parseStop(raw: unknown): BypassedStopItem | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.stop !== 'string' || r.stop === '' || !isDay(r.last)) return null;
  if (!whole(r.days) || !whole(r.of) || !whole(r.micros) || !whole(r.passed)) return null;
  if (r.days < 1 || r.days > r.of || r.micros < 1) return null;
  return { stop: r.stop, days: r.days, of: r.of, micros: r.micros, passed: r.passed, last: r.last };
}

function parseLine(raw: unknown): BypassedLineItem | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.route !== 'string' || (r.directionId !== 0 && r.directionId !== 1) || !Array.isArray(r.stops)) return null;
  const stops = r.stops.flatMap((s) => parseStop(s) ?? []);
  return stops.length > 0 ? { route: r.route, directionId: r.directionId, stops } : null;
}

/** Lo que llega, validado; null si no se entiende. Sin lista reciente, ninguna línea. */
export function parseBypassedStops(raw: unknown): BypassedStops | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as { at?: unknown; days?: unknown; lines?: unknown };
  if (!Array.isArray(r.lines)) return null;
  const at = typeof r.at === 'string' ? Date.parse(r.at) : NaN;
  if (!Number.isFinite(at) || at <= 0) return { at: 0, days: [], lines: [] };
  const days = Array.isArray(r.days) ? r.days.filter(isDay) : [];
  return { at, days, lines: r.lines.flatMap((l) => parseLine(l) ?? []) };
}

let list: BypassedStops | null = null;
let loadedAt = 0;
let inFlight: Promise<void> | null = null;
const listeners = new Set<() => void>();

function load(): Promise<void> {
  inFlight ??= fetch('/api/bypassed-stops', { headers: { accept: 'application/json' } })
    .then(async (res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const parsed = parseBypassedStops(await res.json());
      if (!parsed) throw new Error('respuesta ilegible');
      list = parsed;
      for (const listener of listeners) listener();
    })
    .catch(() => {})
    .finally(() => {
      loadedAt = Date.now();
      inFlight = null;
    });
  return inFlight;
}

function refreshIfOld(): void {
  if (!document.hidden && Date.now() - loadedAt >= BYPASSED_REFRESH_MS) void load();
}

let users = 0;
let timer: number | undefined;

function startRefreshing(): () => void {
  users += 1;
  if (users === 1) {
    refreshIfOld();
    timer = window.setInterval(refreshIfOld, 5 * 60_000);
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

const getList = () => list;

/** La última lista que llegó (null mientras no llega o si falla). Sin `enabled`, no la pide (pero da la que ya llegó). */
export function useBypassedStops(enabled = true): BypassedStops | null {
  useEffect(() => (enabled ? startRefreshing() : undefined), [enabled]);
  return useSyncExternalStore(subscribe, getList, getList);
}

/** Solo para pruebas: olvida lo guardado. */
export function resetBypassedStops(): void {
  list = null;
  loadedAt = 0;
  inFlight = null;
}
