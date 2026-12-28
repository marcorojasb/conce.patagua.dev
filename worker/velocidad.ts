// Velocidad de las micros por tramo, del recolector propio (Worker privado
// "conce-velocidad", repo privado aparte): sigue sin pausa el GPS de todas las
// líneas (cada 30 s las que tienen micros) y mide cuánto tardan entre
// paraderos. Ese Worker no tiene URL pública; el visor lo lee por el binding
// de servicio VELOCIDAD (wrangler.jsonc) y publica solo el resultado agregado:
//
//   GET /api/speeds          km/h y micros medidas por tramo en la última
//                            hora, rehecha cada 5 min
//   GET /api/speed-segments  trazado de cada tramo (cambia con la red)
//   GET /api/speed-status    cifras del último ciclo (cuántas micros y tramos)
//   GET /api/detours         desvíos que ve el GPS: por tramo (paraderos por
//                            donde no pasan, cuántas de las últimas micros
//                            pasaron, dónde dejan y retoman el recorrido, sus
//                            líneas y si ya terminó y desde cuándo volvieron
//                            a pasar) y, como antes, por línea y sentido
//   GET /api/official-notices
//                            cortes y eventos que avisan la Seremi de
//                            Transportes y la UOCT en Transporte Informa
//                            Biobío (lib/official-notices.ts del recolector,
//                            que mira el sitio cada hora) y en X, @MTTBiobio
//                            y @TTIBiobio (lib/x-posts.ts, cada 5 min):
//                            título, tipo, comuna, calles, desde y hasta,
//                            dónde y el enlace a su ficha o a su post
//   GET /api/fleet           micros vistas en 14 días por línea y recorrido,
//                            y cuántas con acceso universal o eléctricas
//                            (lib/fleet.ts del recolector, rehecha una vez al
//                            día), y las patentes de las micros eléctricas que
//                            andan (lib/registry.ts: el modelo de cada micro en
//                            el Registro Nacional del MTT)
//   GET /api/travel-times?day=0|1|2
//                            para el planificador: segundos entre paraderos
//                            seguidos y espera media por sentido y franja
//                            horaria, del GPS de los últimos 21 días (0 hábil,
//                            1 sábado, 2 domingo o festivo; rehecho una vez al día)
//   GET /api/frequency?day=0|1|2
//                            cada cuánto pasan de verdad: por sentido y hora
//                            de Chile, el intervalo mediano entre micros y la
//                            espera media del GPS (/service del recolector o,
//                            mientras no tenga días, las franjas de
//                            /travel-times) y, con /service, la primera y la
//                            última pasada por cada paradero
//   GET /api/gps-alerts      líneas y sentidos en que la app no tiene micros
//                            con GPS: sus «Alerta GPS» de todos los paraderos,
//                            juntadas en cada ronda de 5 min del recolector
//   GET /api/anomalies       lo que no anda como lo común a esta hora, contra
//                            lo normal de cada tramo y línea (lib/anomalies.ts
//                            del recolector, rehecho cada 5 min): trechos con
//                            un taco fuera de lo común y líneas que no pasan o
//                            que suelen tener GPS y no tienen
//   GET /api/bypassed-stops  paraderos por donde las micros de una línea no
//                            pasan porque el GPS las ve ir por otra calle varios
//                            días (lib/bypass.ts del recolector, rehecha una vez
//                            al día): solo cuántos días y cuántas micros
//   GET /api/network-vehicles
//                            la foto de toda la red: las micros con GPS de
//                            cada sentido que el recolector consultó en los
//                            últimos 3 min (lib/live-gps.ts del recolector),
//                            con la forma y las validaciones de
//                            /api/route-vehicles (readNetworkVehicles)
//   GET /api/app-error       cuánto se equivocan los minutos que anuncia la
//                            app contra el paso real de cada micro según su
//                            GPS (lib/app-error.ts del recolector, rehecho una
//                            vez al día): por tipo de día, hora y plazo, y lo
//                            que se aparta cada línea y cada paradero
//
// De lo que responde el recolector salen solo esos campos, validados: nunca
// posiciones, y ninguna patente salvo las de las micros eléctricas de
// /api/fleet (van pintadas en la micro, el visor ya las muestra en su globo y
// la lista no dice dónde ni cuándo anduvieron) y /api/network-vehicles, que
// da lo mismo que /api/route-vehicles da de la fuente. Sin el binding (npm run dev,
// pruebas) es 503.

import { sourceId } from '../api/_transapp.js';
import { readNetworkVehicles } from '../api/route-vehicles.js';
import { decodePolyline } from '../src/lib/bus-speeds.js';
import { chileDate, shiftIsoDate } from '../src/lib/chile-time.js';
import { UNIVERSAL_ACCESS_SERVICE } from '../src/realtime/source-names.js';
import { readAppGtfs } from './app-gtfs.js';
import type { HandlerModule } from './index.js';

export { readAppGtfs, type AppGtfsBody } from './app-gtfs.js';

export interface ServiceBinding {
  fetch(request: Request): Promise<Response>;
}

export type SpeedsError = 'unconfigured' | 'upstream';

/** Segundos en la caché del Worker: el recolector rehace la foto cada 5 min. */
const SPEEDS_SECONDS = 60;
/** El recolector rehace la lista de sentidos sin GPS con cada ronda de paraderos (5 min). */
const GPS_ALERTS_SECONDS = 60;
/** Una lista de una ronda más vieja que esto no dice nada de ahora (las rondas se apagaron). */
const GPS_ALERTS_STALE_MS = 15 * 60_000;
/** Los detectores del recolector evalúan cada 5 min, con la foto del mapa. */
const ANOMALIES_SECONDS = 60;
/** Una evaluación más vieja que esto no dice nada de ahora (el recolector dejó de medir). */
const ANOMALIES_STALE_MS = 15 * 60_000;
/** Un trecho con taco no pasa de esto: más es un dato roto. */
const MAX_TACO_SEGMENTS = 80;
const MAX_TACO_METERS = 50_000;
const MAX_TACO_ROUTES = 120;
/** Una línea que no pasa: el recolector mira atrás a lo más 2 h; más que esto es un dato roto. */
const MAX_GAP_MINUTES = 6 * 60;
// Sentido como lo nombra la fuente en el recolector ("10B:I", "201AUR:R").
const SOURCE_SERVICE = /^([0-9A-Z-]{1,12}):([IR])$/;
const SEGMENTS_SECONDS = 86_400;
/** El recolector rehace los desvíos cada 5 min, con la foto del mapa (desde el 23-12-2026; antes, al cerrar cada ciclo de 15). */
const DETOURS_SECONDS = 60;
/** Una lista sin rehacer en este tiempo se da por vencida: el recolector dejó de guardar. */
const DETOURS_STALE_MS = 3 * 3_600_000;
/** El recolector rehace la lista de paraderos por donde las micros van por otra calle una vez al día. */
const BYPASSED_SECONDS = 3_600;
/**
 * Una lista cuyo último día mirado es de hace más de esto se da por vencida y
 * sale vacía: el recolector dejó de procesar días (si falla, guarda la lista
 * de antes con la hora nueva). Lo normal es ayer, o anteayer de madrugada.
 */
const BYPASSED_STALE_MS = 4 * 86_400_000;
/** Paraderos por sentido, como mucho (un sentido largo tiene ~150). */
const MAX_BYPASSED_STOPS = 200;
/** El recolector rehace el error de los minutos de la app una vez al día. */
const APP_ERROR_SECONDS = 3_600;
/**
 * Una medición cuyo último día mirado es de hace más de esto sale vacía: el
 * recolector dejó de procesar días y el planificador vuelve al error fijo por
 * plazo. Lo normal es ayer, o anteayer de madrugada; como la corrección junta
 * 14 días, unos días de atraso no la cambian.
 */
const APP_ERROR_STALE_MS = 7 * 86_400_000;
/** Tipos de día: 0 hábil, 1 sábado, 2 domingo o festivo (como /api/travel-times). */
const APP_ERROR_DAY_TYPES = 3;
/** Un atraso o un desvío de más minutos que esto es un dato roto; un error, de más que MAX_APP_ERROR_MIN. */
const MAX_APP_BIAS_MIN = 30;
const MAX_APP_ERROR_MIN = 60;
/** Plazos y bloques de horas, como mucho (el recolector manda 4 y 6). */
const MAX_APP_ERROR_BANDS = 8;
const MAX_APP_ERROR_HOURS = 12;
/** Sentidos y paraderos, como mucho (la red tiene ~200 sentidos y ~3.000 paraderos). */
const MAX_APP_ERROR_LINES = 1_000;
const MAX_APP_ERROR_STOPS = 10_000;
// Día de Chile, como lo cuenta el recolector.
const CHILE_DAY = /^\d{4}-\d{2}-\d{2}$/;
const isChileDay = (value: unknown): value is string => typeof value === 'string' && CHILE_DAY.test(value) && Number.isFinite(Date.parse(value));
/** El recolector rehace la cuenta de la flota una vez al día. */
const FLEET_SECONDS = 3_600;
/** Sin la lista de eléctricas (el recolector recién partió), la cuenta se guarda menos rato. */
const FLEET_WARMING_SECONDS = 300;
/** Patentes de eléctricas que se aceptan: la flota entera del Gran Concepción tiene ~1.800 micros. */
const MAX_ELECTRIC_PLATES = 2_000;
/** Patente de la fuente en vivo: 4 letras y 2 números (o el formato viejo, 2 y 4). */
const PLATE = /^(?:[B-DF-HJ-LPR-TV-Z]{4}\d{2}|[A-Z]{2}\d{4})$/;
/** Una cuenta sin rehacer en tres días se da por vencida: sale sin líneas ni recorridos. */
const FLEET_STALE_MS = 3 * 86_400_000;
/** El recolector rehace los tiempos de viaje una vez al día. */
const TRAVEL_SECONDS = 3_600;
/** Sin rehacer en tres días se dan por vencidos: salen sin sentidos. */
const TRAVEL_STALE_MS = 3 * 86_400_000;
// Sentido del visor: «<code del recorrido>#<0|1>».
const TRAVEL_KEY = /^[0-9A-Z-]{1,10}#[01]$/;
// De dónde salió cada tramo, un dígito por tramo (0 = sin dato … 5 = otro tipo de día).
const TRAVEL_SRC = /^[0-5]*$/;
const MAX_TRAVEL_STOPS = 400;
/** Un tramo entre paraderos seguidos de más de una hora no es un tramo. */
const MAX_LEG_SECONDS = 3_600;
const MAX_WAIT_SECONDS = 4 * 3_600;
/** El recolector rehace la frecuencia una vez al día, con los tiempos de viaje. */
const FREQUENCY_SECONDS = 3_600;
/** Una frecuencia sin rehacer en tres días se da por vencida: sale sin sentidos. */
const FREQUENCY_STALE_MS = 3 * 86_400_000;
/** Micros distintas de un sentido en una hora, como mucho (la línea más grande tiene ~100). */
const MAX_FREQUENCY_MICROS = 300;
/** Minutos del día de servicio (04:00 a 04:00 del día siguiente): una pasada de las 03:59 es 1679. */
const MAX_SERVICE_MINUTE = 1_440 + 4 * 60;
/** Días con dato de un paradero, como mucho (el recolector mira 28). */
const MAX_FREQUENCY_DAYS = 60;
/** Intervalos medidos de un sentido en una hora, sumando los días (28 días de una línea cada 2 min ≈ 840). */
const MAX_FREQUENCY_INTERVALS = 100_000;
/** Un viaje de punta a punta, como mucho (el recolector no cuenta los de más de 4 h). */
const MAX_TRIP_SECONDS = 4 * 3_600;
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
// Una parada en un paradero más larga que esto no la publica el recolector (DWELL.maxZoneS).
const MAX_DWELL_S = 900;
// Motivo de una consulta fallida a la fuente, como lo cuenta el recolector.
const FAILURE_REASON = /^(?:timeout|network|unreadable|other|http_\d{3})$/;
const FLUSH_ERROR = /^(?:auth|missing|permission|network|timeout|schema|other)$/;

