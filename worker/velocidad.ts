// Velocidad de las micros por tramo, del recolector propio (Worker privado
// "conce-velocidad", repo privado aparte): cada 15 min sigue el GPS de todas
// las líneas y mide cuánto tardan entre paraderos. Ese Worker no tiene URL
// pública; el visor lo lee por el binding de servicio VELOCIDAD
// (wrangler.jsonc) y publica solo el resultado agregado:
//
//   GET /api/speeds          km/h y micros medidas por tramo en la última hora
//   GET /api/speed-segments  trazado de cada tramo (cambia con la red)
//   GET /api/speed-status    cifras del último ciclo (cuántas micros y tramos)
//   GET /api/detours         paraderos que una línea se está saltando hoy
//                            según el GPS (desvíos), por línea y sentido
//   GET /api/fleet           micros vistas en 14 días por línea y recorrido,
//                            y cuántas con acceso universal (lib/fleet.ts del
//                            recolector, rehecha una vez al día)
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
/** El recolector rehace los desvíos una vez por hora, después de guardar en su base. */
const DETOURS_SECONDS = 300;
/** Una lista sin rehacer en este tiempo se da por vencida: el recolector dejó de guardar. */
const DETOURS_STALE_MS = 3 * 3_600_000;
/** El recolector rehace la cuenta de la flota una vez al día. */
const FLEET_SECONDS = 3_600;
/** Una cuenta sin rehacer en tres días se da por vencida: sale sin líneas ni recorridos. */
const FLEET_STALE_MS = 3 * 86_400_000;
// Operador como sale del letrero del sentido ("Nueva Llacolén", "Vía Láctea").
const OPERATOR = /^[\p{L}\p{N} .'’&-]{1,48}$/u;
// Código de una línea en el GTFS ("14ZU", "201", "B02").
const ROUTE_CODE = /^[0-9A-Z-]{1,10}$/;
const STOP_ID = /^[0-9A-Za-z_-]{1,24}$/;
const TIMEOUT_MS = 5_000;
// "<paradero>><paradero>", con el stop_id del GTFS.
const SEGMENT_KEY = /^[0-9A-Za-z_-]{1,24}>[0-9A-Za-z_-]{1,24}$/;
const VERSION = /^[0-9a-f]{6,40}$/;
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

/** Un desvío de un sentido: los paraderos que se está saltando, desde cuándo y con cuántas micros. */
export interface DetourItem {
  /** Código de la línea en el GTFS. */
  route: string;
  directionId: 0 | 1;
  /** stop_id del GTFS, en orden. */
  stops: string[];
  /** Micros distintas que se los saltaron después de la última que pasó. */
  micros: number;
  /** Desde cuándo lo ve el GPS (ISO). */
  since: string;
  lastJump: string;
}

export interface DetoursBody {
  network: string;
  generatedAt: string | null;
  detours: DetourItem[];
}

/** Solo línea, sentido, paraderos, horas y cuántas micros: ni servicios internos ni metros del trazado. */
export function readDetours(raw: unknown, now = Date.now()): DetoursBody | null {
  if (!isRecord(raw) || typeof raw.network !== 'string' || !VERSION.test(raw.network) || !Array.isArray(raw.detours)) return null;
  const generatedAt = isoOrNull(raw.generatedAt);
  const body: DetoursBody = { network: raw.network, generatedAt, detours: [] };
  if (!generatedAt || now - Date.parse(generatedAt) > DETOURS_STALE_MS) return body;
  for (const d of raw.detours) {
    if (!isRecord(d) || typeof d.route !== 'string' || !ROUTE_CODE.test(d.route)) continue;
    if (d.directionId !== 0 && d.directionId !== 1) continue;
    const since = isoOrNull(d.since);
    const lastJump = isoOrNull(d.lastJump);
    if (!since || !lastJump || !Array.isArray(d.stops)) continue;
    const stops = d.stops.filter((s): s is string => typeof s === 'string' && STOP_ID.test(s));
    if (stops.length === 0 || count(d.micros) < 1) continue;
    body.detours.push({ route: d.route, directionId: d.directionId, stops, micros: count(d.micros), since, lastJump });
  }
  return body;
}

export interface FleetLineBody {
  /** Número de la línea ("30", "201", "B02"). */
  line: string;
  operator: string;
  /** Micros distintas vistas en la línea en `days` días. */
  vehicles: number;
  /** De esas, cuántas con acceso universal según la fuente en vivo. */
  universal: number;
  /** Eléctricas; null mientras la fuente no lo marque. */
  electric: number | null;
}

export interface FleetBody {
  network: string;
  generatedAt: string | null;
  days: number;
  vehicles: number;
  universal: number;
  electric: number | null;
  lines: FleetLineBody[];
  /** Por recorrido del visor (`code` del GTFS): [micros vistas, con acceso universal]. */
  routes: Record<string, [number, number]>;
}

function countOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : null;
}

/** Solo cifras por línea y recorrido: ni ids de micros ni servicios internos. */
export function readFleet(raw: unknown, now = Date.now()): FleetBody | null {
  if (!isRecord(raw) || typeof raw.network !== 'string' || !VERSION.test(raw.network) || !Array.isArray(raw.lines)) return null;
  const generatedAt = isoOrNull(raw.generatedAt);
  const days = count(raw.days);
  const empty: FleetBody = { network: raw.network, generatedAt, days, vehicles: 0, universal: 0, electric: null, lines: [], routes: {} };
  if (!generatedAt || now - Date.parse(generatedAt) > FLEET_STALE_MS) return empty;
  const body: FleetBody = { ...empty, vehicles: count(raw.vehicles), universal: count(raw.universal), electric: countOrNull(raw.electric) };
  for (const l of raw.lines) {
    if (!isRecord(l) || typeof l.line !== 'string' || !ROUTE_CODE.test(l.line)) continue;
    const operator = typeof l.operator === 'string' && OPERATOR.test(l.operator.trim()) ? l.operator.trim() : '';
    const vehicles = count(l.vehicles);
    const universal = count(l.universal);
    if (vehicles < 1 || universal > vehicles) continue;
    const electric = countOrNull(l.electric);
    body.lines.push({ line: l.line, operator, vehicles, universal, electric: electric !== null && electric <= vehicles ? electric : null });
  }
  if (isRecord(raw.routes)) {
    for (const [code, value] of Object.entries(raw.routes)) {
      if (!ROUTE_CODE.test(code) || !Array.isArray(value) || value.length !== 2) continue;
      const [vehicles, universal] = value.map(countOrNull);
      if (vehicles === null || universal === null || vehicles < 1 || universal > vehicles) continue;
      body.routes[code] = [vehicles, universal];
    }
  }
  return body;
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
    '/api/detours': { GET: async () => fromCollector(binding, '/detours', (raw) => readDetours(raw), DETOURS_SECONDS) },
    '/api/fleet': { GET: async () => fromCollector(binding, '/fleet', (raw) => readFleet(raw), FLEET_SECONDS) },
  };
}
