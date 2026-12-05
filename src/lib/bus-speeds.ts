// Velocidad de las micros por tramo entre paraderos, de /api/speeds y
// /api/speed-segments (worker/velocidad.ts): el recolector propio sigue el GPS
// de todas las líneas cada 15 min y publica solo km/h y cuántas micros se
// midieron por tramo en la última hora. Aquí se leen esas respuestas (con la
// misma desconfianza que el Worker) y se reparten los km/h en los tramos de
// la leyenda.

import type { LatLngTuple } from 'leaflet';

/** Tramo → [km/h, micros medidas]. */
export interface BusSpeeds {
  network: string;
  /** Cierre del último ciclo (ms); null si el recolector todavía no cierra ninguno. */
  generatedAt: number | null;
  windowMinutes: number;
  segments: ReadonlyMap<string, readonly [number, number]>;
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
const VERSION = /^[0-9a-f]{6,40}$/;
const MAX_KMH = 120;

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
  const at = typeof raw.generatedAt === 'string' ? Date.parse(raw.generatedAt) : NaN;
  const window = raw.windowMinutes;
  return {
    network: raw.network,
    generatedAt: Number.isFinite(at) ? at : null,
    windowMinutes: typeof window === 'number' && Number.isInteger(window) && window > 0 ? window : 60,
    segments,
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

/** "18 km/h · 6 micros en la última hora" (1 micro, en singular). */
export function speedDetail(kmh: number, vehicles: number, windowMinutes: number): string {
  const window = windowMinutes === 60 ? 'la última hora' : `los últimos ${windowMinutes} min`;
  return `${Math.round(kmh)} km/h · ${vehicles} ${vehicles === 1 ? 'micro' : 'micros'} en ${window}`;
}
