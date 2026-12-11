// Cuánto se equivocan los minutos que anuncia la app (/api/app-error), del
// recolector propio. Cada día junta los anuncios de la app con GPS con el paso
// real de esa misma micro por el paradero (con su GPS cada 30 s) y mide, por
// tipo de día, bloque de horas y plazo anunciado, el atraso mediano de la app
// y cuánto se equivocan los minutos ya corregidos; además, lo que se aparta
// cada línea y cada paradero. Junta los últimos 14 días procesados. Del 6 al
// 9-12-2026: en las puntas de la tarde las micros llegan después de lo
// anunciado (hasta 2,4 min a 20 min o más de plazo) y de madrugada antes
// (hasta 6); la 201 y la 401 llegan antes y la 50S o la 90X, después; y hay
// paraderos donde la app es muy optimista. Corregido, el error típico a 10–20
// min de plazo bajó de 3,0 a 2,4 min y a 20 o más, de 4,3 a 3,1.
//
// Lo usa el planificador con «Ahora» para la micro anunciada que se alcanza
// (src/lib/journey-live.ts). El Worker lo guarda una hora: se pide al
// planificar con llegadas en vivo y de nuevo pasada APP_ERROR_REFRESH_MS con
// la pestaña a la vista. Si falla o no hay medición, el planificador sigue con
// el error fijo por plazo (APP_ERROR de journey-live.ts).

import { useEffect, useSyncExternalStore } from 'react';
import { chileClock } from '@/lib/chile-time';
import { travelDayType } from '@/realtime/travel-times';

export const APP_ERROR_REFRESH_MS = 60 * 60_000;
/** Anuncios medidos que necesita una celda (tipo de día, bloque y plazo) para usarla; con menos, el error fijo por plazo. */
export const APP_ERROR_MIN_ANNOUNCEMENTS = 30;

export interface AppErrorCell {
  /** Atraso mediano de la app: paso real menos lo anunciado, en minutos (positivo: llega después). */
  biasMin: number;
  /** Error típico de los minutos corregidos (mediana del error absoluto). */
  typicalMin: number;
  /** El error absoluto de los minutos corregidos que no se pasa 9 de cada 10 veces. */
  p90Min: number;
  /** Anuncios medidos (0: sin dato). */
  n: number;
}

export interface AppErrorTable {
  /** Cuándo la armó el recolector (ms); 0 sin una medición reciente. */
  at: number;
  /** Los días que junta, del más viejo al más nuevo (YYYY-MM-DD, de Chile). */
  days: string[];
  /** Plazos anunciados: hasta antes de tantos minutos; el último sin tope. */
  bands: number[];
  /** Bloques de horas de Chile: desde tal hora (el primero, desde la medianoche). */
  hours: number[];
  /** Por tipo de día (`travelDayType`), bloque y plazo. */
  cells: AppErrorCell[][][];
  /** Lo que se aparta cada sentido de una línea por plazo (`appErrorLineKey`), en minutos. */
  lines: Map<string, number[]>;
  /** Lo que se aparta cada paradero (stop_id del GTFS) por plazo, después de su línea. */
  stops: Map<string, number[]>;
}

/** Clave de un sentido: el `code` del recorrido y su sentido; «#AU» los buses con acceso universal de la 201, que la fuente sigue aparte. */
export function appErrorLineKey(route: string, directionId: 0 | 1, universal: boolean): string {
  return `${route}#${directionId}${universal ? '#AU' : ''}`;
}

const DAY_TYPES = 3;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

/** Cifras en aumento, de a lo más `most`; null si no. */
function steps(value: unknown, most: number): number[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > most) return null;
  return value.every((v, i) => finite(v) && v > 0 && (i === 0 || v > value[i - 1])) ? (value as number[]) : null;
}

/** Un desvío por plazo: `width` cifras de a lo más 30 min; null si no. */
function offsets(value: unknown, width: number): number[] | null {
  return Array.isArray(value) && value.length === width && value.every((v) => finite(v) && Math.abs(v) <= 30) ? (value as number[]) : null;
}

function grid(value: unknown, blocks: number, width: number): unknown[][][] | null {
  const ok =
    Array.isArray(value) &&
    value.length === DAY_TYPES &&
    value.every((t) => Array.isArray(t) && t.length === blocks && t.every((row) => Array.isArray(row) && row.length === width));
  return ok ? (value as unknown[][][]) : null;
}

const EMPTY: Omit<AppErrorTable, 'lines' | 'stops'> = { at: 0, days: [], bands: [], hours: [], cells: [] };

