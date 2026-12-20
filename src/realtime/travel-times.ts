// Tiempos de viaje del GPS (/api/travel-times): cuántos segundos tarda cada
// sentido entre dos paraderos seguidos y cuánto se espera de verdad en su
// paradero, por tipo de día (0 hábil, 1 sábado, 2 domingo o festivo) y franja
// horaria de Chile, medidos por el recolector propio en los últimos 21 días.
// El recolector los rehace una vez al día y el Worker los guarda una hora: se
// piden solo al abrir el planificador con A y B elegidos, una vez por visita y
// tipo de día. Si fallan o no hay medición, el planificador sigue sin minutos.

import { useEffect, useSyncExternalStore } from 'react';
import { chileClock, isChileHoliday } from '@/lib/chile-time';

export type TravelDayType = 0 | 1 | 2;

export interface TravelDirection {
  /** stop_id del GTFS, sin el prefijo del visor, en el orden del sentido. */
  stops: readonly string[];
  /** Por franja: segundos de cada tramo stops[i] → stops[i + 1]; 0 = sin dato. */
  t: readonly (readonly number[])[];
  /**
   * Por franja: de dónde salió cada tramo, un dígito por tramo: 1 esa línea
   * en esa franja, 2 todas las líneas por ese par en la franja, 3 esa línea
   * todo el día, 4 el par todo el día, 5 otro tipo de día, 0 sin dato.
   */
  src: readonly string[];
  /** Por franja: un «día lento», p80/mediana del tramo × 100. */
  r: readonly number[];
  /** Por franja: espera media de quien llega al azar, en segundos; 0 = sin dato. */
  w: readonly number[];
  /** Por franja: intervalo mediano entre micros, en segundos; 0 = sin dato. */
  h: readonly number[];
  /**
   * Por franja: intervalo medio entre micros, en segundos; 0 = sin dato. Con
   * la espera media da cuán parejas pasan (c² = 2w/m − 1). Lo publica el
   * recolector desde el 12-12-2026: sin él, el planificador usa el mediano.
   */
  m?: readonly number[];
}

export interface TravelTimes {
  generatedAt: string;
  dayType: TravelDayType;
  /** Días de historia que mira el recolector. */
  days: number;
  /** Días de este tipo con datos. */
  serviceDays: number;
  /** Franjas de Chile: [hora de inicio, hora de fin). */
  bands: readonly (readonly [number, number])[];
  /** Por sentido: «<code del recorrido>#<0|1>», como «02AD#0». */
  directions: ReadonlyMap<string, TravelDirection>;
}

const isWhole = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0;

function parseDirection(raw: unknown, bands: number): TravelDirection | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const d = raw as Record<string, unknown>;
  if (!Array.isArray(d.s) || d.s.length < 2 || !d.s.every((id) => typeof id === 'string')) return null;
  const legs = d.s.length - 1;
  const perBand = (value: unknown, ok: (v: unknown) => boolean) => Array.isArray(value) && value.length === bands && value.every(ok);
  if (!perBand(d.t, (row) => Array.isArray(row) && row.length === legs && row.every(isWhole))) return null;
  if (!perBand(d.src, (row) => typeof row === 'string' && row.length === legs)) return null;
  if (!perBand(d.r, isWhole) || !perBand(d.w, isWhole) || !perBand(d.h, isWhole)) return null;
  return {
    stops: d.s as string[],
    t: d.t as number[][],
    src: d.src as string[],
    r: d.r as number[],
    w: d.w as number[],
    h: d.h as number[],
    ...(perBand(d.m, isWhole) && { m: d.m as number[] }),
  };
}

/** Lo que llega, validado; null si no hay medición (el recolector no la ha hecho o venció). */
export function parseTravelTimes(raw: unknown): TravelTimes | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.generatedAt !== 'string' || !Number.isFinite(Date.parse(r.generatedAt))) return null;
  if (r.dayType !== 0 && r.dayType !== 1 && r.dayType !== 2) return null;
  if (!Array.isArray(r.bands) || r.bands.length === 0) return null;
  const bands: [number, number][] = [];
  for (const band of r.bands) {
    if (!Array.isArray(band) || band.length !== 2 || !isWhole(band[0]) || !isWhole(band[1]) || band[0] >= band[1]) return null;
    bands.push([band[0], band[1]]);
  }
  if (typeof r.directions !== 'object' || r.directions === null) return null;
  const directions = new Map<string, TravelDirection>();
  for (const [key, value] of Object.entries(r.directions)) {
    const direction = parseDirection(value, bands.length);
    if (direction) directions.set(key, direction);
  }
  if (directions.size === 0) return null;
  return {
    generatedAt: r.generatedAt,
    dayType: r.dayType,
    days: isWhole(r.days) ? r.days : 0,
    serviceDays: isWhole(r.serviceDays) ? r.serviceDays : 0,
    bands,
    directions,
  };
}

/** El tipo de día de Chile con que mide el recolector: los festivos van como domingo. */
export function travelDayType(date: Date): TravelDayType {
  const { day } = chileClock(date);
  if (day === 6 || isChileHoliday(date)) return 2;
  return day === 5 ? 1 : 0;
}

/** La franja de `bands` en que cae la hora de Chile de `date`; -1 si ninguna. */
export function travelBand(bands: TravelTimes['bands'], date: Date): number {
  const hour = Math.floor(chileClock(date).minutes / 60);
  return bands.findIndex(([from, to]) => hour >= from && hour < to);
}

const loaded = new Map<TravelDayType, TravelTimes | null>();
const requested = new Set<TravelDayType>();
const listeners = new Set<() => void>();
let version = 0;

function load(dayType: TravelDayType): void {
  if (requested.has(dayType)) return;
  requested.add(dayType);
  void fetch(`/api/travel-times?day=${dayType}`, { headers: { accept: 'application/json' } })
    .then(async (res) => {
      if (!res.ok) return;
      loaded.set(dayType, parseTravelTimes(await res.json()));
      version++;
      for (const listener of listeners) listener();
    })
    .catch(() => {});
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const getVersion = () => version;

/**
 * Los tiempos del tipo de día `dayType`; null mientras no llegan, si fallan,
 * si no hay medición o con `dayType` null (el planificador sin A y B).
 */
export function useTravelTimes(dayType: TravelDayType | null): TravelTimes | null {
  useEffect(() => {
    if (dayType != null) load(dayType);
  }, [dayType]);
  useSyncExternalStore(subscribe, getVersion, getVersion);
  return dayType == null ? null : (loaded.get(dayType) ?? null);
}

/** Para las pruebas: olvida lo cargado y deja pedirlo de nuevo. */
export function resetTravelTimesForTests(): void {
  loaded.clear();
  requested.clear();
  version++;
}