export interface SpeedsBody {
  network: string;
  /** Cuándo se armó la foto (ISO; el recolector la rehace cada 5 min); null si todavía no hay ninguna. */
  generatedAt: string | null;
  windowMinutes: number;
  cycles: number;
  /** Tramo → [km/h, micros medidas]. */
  segments: Record<string, [number, number]>;
  /**
   * Cuánto se quedan las micros en cada paradero en la misma ventana:
   * stop_id → [mediana en segundos, paradas] (lib/dwell.ts del recolector;
   * vacío con un recolector de antes del 10-12-2026).
   */
  stops: Record<string, [number, number]>;
  /** La de toda la red: [mediana en segundos, paradas], o null. */
  dwell: [number, number] | null;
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
  const stops: Record<string, [number, number]> = {};
  if (isRecord(raw.stops)) {
    for (const [key, value] of Object.entries(raw.stops)) {
      const dwell = STOP_ID.test(key) ? readDwell(value) : null;
      if (dwell) stops[key] = dwell;
    }
  }
  return {
    network: raw.network,
    generatedAt,
    windowMinutes: count(raw.windowMinutes),
    cycles: count(raw.cycles),
    segments,
    stops,
    dwell: readDwell(raw.dwell),
  };
}

/** [mediana en segundos, paradas] de lo que se queda una micro en un paradero, o null. */
function readDwell(value: unknown): [number, number] | null {
  if (!Array.isArray(value) || value.length !== 2) return null;
  const [seconds, samples] = value;
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 0 || seconds > MAX_DWELL_S) return null;
  if (typeof samples !== 'number' || !Number.isInteger(samples) || samples < 1) return null;
  return [seconds, samples];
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

/**
 * Lo que hicieron las últimas micros que vio el GPS en los paraderos de un
 * tramo (hasta 6 por línea y paradero): cuántas veces pasaron y cuántas se lo
 * saltaron. Si algunas pasan, el desvío es de una parte de las micros.
 */
export interface DetourRecent {
  passed: number;
  skipped: number;
}

/** Una línea de un tramo: los paraderos de su sentido por donde no pasa y dónde deja y retoma su recorrido. */
export interface DetourSectionLine {
  route: string;
  directionId: 0 | 1;
  /** stop_id del GTFS, en el orden del sentido. */
  stops: string[];
  /** Último paradero por donde pasa antes de dejar el recorrido y primero al volver (null si no se sabe). */
  from: string | null;
  to: string | null;
  micros: number;
  since: string;
  lastJump: string;
  /** En sus paraderos; no va si el recolector no lo manda (antes del 12-12-2026). */
  recent?: DetourRecent;
}

/** Un desvío: un tramo por donde las micros no están pasando, o por donde volvieron a pasar hace menos de una hora. */
export interface DetourSection {
  /** «<paradero>@<hora>»: no cambia mientras dura el desvío. */
  id: string;
  /** calle: dejaron de pasar las micros del paradero; linea: una línea cambió y las demás siguen pasando. */
  kind: 'calle' | 'linea';
  /** Paraderos por donde no pasan, en orden. */
  stops: string[];
  /** En esos paraderos, juntando sus líneas; no va si el recolector no lo manda. */
  recent?: DetourRecent;
  from: string | null;
  to: string | null;
  lines: DetourSectionLine[];
  /** Micros distintas que se saltaron el tramo. */
  micros: number;
  since: string;
  /** Cuándo se dio el aviso. */
  detectedAt: string;
  /** Cuándo se supo que volvieron a pasar las micros; null mientras sigue. */
  endedAt: string | null;
  /** Desde cuándo volvieron a pasar (la primera micro), entre `since` y `endedAt`; no va si no se sabe. */
  backAt?: string;
  /** Por dónde van, por las calles: un camino por grupo de líneas que dejan y retoman el recorrido en los mismos paraderos. */
  paths?: DetourPathBody[];
  /** Los días anteriores en que estos paraderos también tuvieron aviso a la misma hora (la hora de ese aviso), el más reciente primero. */
  repeats?: string[];
  /** Si a esta hora es lo de siempre, según lo normal por hora y tipo de día del recolector; no va mientras no lo sepa. */
  habit?: DetourHabit;
}

/** Lo que dice lo normal por hora y tipo de día de un desvío. */
export interface DetourHabit {
  /** El tipo de día de hoy: 0 hábil, 1 sábado, 2 domingo o festivo. */
  dayType: 0 | 1 | 2;
  /** Horas de Chile [desde, hasta) seguidas en que es lo de siempre, con la de ahora; null si a esta hora es novedad. */
  hours: [number, number] | null;
  /** Si es lo de siempre ese día de la semana (0 lunes … 6 domingo) y no en todos los de su tipo; no va si no. */
  weekday?: number;
}

/** Por dónde van las micros de unas líneas del tramo: la calle (polilínea de 5 decimales), nunca posiciones del GPS. */
export interface DetourPathBody {
  lines: { route: string; directionId: 0 | 1 }[];
  points: string;
}

export interface DetoursBody {
  network: string;
  generatedAt: string | null;
  sections: DetourSection[];
  detours: DetourItem[];
}

const SECTION_ID = /^[0-9A-Za-z_-]{1,24}@\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;

const stopIds = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((s): s is string => typeof s === 'string' && STOP_ID.test(s)) : [];
const stopOrNull = (value: unknown): string | null => (typeof value === 'string' && STOP_ID.test(value) ? value : null);

/** Pasadas y saltos de las últimas micros: dos enteros, al menos uno de ellos mayor que cero. */
function readRecent(raw: unknown): DetourRecent | null {
  if (!isRecord(raw)) return null;
  const passed = countOrNull(raw.passed);
  const skipped = countOrNull(raw.skipped);
  if (passed == null || skipped == null || passed + skipped === 0 || passed + skipped > 100_000) return null;
  return { passed, skipped };
}

function readSectionLine(raw: unknown): DetourSectionLine | null {
  if (!isRecord(raw) || typeof raw.route !== 'string' || !ROUTE_CODE.test(raw.route)) return null;
  if (raw.directionId !== 0 && raw.directionId !== 1) return null;
  const since = isoOrNull(raw.since);
  const lastJump = isoOrNull(raw.lastJump);
  const stops = stopIds(raw.stops);
  if (!since || !lastJump || stops.length === 0 || count(raw.micros) < 1) return null;
  const recent = readRecent(raw.recent);
  return {
    route: raw.route,
    directionId: raw.directionId,
    stops,
    from: stopOrNull(raw.from),
    to: stopOrNull(raw.to),
    micros: count(raw.micros),
    since,
    lastJump,
    ...(recent ? { recent } : {}),
  };
}

/** Caminos por tramo, como mucho (el recolector manda hasta 3). */
const MAX_PATHS = 6;
/** Días anteriores en que se repite, como mucho (el recolector mira 7). */
const MAX_REPEATS = 7;

/** Las horas de los días anteriores en que se repite: antes del tramo, sin repetir, la más reciente primero (ISO de la hora UTC). */
function readRepeats(raw: unknown, since: string): string[] {
  if (!Array.isArray(raw)) return [];
  const start = Date.parse(since);
  const times = raw.slice(0, MAX_REPEATS * 4).flatMap((r) => {
    const at = isoOrNull(r) == null ? Number.NaN : Date.parse(r as string);
    return at < start ? [at] : [];
  });
  return [...new Set(times)]
    .sort((a, b) => b - a)
    .slice(0, MAX_REPEATS)
    .map((at) => new Date(at).toISOString());
}

/**
 * Lo normal por hora de un desvío: un tipo de día y, si es lo de siempre,
 * horas enteras de 0 a 24 en orden y, si lo es solo ese día de la semana, cuál.
 */
function readHabit(raw: unknown): DetourHabit | null {
  if (!isRecord(raw) || (raw.dayType !== 0 && raw.dayType !== 1 && raw.dayType !== 2)) return null;
  if (raw.hours === null) return { dayType: raw.dayType, hours: null };
  if (!Array.isArray(raw.hours) || raw.hours.length !== 2) return null;
  const [from, to] = raw.hours as unknown[];
  if (!Number.isInteger(from) || !Number.isInteger(to)) return null;
  if ((from as number) < 0 || (to as number) > 24 || (from as number) >= (to as number)) return null;
  const weekday = Number.isInteger(raw.weekday) && (raw.weekday as number) >= 0 && (raw.weekday as number) <= 6 ? (raw.weekday as number) : null;
  return { dayType: raw.dayType, hours: [from as number, to as number], ...(weekday != null ? { weekday } : {}) };
}

/** Caracteres de una polilínea codificada (ASCII 63 a 126) y su largo máximo. */
const POLYLINE = /^[?-~]{4,8000}$/;
/** Caja holgada del Biobío: un camino que sale de ella no es de aquí. */
const PATH_BOX = { south: -38.6, north: -35.9, west: -74.0, east: -71.4 };

/** Un camino por las calles, solo con líneas del tramo y puntos dentro del Biobío. */
function readPath(raw: unknown, lines: readonly DetourSectionLine[]): DetourPathBody | null {
  if (!isRecord(raw) || typeof raw.points !== 'string' || !POLYLINE.test(raw.points) || !Array.isArray(raw.lines)) return null;
  const points = decodePolyline(raw.points);
  if (!points || points.length > 2000) return null;
  if (points.some(([lat, lng]) => lat < PATH_BOX.south || lat > PATH_BOX.north || lng < PATH_BOX.west || lng > PATH_BOX.east)) return null;
  const own = new Set(lines.map((l) => `${l.route}#${l.directionId}`));
  const seen = new Set<string>();
  const pathLines: DetourPathBody['lines'] = [];
  for (const l of raw.lines) {
    if (!isRecord(l) || typeof l.route !== 'string' || (l.directionId !== 0 && l.directionId !== 1)) continue;
    const key = `${l.route}#${l.directionId}`;
    if (!own.has(key) || seen.has(key)) continue;
    seen.add(key);
    pathLines.push({ route: l.route, directionId: l.directionId });
  }
  return pathLines.length > 0 ? { lines: pathLines, points: raw.points } : null;
}