/** Lo que llega, validado; null si no se entiende. Sin una medición reciente, `at` 0 y sin celdas. */
export function parseAppError(raw: unknown): AppErrorTable | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (!Array.isArray(r.lines) || typeof r.stops !== 'object' || r.stops === null) return null;
  const empty = (): AppErrorTable => ({ ...EMPTY, lines: new Map(), stops: new Map() });
  const at = typeof r.at === 'string' ? Date.parse(r.at) : NaN;
  const bands = steps(r.bands, 8);
  const hours = steps(r.hours, 12);
  if (!Number.isFinite(at) || at <= 0 || !bands || !hours) return empty();
  const width = bands.length + 1;
  const blocks = hours.length + 1;
  const [bias, typical, p90, n] = [grid(r.bias, blocks, width), grid(r.typical, blocks, width), grid(r.p90, blocks, width), grid(r.n, blocks, width)];
  if (!bias || !typical || !p90 || !n) return empty();
  const cells = bias.map((rows, t) =>
    rows.map((row, h) =>
      row.map((b, k): AppErrorCell => {
        const [ty, p, count] = [typical[t][h][k], p90[t][h][k], n[t][h][k]];
        const ok = finite(b) && Math.abs(b) <= 30 && finite(ty) && ty >= 0 && finite(p) && p >= 0 && finite(count) && count >= 0;
        return ok ? { biasMin: b, typicalMin: ty, p90Min: p, n: count } : { biasMin: 0, typicalMin: 0, p90Min: 0, n: 0 };
      }),
    ),
  );
  const lines = new Map<string, number[]>();
  for (const line of r.lines) {
    if (typeof line !== 'object' || line === null) continue;
    const l = line as Record<string, unknown>;
    const row = offsets(l.bias, width);
    if (typeof l.route !== 'string' || (l.directionId !== 0 && l.directionId !== 1) || !row) continue;
    const key = appErrorLineKey(l.route, l.directionId, l.universal === true);
    if (!lines.has(key)) lines.set(key, row);
  }
  const stops = new Map<string, number[]>();
  for (const [stop, value] of Object.entries(r.stops as Record<string, unknown>)) {
    const row = offsets(value, width);
    if (row) stops.set(stop, row);
  }
  const days = Array.isArray(r.days) ? r.days.filter((d): d is string => typeof d === 'string' && DAY.test(d)) : [];
  return { at, days, bands, hours, cells, lines, stops };
}

/** Un anuncio de la app con GPS: cuándo y a cuántos minutos, de qué sentido y en qué paradero. */
export interface AppErrorQuery {
  /** Cuándo lo anunció la app (ms Unix). */
  at: number;
  /** Minutos que anunció. */
  announcedMin: number;
  /** El sentido (`appErrorLineKey`). */
  line: string;
  /** stop_id del GTFS del paradero. */
  stop: string;
}

/** Lo que se le corrige a un anuncio y cuánto se equivoca lo corregido, en minutos. */
export interface AppErrorEstimate {
  /** Lo que se suma a lo anunciado: el atraso de su hora y plazo, más lo que se apartan su línea y su paradero. */
  biasMin: number;
  typicalMin: number;
  p90Min: number;
}

/**
 * Lo medido para un anuncio, en la celda de su tipo de día, bloque de horas
 * y plazo; null sin medición o con menos de APP_ERROR_MIN_ANNOUNCEMENTS
 * anuncios en esa celda (entonces vale el error fijo por plazo).
 */
export function measuredAppError(table: AppErrorTable | null, query: AppErrorQuery): AppErrorEstimate | null {
  if (!table || table.at <= 0) return null;
  const date = new Date(query.at);
  const hour = Math.floor(chileClock(date).minutes / 60);
  const block = table.hours.filter((from) => hour >= from).length;
  const found = table.bands.findIndex((upTo) => query.announcedMin < upTo);
  const band = found < 0 ? table.bands.length : found;
  const cell = table.cells[travelDayType(date)]?.[block]?.[band];
  if (!cell || cell.n < APP_ERROR_MIN_ANNOUNCEMENTS) return null;
  const line = table.lines.get(query.line)?.[band] ?? 0;
  const stop = table.stops.get(query.stop)?.[band] ?? 0;
  return { biasMin: cell.biasMin + line + stop, typicalMin: cell.typicalMin, p90Min: cell.p90Min };
}

let table: AppErrorTable | null = null;
let loadedAt = 0;
let inFlight: Promise<void> | null = null;
const listeners = new Set<() => void>();

function load(): Promise<void> {
  inFlight ??= fetch('/api/app-error', { headers: { accept: 'application/json' } })
    .then(async (res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const parsed = parseAppError(await res.json());
      if (!parsed) throw new Error('respuesta ilegible');
      table = parsed;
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
  if (!document.hidden && Date.now() - loadedAt >= APP_ERROR_REFRESH_MS) void load();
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

const getTable = () => table;

/** La última medición que llegó (null mientras no llega o si falla). Sin `enabled`, no la pide (pero da la que ya llegó). */
export function useAppError(enabled = true): AppErrorTable | null {
  useEffect(() => (enabled ? startRefreshing() : undefined), [enabled]);
  return useSyncExternalStore(subscribe, getTable, getTable);
}

/** Solo para pruebas: olvida lo guardado. */
export function resetAppError(): void {
  table = null;
  loadedAt = 0;
  inFlight = null;
}
