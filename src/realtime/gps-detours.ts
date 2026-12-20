// Desvíos que ve el GPS (/api/detours), del recolector propio: tramos por
// donde las micros no están pasando, con cuántas de las últimas pasaron (si
// pasan algunas, el desvío es de una parte de las micros), dónde dejan y
// retoman su recorrido, sus líneas, por qué calles van (si el recolector lo
// pudo ajustar), en qué días anteriores pasó lo mismo a esa hora, si a esta
// hora es lo de siempre (lo normal por hora y tipo de día del recolector) y,
// por una hora, los que ya terminaron, con desde cuándo volvieron a pasar. El
// recolector los rehace al cerrar cada ciclo de 15 min y el Worker los guarda
// 5 min: se piden al abrir el visor y de nuevo pasados GPS_DETOURS_REFRESH_MS
// con la pestaña a la vista, o GPS_DETOURS_ACTIVE_REFRESH_MS mientras algún
// desvío sigue (para saber antes cuándo vuelven a pasar o si crece). Todos los que los leen (chip y ficha de avisos,
// fichas de línea y de paradero, mapa y planificador) comparten una sola
// copia y una sola consulta. Si falla, no hay desvíos del GPS: quedan los
// avisos curados.

import { useEffect, useSyncExternalStore } from 'react';

export const GPS_DETOURS_REFRESH_MS = 15 * 60_000;
/** Mientras algún desvío sigue: lo que el Worker guarda cada respuesta. */
export const GPS_DETOURS_ACTIVE_REFRESH_MS = 5 * 60_000;

/** Cada cuánto releerlos: más seguido mientras algún desvío sigue. */
export function gpsDetoursRefreshMs(active: readonly unknown[]): number {
  return active.length > 0 ? GPS_DETOURS_ACTIVE_REFRESH_MS : GPS_DETOURS_REFRESH_MS;
}

/**
 * Lo que hicieron las últimas micros que vio el GPS en los paraderos del
 * tramo (hasta 6 por línea y paradero): cuántas veces pasaron y cuántas se lo
 * saltaron.
 */
export interface GpsDetourRecent {
  passed: number;
  skipped: number;
}

/** Una línea de un tramo, como la manda /api/detours. */
export interface GpsDetourLineItem {
  /** Código de la línea en el GTFS ("14ZU"), el `code` del recorrido en el visor. */
  route: string;
  directionId: 0 | 1;
  /** stop_id del GTFS, sin el prefijo del visor, en el orden del sentido. */
  stops: string[];
  /** Último paradero por donde pasa antes de dejar el recorrido y primero al volver (stop_id; null si no se sabe). */
  from: string | null;
  to: string | null;
  micros: number;
  since: string;
  /** En sus paraderos; null si el recolector no lo manda. */
  recent: GpsDetourRecent | null;
}

/** Por dónde van las micros de unas líneas del tramo, por las calles. */
export interface GpsDetourPathItem {
  lines: { route: string; directionId: 0 | 1 }[];
  /** Polilínea codificada (5 decimales). */
  points: string;
}

/** Un tramo por donde las micros no están pasando (o volvieron a pasar hace poco). */
export interface GpsDetourSectionItem {
  id: string;
  /** calle: dejaron de pasar las micros de varias líneas; linea: cambió una línea. */
  kind: 'calle' | 'linea';
  /** Paraderos por donde no pasan (stop_id), en orden. */
  stops: string[];
  /** En esos paraderos, juntando sus líneas; null si el recolector no lo manda. */
  recent: GpsDetourRecent | null;
  from: string | null;
  to: string | null;
  lines: GpsDetourLineItem[];
  micros: number;
  since: string;
  /** Cuándo dio el aviso el recolector; en una respuesta que no lo trae, `since`. */
  detectedAt: string;
  /** Cuándo se supo que volvieron a pasar las micros; null mientras sigue. */
  endedAt: string | null;
  /** Desde cuándo volvieron a pasar (la primera micro, antes de que se supiera); null si no se sabe. */
  backAt: string | null;
  /** Por dónde van, un camino por grupo de líneas; vacío si el recolector no lo pudo ajustar a las calles. */
  paths: GpsDetourPathItem[];
  /** Los días anteriores en que estos paraderos también tuvieron aviso a la misma hora (la hora de ese aviso); vacío si no se repite. */
  repeats: string[];
  /** Si a esta hora es lo de siempre; null mientras el recolector no lo sepa (entonces manda `repeats`). */
  habit: GpsDetourHabitItem | null;
}