function readSection(raw: unknown): DetourSection | null {
  if (!isRecord(raw) || typeof raw.id !== 'string' || !SECTION_ID.test(raw.id)) return null;
  if (raw.kind !== 'calle' && raw.kind !== 'linea') return null;
  const since = isoOrNull(raw.since);
  const detectedAt = isoOrNull(raw.detectedAt);
  const endedAt = raw.endedAt == null ? null : isoOrNull(raw.endedAt);
  if (!since || !detectedAt || (raw.endedAt != null && !endedAt)) return null;
  const lines = Array.isArray(raw.lines) ? raw.lines.flatMap((l) => readSectionLine(l) ?? []) : [];
  const stops = stopIds(raw.stops);
  if (lines.length === 0 || stops.length === 0) return null;
  const paths = Array.isArray(raw.paths) ? raw.paths.slice(0, MAX_PATHS).flatMap((p) => readPath(p, lines) ?? []) : [];
  const repeats = readRepeats(raw.repeats, since);
  const habit = readHabit(raw.habit);
  const recent = readRecent(raw.recent);
  // Desde cuándo volvieron a pasar: solo en uno terminado, entre su inicio y cuándo se supo.
  const back = endedAt && raw.backAt != null ? isoOrNull(raw.backAt) : null;
  const backAt = back && Date.parse(back) >= Date.parse(since) && Date.parse(back) <= Date.parse(endedAt!) ? back : null;
  return {
    id: raw.id,
    kind: raw.kind,
    stops,
    ...(recent ? { recent } : {}),
    from: stopOrNull(raw.from),
    to: stopOrNull(raw.to),
    lines,
    micros: count(raw.micros),
    since,
    detectedAt,
    endedAt,
    ...(backAt ? { backAt } : {}),
    ...(paths.length > 0 ? { paths } : {}),
    ...(repeats.length > 0 ? { repeats } : {}),
    ...(habit ? { habit } : {}),
  };
}

/**
 * Solo líneas, sentidos, paraderos, horas, cuántas micros (y cuántas de las
 * últimas pasaron), por qué calles van, en qué días anteriores se repite y si
 * a esta hora es lo de siempre: ni servicios internos, ni letreros, ni metros
 * del trazado, ni posiciones del GPS. Los tramos (`sections`) son los del
 * recolector desde que junta las líneas por paradero; `detours`, por línea y
 * sentido, es lo que leía el visor antes y sigue para las pestañas abiertas
 * con la versión anterior.
 */
export function readDetours(raw: unknown, now = Date.now()): DetoursBody | null {
  if (!isRecord(raw) || typeof raw.network !== 'string' || !VERSION.test(raw.network) || !Array.isArray(raw.detours)) return null;
  const generatedAt = isoOrNull(raw.generatedAt);
  const body: DetoursBody = { network: raw.network, generatedAt, sections: [], detours: [] };
  if (!generatedAt || now - Date.parse(generatedAt) > DETOURS_STALE_MS) return body;
  for (const d of raw.detours) {
    if (!isRecord(d) || typeof d.route !== 'string' || !ROUTE_CODE.test(d.route)) continue;
    if (d.directionId !== 0 && d.directionId !== 1) continue;
    const since = isoOrNull(d.since);
    const lastJump = isoOrNull(d.lastJump);
    if (!since || !lastJump || !Array.isArray(d.stops)) continue;
    const stops = stopIds(d.stops);
    if (stops.length === 0 || count(d.micros) < 1) continue;
    body.detours.push({ route: d.route, directionId: d.directionId, stops, micros: count(d.micros), since, lastJump });
  }
  if (Array.isArray(raw.sections)) body.sections = raw.sections.flatMap((s) => readSection(s) ?? []);
  return body;
}

/** Las fichas de cortes y eventos de Transporte Informa Biobío (Seremi de Transportes y UOCT). */
export const OFFICIAL_NOTICE_PAGE = 'https://biobio.transporteinforma.cl/estado-de-la-movilidad/';
/** El final de la dirección de una ficha, como lo arma WordPress. */
const OFFICIAL_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MAX_OFFICIAL_SLUG = 240;
/** El recolector mira el sitio una vez por hora y X cada 5 min. */
const OFFICIAL_NOTICES_SECONDS = 300;
/** Lo que se guarda de la lista: el recolector manda las de 14 días, unas pocas por semana. */
const MAX_OFFICIAL_NOTICES = 100;
const MAX_NOTICE_POINTS = 100;
const MAX_NOTICE_LINES = 30;
const MAX_NOTICE_LINE_POINTS = 500;
/** Un aviso de más días que esto no se entendió bien: queda sin desde ni hasta. */
const MAX_NOTICE_SPAN_MS = 32 * 86_400_000;
/** Uno que terminó hace más de esto ya no se muestra (el recolector manda los de hasta un día). */
const OFFICIAL_ENDED_KEEP_MS = 86_400_000;

export interface OfficialNoticeBody {
  /**
   * El final de su dirección en Transporte Informa, único; los de X, «x-» y
   * el id de su primer post.
   */
  id: string;
  /** De dónde sale: la ficha de Transporte Informa o un post de @TTIBiobio o @MTTBiobio en X. */
  source: 'transporte-informa' | 'x';
  /** Quién escribió el post de X (sin «@»), para su dirección; null en los de Transporte Informa. */
  author: string | null;
  /** Su ficha o su post, armada aquí con el id (y la cuenta): nunca otra dirección. */
  url: string;
  title: string;
  /** Como lo clasifica la fuente («Evento», «Trabajos»); vacío si no lo dice. */
  kind: string;
  comuna: string;
  /** Las calles que nombra su ficha. */
  streets: string[];
  publishedAt: string;
  modifiedAt: string;
  /** Si corta o cambia el tránsito; false si avisa que vuelve a la normalidad. */
  closes: boolean;
  /**
   * Si corta una calle: sale solo, aunque el GPS no vea nada, entre los cortes
   * de hoy. Un choque o semáforos apagados de X cambian el tránsito, pero solo
   * se muestran junto a un desvío o un taco del GPS.
   */
  blocks: boolean;
  /** Desde y hasta, según su texto; null si el recolector no lo entendió. */
  from: string | null;
  to: string | null;
  /** Si el fin es lo que suele durar algo así (un choque, unas 2 h), porque nadie lo dijo: solo en los de X. */
  estimatedEnd: boolean;
  /** Dónde: puntos [lat, lng] y líneas, del mapa de la ficha o, sin mapa, de las esquinas que nombra (`placed`). */
  points: [number, number][];
  lines: [number, number][][];
  /** De dónde salen los puntos: el mapa de la ficha o las calles que nombra; null si no se sabe dónde es. */
  placed: 'mapa' | 'calles' | null;
}

export interface OfficialNoticesBody {
  /** Cuándo miró el recolector el sitio por última vez con éxito; null si nunca (o si esta vez no respondió). */
  fetchedAt: string | null;
  /** Cuándo leyó por última vez las cuentas de X; null si nunca o si no respondió. */
  xFetchedAt: string | null;
  notices: OfficialNoticeBody[];
}

/** Un texto de la fuente en una línea, sin caracteres de control; null si queda vacío o pasa de `max`. */
function plainText(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null;
  // eslint-disable-next-line no-control-regex
  const text = value.replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ').replace(/\s+/g, ' ').trim();
  return text.length > 0 && text.length <= max ? text : null;
}

/** Un punto [lat, lng] dentro del Biobío. */
function noticePoint(value: unknown): [number, number] | null {
  if (!Array.isArray(value) || value.length !== 2) return null;
  const [lat, lng] = value as unknown[];
  if (typeof lat !== 'number' || typeof lng !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < PATH_BOX.south || lat > PATH_BOX.north || lng < PATH_BOX.west || lng > PATH_BOX.east) return null;
  return [lat, lng];
}

function readOfficialNotice(raw: unknown): OfficialNoticeBody | null {
  if (!isRecord(raw) || typeof raw.id !== 'string' || raw.id.length > MAX_OFFICIAL_SLUG || !OFFICIAL_SLUG.test(raw.id)) return null;
  const title = plainText(raw.title, 400);
  const publishedAt = isoOrNull(raw.publishedAt);
  if (!title || !publishedAt || typeof raw.closes !== 'boolean') return null;
  let from = raw.from == null ? null : isoOrNull(raw.from);
  let to = raw.to == null ? null : isoOrNull(raw.to);
  // Los dos o ninguno, en orden y de no más de un mes.
  if (!from || !to || Date.parse(to) <= Date.parse(from) || Date.parse(to) - Date.parse(from) > MAX_NOTICE_SPAN_MS) {
    from = null;
    to = null;
  }
  const points = Array.isArray(raw.points)
    ? raw.points.slice(0, MAX_NOTICE_POINTS).flatMap((p) => {
        const at = noticePoint(p);
        return at ? [at] : [];
      })
    : [];
  const lines = Array.isArray(raw.lines)
    ? raw.lines.slice(0, MAX_NOTICE_LINES).flatMap((line) => {
        if (!Array.isArray(line) || line.length > MAX_NOTICE_LINE_POINTS) return [];
        const at = line.map(noticePoint);
        return at.length >= 2 && at.every((p) => p != null) ? [at as [number, number][]] : [];
      })
    : [];
  const somewhere = points.length > 0 || lines.length > 0;
  return {
    id: raw.id,
    source: 'transporte-informa',
    author: null,
    url: `${OFFICIAL_NOTICE_PAGE}${raw.id}/`,
    title,
    kind: plainText(raw.kind, 40) ?? '',
    comuna: plainText(raw.comuna, 60) ?? '',
    streets: Array.isArray(raw.streets) ? raw.streets.slice(0, 8).flatMap((s) => plainText(s, 80) ?? []) : [],
    publishedAt,
    modifiedAt: isoOrNull(raw.modifiedAt) ?? publishedAt,
    closes: raw.closes,
    blocks: raw.closes,
    from,
    to,
    estimatedEnd: false,
    points,
    lines,
    // Sin la marca (el recolector de antes): con puntos, del mapa de la ficha.
    placed: !somewhere ? null : raw.placed === 'calles' ? 'calles' : 'mapa',
  };
}

/**
 * Los avisos oficiales de cortes y eventos que baja el recolector de
 * Transporte Informa Biobío: título, tipo, comuna, calles, desde y hasta y
 * dónde, validados; nunca otra dirección que la de su ficha. Los que
 * terminaron hace más de un día no van.
 */
export function readOfficialNotices(raw: unknown, now = Date.now()): Omit<OfficialNoticesBody, 'xFetchedAt'> | null {
  if (!isRecord(raw) || !Array.isArray(raw.notices)) return null;
  const notices: OfficialNoticeBody[] = [];
  const seen = new Set<string>();
  for (const item of raw.notices) {
    if (notices.length >= MAX_OFFICIAL_NOTICES) break;
    const notice = readOfficialNotice(item);
    if (!notice || seen.has(notice.id)) continue;
    const end = notice.to ? Date.parse(notice.to) : Date.parse(notice.publishedAt) + 86_400_000;
    if (now - end > OFFICIAL_ENDED_KEEP_MS) continue;
    seen.add(notice.id);
    notices.push(notice);
  }
  return { fetchedAt: raw.fetchedAt == null ? null : isoOrNull(raw.fetchedAt), notices };
}

