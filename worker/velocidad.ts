// Velocidad de las micros por tramo, del recolector propio (Worker privado
// "conce-velocidad", repo privado aparte): cada 15 min sigue el GPS de todas
// las líneas y mide cuánto tardan entre paraderos. Ese Worker no tiene URL
// pública; el visor lo lee por el binding de servicio VELOCIDAD
// (wrangler.jsonc) y publica solo el resultado agregado:
//
//   GET /api/speeds          km/h y micros medidas por tramo en la última hora
//   GET /api/speed-segments  trazado de cada tramo (cambia con la red)
//   GET /api/speed-status    cifras del último ciclo (cuántas micros y tramos)
//   GET /api/gps-unseen      paraderos donde el GTFS hace parar una línea que
//                            el GPS no ve pasar (lista diaria, 7 días de GPS)
//
// De lo que responde el recolector salen solo esos campos, validados: nunca
// patentes ni posiciones. Sin el binding (npm run dev, pruebas) es 503.

import { sourceId } from '../api/_transapp.js';
import type { HandlerModule } from './index.js';

export interface ServiceBinding {
  fetch(request: Request): Promise<Response>;
}

export type SpeedsError = 'unconfigured' | 'upstream';

/** Segundos en la caché del Worker: el recolector cierra un ciclo cada 15 min. */
const SPEEDS_SECONDS = 60;
const SEGMENTS_SECONDS = 86_400;
/** La lista de /unseen se rehace una vez al día. */
const UNSEEN_SECONDS = 3_600;
const TIMEOUT_MS = 5_000;
// "<paradero>><paradero>", con el stop_id del GTFS.
const SEGMENT_KEY = /^[0-9A-Za-z_-]{1,24}>[0-9A-Za-z_-]{1,24}$/;
const VERSION = /^[0-9a-f]{6,40}$/;
// stop_id y route_short_name del GTFS ("4950739", "60YK", "02C-Y").
const STOP_ID = /^[0-9A-Za-z_-]{1,24}$/;
const ROUTE_CODE = /^[0-9A-Za-z_-]{1,16}$/;
const MAX_KMH = 120;
// Motivo de una consulta fallida a la fuente, como lo cuenta el recolector.
const FAILURE_REASON = /^(?:timeout|network|unreadable|other|http_\d{3})$/;
const FLUSH_ERROR = /^(?:auth|missing|permission|network|timeout|schema|other)$/;

export interface SpeedsBody {
  network: string;
  /** Cierre del último ciclo (ISO); null si todavía no hay ninguno. */
  generatedAt: string | null;
  windowMinutes: number;
  cycles: number;
  /** Tramo → [km/h, micros medidas]. */
  segments: Record<string, [number, number]>;
}

export interface CycleSummary {
  startedAt: string;
  services: number;
  servicesFailed: number;
  vehicles: number;
  traversals: number;
  segments: number;
  /** Consultas fallidas por motivo ("http_403", "timeout"…). */
  errors: Record<string, number>;
}

export interface StatusBody {
  network: string;
  /** Inicio del último ciclo cerrado (ISO). */
  lastCycle: string | null;
  lastSummary: CycleSummary | null;
  windowCycles: number;
  cycleRunning: boolean;
  /** Centro de datos de Cloudflare donde corre el recolector (código IATA). */
  colo: string | null;
  /**
   * Si el recolector usa el mismo TRANSAPP_PHONE_ID que el visor: se comparan
   * las huellas (SHA-256), nunca sale ninguna. null si falta alguno.
   */
  sourceIdMatches: boolean | null;
  history: HistoryStatus;
}

/** Si la historia llega a la base del recolector (Neon). Sin la cadena de conexión ni el texto de los errores. */
export interface HistoryStatus {
  /** El recolector tiene base configurada. */
  configured: boolean;
  /** Guardó al menos una vez (con el catálogo de tramos actual). */
  saved: boolean;
  /** Ciclos medidos que esperan guardarse (se guardan cada 4; más que eso es que no está guardando). */
  pendingCycles: number;
  /**
   * Último intento de guardar (ISO) y, si falló, por qué en una palabra: `auth`
   * (la clave no entra), `missing` (no existe el usuario o la base),
   * `permission` (no puede crear o escribir las tablas), `network`, `timeout`,
   * `schema` u `other`.
   */
  lastFlushAt: string | null;
  lastFlushError: string | null;
}