/** Lo que dice lo normal por hora y tipo de día del recolector de un desvío. */
export interface GpsDetourHabitItem {
  /** El tipo de día de hoy: 0 hábil, 1 sábado, 2 domingo o festivo. */
  dayType: 0 | 1 | 2;
  /** Horas de Chile [desde, hasta) seguidas en que es lo de siempre, con la de ahora; null si a esta hora es novedad. */
  hours: [number, number] | null;
  /**
   * Si es lo de siempre ese día de la semana (0 lunes … 6 domingo), no en
   * todos los de su tipo: una feria de los martes. No va si no.
   */
  weekday?: number;
}

/** Un sentido que hoy se está saltando paraderos: lo que lee el planificador. */
export interface GpsDetourItem {
  route: string;
  directionId: 0 | 1;
  stops: string[];
  micros: number;
  since: string;
}

const EMPTY_SECTIONS: readonly GpsDetourSectionItem[] = [];
const EMPTY_ITEMS: readonly GpsDetourItem[] = [];

let sections: readonly GpsDetourSectionItem[] = EMPTY_SECTIONS;
let items: readonly GpsDetourItem[] = EMPTY_ITEMS;
let loadedAt = 0;
let inFlight: Promise<void> | null = null;
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

const isTime = (value: unknown): value is string => typeof value === 'string' && Number.isFinite(Date.parse(value));
const stopList = (value: unknown): string[] => (Array.isArray(value) ? value.filter((s): s is string => typeof s === 'string') : []);
const stopOrNull = (value: unknown): string | null => (typeof value === 'string' ? value : null);
const isCount = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0;

function parseRecent(raw: unknown): GpsDetourRecent | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  return isCount(r.passed) && isCount(r.skipped) && r.passed + r.skipped > 0 ? { passed: r.passed, skipped: r.skipped } : null;
}

function parseLine(raw: unknown): GpsDetourLineItem | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.route !== 'string' || (r.directionId !== 0 && r.directionId !== 1)) return null;
  if (typeof r.micros !== 'number' || !isTime(r.since)) return null;
  const stops = stopList(r.stops);
  if (stops.length === 0) return null;
  return {
    route: r.route,
    directionId: r.directionId,
    stops,
    from: stopOrNull(r.from),
    to: stopOrNull(r.to),
    micros: r.micros,
    since: r.since,
    recent: parseRecent(r.recent),
  };
}

const POLYLINE = /^[?-~]{4,}$/;

function parsePath(raw: unknown): GpsDetourPathItem | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.points !== 'string' || !POLYLINE.test(r.points) || !Array.isArray(r.lines)) return null;
  const lines = r.lines.flatMap((l): GpsDetourPathItem['lines'] => {
    const x = l as Record<string, unknown> | null;
    return x && typeof x.route === 'string' && (x.directionId === 0 || x.directionId === 1) ? [{ route: x.route, directionId: x.directionId }] : [];
  });
  return lines.length > 0 ? { lines, points: r.points } : null;
}

function parseHabit(raw: unknown): GpsDetourHabitItem | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (r.dayType !== 0 && r.dayType !== 1 && r.dayType !== 2) return null;
  if (r.hours === null) return { dayType: r.dayType, hours: null };
  if (!Array.isArray(r.hours) || r.hours.length !== 2) return null;
  const [from, to] = r.hours as unknown[];
  if (!Number.isInteger(from) || !Number.isInteger(to) || (from as number) < 0 || (to as number) > 24 || (from as number) >= (to as number)) return null;
  const weekday = Number.isInteger(r.weekday) && (r.weekday as number) >= 0 && (r.weekday as number) <= 6 ? (r.weekday as number) : null;
  return { dayType: r.dayType, hours: [from as number, to as number], ...(weekday != null ? { weekday } : {}) };
}