/** Los posts de X: la cuenta (sin «@») y el id, con lo que se arma su dirección. */
const X_POST_PAGE = 'https://x.com/';
const X_ACCOUNT = /^[A-Za-z0-9_]{1,15}$/;
const X_POST_ID = /^\d{5,25}$/;
/** De las últimas 24 h, los eventos de un día hábil son unos 10 a 20. */
const MAX_X_NOTICES = 60;
/**
 * Lo de X que estorba a las micros, con su tipo como lo escribe el visor
 * (noticeKind: «Trabajos» y «Evento» tienen su ícono); lo demás (tránsito
 * fluido, el Biotrén, el clima) no va.
 */
const X_NOTICE_KINDS: Readonly<Record<string, string>> = {
  recorridos: 'Cambio de recorrido',
  choque: 'Choque',
  semaforos: 'Semáforos',
  desperfecto: 'Vehículo en panne',
  pista: 'Pista cortada',
  emergencia: 'Emergencia',
  evento: 'Evento',
  obras: 'Trabajos',
  corte: 'Corte',
  congestion: 'Congestión',
};
/** Los que cortan una calle, si el post lo dice: van entre los cortes de hoy. Un choque o una pista cortada, solo junto al GPS. */
const X_BLOCKING_KINDS: ReadonlySet<string> = new Set(['corte', 'obras', 'evento', 'emergencia']);
/**
 * El rótulo con que empiezan los posts («PRECAUCIÓN (10:58)», «18:10
 * #Precaución», «🚍 ¡ATENCIÓN!»): en mayúsculas o como etiqueta, para no
 * comerse un «Atención de incendio…».
 */
