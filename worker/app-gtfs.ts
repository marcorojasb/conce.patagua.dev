// GTFS de la app para el sync de la copia `data/transapp/gtfs.json`: lo que
// deja pasar `/api/app-gtfs` de la versión que guardó el recolector. Sin
// imports, para que el script del sync (scripts/sync-transapp-gtfs.ts) lea
// con la misma lista de campos lo que baja.

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const STOP_ID = /^[0-9A-Za-z_-]{1,24}$/;

const MAX_APP_GTFS_ROUTES = 5_000;
const MAX_APP_GTFS_STOPS = 10_000;
const MAX_APP_GTFS_SHAPES = 5_000;
const MAX_APP_GTFS_ROUTE_STOPS = 500;
const APP_GTFS_VERSION = /^[0-9A-Za-z_-]{1,80}$/;
// Nombre del servicio en la app, el mismo de la fuente en vivo ("80T", "201I", "02C-Y").
const APP_SERVICE = /^[0-9A-Z-]{1,12}$/;
const APP_SHAPE_ID = /^[0-9A-Za-z_.-]{1,40}$/;
// Ventanas de salida: "06:00:00-21:00:00", varias con "|".
const APP_SCHEDULE = /^[0-9:|-]{0,600}$/;
// Polilínea codificada (caracteres 63 a 126), hasta ~25 000 puntos.
const APP_POLYLINE = /^[\x3f-\x7e]{2,200000}$/;
// Columnas del calendario GTFS ("service_id", "monday", "start_date"…) y sus valores.
const CALENDAR_KEY = /^[a-z_]{1,24}$/;
const CALENDAR_VALUE = /^[0-9A-Za-z_-]{0,32}$/;

export interface AppGtfsRoute {
  name: string;
  direction: 'I' | 'R';
  dayType: 'L' | 'S' | 'D' | null;
  headsign: string | null;
  shape: string | null;
  schedule: string | null;
  stops: string[];
}

export interface AppGtfsStop {
  code: string;
  name: string | null;
  lat: number;
  lon: number;
  wheelchair: string | null;
}

/**
 * La última versión del GTFS de la app guardada por el recolector (`GET
 * /app-gtfs`), para el sync diario de la copia `data/transapp/gtfs.json`. Sale
 * lo que guarda esa copia y nada más (ni la variante ni otros campos de la
 * app). Una fila que no calza se deja fuera y se cuenta en `dropped`: el sync
 * no cambia la copia si falta algo.
 */
export interface AppGtfsBody {
  v: 1;
  version: string;
  fetchedAt: string;
  calendar: Record<string, string>[];
  calendarDates: Record<string, string>[];
  routes: AppGtfsRoute[];
  stops: AppGtfsStop[];
  shapes: Record<string, string>;
  dropped: number;
}

function readCalendarRows(raw: unknown): { rows: Record<string, string>[]; dropped: number } {
  const rows: Record<string, string>[] = [];
  let dropped = 0;
  for (const row of Array.isArray(raw) ? raw.slice(0, 2_000) : []) {
    const entries = isRecord(row) ? Object.entries(row) : [];
    if (entries.length === 0 || entries.length > 16 || !entries.every(([k, v]) => CALENDAR_KEY.test(k) && typeof v === 'string' && CALENDAR_VALUE.test(v))) {
      dropped++;
      continue;
    }
    rows.push(Object.fromEntries(entries) as Record<string, string>);
  }
  return { rows, dropped };
}

const shortText = (value: unknown, max: number): string | null =>
  typeof value === 'string' && value.length <= max && !/[\u0000-\u001f]/.test(value) ? value : null;

export function readAppGtfs(raw: unknown): AppGtfsBody | null {
  if (!isRecord(raw) || raw.v !== 1 || typeof raw.version !== 'string' || !APP_GTFS_VERSION.test(raw.version)) return null;
  if (typeof raw.fetchedAt !== 'string' || !Number.isFinite(Date.parse(raw.fetchedAt))) return null;
  if (!Array.isArray(raw.routes) || !Array.isArray(raw.stops) || !isRecord(raw.shapes)) return null;
  const calendar = readCalendarRows(raw.calendar);
  const calendarDates = readCalendarRows(raw.calendarDates);
  let dropped = calendar.dropped + calendarDates.dropped;
  const routes: AppGtfsRoute[] = [];
  for (const r of raw.routes) {
    if (routes.length >= MAX_APP_GTFS_ROUTES) {
      dropped++;
      continue;
    }
    const ok =
      isRecord(r) &&
      typeof r.name === 'string' &&
      APP_SERVICE.test(r.name) &&
      (r.direction === 'I' || r.direction === 'R') &&
      (r.dayType == null || r.dayType === 'L' || r.dayType === 'S' || r.dayType === 'D') &&
      (r.headsign == null || shortText(r.headsign, 120) != null) &&
      (r.shape == null || (typeof r.shape === 'string' && APP_SHAPE_ID.test(r.shape))) &&
      (r.schedule == null || (typeof r.schedule === 'string' && APP_SCHEDULE.test(r.schedule))) &&
      Array.isArray(r.stops) &&
      r.stops.length <= MAX_APP_GTFS_ROUTE_STOPS &&
      r.stops.every((code) => typeof code === 'string' && STOP_ID.test(code));
    if (!ok) {
      dropped++;
      continue;
    }
    routes.push({
      name: r.name as string,
      direction: r.direction as 'I' | 'R',
      dayType: (r.dayType ?? null) as AppGtfsRoute['dayType'],
      headsign: (r.headsign ?? null) as string | null,
      shape: (r.shape ?? null) as string | null,
      schedule: (r.schedule ?? null) as string | null,
      stops: [...(r.stops as string[])],
    });
  }
  const stops: AppGtfsStop[] = [];
  for (const s of raw.stops) {
    const ok =
      stops.length < MAX_APP_GTFS_STOPS &&
      isRecord(s) &&
      typeof s.code === 'string' &&
      STOP_ID.test(s.code) &&
      (s.name == null || shortText(s.name, 160) != null) &&
      typeof s.lat === 'number' &&
      typeof s.lon === 'number' &&
      Math.abs(s.lat) <= 90 &&
      Math.abs(s.lon) <= 180 &&
      (s.wheelchair == null || (typeof s.wheelchair === 'string' && CALENDAR_VALUE.test(s.wheelchair)));
    if (!ok) {
      dropped++;
      continue;
    }
    stops.push({
      code: s.code as string,
      name: (s.name ?? null) as string | null,
      lat: s.lat as number,
      lon: s.lon as number,
      wheelchair: (s.wheelchair ?? null) as string | null,
    });
  }
  const shapes: Record<string, string> = {};
  let shapeCount = 0;
  for (const [id, path] of Object.entries(raw.shapes)) {
    if (shapeCount >= MAX_APP_GTFS_SHAPES || !APP_SHAPE_ID.test(id) || typeof path !== 'string' || !APP_POLYLINE.test(path)) {
      dropped++;
      continue;
    }
    shapes[id] = path;
    shapeCount++;
  }
  return {
    v: 1,
    version: raw.version,
    fetchedAt: new Date(raw.fetchedAt).toISOString(),
    calendar: calendar.rows,
    calendarDates: calendarDates.rows,
    routes,
    stops,
    shapes,
    dropped,
  };
}
