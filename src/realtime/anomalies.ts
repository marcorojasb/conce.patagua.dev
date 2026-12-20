// Lo que no anda como lo común a esta hora (/api/anomalies), del recolector
// propio: cada 5 min compara lo que mide el GPS con lo normal de cada tramo y
// línea en esa franja y ese tipo de día (lo normal se suma una vez al día con
// lo guardado de los días anteriores). Dice tres cosas, cada una solo si ya se
// cumplía en la evaluación anterior:
//
// - Trechos con un taco fuera de lo común: tramos seguidos donde al menos
//   tres micros fueron a 70 % o menos de lo común y la mediana de todas queda
//   muy por debajo de lo que varía ese tramo entre días y entre micros.
// - Líneas que no pasan: tienen micros con GPS, pero ninguna cruzó la mitad
//   de su recorrido en mucho más que su intervalo común.
// - Líneas que suelen tener micros con GPS a esta hora y no tienen ninguna; si
//   son la mayoría, la fuente no está mandando el GPS (`outage`) y no se dice
//   línea por línea.
//
// El Worker la guarda 60 s. Se pide al abrir el visor (la lee el chip de
// avisos del mapa) y de nuevo pasados ANOMALIES_IDLE_REFRESH_MS con la
// pestaña a la vista; con la ficha de avisos, la de una línea o un paradero, o
// la capa de velocidad prendidas, o mientras haya algo que decir (un taco, una
// línea que no pasa, la fuente sin GPS), pasados ANOMALIES_REFRESH_MS. Todos los que
// la leen comparten una sola copia y una sola consulta. Si falla, no hay nada
// que decir: nunca se inventa un taco ni una línea que no pasa.

import { useEffect, useSyncExternalStore } from 'react';

/** Cada cuánto evalúa el recolector: más seguido solo gasta llamadas al Worker. */
export const ANOMALIES_REFRESH_MS = 5 * 60_000;
/** Solo el chip del mapa. */
export const ANOMALIES_IDLE_REFRESH_MS = 10 * 60_000;
/**
 * Una evaluación más vieja que esto no dice nada de ahora. Llega con hasta
 * ~6 min (una cada 5 min y 60 s en el Worker); con el chip solo, a lo más
 * ~17 min antes de la siguiente consulta: así no se apaga entre una y otra.
 */
export const ANOMALIES_MAX_AGE_MS = 20 * 60_000;

/** Un trecho de tramos seguidos donde las micros van mucho más lento que lo común a esta hora. */
export interface TacoItem {
  /** Tramos en orden («paradero>paradero», stop_id del GTFS, sin el prefijo del visor). */
  segments: string[];
  /** Primer y último paradero del trecho (stop_id). */
  from: string;
  to: string;
  meters: number;
  /** Velocidad de las micros ahora y la común a esta hora en el trecho (km/h). */
  kmh: number;
  typicalKmh: number;
  /** En el tramo con más: micros más lentas que lo común y cuántas lo recorrieron. */
  micros: number;
  of: number;
  /** Desde cuándo (ms). */
  since: number;
  /** Líneas que pasan por todo el trecho: código del GTFS, el `code` del recorrido en el visor. */
  routes: string[];
  /** Días de su tipo que respaldan lo normal con que se juzgó (el menor de sus tramos); null si no viene. */
  days: number | null;
  /** Días anteriores de su tipo con un taco en alguno de sus tramos a esta hora («2026-12-16», el más reciente primero). */
  repeats: string[];
}

export type LineAnomalyKind = 'sin-gps' | 'no-pasa';

/** Una línea en un sentido que no anda como lo común a esta hora. */
export interface LineAnomalyItem {
  /** Código de la línea en el GTFS, el `code` del recorrido en el visor. */
  route: string;
  directionId: 0 | 1;
  /** Los buses con acceso universal de la línea (la 201 AU), que la fuente sigue aparte. */
  universal: boolean;
  kind: LineAnomalyKind;
  /** Desde cuándo (ms). */
  since: number;
  /** Micros con GPS que suele tener a esta hora (promedio) y las que tiene ahora. */
  expectedMicros: number;
  gpsNow: number;
  /** Solo `no-pasa`: minutos sin pasar por la mitad de su recorrido y su intervalo común. */
  minutes: number | null;
  typicalMinutes: number | null;
  /** Días de su tipo que respaldan lo normal con que se juzgó; null si no viene. */
  days: number | null;
}

export interface Anomalies {
  /** Cuándo evaluaron los detectores (ms); 0 si no hay una evaluación reciente. */
  at: number;
  outage: boolean;
  tacos: TacoItem[];
  lines: LineAnomalyItem[];
}

const SEGMENT = /^[0-9A-Za-z_-]{1,24}>[0-9A-Za-z_-]{1,24}$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const whole = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0;
const positive = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0;
const time = (value: unknown): number => (typeof value === 'string' ? Date.parse(value) : NaN);

function parseTaco(raw: unknown): TacoItem | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (!Array.isArray(r.segments) || r.segments.length === 0 || !r.segments.every((s) => typeof s === 'string' && SEGMENT.test(s))) return null;
  const segments = r.segments as string[];
  const from = segments[0].split('>')[0];
  const to = segments[segments.length - 1].split('>')[1];
  const since = time(r.since);
  if (r.from !== from || r.to !== to || !Number.isFinite(since)) return null;
  if (!positive(r.meters) || !positive(r.kmh) || !positive(r.typicalKmh) || r.kmh >= r.typicalKmh) return null;
  return {
    segments,
    from,
    to,
    meters: r.meters,
    kmh: r.kmh,
    typicalKmh: r.typicalKmh,
    micros: whole(r.micros) ? r.micros : 0,
    of: whole(r.of) ? r.of : 0,
    since,
    routes: Array.isArray(r.routes) ? r.routes.filter((x): x is string => typeof x === 'string') : [],
    days: whole(r.days) ? r.days : null,
    repeats: Array.isArray(r.repeats) ? [...new Set(r.repeats.filter((d): d is string => typeof d === 'string' && ISO_DATE.test(d)))] : [],
  };
}