function parseSection(raw: unknown): GpsDetourSectionItem | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== 'string' || (r.kind !== 'calle' && r.kind !== 'linea')) return null;
  if (typeof r.micros !== 'number' || !isTime(r.since)) return null;
  if (r.endedAt != null && !isTime(r.endedAt)) return null;
  const lines = Array.isArray(r.lines) ? r.lines.flatMap((l) => parseLine(l) ?? []) : [];
  const stops = stopList(r.stops);
  if (lines.length === 0 || stops.length === 0) return null;
  const endedAt = r.endedAt == null ? null : (r.endedAt as string);
  return {
    id: r.id,
    kind: r.kind,
    stops,
    recent: parseRecent(r.recent),
    from: stopOrNull(r.from),
    to: stopOrNull(r.to),
    lines,
    micros: r.micros,
    since: r.since,
    detectedAt: isTime(r.detectedAt) ? r.detectedAt : r.since,
    endedAt,
    backAt: endedAt != null && isTime(r.backAt) && Date.parse(r.backAt) <= Date.parse(endedAt) ? r.backAt : null,
    paths: Array.isArray(r.paths) ? r.paths.flatMap((p) => parsePath(p) ?? []) : [],
    repeats: Array.isArray(r.repeats) ? r.repeats.filter(isTime) : [],
    habit: parseHabit(r.habit),
  };
}

/**
 * Lo que llega, validado: lo que no calza se deja fuera. Sin tramos (una
 * respuesta guardada de antes de que el recolector juntara las líneas), cada
 * línea y sentido de la lista vieja es un tramo de esa línea, sin dónde deja
 * ni retoma el recorrido.
 */
export function parseGpsDetours(raw: unknown): GpsDetourSectionItem[] | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as { sections?: unknown; detours?: unknown };
  if (Array.isArray(r.sections)) return r.sections.flatMap((s) => parseSection(s) ?? []);
  if (!Array.isArray(r.detours)) return null;
  return r.detours.flatMap((d) => {
    const line = parseLine({ ...(d as object), from: null, to: null });
    if (!line) return [];
    const id = `${line.route}#${line.directionId}@${line.since}`;
    return [
      {
        id,
        kind: 'linea' as const,
        stops: line.stops,
        recent: null,
        from: null,
        to: null,
        lines: [line],
        micros: line.micros,
        since: line.since,
        detectedAt: line.since,
        endedAt: null,
        backAt: null,
        paths: [],
        repeats: [],
        habit: null,
      },
    ];
  });
}

/** Los sentidos de los tramos que siguen, para el planificador. */
export function activeGpsDetourItems(list: readonly GpsDetourSectionItem[]): GpsDetourItem[] {
  return list
    .filter((s) => s.endedAt == null)
    .flatMap((s) => s.lines.map(({ route, directionId, stops, micros, since }) => ({ route, directionId, stops, micros, since })));
}

function load(): Promise<void> {
  inFlight ??= fetch('/api/detours', { headers: { accept: 'application/json' } })
    .then(async (res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const parsed = parseGpsDetours(await res.json());
      if (!parsed) throw new Error('respuesta ilegible');
      sections = parsed.length > 0 ? parsed : EMPTY_SECTIONS;
      const active = activeGpsDetourItems(parsed);
      items = active.length > 0 ? active : EMPTY_ITEMS;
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
  if (!document.hidden && Date.now() - loadedAt >= gpsDetoursRefreshMs(items)) void load();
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

const getSections = () => sections;
const getItems = () => items;

/** Los tramos que ve el GPS, los que siguen y los que terminaron hace poco; vacío mientras no llegan o si falla. */
export function useGpsDetourSections(): readonly GpsDetourSectionItem[] {
  useEffect(startRefreshing, []);
  return useSyncExternalStore(subscribe, getSections, getSections);
}

/** Los sentidos que hoy se saltan paraderos según el GPS (solo los desvíos que siguen). */
export function useGpsDetourItems(): readonly GpsDetourItem[] {
  useEffect(startRefreshing, []);
  return useSyncExternalStore(subscribe, getItems, getItems);
}

/** Solo para pruebas: olvida lo guardado. */
export function resetGpsDetours(): void {
  sections = EMPTY_SECTIONS;
  items = EMPTY_ITEMS;
  loadedAt = 0;
  inFlight = null;
}