const X_LEAD =
  /^(?:[\s\p{Extended_Pictographic}\uFE0F¡!:|·-]|(?:ATENCI[OÓ]N|PRECAUCI[OÓ]N|AHORA|ACTUALIZACI[OÓ]N|IMPORTANTE|AVISO|URGENTE)(?!\p{L})|#(?:[Aa]tenci[oó]n|[Pp]recauci[oó]n|[Aa]hora|[Aa]ctualizaci[oó]n|[Ii]mportante|[Aa]viso|[Uu]rgente)(?!\p{L})|\(?\d{1,2}:\d{2}\)?)+/u;
/** Su primera oración: hasta un punto que no sea de «Av.», «Gral.» o «N°.». */
const X_SENTENCE = /^(.{20,}?(?<!\b(?:Av|Avda|Gral|Pdte|Sta|Sto|Pje|Sr|Sra|Dr|Ing|Km|km|N°|Nº))[.!?])(?:\s|$)/u;
const X_TITLE_MAX = 200;

/**
 * El título de un post: sin su rótulo ni enlaces, los «#Concepción» como
 * «Concepción» y hasta su primer punto, o cortado en una palabra si es más
 * largo que X_TITLE_MAX.
 */
export function xNoticeTitle(text: string): string | null {
  const plain = plainText(text.replace(/https?:\/\/\S+/g, ' '), 10_000);
  if (!plain) return null;
  const body = plain.replace(X_LEAD, '').replace(/#(\p{L}[\p{L}\p{N}_]*)/gu, '$1').trim();
  if (!body) return null;
  const sentence = X_SENTENCE.exec(body)?.[1] ?? body;
  if (sentence.length <= X_TITLE_MAX) return sentence;
  const cut = sentence.slice(0, X_TITLE_MAX);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), X_TITLE_MAX / 2)).trimEnd()}…`;
}

/**
 * Los avisos de @TTIBiobio (UOCT) y @MTTBiobio (Seremi) en X que lee el
 * recolector cada 5 min (GET /x-posts, lib/x-posts.ts): un aviso por evento
 * (un hilo de posts) ubicado, de lo que estorba a las micros, que siga o haya
 * terminado hace menos de un día. La dirección se arma con la cuenta y el id
 * de su primer post; el título, las calles y la fecha salen de él.
 */
export function readXNotices(raw: unknown, now = Date.now()): { fetchedAt: string | null; notices: OfficialNoticeBody[] } | null {
  if (!isRecord(raw) || !Array.isArray(raw.events) || !Array.isArray(raw.posts)) return null;
  const posts = new Map<string, Record<string, unknown>>();
  for (const post of raw.posts) if (isRecord(post) && typeof post.id === 'string' && X_POST_ID.test(post.id)) posts.set(post.id, post);
  const notices: OfficialNoticeBody[] = [];
  const seen = new Set<string>();
  for (const event of raw.events) {
    if (notices.length >= MAX_X_NOTICES) break;
    if (!isRecord(event) || typeof event.id !== 'string' || !X_POST_ID.test(event.id) || seen.has(event.id)) continue;
    const kind = typeof event.kind === 'string' && Object.hasOwn(X_NOTICE_KINDS, event.kind) ? event.kind : null;
    const first = posts.get(event.id);
    if (!kind || !first || typeof first.author !== 'string' || !X_ACCOUNT.test(first.author)) continue;
    const title = typeof first.text === 'string' ? xNoticeTitle(first.text) : null;
    const publishedAt = isoOrNull(first.postedAt);
    const from = isoOrNull(event.from);
    const to = isoOrNull(event.to);
    if (!title || !publishedAt || !from || !to) continue;
    const span = Date.parse(to) - Date.parse(from);
    if (span <= 0 || span > MAX_NOTICE_SPAN_MS || now - Date.parse(to) > OFFICIAL_ENDED_KEEP_MS) continue;
    const points = Array.isArray(event.points)
      ? event.points.slice(0, MAX_NOTICE_POINTS).flatMap((p) => {
          const at = noticePoint(p);
          return at ? [at] : [];
        })
      : [];
    const lines = Array.isArray(event.lines)
      ? event.lines.slice(0, MAX_NOTICE_LINES).flatMap((line) => {
          if (!Array.isArray(line) || line.length > MAX_NOTICE_LINE_POINTS) return [];
          const at = line.map(noticePoint);
          return at.length >= 2 && at.every((p) => p != null) ? [at as [number, number][]] : [];
        })
      : [];
    // Sin dónde, no explica nada de lo que ve el GPS ni se puede dibujar.
    if (points.length === 0 && lines.length === 0) continue;
    const thread: Record<string, unknown>[] = [];
    for (const id of Array.isArray(event.posts) ? event.posts : []) {
      const post = typeof id === 'string' ? posts.get(id) : undefined;
      if (post) thread.push(post);
    }
    const placed = thread.find((p) => typeof p.placed === 'string' && Array.isArray(p.streets) && p.streets.length > 0) ?? first;
    const streets: unknown[] = Array.isArray(placed.streets) ? placed.streets : [];
    const modifiedAt = thread.reduce((last, p) => {
      const at = isoOrNull(p.postedAt);
      return at && Date.parse(at) > Date.parse(last) ? at : last;
    }, publishedAt);
    seen.add(event.id);
    notices.push({
      id: `x-${event.id}`,
      source: 'x',
      author: first.author,
      url: `${X_POST_PAGE}${first.author}/status/${event.id}`,
      title,
      kind: X_NOTICE_KINDS[kind],
      comuna: plainText(event.comuna, 60) ?? '',
      streets: streets.slice(0, 8).flatMap((s) => plainText(s, 80) ?? []),
      publishedAt,
      modifiedAt,
      closes: true,
      blocks: event.cuts === true && X_BLOCKING_KINDS.has(kind),
      from,
      to,
      estimatedEnd: event.until === 'estimado',
      points,
      lines,
      placed: 'calles',
    });
  }
  // La última lectura de alguna de las dos cuentas.
  const read = isRecord(raw.fetchedAt) ? Object.values(raw.fetchedAt).flatMap((at) => isoOrNull(at) ?? []) : [];
  const fetchedAt = read.reduce<string | null>((last, at) => (last && Date.parse(last) >= Date.parse(at) ? last : at), null);
  return { fetchedAt, notices };
}

/** Si solo respondió una de las dos fuentes: se guarda menos, para que la otra vuelva pronto. */
const OFFICIAL_PARTIAL_SECONDS = 60;

/**
 * /api/official-notices: los avisos de Transporte Informa Biobío y los de X
 * en una lista. Si una de las dos no responde van los de la otra; si
 * ninguna, 502.
 */
async function officialNoticesResponse(binding: ServiceBinding | undefined, now = Date.now()): Promise<Response> {
  if (!binding) return fail('unconfigured', 503);
  const [site, x] = await Promise.all([collectorJson(binding, '/official-notices'), collectorJson(binding, '/x-posts')]);
  const official = readOfficialNotices(site, now);
  const posts = readXNotices(x, now);
  if (!official && !posts) return fail('upstream', 502);
  const body: OfficialNoticesBody = {
    fetchedAt: official?.fetchedAt ?? null,
    xFetchedAt: posts?.fetchedAt ?? null,
    notices: [...(official?.notices ?? []), ...(posts?.notices ?? [])],
  };
  return json(body, 200, `public, max-age=0, s-maxage=${official && posts ? OFFICIAL_NOTICES_SECONDS : OFFICIAL_PARTIAL_SECONDS}`);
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
  /**
   * Por recorrido del visor y tipo de día (hábil, sábado, domingo o festivo),
   * en los días de servicio completos de la cuenta: [días con GPS, días con
   * alguna micro con acceso universal, bloques de 15 min con GPS, bloques con
   * alguna]. Vacío si el recolector aún no lo manda.
   */
  access: Record<string, [AccessCountsBody, AccessCountsBody, AccessCountsBody]>;
  /** Lo mismo con alguna micro eléctrica (según el modelo de cada micro en el registro del MTT). */
  power: Record<string, [AccessCountsBody, AccessCountsBody, AccessCountsBody]>;
  /**
   * Patentes de las micros eléctricas vistas en las últimas horas, para
   * marcarlas en el mapa y en las llegadas; null si el recolector todavía no
   * lo sabe (recién partido) o no lo manda.
   */
  electricPlates: string[] | null;
}

export type AccessCountsBody = [number, number, number, number];

/** Por recorrido y tipo de día, las cuentas que calzan (access o power). */
function accessByRoute(raw: unknown, days: number): FleetBody['access'] {
  const out: FleetBody['access'] = {};
  if (!isRecord(raw)) return out;
  for (const [code, value] of Object.entries(raw)) {
    if (!ROUTE_CODE.test(code) || !Array.isArray(value) || value.length !== 3) continue;
    const byType = value.map((v) => accessCounts(v, days));
    if (byType.some((c) => c === null)) continue;
    out[code] = byType as FleetBody['access'][string];
  }
  return out;
}

/** Las patentes que tienen forma de patente, sin repetir y en orden; null si no vino la lista. */
function electricPlatesOf(raw: unknown): string[] | null {
  if (!Array.isArray(raw)) return null;
  return [...new Set(raw.filter((p): p is string => typeof p === 'string' && PLATE.test(p)))].sort().slice(0, MAX_ELECTRIC_PLATES);
}

/** Las cuentas de un tipo de día, si calzan: días y bloques con acceso universal no pasan de los con GPS. */
function accessCounts(value: unknown, days: number): AccessCountsBody | null {
  if (!Array.isArray(value) || value.length !== 4) return null;
  const [d, du, b, bu] = value.map(countOrNull);
  if (d === null || du === null || b === null || bu === null) return null;
  if (d > Math.max(days, 1) || du > d || bu > b || (d > 0) !== (b > 0) || (du > 0) !== (bu > 0)) return null;
  return [d, du, b, bu];
}

function countOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : null;
}

/** Cifras por línea y recorrido y las patentes de las eléctricas: ni ids de micros ni servicios internos. */
export function readFleet(raw: unknown, now = Date.now()): FleetBody | null {
  if (!isRecord(raw) || typeof raw.network !== 'string' || !VERSION.test(raw.network) || !Array.isArray(raw.lines)) return null;
  const generatedAt = isoOrNull(raw.generatedAt);
  const days = count(raw.days);
  // Las eléctricas que andan no dependen de la cuenta: van también si está vencida.
  const electricPlates = electricPlatesOf(raw.electricPlates);
  const empty: FleetBody = {
    network: raw.network,
    generatedAt,
    days,
    vehicles: 0,
    universal: 0,
    electric: null,
    lines: [],
    routes: {},
    access: {},
    power: {},
    electricPlates,
  };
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
  body.access = accessByRoute(raw.access, days);
  body.power = accessByRoute(raw.power, days);
  return body;
}

export interface TravelDirectionBody {
  /** stop_id del GTFS (sin prefijo), en orden. */
  s: string[];
  /** Por franja: segundos de cada tramo s[i] → s[i + 1]; 0 = sin dato. */
  t: number[][];
  /** Por franja: de dónde salió cada tramo, un dígito por tramo. */
  src: string[];
  /** Por franja: p80/mediana × 100 (un «día lento»). */
  r: number[];
  /** Por franja: espera media de quien llega al azar, en segundos; 0 = sin dato. */
  w: number[];
  /** Por franja: intervalo mediano entre micros, en segundos; 0 = sin dato. */
  h: number[];
  /** Por franja: intervalo medio entre micros, en segundos; 0 = sin dato (el recolector lo manda desde el 12-12-2026). */
  m?: number[];
}

export interface TravelTimesBody {
  network: string;
  generatedAt: string | null;
  dayType: 0 | 1 | 2;
  /** Días de historia que mira el recolector. */
  days: number;
  /** Días de este tipo con datos. */
  serviceDays: number;
  /** Franjas de Chile: [hora de inicio, hora de fin). */
  bands: [number, number][];
  /** Por sentido del visor, «02AD#0». */
  directions: Record<string, TravelDirectionBody>;
}

function wholeIn(value: unknown, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= max;
}

function readTravelDirection(raw: unknown, bands: number): TravelDirectionBody | null {
  if (!isRecord(raw) || !Array.isArray(raw.s) || raw.s.length < 2 || raw.s.length > MAX_TRAVEL_STOPS) return null;
  if (!raw.s.every((id) => typeof id === 'string' && STOP_ID.test(id))) return null;
  const legs = raw.s.length - 1;
  const perBand = (value: unknown, ok: (v: unknown) => boolean) => Array.isArray(value) && value.length === bands && value.every(ok);
  if (!perBand(raw.t, (row) => Array.isArray(row) && row.length === legs && row.every((v) => wholeIn(v, MAX_LEG_SECONDS)))) return null;
  if (!perBand(raw.src, (row) => typeof row === 'string' && row.length === legs && TRAVEL_SRC.test(row))) return null;
  if (!perBand(raw.r, (v) => wholeIn(v, 1_000) && v >= 100)) return null;
  if (!perBand(raw.w, (v) => wholeIn(v, MAX_WAIT_SECONDS))) return null;
  if (!perBand(raw.h, (v) => wholeIn(v, MAX_WAIT_SECONDS))) return null;
  return {
    s: raw.s as string[],
    t: raw.t as number[][],
    src: raw.src as string[],
    r: raw.r as number[],
    w: raw.w as number[],
    h: raw.h as number[],
    // Opcional: uno que no calza se deja fuera y el planificador usa el mediano.
    ...(perBand(raw.m, (v) => wholeIn(v, MAX_WAIT_SECONDS)) && { m: raw.m as number[] }),
  };
}

/** Solo segundos por tramo y por franja, por sentido: ni micros ni servicios internos. */
export function readTravelTimes(raw: unknown, now = Date.now()): TravelTimesBody | null {
  if (!isRecord(raw) || typeof raw.network !== 'string' || !VERSION.test(raw.network)) return null;
  if (raw.dayType !== 0 && raw.dayType !== 1 && raw.dayType !== 2) return null;
  if (!Array.isArray(raw.bands) || raw.bands.length < 1 || raw.bands.length > 24) return null;
  const bands: [number, number][] = [];
  for (const band of raw.bands) {
    if (!Array.isArray(band) || band.length !== 2 || !wholeIn(band[0], 24) || !wholeIn(band[1], 24) || band[0] >= band[1]) return null;
    bands.push([band[0], band[1]]);
  }
  const generatedAt = isoOrNull(raw.generatedAt);
  const body: TravelTimesBody = {
    network: raw.network,
    generatedAt,
    dayType: raw.dayType,
    days: count(raw.days),
    serviceDays: count(raw.serviceDays),
    bands,
    directions: {},
  };
  if (!generatedAt || now - Date.parse(generatedAt) > TRAVEL_STALE_MS || !isRecord(raw.directions)) return body;
  for (const [key, value] of Object.entries(raw.directions)) {
    if (!TRAVEL_KEY.test(key)) continue;
    const direction = readTravelDirection(value, bands.length);
    if (direction) body.directions[key] = direction;
  }
  return body;
}

/**
 * Cada cuánto pasa un sentido, por hora de Chile (0 a 23, del día de servicio
 * que empieza a las 04:00) y, con /service, a qué hora pasa la primera y la
 * última micro por cada paradero. Sale del GPS, nunca del programa.
 */
export interface FrequencyDirectionBody {
  /** Por hora: intervalo mediano entre micros distintas, en segundos; 0 = sin dato. */
  h: number[];
  /** Por hora: espera media de quien llega al azar, en segundos; 0 = sin dato. */
  w: number[];
  /** Por hora: micros distintas en servicio, con una décima (solo de /service). */
  m?: number[];
  /** Por hora: intervalos medidos (solo de /service). */
  n?: number[];
  /**
   * Por hora: % de las rondas de paraderos en que la app dio el sentido sin
   * GPS mientras corría el servicio (solo de /service; va si alguna hora pasa
   * de 0). Con la mitad o más, esa hora no tiene intervalo medido.
   */
  a?: number[];
  /**
   * Por hora: cuánto dura el viaje de punta a punta, mediana de los días, en
   * segundos; 0 = sin dato (solo de /service; va si alguna hora lo tiene). La
   * hora es la de la mitad del viaje.
   */
  t?: number[];
  /**
   * Por hora: cuántas micros andan a la vez por el sentido, en promedio
   * (mediana de los días, con centésimas); 0 = sin dato (solo de /service; va
   * si alguna hora lo tiene).
   */
  r?: number[];
  /** Paraderos del sentido, en orden (solo junto a f, l y d). */
  s?: string[];
  /**
   * Por paradero: primera y última pasada del día de servicio, en minutos
   * desde las 00:00 (de madrugada pasa de 1440); null = sin dato.
   */
  f?: (number | null)[];
  l?: (number | null)[];
  /** Por paradero: días con dato de esas dos horas. */
  d?: number[];
}

export interface FrequencyBody {
  network: string;
  generatedAt: string | null;
  dayType: 0 | 1 | 2;
  /** Días hacia atrás que mira la medición (28 en /service, 21 en /travel-times). */
  window: number;
  /** Días de ese tipo que entraron. */
  days: number;
  /** «service»: por hora, con primera y última; «travel-times»: sus franjas, repetidas en cada hora. */
  source: 'service' | 'travel-times';
  /** Por sentido del visor, «02AD#0». */
  directions: Record<string, FrequencyDirectionBody>;
}

const HOURS = 24;

function hourly(value: unknown, max: number): number[] | null {
  return Array.isArray(value) && value.length === HOURS && value.every((v) => wholeIn(v, max)) ? (value as number[]) : null;
}

/** Micros por hora, con una décima (un promedio de los días medidos); `step` 100 para centésimas. */
function hourlyMicros(value: unknown, step = 10): number[] | null {
  if (!Array.isArray(value) || value.length !== HOURS) return null;
  const ok = value.every((v) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= MAX_FREQUENCY_MICROS);
  return ok ? value.map((v: number) => Math.round(v * step) / step) : null;
}

/** Primera y última pasada por paradero; si algo no calza, el sentido queda solo con su frecuencia. */
function readStopTimes(raw: Record<string, unknown>): Pick<FrequencyDirectionBody, 's' | 'f' | 'l' | 'd'> {
  const { s, f, l, d } = raw;
  if (!Array.isArray(s) || s.length < 2 || s.length > MAX_TRAVEL_STOPS || !s.every((id) => typeof id === 'string' && STOP_ID.test(id))) return {};
  const minutes = (value: unknown): (number | null)[] | null => {
    if (!Array.isArray(value) || value.length !== s.length) return null;
    const out: (number | null)[] = [];
    for (const v of value) {
      // 0 es «sin dato»: el día de servicio empieza a las 04:00, así que ninguna pasada cae a las 00:00 de ese día.
      if (v === null || v === 0 || (typeof v === 'number' && v < 0)) out.push(null);
      else if (wholeIn(v, MAX_SERVICE_MINUTE)) out.push(v);
      else return null;
    }
    return out;
  };
  const first = minutes(f);
  const last = minutes(l);
  if (!first || !last || !Array.isArray(d) || d.length !== s.length || !d.every((v) => wholeIn(v, MAX_FREQUENCY_DAYS))) return {};
  return { s: s as string[], f: first, l: last, d: d as number[] };
}

/**
 * /service del recolector: por sentido, la frecuencia por hora y la primera y
 * última pasada por paradero. Solo esos campos; vencida (más de 3 días sin
 * rehacer), sin sentidos.
 */
export function readService(raw: unknown, now = Date.now()): FrequencyBody | null {
  if (!isRecord(raw) || typeof raw.network !== 'string' || !VERSION.test(raw.network)) return null;
  if (raw.dayType !== 0 && raw.dayType !== 1 && raw.dayType !== 2) return null;
  const generatedAt = isoOrNull(raw.generatedAt);
  const body: FrequencyBody = {
    network: raw.network,
    generatedAt,
    dayType: raw.dayType,
    window: count(raw.window),
    days: count(raw.days),
    source: 'service',
    directions: {},
  };
  if (!generatedAt || now - Date.parse(generatedAt) > FREQUENCY_STALE_MS || !isRecord(raw.directions)) return body;
  for (const [key, value] of Object.entries(raw.directions)) {
    if (!TRAVEL_KEY.test(key) || !isRecord(value)) continue;
    const h = hourly(value.h, MAX_WAIT_SECONDS);
    const w = hourly(value.w, MAX_WAIT_SECONDS);
    if (!h || !w) continue;
    const m = hourlyMicros(value.m);
    const n = hourly(value.n, MAX_FREQUENCY_INTERVALS);
    const a = hourly(value.a, 100);
    const t = hourly(value.t, MAX_TRIP_SECONDS);
    const r = hourlyMicros(value.r, 100);
    const stops = readStopTimes(value);
    if (h.every((v) => v === 0) && !stops.f) continue;
    body.directions[key] = {
      h,
      w,
      ...(m ? { m } : {}),
      ...(n ? { n } : {}),
      ...(a?.some((v) => v > 0) ? { a } : {}),
      ...(t?.some((v) => v > 0) ? { t } : {}),
      ...(r?.some((v) => v > 0) ? { r } : {}),
      ...stops,
    };
  }
  return body;
}

/** Mientras /service no tenga días: las franjas de /travel-times, repetidas en cada una de sus horas. */
export function frequencyFromTravelTimes(travel: TravelTimesBody): FrequencyBody {
  const bandOf = Array.from({ length: HOURS }, (_, hour) => travel.bands.findIndex(([from, to]) => hour >= from && hour < to));
  const directions: Record<string, FrequencyDirectionBody> = {};
  for (const [key, { h, w }] of Object.entries(travel.directions)) {
    if (h.every((v) => v === 0)) continue;
    directions[key] = { h: bandOf.map((b) => (b < 0 ? 0 : h[b])), w: bandOf.map((b) => (b < 0 ? 0 : w[b])) };
  }
  return {
    network: travel.network,
    generatedAt: travel.generatedAt,
    dayType: travel.dayType,
    window: travel.days,
    days: travel.serviceDays,
    source: 'travel-times',
    directions,
  };
}

async function collectorJson(binding: ServiceBinding, path: string): Promise<unknown> {
  try {
    const res = await binding.fetch(new Request(`https://velocidad${path}`, { signal: AbortSignal.timeout(TIMEOUT_MS) }));
    return res.ok ? await res.json() : undefined;
  } catch {
    return undefined;
  }
}