/**
 * Sentidos de recorrido que el GTFS hace parar en un paradero y que el GPS de
 * los últimos días no ve pasar: la línea va hoy por otra calle (desvío a mitad
 * de recorrido; los cambios en las cabeceras, menos seguros, no vienen).
 */
export interface UnseenBody {
  network: string;
  /** Cuándo se rehízo la lista (ISO); null si todavía no hay. */
  generatedAt: string | null;
  days: number;
  cycles: number;
  /** Primer y último ciclo mirados (ISO). */
  from: string | null;
  to: string | null;
  /** stop_id del GTFS → [route_short_name, direction_id][]. */
  stops: Record<string, [string, 0 | 1][]>;
}

export interface SegmentsBody {
  version: string;
  /** Tramo → polilínea codificada (precisión 5). */
  segments: Record<string, string>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function json(body: unknown, status: number, cacheControl: string): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': cacheControl },
  });
}

function fail(error: SpeedsError, status: number): Response {
  return json({ error }, status, 'no-store');
}

export function readSpeeds(raw: unknown): SpeedsBody | null {
  if (!isRecord(raw) || typeof raw.network !== 'string' || !VERSION.test(raw.network) || !isRecord(raw.segments)) return null;
  const generatedAt =
    typeof raw.generatedAt === 'string' && Number.isFinite(Date.parse(raw.generatedAt)) ? raw.generatedAt : null;
  const segments: Record<string, [number, number]> = {};
  for (const [key, value] of Object.entries(raw.segments)) {
    if (!SEGMENT_KEY.test(key) || !Array.isArray(value) || value.length !== 2) continue;
    const [kmh, samples] = value;
    if (typeof kmh !== 'number' || !Number.isFinite(kmh) || kmh < 0 || kmh > MAX_KMH) continue;
    if (typeof samples !== 'number' || !Number.isInteger(samples) || samples < 1) continue;
    segments[key] = [kmh, samples];
  }
  return {
    network: raw.network,
    generatedAt,
    windowMinutes: count(raw.windowMinutes),
    cycles: count(raw.cycles),
    segments,
  };
}

function count(value: unknown): number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : 0;
}

function failures(value: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!isRecord(value)) return out;
  for (const [reason, n] of Object.entries(value)) {
    if (FAILURE_REASON.test(reason) && count(n) > 0) out[reason] = count(n);
  }
  return out;
}

function isoOrNull(value: unknown): string | null {
  return typeof value === 'string' && Number.isFinite(Date.parse(value)) ? value : null;
}