function parseLine(raw: unknown): LineAnomalyItem | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.route !== 'string' || (r.directionId !== 0 && r.directionId !== 1)) return null;
  if (r.kind !== 'sin-gps' && r.kind !== 'no-pasa') return null;
  const since = time(r.since);
  if (!Number.isFinite(since)) return null;
  const minutes = positive(r.minutes) ? r.minutes : null;
  if (r.kind === 'no-pasa' && minutes == null) return null;
  return {
    route: r.route,
    directionId: r.directionId,
    universal: r.universal === true,
    kind: r.kind,
    since,
    expectedMicros: typeof r.expectedMicros === 'number' && r.expectedMicros >= 0 ? r.expectedMicros : 0,
    gpsNow: whole(r.gpsNow) ? r.gpsNow : 0,
    minutes,
    typicalMinutes: positive(r.typicalMinutes) ? r.typicalMinutes : null,
    days: whole(r.days) ? r.days : null,
  };
}

/** Lo que llega, validado; null si no se entiende. Sin evaluación reciente, nada. */
export function parseAnomalies(raw: unknown): Anomalies | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as { at?: unknown; outage?: unknown; tacos?: unknown; lines?: unknown };
  if (!Array.isArray(r.tacos) || !Array.isArray(r.lines)) return null;
  const at = time(r.at);
  if (!Number.isFinite(at)) return EMPTY;
  return {
    at,
    outage: r.outage === true,
    tacos: r.tacos.flatMap((t) => parseTaco(t) ?? []),
    lines: r.lines.flatMap((l) => parseLine(l) ?? []),
  };
}

const EMPTY: Anomalies = { at: 0, outage: false, tacos: [], lines: [] };

/** Lo que vale ahora: una evaluación de hace más de ANOMALIES_MAX_AGE_MS no dice nada. */
export function currentAnomalies(anomalies: Anomalies | null, now: number): Anomalies {
  if (!anomalies || anomalies.at <= 0 || now - anomalies.at > ANOMALIES_MAX_AGE_MS) return EMPTY;
  return anomalies;
}

let anomalies: Anomalies | null = null;
let loadedAt = 0;
let inFlight: Promise<void> | null = null;
const listeners = new Set<() => void>();

function load(): Promise<void> {
  inFlight ??= fetch('/api/anomalies', { headers: { accept: 'application/json' } })
    .then(async (res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const parsed = parseAnomalies(await res.json());
      if (!parsed) throw new Error('respuesta ilegible');
      anomalies = parsed;
      for (const listener of listeners) listener();
    })
    .catch(() => {})
    .finally(() => {
      loadedAt = Date.now();
      inFlight = null;
    });
  return inFlight;
}

/** Cuántos la leen, por cada cuánto la quieren: manda el más apurado. */
const wanted = new Map<number, number>();
let timer: number | undefined;

function refreshMs(): number {
  return anomaliesRefreshMs(Math.min(...wanted.keys()), anomalies);
}

/**
 * Cada cuánto releerla: lo que pide el más apurado y, mientras la última
 * evaluación dice algo que el visor muestra (un taco, una línea que no pasa o
 * la fuente sin GPS), cada vez que evalúa el recolector, para saber antes si
 * crece o termina.
 */
export function anomaliesRefreshMs(wanted: number, last: Anomalies | null): number {
  const speaking = last != null && (last.outage || last.tacos.length > 0 || last.lines.some((l) => l.kind === 'no-pasa' && !l.universal));
  return speaking ? Math.min(wanted, ANOMALIES_REFRESH_MS) : wanted;
}

function refreshIfOld(): void {
  if (wanted.size > 0 && !document.hidden && Date.now() - loadedAt >= refreshMs()) void load();
}

function startRefreshing(every: number): () => void {
  const first = wanted.size === 0;
  wanted.set(every, (wanted.get(every) ?? 0) + 1);
  if (first) {
    timer = window.setInterval(refreshIfOld, 60_000);
    document.addEventListener('visibilitychange', refreshIfOld);
  }
  refreshIfOld();
  return () => {
    const left = (wanted.get(every) ?? 1) - 1;
    if (left > 0) wanted.set(every, left);
    else wanted.delete(every);
    if (wanted.size === 0) {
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

const getAnomalies = () => anomalies;

/**
 * La última evaluación que llegó (null mientras no llega o si falla); quien la
 * usa mira su edad con currentAnomalies. `every`: cada cuánto la quiere al
 * día; sin `enabled`, no la pide.
 */
export function useAnomalies(enabled = true, every = ANOMALIES_REFRESH_MS): Anomalies | null {
  useEffect(() => (enabled ? startRefreshing(every) : undefined), [enabled, every]);
  return useSyncExternalStore(subscribe, getAnomalies, getAnomalies);
}

/** Solo para pruebas: olvida lo guardado. */
export function resetAnomalies(): void {
  anomalies = null;
  loadedAt = 0;
  inFlight = null;
}