/**
 * /service si ya midió la frecuencia por hora de algún sentido; si no (o si
 * falla), las franjas de /travel-times, con la primera y la última pasada por
 * paradero de /service donde las tenga (con un solo día de un tipo, /service
 * deja las horas en 0 pero ya trae esas horas).
 */
async function frequencyResponse(binding: ServiceBinding | undefined, day: string): Promise<Response> {
  if (!binding) return fail('unconfigured', 503);
  const service = readService(await collectorJson(binding, `/service?day=${day}`));
  const hourlyMeasured = service && Object.values(service.directions).some((d) => d.h.some((v) => v > 0));
  if (service && hourlyMeasured) return json(service, 200, `public, max-age=0, s-maxage=${FREQUENCY_SECONDS}`);
  const travel = readTravelTimes(await collectorJson(binding, `/travel-times?day=${day}`));
  if (!travel) return fail('upstream', 502);
  const body = frequencyFromTravelTimes(travel);
  if (service?.network === body.network) {
    for (const [key, direction] of Object.entries(service.directions)) {
      if (!direction.f) continue;
      const stops = { s: direction.s, f: direction.f, l: direction.l, d: direction.d };
      body.directions[key] = { ...(body.directions[key] ?? { h: Array(HOURS).fill(0), w: Array(HOURS).fill(0) }), ...stops };
    }
  }
  return json(body, 200, `public, max-age=0, s-maxage=${FREQUENCY_SECONDS}`);
}

/** Una línea en un sentido que la app da sin GPS. */
export interface GpsAlertLineBody {
  /** Código de la línea en el GTFS ("10BO", "201"), el `code` del recorrido en el visor. */
  route: string;
  directionId: 0 | 1;
  /** Si son los buses con acceso universal de la línea (la 201 AU), que la fuente sigue aparte. */
  universal: boolean;
  /** En cuántos paraderos lo dijo la app en la ronda… */
  stops: number;
  /**
   * …por cuántos de los paraderos que respondieron pasa ese sentido según la
   * red (null si no se supo; puede ser menos que `stops`: la app avisa también
   * en paraderos que la red no le da a ese sentido)…
   */
  of: number | null;
  /** …y cuántas micros de ese sentido anunció la misma ronda con GPS en algún paradero (null si no se supo). */
  gps: number | null;
}

export interface GpsAlertsBody {
  network: string;
  /** Inicio de la ronda de paraderos que lo dijo (ISO); null si no hay una reciente. */
  at: string | null;
  /** Paraderos que respondieron en esa ronda. */
  answered: number;
  lines: GpsAlertLineBody[];
}

/**
 * Solo líneas, sentidos y cuántos paraderos y micros: el nombre del servicio
 * en la fuente se queda aquí (sirve para saber si son los buses con acceso
 * universal). Una lista de hace más de 15 min sale vacía.
 */
export function readGpsAlerts(raw: unknown, now = Date.now()): GpsAlertsBody | null {
  if (!isRecord(raw) || typeof raw.network !== 'string' || !VERSION.test(raw.network) || !Array.isArray(raw.services)) return null;
  const at = isoOrNull(raw.at);
  const empty: GpsAlertsBody = { network: raw.network, at: null, answered: 0, lines: [] };
  if (!at || now - Date.parse(at) > GPS_ALERTS_STALE_MS) return empty;
  const body: GpsAlertsBody = { network: raw.network, at, answered: Math.max(0, count(raw.asked) - count(raw.failed)), lines: [] };
  const seen = new Set<string>();
  for (const s of raw.services) {
    if (!isRecord(s) || typeof s.service !== 'string' || !Array.isArray(s.lines)) continue;
    const name = SOURCE_SERVICE.exec(s.service);
    const stops = count(s.stops);
    if (!name || stops < 1) continue;
    const of = countOrNull(s.of);
    const gps = countOrNull(s.gps);
    for (const l of s.lines) {
      if (!isRecord(l) || typeof l.route !== 'string' || !ROUTE_CODE.test(l.route)) continue;
      if (l.directionId !== 0 && l.directionId !== 1) continue;
      const universal = UNIVERSAL_ACCESS_SERVICE[l.route] != null && name[1] === `${UNIVERSAL_ACCESS_SERVICE[l.route]}${name[2]}`;
      const key = `${l.route}#${l.directionId}#${universal}`;
      if (seen.has(key)) continue;
      seen.add(key);
      body.lines.push({ route: l.route, directionId: l.directionId, universal, stops, of, gps });
    }
  }
  return body;
}

/** Un trecho de tramos seguidos donde las micros van mucho más lento que lo común a esta hora. */
export interface TacoBody {
  /** Tramos en orden («paradero>paradero», stop_id del GTFS). */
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
  /** Desde cuándo (ISO). */
  since: string;
  /** Líneas que pasan por todo el trecho: el código del GTFS, el `code` del recorrido en el visor. */
  routes: string[];
  /** Días de su tipo que respaldan lo normal con que se juzgó (el menor de sus tramos); sin él, null. */
  days: number | null;
  /**
   * Días anteriores de su tipo en que alguno de sus tramos ya tuvo un taco a
   * esta hora (fecha de Chile, la más reciente primero); vacío si ninguno.
   */
  repeats: string[];
}

/** Una línea en un sentido que no anda como lo común a esta hora. */
export interface LineAnomalyBody {
  /** Código de la línea en el GTFS, el `code` del recorrido en el visor. */
  route: string;
  directionId: 0 | 1;
  /** Si son los buses con acceso universal de la línea (la 201 AU), que la fuente sigue aparte. */
  universal: boolean;
  /** `sin-gps`: suele tener micros con GPS y no tiene ninguna; `no-pasa`: no pasa hace mucho más que su intervalo. */
  kind: 'sin-gps' | 'no-pasa';
  /** Desde cuándo (ISO). */
  since: string;
  /** Micros con GPS que suele tener a esta hora (promedio) y las que tiene ahora. */
  expectedMicros: number;
  gpsNow: number;
  /** Solo `no-pasa`: minutos sin pasar por la mitad de su recorrido y su intervalo común. */
  minutes: number | null;
  typicalMinutes: number | null;
  /** Días de su tipo que respaldan lo normal con que se juzgó; sin él, null. */
  days: number | null;
}

export interface AnomaliesBody {
  network: string;
  /** Cuándo evaluaron los detectores (ISO); null si no hay una evaluación reciente. */
  at: string | null;
  /** La mayoría de las líneas que suelen tener micros con GPS no tiene ninguna: no se dice línea por línea. */
  outage: boolean;
  tacos: TacoBody[];
  lines: LineAnomalyBody[];
}

const positive = (value: unknown, max: number): number | null =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 && value <= max ? value : null;

const round1 = (value: number) => Math.round(value * 10) / 10;

/** Lo normal se suma con lo de las últimas semanas: más días que esto no es un dato del recolector. */
const MAX_NORMAL_DAYS = 120;

/** Días de lo normal que respaldan una detección (entero); null si no viene o no se entiende. */
const normalDays = (value: unknown): number | null => {
  const days = countOrNull(value);
  return days != null && days <= MAX_NORMAL_DAYS ? days : null;
};

/** Días anteriores en que un taco se repite, como mucho (el recolector manda 7). */
const MAX_TACO_REPEATS = 7;
/** El recolector mira dos semanas atrás: una fecha más vieja que esto no es suya. */
const MAX_TACO_REPEAT_DAYS = 31;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Las fechas de Chile en que se repite: de días antes de `today` (y no tan viejos), sin repetir, la más reciente primero. */
function readTacoRepeats(raw: unknown, today: string): string[] {
  if (!Array.isArray(raw)) return [];
  const oldest = shiftIsoDate(today, -MAX_TACO_REPEAT_DAYS);
  const days = raw.slice(0, MAX_TACO_REPEATS * 4).filter(
    (d): d is string => typeof d === 'string' && ISO_DATE.test(d) && d < today && d >= oldest && shiftIsoDate(d, 0) === d,
  );
  return [...new Set(days)].sort().reverse().slice(0, MAX_TACO_REPEATS);
}

function readTaco(t: unknown, today: string): TacoBody | null {
  if (!isRecord(t) || !Array.isArray(t.segments) || t.segments.length === 0 || t.segments.length > MAX_TACO_SEGMENTS) return null;
  const segments = t.segments.filter((s): s is string => typeof s === 'string' && SEGMENT_KEY.test(s));
  if (segments.length !== t.segments.length) return null;
  // De `from` a `to`: el primer paradero del primer tramo y el último del último (entre dos tramos seguidos puede faltar uno de menos de 5 m).
  const from = segments[0].split('>')[0];
  const to = segments[segments.length - 1].split('>')[1];
  if (t.from !== from || t.to !== to) return null;
  const since = isoOrNull(t.since);
  const meters = positive(t.meters, MAX_TACO_METERS);
  const kmh = positive(t.kmh, MAX_KMH);
  const typicalKmh = positive(t.typicalKmh, MAX_KMH);
  if (!since || meters == null || kmh == null || typicalKmh == null || kmh >= typicalKmh) return null;
  const routes = Array.isArray(t.routes)
    ? [...new Set(t.routes.filter((r): r is string => typeof r === 'string' && ROUTE_CODE.test(r)))].slice(0, MAX_TACO_ROUTES)
    : [];
  return {
    segments,
    from,
    to,
    meters: Math.round(meters),
    kmh: round1(kmh),
    typicalKmh: round1(typicalKmh),
    micros: count(t.micros),
    of: count(t.of),
    since,
    routes,
    days: normalDays(t.days),
    repeats: readTacoRepeats(t.repeats, today),
  };
}