/** Primeros 16 hex del SHA-256 del identificador, como los calcula el recolector. */
export async function sourceIdFingerprint(id: string | null): Promise<string | null> {
  const value = id?.trim();
  if (!value) return null;
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)));
  return [...digest.slice(0, 8)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** El estado más la comparación de huellas; la huella del recolector no se reenvía. */
export async function readStatusWithSource(raw: unknown): Promise<StatusBody | null> {
  const status = readStatus(raw);
  if (!status || !isRecord(raw)) return status;
  const theirs = typeof raw.sourceIdHash === 'string' && /^[0-9a-f]{16}$/.test(raw.sourceIdHash) ? raw.sourceIdHash : null;
  const ours = await sourceIdFingerprint(sourceId());
  return { ...status, sourceIdMatches: theirs && ours ? theirs === ours : null };
}

export function readStatus(raw: unknown): StatusBody | null {
  if (!isRecord(raw) || typeof raw.network !== 'string' || !VERSION.test(raw.network)) return null;
  const s = raw.lastSummary;
  const startedAt = isRecord(s) ? isoOrNull(s.startedAt) : null;
  return {
    network: raw.network,
    lastCycle: isoOrNull(raw.lastCycle),
    lastSummary:
      isRecord(s) && startedAt
        ? {
            startedAt,
            services: count(s.services),
            servicesFailed: count(s.servicesFailed),
            vehicles: count(s.vehicles),
            traversals: count(s.traversals),
            segments: count(s.segments),
            errors: failures(s.errors),
          }
        : null,
    windowCycles: count(raw.windowCycles),
    cycleRunning: raw.cycleRunning === true,
    colo: typeof raw.colo === 'string' && /^[A-Z]{3}$/.test(raw.colo) ? raw.colo : null,
    sourceIdMatches: null,
    history: readHistory(raw),
  };
}

function readHistory(raw: Record<string, unknown>): HistoryStatus {
  const flush = isRecord(raw.lastFlush) ? raw.lastFlush : null;
  const error = flush?.error;
  return {
    configured: raw.databaseConfigured === true,
    saved: raw.historySaved === true,
    pendingCycles: count(raw.pendingCycles),
    lastFlushAt: flush ? isoOrNull(flush.at) : null,
    lastFlushError: typeof error === 'string' && FLUSH_ERROR.test(error) ? error : null,
  };
}

export function readSegments(raw: unknown): SegmentsBody | null {
  if (!isRecord(raw) || typeof raw.version !== 'string' || !VERSION.test(raw.version) || !isRecord(raw.segments)) return null;
  const segments: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw.segments)) {
    if (SEGMENT_KEY.test(key) && typeof value === 'string' && value.length > 0) segments[key] = value;
  }
  return { version: raw.version, segments };
}

export function readUnseen(raw: unknown): UnseenBody | null {
  if (!isRecord(raw) || typeof raw.network !== 'string' || !VERSION.test(raw.network) || !isRecord(raw.stops)) return null;
  const stops: Record<string, [string, 0 | 1][]> = {};
  for (const [stopId, value] of Object.entries(raw.stops)) {
    if (!STOP_ID.test(stopId) || !Array.isArray(value)) continue;
    const entries: [string, 0 | 1][] = [];
    for (const entry of value) {
      if (!Array.isArray(entry) || entry.length !== 2) continue;
      const [route, direction] = entry;
      if (typeof route !== 'string' || !ROUTE_CODE.test(route) || (direction !== 0 && direction !== 1)) continue;
      entries.push([route, direction]);
    }
    if (entries.length > 0) stops[stopId] = entries;
  }
  return {
    network: raw.network,
    generatedAt: isoOrNull(raw.generatedAt),
    days: count(raw.days),
    cycles: count(raw.cycles),
    from: isoOrNull(raw.from),
    to: isoOrNull(raw.to),
    stops,
  };
}

async function fromCollector<T>(
  binding: ServiceBinding | undefined,
  path: string,
  read: (raw: unknown) => T | null | Promise<T | null>,
  seconds: number,
): Promise<Response> {
  if (!binding) return fail('unconfigured', 503);
  let raw: unknown;
  try {
    const res = await binding.fetch(new Request(`https://velocidad${path}`, { signal: AbortSignal.timeout(TIMEOUT_MS) }));
    if (!res.ok) return fail('upstream', 502);
    raw = await res.json();
  } catch {
    return fail('upstream', 502);
  }
  const body = await read(raw);
  return body ? json(body, 200, `public, max-age=0, s-maxage=${seconds}`) : fail('upstream', 502);
}

/** Rutas que necesitan el binding: se arman en cada llamada con el `env` del Worker. */
export function speedRoutes(binding: ServiceBinding | undefined): Record<string, HandlerModule> {
  return {
    '/api/speeds': { GET: async () => fromCollector(binding, '/speeds', readSpeeds, SPEEDS_SECONDS) },
    '/api/speed-segments': { GET: async () => fromCollector(binding, '/segments', readSegments, SEGMENTS_SECONDS) },
    '/api/speed-status': { GET: async () => fromCollector(binding, '/status', readStatusWithSource, SPEEDS_SECONDS) },
    '/api/gps-unseen': { GET: async () => fromCollector(binding, '/unseen', readUnseen, UNSEEN_SECONDS) },
  };
}
