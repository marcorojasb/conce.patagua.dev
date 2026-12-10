// Velocidad de las micros por tramo entre paraderos, de /api/speeds y
// /api/speed-segments (worker/velocidad.ts): el recolector propio sigue sin
// pausa el GPS de todas las líneas y publica solo km/h y cuántas micros se
// midieron por tramo en la última hora, en una foto que rehace cada 5 min.
// Aquí se leen esas respuestas (con la misma desconfianza que el Worker) y se
// reparten los km/h en los tramos de la leyenda.

import type { LatLngTuple } from 'leaflet';

/** Tramo → [km/h, micros medidas]. */
export interface BusSpeeds {
  network: string;
  /** Cuándo se armó la foto (ms; el recolector la rehace cada 5 min); null si todavía no hay ninguna. */
  generatedAt: number | null;
  windowMinutes: number;
  segments: ReadonlyMap<string, readonly [number, number]>;
  /**
   * Cuánto se quedan las micros en cada paradero en la misma ventana:
   * stop_id del GTFS → [mediana en segundos, paradas], solo los que juntan
   * varias paradas (lib/dwell.ts del recolector). Vacío o sin él con una foto
   * de antes del 10-12-2026.
   */
  stopDwell?: ReadonlyMap<string, readonly [number, number]>;
  /** La de toda la red: [mediana en segundos, paradas]; null o sin él si no hay. */
  networkDwell?: readonly [number, number] | null;
}

export interface SpeedSegments {
  version: string;
  /** Tramo → polilínea codificada (precisión 5), sin decodificar. */
  encoded: ReadonlyMap<string, string>;
}

/**
 * Límites de los tramos de la leyenda, de más rápido a más lento: ≥ 30, 20–30,
 * 15–20, 10–15 y < 10 km/h. En la ciudad una micro rara vez pasa de 30 entre
 * paraderos (con las detenciones), y bajo 10 ya va a paso de bicicleta.
 */
export const SPEED_BREAKS = [30, 20, 15, 10] as const;
export type SpeedLevel = 0 | 1 | 2 | 3 | 4;
export const SPEED_LEVELS: readonly SpeedLevel[] = [0, 1, 2, 3, 4];

export const SPEED_LEVEL_LABEL: Record<SpeedLevel, string> = {
  0: '30 km/h o más',
  1: '20 a 30 km/h',
  2: '15 a 20 km/h',
  3: '10 a 15 km/h',
  4: 'Menos de 10 km/h',
};

export function speedLevel(kmh: number): SpeedLevel {
  const i = SPEED_BREAKS.findIndex((min) => kmh >= min);
  return (i === -1 ? SPEED_BREAKS.length : i) as SpeedLevel;
}

const SEGMENT_KEY = /^[0-9A-Za-z_-]{1,24}>[0-9A-Za-z_-]{1,24}$/;
const STOP_ID = /^[0-9A-Za-z_-]{1,24}$/;
const VERSION = /^[0-9a-f]{6,40}$/;
const MAX_KMH = 120;
const MAX_DWELL_S = 900;

/** [mediana en segundos, paradas] de lo que se queda una micro en un paradero, o null. */
function parseDwell(value: unknown): readonly [number, number] | null {
  if (!Array.isArray(value) || value.length !== 2) return null;
  const [seconds, n] = value as unknown[];
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 0 || seconds > MAX_DWELL_S) return null;
  if (typeof n !== 'number' || !Number.isInteger(n) || n < 1) return null;
  return [seconds, n];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function parseSpeeds(raw: unknown): BusSpeeds | null {
  if (!isRecord(raw) || typeof raw.network !== 'string' || !VERSION.test(raw.network) || !isRecord(raw.segments)) {
    return null;
  }
  const segments = new Map<string, readonly [number, number]>();
  for (const [key, value] of Object.entries(raw.segments)) {
    if (!SEGMENT_KEY.test(key) || !Array.isArray(value) || value.length !== 2) continue;
    const [kmh, n] = value as unknown[];
    if (typeof kmh !== 'number' || !Number.isFinite(kmh) || kmh <= 0 || kmh > MAX_KMH) continue;
    if (typeof n !== 'number' || !Number.isInteger(n) || n < 1) continue;
    segments.set(key, [kmh, n]);
  }
  const stopDwell = new Map<string, readonly [number, number]>();
  if (isRecord(raw.stops)) {
    for (const [key, value] of Object.entries(raw.stops)) {
      const dwell = STOP_ID.test(key) ? parseDwell(value) : null;
      if (dwell) stopDwell.set(key, dwell);
    }
  }
  const at = typeof raw.generatedAt === 'string' ? Date.parse(raw.generatedAt) : NaN;
  const window = raw.windowMinutes;
  return {
    network: raw.network,
    generatedAt: Number.isFinite(at) ? at : null,
    windowMinutes: typeof window === 'number' && Number.isInteger(window) && window > 0 ? window : 60,
    segments,
    stopDwell,
    networkDwell: parseDwell(raw.dwell),
  };
}

export function parseSpeedSegments(raw: unknown): SpeedSegments | null {
  if (!isRecord(raw) || typeof raw.version !== 'string' || !VERSION.test(raw.version) || !isRecord(raw.segments)) {
    return null;
  }
  const encoded = new Map<string, string>();
  for (const [key, value] of Object.entries(raw.segments)) {
    if (SEGMENT_KEY.test(key) && typeof value === 'string' && value.length > 0) encoded.set(key, value);
  }
  return { version: raw.version, encoded };
}

/**
 * Polilínea codificada (algoritmo de Google, 5 decimales). Devuelve null si
 * está cortada o tiene menos de dos puntos: un tramo roto no se dibuja.
 */
export function decodePolyline(encoded: string): LatLngTuple[] | null {
  const path: LatLngTuple[] = [];
  let lat = 0;
  let lng = 0;
  let i = 0;
  const next = (): number | null => {
    let result = 0;
    let shift = 0;
    let byte: number;
    do {
      if (i >= encoded.length || shift > 30) return null;
      byte = encoded.charCodeAt(i++) - 63;
      if (byte < 0 || byte > 63) return null;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    return result & 1 ? ~(result >> 1) : result >> 1;
  };
  while (i < encoded.length) {
    const dLat = next();
    const dLng = next();
    if (dLat == null || dLng == null) return null;
    lat += dLat;
    lng += dLng;
    path.push([lat / 1e5, lng / 1e5]);
  }
  return path.length >= 2 ? path : null;
}

/** "6 micros en la última hora" (1 micro, en singular): cuántas midieron el tramo. */
export function speedSample(vehicles: number, windowMinutes: number): string {
  const window = windowMinutes === 60 ? 'la última hora' : `los últimos ${windowMinutes} min`;
  return `${vehicles} ${vehicles === 1 ? 'micro' : 'micros'} en ${window}`;
}