/**
 * Lo que detecta el recolector ahora (lib/anomalies.ts): los trechos con un
 * taco fuera de lo común y las líneas que no pasan o que suelen tener GPS y
 * no tienen. Solo tramos por sus paraderos, líneas por su código y sentido, y
 * cuentas: el nombre del servicio en la fuente se queda aquí (sirve para saber
 * si son los buses con acceso universal) y nunca sale una micro. Una
 * evaluación de hace más de 15 min sale vacía.
 */
export function readAnomalies(raw: unknown, now = Date.now()): AnomaliesBody | null {
  if (!isRecord(raw) || raw.v !== 1 || typeof raw.network !== 'string' || !VERSION.test(raw.network)) return null;
  if (!Array.isArray(raw.tacos) || !Array.isArray(raw.lines)) return null;
  const at = isoOrNull(raw.at);
  const body: AnomaliesBody = { network: raw.network, at: null, outage: false, tacos: [], lines: [] };
  if (!at || now - Date.parse(at) > ANOMALIES_STALE_MS) return body;
  body.at = at;
  body.outage = raw.outage === true;
  const today = chileDate(new Date(at));
  for (const t of raw.tacos) {
    const taco = readTaco(t, today);
    if (taco) body.tacos.push(taco);
  }
  const seen = new Set<string>();
  for (const l of raw.lines) {
    if (!isRecord(l) || typeof l.service !== 'string' || !Array.isArray(l.lines)) continue;
    const name = SOURCE_SERVICE.exec(l.service);
    const kind = l.kind === 'sin-gps' || l.kind === 'no-pasa' ? l.kind : null;
    const since = isoOrNull(l.since);
    if (!name || !kind || !since) continue;
    const expected = typeof l.expectedMicros === 'number' && Number.isFinite(l.expectedMicros) && l.expectedMicros >= 0 ? round1(l.expectedMicros) : 0;
    const minutes = kind === 'no-pasa' ? positive(l.minutes, MAX_GAP_MINUTES) : null;
    const typicalMinutes = kind === 'no-pasa' ? positive(l.typicalMinutes, MAX_GAP_MINUTES) : null;
    if (kind === 'no-pasa' && minutes == null) continue;
    for (const x of l.lines) {
      if (!isRecord(x) || typeof x.route !== 'string' || !ROUTE_CODE.test(x.route)) continue;
      if (x.directionId !== 0 && x.directionId !== 1) continue;
      const universal = UNIVERSAL_ACCESS_SERVICE[x.route] != null && name[1] === `${UNIVERSAL_ACCESS_SERVICE[x.route]}${name[2]}`;
      const key = `${x.route}#${x.directionId}#${universal}#${kind}`;
      if (seen.has(key)) continue;
      seen.add(key);
      body.lines.push({
        route: x.route,
        directionId: x.directionId,
        universal,
        kind,
        since,
        expectedMicros: expected,
        gpsNow: count(l.gpsNow),
        minutes: minutes == null ? null : Math.round(minutes),
        typicalMinutes: typicalMinutes == null ? null : round1(typicalMinutes),
        days: normalDays(l.days),
      });
    }
  }
  return body;
}

/** Un paradero por donde un sentido de una línea no pasa, con lo que lo muestra. */
export interface BypassedStopBody {
  /** stop_id del GTFS. */
  stop: string;
  /** Días en que el GPS vio sus micros ir por otra calle… */
  days: number;
  /** …de los días con datos (2 micros o más) entre los que miró. */
  of: number;
  /** Micros que fueron por otra calle en esos días. */
  micros: number;
  /** Micros que sí pasaron por el paradero en los días que miró. */
  passed: number;
  /** El último día en que fueron por otra calle (YYYY-MM-DD, de Chile). */
  last: string;
}

export interface BypassedLineBody {
  /** Código de la línea en el GTFS ("401", "14ZU"), el `code` del recorrido en el visor. */
  route: string;
  directionId: 0 | 1;
  stops: BypassedStopBody[];
}

export interface BypassedStopsBody {
  network: string;
  /** Cuándo la armó el recolector (ISO); null si todavía no hay una o si su último día mirado es viejo. */
  at: string | null;
  /** Los días que miró, del más viejo al más nuevo (YYYY-MM-DD, de Chile). */
  days: string[];
  lines: BypassedLineBody[];
}

function readBypassedStop(stop: unknown, evidence: unknown): BypassedStopBody | null {
  if (typeof stop !== 'string' || !STOP_ID.test(stop) || !Array.isArray(evidence) || evidence.length !== 5) return null;
  const [days, of, micros, passed, last] = evidence;
  if (!isChileDay(last)) return null;
  if (countOrNull(days) == null || countOrNull(of) == null || countOrNull(micros) == null || countOrNull(passed) == null) return null;
  if (count(days) < 1 || count(days) > count(of) || count(micros) < 1) return null;
  return { stop, days: count(days), of: count(of), micros: count(micros), passed: count(passed), last };
}

/**
 * Solo líneas, sentidos, paraderos y cuántos días y micros: el nombre del
 * servicio en la fuente no sale. Dos servicios del mismo sentido (la 201 y la
 * 201 AU) van juntos. Sin lista o con el último día mirado de hace más de
 * BYPASSED_STALE_MS, sale vacía.
 */
export function readBypassedStops(raw: unknown, now = Date.now()): BypassedStopsBody | null {
  if (!isRecord(raw) || typeof raw.network !== 'string' || !VERSION.test(raw.network) || !Array.isArray(raw.lines)) return null;
  const empty: BypassedStopsBody = { network: raw.network, at: null, days: [], lines: [] };
  const at = isoOrNull(raw.at);
  // Sin lista todavía, el recolector manda la fecha 0.
  if (!at || Date.parse(at) <= 0) return empty;
  const days = Array.isArray(raw.days) ? [...new Set(raw.days.filter(isChileDay))].sort().slice(-31) : [];
  // El día de Chile empieza 3 o 4 h después de la medianoche UTC: contado desde ahí, el margen es algo mayor.
  if (days.length === 0 || now - Date.parse(days[days.length - 1]) > BYPASSED_STALE_MS) return empty;
  const byKey = new Map<string, BypassedLineBody>();
  for (const l of raw.lines) {
    if (!isRecord(l) || typeof l.route !== 'string' || !ROUTE_CODE.test(l.route)) continue;
    if (l.directionId !== 0 && l.directionId !== 1) continue;
    if (!Array.isArray(l.stops) || !Array.isArray(l.evidence) || l.stops.length !== l.evidence.length) continue;
    const key = `${l.route}#${l.directionId}`;
    const line = byKey.get(key) ?? { route: l.route, directionId: l.directionId, stops: [] };
    l.stops.forEach((stop, i) => {
      const read = readBypassedStop(stop, (l.evidence as unknown[])[i]);
      if (!read || line.stops.length >= MAX_BYPASSED_STOPS) return;
      const same = line.stops.findIndex((s) => s.stop === read.stop);
      if (same < 0) line.stops.push(read);
      else if (read.micros > line.stops[same].micros) line.stops[same] = read;
    });
    if (line.stops.length > 0) byKey.set(key, line);
  }
  return { network: raw.network, at, days, lines: [...byKey.values()] };
}

/** El desvío por plazo de un sentido de una línea. */
export interface AppErrorLineBody {
  /** Código de la línea en el GTFS ("30QE", "201"), el `code` del recorrido en el visor. */
  route: string;
  directionId: 0 | 1;
  /** Si son los buses con acceso universal de la línea (la 201 AU), que la fuente sigue aparte. */
  universal: boolean;
  /** Minutos que se aparta de lo de su hora, por plazo (positivo: llega después de lo anunciado). */
  bias: number[];
}

export interface AppErrorBody {
  network: string;
  /** Cuándo la armó el recolector (ISO); null sin medición o con su último día viejo: entonces lo demás va vacío. */
  at: string | null;
  /** Los días que junta, del más viejo al más nuevo (YYYY-MM-DD, de Chile). */
  days: string[];
  /** Plazos anunciados: hasta antes de tantos minutos; el último sin tope. */
  bands: number[];
  /** Bloques de horas de Chile: desde tal hora (el primero, desde la medianoche). */
  hours: number[];
  /**
   * Por tipo de día (0 hábil, 1 sábado, 2 domingo o festivo), bloque y plazo,
   * en minutos con un decimal: atraso mediano de la app, error típico y del
   * 90 % de los minutos ya corregidos, y anuncios medidos (0: sin dato).
   */
  bias: number[][][];
  typical: number[][][];
  p90: number[][][];
  n: number[][][];
  lines: AppErrorLineBody[];
  /** Lo que se aparta cada paradero (stop_id del GTFS) por plazo, después del de su línea. */
  stops: Record<string, number[]>;
  /**
   * Los minutos del visor (los de la ficha del paradero con el GPS, que el
   * recolector calcula igual en lib/visor-eta.ts), medidos en las mismas
   * micros: por tipo de día, bloque y plazo (el que dio el visor), su atraso
   * mediano, error típico y del 90 % sin corregir, micros medidas (0: sin
   * dato) y en cuántos días de ese tipo se midió la celda (`days`: un tipo
   * sin días propios no lleva lo de los otros). null si el recolector no los
   * trae, los trae sin `days` (antes del 13-12-2026 rellenaba con los otros
   * tipos de día) o vienen con otra forma.
   */
  visor: (AppErrorCells & { days: number[][][] }) | null;
}

/** Por tipo de día, bloque y plazo, en minutos con un decimal: atraso mediano, error típico y del 90 %, y cuántos se midieron. */
export interface AppErrorCells {
  bias: number[][][];
  typical: number[][][];
  p90: number[][][];
  n: number[][][];
}

const tenths = (value: number) => Math.round(value * 10) / 10 || 0;

/** Minutos por plazo (`length` cifras de a lo más ±MAX_APP_BIAS_MIN), con un decimal; null si no. */
function readBiasRow(value: unknown, length: number): number[] | null {
  if (!Array.isArray(value) || value.length !== length) return null;
  const row = value.map((v) => (typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= MAX_APP_BIAS_MIN ? tenths(v) : null));
  return row.every((v) => v != null) ? (row as number[]) : null;
}

