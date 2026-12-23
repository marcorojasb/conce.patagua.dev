// Cada cuánto pasan de verdad las micros (/api/frequency): por sentido y hora
// de Chile, el intervalo mediano entre micros distintas y la espera media de
// quien llega sin mirar la hora, medidos por el recolector con el GPS de los
// últimos 28 días (21 con las franjas) del mismo tipo de día (0 hábil, 1
// sábado, 2 domingo o festivo). El programa de la DTPR (2025, vencido) pide en la mediana 2,5
// veces más micros de las que pasan: donde hay medición, manda esta. Con el
// /service del recolector trae además la primera y la última pasada por cada
// paradero y, por hora, en qué parte de sus rondas la app dio el sentido sin
// GPS (`a`) y cuánto dura el viaje de punta a punta (`t`); mientras no tenga días, son las franjas de los tiempos de viaje
// repetidas en cada hora (`source`; ahí las horas 0 a 3 son las del día
// calendario, no las de la madrugada siguiente: con pocas micros, casi igual).
//
// El recolector la rehace una vez al día y el Worker la guarda una hora: se
// pide una vez por visita y tipo de día, al abrir una ficha que la muestra.

import { useEffect, useSyncExternalStore } from 'react';
import { chileClock, isChileHoliday } from '@/lib/chile-time';
import type { TravelDayType } from '@/realtime/travel-times';

const HOURS = 24;
/** El día de servicio empieza a las 04:00, como cuenta el recolector. */
const SERVICE_DAY_START_HOUR = 4;
/**
 * Una hora en que la app da el sentido sin GPS en este % de las rondas o más
 * (mientras corre el servicio) no tiene intervalo medido: el GPS ve solo una
 * parte de las micros. Es el SERVICE.noGpsPct del recolector.
 */
export const NO_GPS_HOUR_PCT = 50;

export interface MeasuredStopTimes {
  /** stop_id del GTFS, sin el prefijo del visor, en el orden del sentido. */
  ids: readonly string[];
  /** Primera y última pasada del día de servicio, en minutos desde las 00:00 (de madrugada pasan de 1440); null sin dato. */
  first: readonly (number | null)[];
  last: readonly (number | null)[];
  /** Días con dato de esas horas, por paradero. */
  days: readonly number[];
}

export interface MeasuredDirection {
  /** Por hora del día de servicio: intervalo mediano entre micros distintas, en segundos; 0 = sin dato. */
  h: readonly number[];
  /** Por hora: espera media de quien llega al azar, en segundos; 0 = sin dato. */
  w: readonly number[];
  /** Por hora: micros distintas en servicio, promedio con una décima (solo con `source` «service»). */
  m: readonly number[] | null;
  /**
   * Por hora: % de las rondas de paraderos en que la app dio el sentido sin GPS
   * mientras corría el servicio (solo con `source` «service» y si alguna hora
   * pasa de 0). Con NO_GPS_HOUR_PCT o más, esa hora no tiene intervalo.
   */
  a?: readonly number[];
  /**
   * Por hora: cuánto dura el viaje de punta a punta, en segundos (mediana de
   * los días, por la hora de la mitad del viaje); 0 = sin dato. Solo con
   * `source` «service» y si alguna hora lo tiene.
   */
  t?: readonly number[];
  /**
   * Por hora: cuántas micros andan a la vez por el sentido, en promedio
   * (mediana de los días); 0 = sin dato. Solo con `source` «service» y si
   * alguna hora lo tiene.
   */
  r?: readonly number[];
  stops: MeasuredStopTimes | null;
}

export interface MeasuredFrequency {
  generatedAt: string;
  dayType: TravelDayType;
  /** Días hacia atrás que mira la medición. */
  window: number;
  /** Días de ese tipo que entraron a la medición. */
  days: number;
  source: 'service' | 'travel-times';
  /** Por sentido: «<code del recorrido>#<0|1>», como «30QE#0». */
  directions: ReadonlyMap<string, MeasuredDirection>;
}

const isWhole = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0;

function hourly(value: unknown): number[] | null {
  return Array.isArray(value) && value.length === HOURS && value.every(isWhole) ? (value as number[]) : null;
}

/** Micros por hora: un promedio de los días medidos, con una décima. */
function hourlyMicros(value: unknown): number[] | null {
  const ok = Array.isArray(value) && value.length === HOURS && value.every((v) => typeof v === 'number' && Number.isFinite(v) && v >= 0);
  return ok ? (value as number[]) : null;
}

function parseStops(d: Record<string, unknown>): MeasuredStopTimes | null {
  const { s, f, l } = d;
  if (!Array.isArray(s) || s.length < 2 || !s.every((id) => typeof id === 'string')) return null;
  const minutes = (value: unknown) =>
    Array.isArray(value) && value.length === s.length && value.every((v) => v === null || isWhole(v)) ? (value as (number | null)[]) : null;
  const first = minutes(f);
  const last = minutes(l);
  const days = Array.isArray(d.d) && d.d.length === s.length && d.d.every(isWhole) ? (d.d as number[]) : null;
  return first && last && days ? { ids: s as string[], first, last, days } : null;
}

