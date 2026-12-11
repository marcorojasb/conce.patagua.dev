// Sentidos en que la app no tiene ninguna micro con GPS ahora (/api/gps-alerts),
// del recolector propio: en cada paradero la app avisa «Alerta GPS: Servicio
// 10B (Ida) no está enviando información en tiempo real», y el recolector
// junta esos avisos de todos los paraderos en cada ronda de 5 min, con cuántas
// micros de ese sentido anunció la misma ronda con GPS. El Worker guarda la
// lista 60 s: se pide al abrir una ficha que la usa y de nuevo pasados
// GPS_ALERTS_REFRESH_MS con la pestaña a la vista. Todos los que la leen
// comparten una sola copia y una sola consulta. Si falla, no hay nota: la
// ficha sigue como antes (nunca se dice «ninguna micro con GPS» sin que la
// app lo diga).
//
// Qué dice el aviso, medido en las primeras rondas (9-12-2026 de noche, ~35
// sentidos por ronda): en 84 % de los casos sale en casi todos los paraderos
// del sentido, y en 69 % no había ninguna micro de ese sentido ni en la ronda
// ni en el GPS del recolector. Es «no hay micros con GPS en este sentido»,
// también cuando el sentido ya terminó por hoy; no necesariamente una falla
// del GPS. Sale parcial (en una parte de los paraderos) o con micros con GPS
// en la misma ronda en el resto: eso no es un sentido sin GPS.

import { useEffect, useSyncExternalStore } from 'react';

export const GPS_ALERTS_REFRESH_MS = 5 * 60_000;
/** Una lista de una ronda más vieja que esto no dice nada de ahora. */
export const GPS_ALERTS_MAX_AGE_MS = 15 * 60_000;
/** La app lo dijo en esta parte de los paraderos del sentido, o más… */
export const GPS_ALERT_MIN_SHARE = 0.8;
/** …y en al menos estos (una ronda cortada temprano no basta). */
export const GPS_ALERT_MIN_STOPS = 3;

/** Una línea en un sentido que la app da sin GPS, como la manda /api/gps-alerts. */
export interface GpsAlertLine {
  /** Código de la línea en el GTFS ("10BO"), el `code` del recorrido en el visor. */
  route: string;
  directionId: 0 | 1;
  /** Los buses con acceso universal de la línea (la 201 AU), que la fuente sigue aparte. */
  universal: boolean;
  /** En cuántos paraderos lo dijo la app… */
  stops: number;
  /** …por cuántos de los que respondieron pasa ese sentido según la red (null si no se supo)… */
  of: number | null;
  /** …y cuántas micros de ese sentido anunció la misma ronda con GPS (null si no se supo). */
  gps: number | null;
}

export interface GpsAlerts {
  /** Inicio de la ronda de paraderos que lo dijo (ms); 0 si no hay una reciente. */
  at: number;
  lines: GpsAlertLine[];
}

const whole = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0;

function parseLine(raw: unknown): GpsAlertLine | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.route !== 'string' || (r.directionId !== 0 && r.directionId !== 1)) return null;
  if (!whole(r.stops) || r.stops < 1) return null;
  return {
    route: r.route,
    directionId: r.directionId,
    universal: r.universal === true,
    stops: r.stops,
    of: whole(r.of) ? r.of : null,
    gps: whole(r.gps) ? r.gps : null,
  };
}

/** Lo que llega, validado; null si no se entiende. Sin ronda reciente, ninguna línea. */
export function parseGpsAlerts(raw: unknown): GpsAlerts | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as { at?: unknown; lines?: unknown };
  if (!Array.isArray(r.lines)) return null;
  const at = typeof r.at === 'string' ? Date.parse(r.at) : NaN;
  if (!Number.isFinite(at)) return { at: 0, lines: [] };
  return { at, lines: r.lines.flatMap((l) => parseLine(l) ?? []) };
}

/**
 * Los sentidos de una línea en que la app no tiene ninguna micro con GPS: la
 * última ronda (de GPS_ALERTS_MAX_AGE_MS o menos) lo dijo en casi todos los
 * paraderos del sentido y no anunció ninguna micro suya con GPS en ninguno.
 * Los buses con acceso universal de la 201, que la fuente sigue aparte, no
 * cuentan: son parte de la línea y no dicen nada de sus demás buses.
 */
export function directionsWithoutGps(alerts: GpsAlerts | null, routeCode: string, now: number): (0 | 1)[] {
  if (!alerts || alerts.at <= 0 || now - alerts.at > GPS_ALERTS_MAX_AGE_MS) return [];
  const out = new Set<0 | 1>();
  for (const line of alerts.lines) {
    if (line.route !== routeCode || line.universal || line.gps !== 0 || line.of == null) continue;
    if (line.stops >= GPS_ALERT_MIN_STOPS && line.stops >= GPS_ALERT_MIN_SHARE * line.of) out.add(line.directionId);
  }
  return [...out].sort();
}

let alerts: GpsAlerts | null = null;
let loadedAt = 0;
let inFlight: Promise<void> | null = null;
const listeners = new Set<() => void>();

function load(): Promise<void> {
  inFlight ??= fetch('/api/gps-alerts', { headers: { accept: 'application/json' } })
    .then(async (res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const parsed = parseGpsAlerts(await res.json());
      if (!parsed) throw new Error('respuesta ilegible');
      alerts = parsed;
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
  if (!document.hidden && Date.now() - loadedAt >= GPS_ALERTS_REFRESH_MS) void load();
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

const getAlerts = () => alerts;

/** La última lista que llegó (null mientras no llega o si falla); quien la usa mira su edad. Sin `enabled`, no la pide. */
export function useGpsAlerts(enabled = true): GpsAlerts | null {
  useEffect(() => (enabled ? startRefreshing() : undefined), [enabled]);
  return useSyncExternalStore(subscribe, getAlerts, getAlerts);
}

/** Solo para pruebas: olvida lo guardado. */
export function resetGpsAlerts(): void {
  alerts = null;
  loadedAt = 0;
  inFlight = null;
}