/** Cifras en aumento (plazos o bloques de horas) entre `min` y `max`, de a lo más `most`; null si no. */
function readSteps(value: unknown, most: number, min: number, max: number, integers: boolean): number[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > most) return null;
  for (let i = 0; i < value.length; i++) {
    const v = value[i];
    if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max || (integers && !Number.isInteger(v))) return null;
    if (i > 0 && v <= value[i - 1]) return null;
  }
  return value as number[];
}

/**
 * Las tablas `bias`, `typical`, `p90` y `n` de `raw` (tipos de día × `blocks`
 * × `width`): una celda con una cifra fuera de rango sale sin dato (todo 0);
 * null si alguna tabla tiene otra forma.
 */
function readAppErrorCells(raw: Record<string, unknown>, width: number, blocks: number): AppErrorCells | null {
  const grid = (name: keyof AppErrorCells) => {
    const g = raw[name];
    return Array.isArray(g) && g.length === APP_ERROR_DAY_TYPES && g.every((t) => Array.isArray(t) && t.length === blocks && t.every((r) => Array.isArray(r) && r.length === width))
      ? (g as unknown[][][])
      : null;
  };
  const [bias, typical, p90, n] = [grid('bias'), grid('typical'), grid('p90'), grid('n')];
  if (!bias || !typical || !p90 || !n) return null;
  const out: AppErrorCells = { bias: [], typical: [], p90: [], n: [] };
  const error = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= MAX_APP_ERROR_MIN;
  for (let t = 0; t < APP_ERROR_DAY_TYPES; t++) {
    const rows = { bias: [] as number[][], typical: [] as number[][], p90: [] as number[][], n: [] as number[][] };
    for (let h = 0; h < blocks; h++) {
      const cells = Array.from({ length: width }, (_, k) => {
        const [b, ty, p, c] = [bias[t][h][k], typical[t][h][k], p90[t][h][k], n[t][h][k]];
        const ok = typeof b === 'number' && Number.isFinite(b) && Math.abs(b) <= MAX_APP_BIAS_MIN && error(ty) && error(p) && countOrNull(c) != null;
        return ok ? [tenths(b as number), tenths(ty as number), tenths(p as number), c as number] : [0, 0, 0, 0];
      });
      rows.bias.push(cells.map((c) => c[0]));
      rows.typical.push(cells.map((c) => c[1]));
      rows.p90.push(cells.map((c) => c[2]));
      rows.n.push(cells.map((c) => c[3]));
    }
    out.bias.push(rows.bias);
    out.typical.push(rows.typical);
    out.p90.push(rows.p90);
    out.n.push(rows.n);
  }
  return out;
}

/** Días que junta el recolector como mucho: una cifra de días de más que esto es un dato roto. */
const MAX_APP_ERROR_DAYS = 31;

/**
 * Las tablas de los minutos del visor: las de readAppErrorCells más `days`
 * (días de ese tipo con la celda medida; una cifra rara deja la celda sin
 * días). null sin `days` o con otra forma.
 */
function readVisorCells(raw: Record<string, unknown>, width: number, blocks: number): (AppErrorCells & { days: number[][][] }) | null {
  const cells = readAppErrorCells(raw, width, blocks);
  const g = raw.days;
  const ok = Array.isArray(g) && g.length === APP_ERROR_DAY_TYPES && g.every((t) => Array.isArray(t) && t.length === blocks && t.every((r) => Array.isArray(r) && r.length === width));
  if (!cells || !ok) return null;
  const days = (g as unknown[][][]).map((rows) =>
    rows.map((row) => row.map((v) => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= MAX_APP_ERROR_DAYS ? v : 0))),
  );
  return { ...cells, days };
}

/**
 * Cuánto se equivocan los minutos que anuncia la app (lib/app-error.ts del
 * recolector): por tipo de día, bloque de horas y plazo, y lo que se aparta
 * cada sentido y cada paradero. El nombre del servicio en la fuente se queda
 * aquí (sirve para saber si son los buses con acceso universal): salen la
 * línea y el sentido. Una celda con una cifra fuera de rango sale sin dato
 * (n = 0); con otra forma que la de `bands` y `hours`, o con el último día de
 * hace más de APP_ERROR_STALE_MS, sale vacía. De los minutos del visor
 * (`visor`) pasan solo sus tablas y `days`: las cifras de la app en esas
 * mismas micros (appBias, fixedBias…) y las de los minutos ya corridos
 * (shiftedBias…) son para los informes del recolector.
 */
export function readAppError(raw: unknown, now = Date.now()): AppErrorBody | null {
  if (!isRecord(raw) || typeof raw.network !== 'string' || !VERSION.test(raw.network)) return null;
  if (!Array.isArray(raw.services) || !isRecord(raw.stops)) return null;
  const empty: AppErrorBody = { network: raw.network, at: null, days: [], bands: [], hours: [], bias: [], typical: [], p90: [], n: [], lines: [], stops: {}, visor: null };
  const at = isoOrNull(raw.at);
  const days = Array.isArray(raw.days) ? [...new Set(raw.days.filter(isChileDay))].sort().slice(-31) : [];
  if (!at || Date.parse(at) <= 0 || days.length === 0 || now - Date.parse(days[days.length - 1]) > APP_ERROR_STALE_MS) return empty;
  const bands = readSteps(raw.bands, MAX_APP_ERROR_BANDS, 0.5, 120, false);
  const hours = readSteps(raw.hours, MAX_APP_ERROR_HOURS, 1, 23, true);
  if (!bands || !hours) return empty;
  const cells = readAppErrorCells(raw, bands.length + 1, hours.length + 1);
  if (!cells) return empty;
  const visor = isRecord(raw.visor) ? readVisorCells(raw.visor, bands.length + 1, hours.length + 1) : null;
  const body: AppErrorBody = { network: raw.network, at, days, bands, hours, ...cells, lines: [], stops: {}, visor };
  const width = bands.length + 1;
  const seen = new Set<string>();
  for (const s of raw.services) {
    if (body.lines.length >= MAX_APP_ERROR_LINES) break;
    if (!isRecord(s) || typeof s.service !== 'string' || typeof s.route !== 'string' || !ROUTE_CODE.test(s.route)) continue;
    if (s.directionId !== 0 && s.directionId !== 1) continue;
    const name = SOURCE_SERVICE.exec(s.service);
    const row = readBiasRow(s.bias, width);
    if (!name || !row || row.every((v) => v === 0)) continue;
    const universal = UNIVERSAL_ACCESS_SERVICE[s.route] != null && name[1] === `${UNIVERSAL_ACCESS_SERVICE[s.route]}${name[2]}`;
    const key = `${s.route}#${s.directionId}#${universal}`;
    if (seen.has(key)) continue;
    seen.add(key);
    body.lines.push({ route: s.route, directionId: s.directionId, universal, bias: row });
  }
  let stops = 0;
  for (const [stop, value] of Object.entries(raw.stops)) {
    if (stops >= MAX_APP_ERROR_STOPS) break;
    const row = STOP_ID.test(stop) ? readBiasRow(value, width) : null;
    if (!row || row.every((v) => v === 0)) continue;
    body.stops[stop] = row;
    stops++;
  }
  return body;
}

/**
 * La foto de toda la red: el recolector la renueva con cada consulta (cada
 * 30 s los sentidos con micros); con 10 s, a lo más una llamada al recolector
 * cada 10 s por centro de datos.
 */
const NETWORK_VEHICLES_SECONDS = 10;

/** El recolector guarda una versión nueva del GTFS de la app como mucho una vez al día. */
const APP_GTFS_SECONDS = 3_600;
/** Tres lecturas de Neon de ~2 MB: más que las fotos que el recolector tiene en memoria. */
const APP_GTFS_TIMEOUT_MS = 30_000;

async function fromCollector<T>(
  binding: ServiceBinding | undefined,
  path: string,
  read: (raw: unknown) => T | null | Promise<T | null>,
  seconds: number | ((body: T) => number),
  timeoutMs = TIMEOUT_MS,
): Promise<Response> {
  if (!binding) return fail('unconfigured', 503);
  let raw: unknown;
  try {
    const res = await binding.fetch(new Request(`https://velocidad${path}`, { signal: AbortSignal.timeout(timeoutMs) }));
    if (!res.ok) return fail('upstream', 502);
    raw = await res.json();
  } catch {
    return fail('upstream', 502);
  }
  const body = await read(raw);
  if (!body) return fail('upstream', 502);
  return json(body, 200, `public, max-age=0, s-maxage=${typeof seconds === 'number' ? seconds : seconds(body)}`);
}

/** Rutas que necesitan el binding: se arman en cada llamada con el `env` del Worker. */
export function speedRoutes(binding: ServiceBinding | undefined): Record<string, HandlerModule> {
  return {
    '/api/speeds': { GET: async () => fromCollector(binding, '/speeds', readSpeeds, SPEEDS_SECONDS) },
    '/api/speed-segments': { GET: async () => fromCollector(binding, '/segments', readSegments, SEGMENTS_SECONDS) },
    '/api/speed-status': { GET: async () => fromCollector(binding, '/status', readStatusWithSource, SPEEDS_SECONDS) },
    '/api/detours': { GET: async () => fromCollector(binding, '/detours', (raw) => readDetours(raw), DETOURS_SECONDS) },
    '/api/official-notices': { GET: async () => officialNoticesResponse(binding) },
    '/api/fleet': {
      GET: async () =>
        fromCollector(binding, '/fleet', (raw) => readFleet(raw), (body) => (body.electricPlates ? FLEET_SECONDS : FLEET_WARMING_SECONDS)),
    },
    '/api/gps-alerts': { GET: async () => fromCollector(binding, '/gps-alerts', (raw) => readGpsAlerts(raw), GPS_ALERTS_SECONDS) },
    '/api/network-vehicles': {
      GET: async () => fromCollector(binding, '/vehicles', (raw) => readNetworkVehicles(raw), NETWORK_VEHICLES_SECONDS),
    },
    '/api/anomalies': { GET: async () => fromCollector(binding, '/anomalies', (raw) => readAnomalies(raw), ANOMALIES_SECONDS) },
    '/api/bypassed-stops': { GET: async () => fromCollector(binding, '/bypass', (raw) => readBypassedStops(raw), BYPASSED_SECONDS) },
    '/api/app-error': { GET: async () => fromCollector(binding, '/app-error', (raw) => readAppError(raw), APP_ERROR_SECONDS) },
    '/api/app-gtfs': { GET: async () => fromCollector(binding, '/app-gtfs', readAppGtfs, APP_GTFS_SECONDS, APP_GTFS_TIMEOUT_MS) },
    '/api/travel-times': {
      GET: async (request) => {
        const day = new URL(request.url).searchParams.get('day');
        if (day !== '0' && day !== '1' && day !== '2') return json({ error: 'bad_day' }, 400, 'no-store');
        return fromCollector(binding, `/travel-times?day=${day}`, (raw) => readTravelTimes(raw), TRAVEL_SECONDS);
      },
    },
    '/api/frequency': {
      GET: async (request) => {
        const day = new URL(request.url).searchParams.get('day');
        if (day !== '0' && day !== '1' && day !== '2') return json({ error: 'bad_day' }, 400, 'no-store');
        return frequencyResponse(binding, day);
      },
    },
  };
}