function parseDirection(raw: unknown): MeasuredDirection | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const d = raw as Record<string, unknown>;
  const h = hourly(d.h);
  const w = hourly(d.w);
  if (!h || !w) return null;
  const a = hourly(d.a);
  const t = hourly(d.t);
  const r = hourlyMicros(d.r);
  const direction: MeasuredDirection = { h, w, m: hourlyMicros(d.m), stops: parseStops(d) };
  if (a && a.every((v) => v <= 100)) direction.a = a;
  if (t && t.some((v) => v > 0)) direction.t = t;
  if (r && r.some((v) => v > 0)) direction.r = r;
  return direction;
}

/** Lo que llega, validado; null si no hay medición (el recolector no la ha hecho o venció). */
export function parseFrequency(raw: unknown): MeasuredFrequency | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.generatedAt !== 'string' || !Number.isFinite(Date.parse(r.generatedAt))) return null;
  if (r.dayType !== 0 && r.dayType !== 1 && r.dayType !== 2) return null;
  if (r.source !== 'service' && r.source !== 'travel-times') return null;
  if (typeof r.directions !== 'object' || r.directions === null) return null;
  const directions = new Map<string, MeasuredDirection>();
  for (const [key, value] of Object.entries(r.directions)) {
    const direction = parseDirection(value);
    if (direction) directions.set(key, direction);
  }
  if (directions.size === 0) return null;
  return {
    generatedAt: r.generatedAt,
    dayType: r.dayType,
    window: isWhole(r.window) && r.window > 0 ? r.window : 21,
    days: isWhole(r.days) ? r.days : 0,
    source: r.source,
    directions,
  };
}

export interface ServiceMoment {
  /** Tipo del día de servicio (de 04:00 a 04:00): a las 01:00 del sábado sigue siendo el viernes. */
  dayType: TravelDayType;
  /** Hora de reloj de Chile, 0 a 23. */
  hour: number;
  /** Minuto del día de servicio, desde las 00:00 de su día (de madrugada pasa de 1440), como la primera y la última pasada. */
  minute: number;
}

/** El tipo de día de servicio y la hora de Chile de `date`, como cuenta el recolector. */
export function serviceMoment(date: Date): ServiceMoment {
  const { day, minutes } = chileClock(date);
  const hour = Math.floor(minutes / 60);
  const offset = hour < SERVICE_DAY_START_HOUR ? -1 : 0;
  const serviceDay = (day + 7 + offset) % 7;
  const dayType: TravelDayType = serviceDay === 6 || isChileHoliday(date, offset) ? 2 : serviceDay === 5 ? 1 : 0;
  return { dayType, hour, minute: minutes + (offset < 0 ? 1440 : 0) };
}

export interface MeasuredHeadway {
  /** Intervalo mediano entre micros, en minutos enteros (≥ 1). */
  headwayMin: number;
  /** Espera media de quien llega sin mirar la hora, en minutos enteros; null sin dato. */
  waitMin: number | null;
}

/** Cada cuánto pasa el sentido `directionId` de la línea `code` a la hora `hour`; null sin medición. */
export function measuredHeadwayAt(
  frequency: MeasuredFrequency | null,
  code: string,
  directionId: 0 | 1,
  hour: number,
): MeasuredHeadway | null {
  const direction = frequency?.directions.get(`${code}#${directionId}`);
  const h = direction?.h[hour] ?? 0;
  if (!direction || h <= 0) return null;
  const w = direction.w[hour] ?? 0;
  return { headwayMin: Math.max(1, Math.round(h / 60)), waitMin: w > 0 ? Math.max(1, Math.round(w / 60)) : null };
}

const loaded = new Map<TravelDayType, MeasuredFrequency | null>();
const requested = new Set<TravelDayType>();
const listeners = new Set<() => void>();
let version = 0;

function load(dayType: TravelDayType): void {
  if (requested.has(dayType)) return;
  requested.add(dayType);
  void fetch(`/api/frequency?day=${dayType}`, { headers: { accept: 'application/json' } })
    .then(async (res) => {
      if (!res.ok) return;
      loaded.set(dayType, parseFrequency(await res.json()));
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

/** La frecuencia del tipo de día `dayType` si ya llegó, sin pedirla; null si no. */
export function loadedFrequency(dayType: TravelDayType): MeasuredFrequency | null {
  return loaded.get(dayType) ?? null;
}

/**
 * La frecuencia medida del tipo de día `dayType`; null mientras no llega, si
 * falla, si no hay medición o con `dayType` null (nadie la necesita aún).
 */
export function useMeasuredFrequency(dayType: TravelDayType | null): MeasuredFrequency | null {
  useEffect(() => {
    if (dayType != null) load(dayType);
  }, [dayType]);
  useSyncExternalStore(subscribe, getVersion, getVersion);
  return dayType == null ? null : (loaded.get(dayType) ?? null);
}

/** Para las pruebas: olvida lo cargado y deja pedirlo de nuevo. */
export function resetMeasuredFrequencyForTests(): void {
  loaded.clear();
  requested.clear();
  version++;
}
