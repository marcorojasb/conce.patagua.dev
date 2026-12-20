// Copia fija del GTFS que publica la app Transapp (data/transapp/gtfs.json) y
// lo que el sync arma con ella: recorridos, paraderos, trazados y horario de
// servicio de la red vigente, con la frecuencia del programa 2025 de la DTPR
// donde la línea ya existía.
//
// El GTFS de Transapp no es el estándar: un archivo por servicio y sentido
// (el nombre de la fuente en vivo: "02A" ida, "02D" regreso, "201I"), con la
// lista de paraderos, el trazado y, por tipo de día (L, S, D), las ventanas de
// salida desde la cabecera ("06:00:00-21:00:00", varias con "|"). No trae
// salidas ni frecuencias. Los festivos corren como domingo (calendar_dates).

import { distanceMeters, pathMeasures, projectOntoPath, type LatLng } from './geo.ts';
import type { ScheduledTrip } from '../../src/types/transport.ts';
import { visorServiceName } from '../../src/realtime/source-names.ts';

export type TransappDirection = 'I' | 'R';
export type TransappDayType = 'L' | 'S' | 'D';

export interface TransappRoute {
  /** Nombre del servicio en la fuente en vivo ("02A", "201I", "50SY"). */
  name: string;
  direction: TransappDirection;
  dayType: TransappDayType;
  headsign: string;
  shape: string;
  /** Ventanas de salida desde la cabecera, "HH:MM:SS-HH:MM:SS" separadas por "|". */
  schedule: string;
  /** Códigos de paradero de la fuente, en orden ("P37520", "PF40350"). */
  stops: string[];
}

export interface TransappStop {
  code: string;
  name: string;
  lat: number;
  lon: number;
}

export interface TransappCopy {
  fetchedAt: string;
  calendarStart: string;
  calendarEnd: string;
  routes: TransappRoute[];
  stops: TransappStop[];
  /** Trazado por shape_id, polilínea codificada (precisión 1e-5). */
  shapes: Record<string, string>;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isText = (value: unknown): value is string => typeof value === 'string' && value.trim() !== '';

function gtfsDate(value: unknown): string {
  if (typeof value !== 'string' || !/^\d{8}$/.test(value)) throw new Error(`fecha de calendario inválida: ${String(value)}`);
  return `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6, 8)}`;
}

/** Valida la copia (JSON ya parseado) y la deja tipada; cualquier fila rara corta el sync. */
export function parseTransappCopy(json: unknown): TransappCopy {
  if (!isRecord(json) || json.v !== 1) throw new Error('copia de Transapp: falta "v": 1');
  if (!isText(json.fetchedAt)) throw new Error('copia de Transapp: falta fetchedAt');
  const calendar = Array.isArray(json.calendar) ? json.calendar.filter(isRecord) : [];
  if (calendar.length === 0) throw new Error('copia de Transapp: sin calendario');
  const starts = calendar.map((row) => gtfsDate(row.start_date)).sort();
  const ends = calendar.map((row) => gtfsDate(row.end_date)).sort();

  const routes: TransappRoute[] = [];
  for (const row of Array.isArray(json.routes) ? json.routes : []) {
    if (
      !isRecord(row) ||
      !isText(row.name) ||
      (row.direction !== 'I' && row.direction !== 'R') ||
      (row.dayType !== 'L' && row.dayType !== 'S' && row.dayType !== 'D') ||
      !isText(row.shape) ||
      typeof row.schedule !== 'string' ||
      !Array.isArray(row.stops) ||
      !row.stops.every(isText)
    ) {
      throw new Error(`copia de Transapp: recorrido inválido ${JSON.stringify(row).slice(0, 120)}`);
    }
    routes.push({
      name: row.name.trim(),
      direction: row.direction,
      dayType: row.dayType,
      headsign: isText(row.headsign) ? row.headsign.trim().replace(/\s+/g, ' ') : '',
      shape: row.shape.trim(),
      schedule: row.schedule,
      stops: row.stops.map((code) => code.trim()),
    });
  }
  const stops: TransappStop[] = [];
  for (const row of Array.isArray(json.stops) ? json.stops : []) {
    if (!isRecord(row) || !isText(row.code) || typeof row.lat !== 'number' || typeof row.lon !== 'number') {
      throw new Error(`copia de Transapp: paradero inválido ${JSON.stringify(row).slice(0, 120)}`);
    }
    stops.push({ code: row.code.trim(), name: isText(row.name) ? row.name.trim().replace(/\s+/g, ' ') : '', lat: row.lat, lon: row.lon });
  }
  const shapes: Record<string, string> = {};
  if (!isRecord(json.shapes)) throw new Error('copia de Transapp: sin trazados');
  for (const [id, path] of Object.entries(json.shapes)) {
    if (!isText(path)) throw new Error(`copia de Transapp: trazado vacío ${id}`);
    shapes[id] = path;
  }
  if (routes.length === 0 || stops.length === 0) throw new Error('copia de Transapp: sin recorridos o paraderos');
  return { fetchedAt: json.fetchedAt, calendarStart: starts[0], calendarEnd: ends[ends.length - 1], routes, stops, shapes };
}

/** Polilínea codificada (la de Google, precisión 1e-5) → [lat, lng]. */
export function decodePolyline(text: string): LatLng[] {
  const points: LatLng[] = [];
  let index = 0;
  let lat = 0;
  let lng = 0;
  const next = () => {
    let result = 0;
    let shift = 0;
    let byte: number;
    do {
      if (index >= text.length) throw new Error('polilínea cortada');
      byte = text.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    return result & 1 ? ~(result >> 1) : result >> 1;
  };
  while (index < text.length) {
    lat += next();
    lng += next();
    points.push([lat / 1e5, lng / 1e5]);
  }
  return points;
}

/** "06:00:00-09:00:00|16:00:00-18:30:00" → [[360, 540], [960, 1110]] (min; un fin antes del inicio pasa la medianoche). */
export function serviceWindows(schedule: string): Array<[number, number]> {
  const minutes = (text: string) => {
    const match = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(text.trim());
    if (!match) throw new Error(`hora inválida en el horario de Transapp: "${text}"`);
    return Number(match[1]) * 60 + Number(match[2]) + (match[3] ? Math.round(Number(match[3]) / 60) : 0);
  };
  return schedule
    .split('|')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const [from, to] = part.split('-');
      if (to === undefined) throw new Error(`ventana inválida en el horario de Transapp: "${part}"`);
      const start = minutes(from);
      let end = minutes(to);
      if (end < start) end += 1440;
      return [start, end] as [number, number];
    })
    .sort((a, b) => a[0] - b[0]);
}

/** Tipo de día de Transapp para cada día de la semana del visor (0 = lunes). */
export const DAY_TYPE_OF_DAY: readonly TransappDayType[] = ['L', 'L', 'L', 'L', 'L', 'S', 'D'];

/**
 * Código de Transapp → stop_id del visor: sin la "P" ("P37520" → "37520"). Los
 * paraderos que la fuente renombró conservan el id del GTFS de la DTPR
 * (`renamed`: id viejo → código nuevo), así siguen valiendo los enlaces.
 */
export function stopSourceId(code: string, renamed: Readonly<Record<string, string>>): string {
  for (const [id, renamedCode] of Object.entries(renamed)) if (renamedCode === code) return id;
  return code.replace(/^P/, '');
}

export interface HourlyProgram {
  /** Minutos entre salidas por hora de salida (0..47; puede no ser entero). */
  headway: ReadonlyMap<number, number>;
  /** Duración del viaje (mediana) por hora de salida. */
  duration: ReadonlyMap<number, number>;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

/**
 * Programa de un sentido en un día, por hora de salida: cada cuánto sale (60
 * min entre las salidas de esa hora, solo en las horas enteras dentro del
 * programa: la primera y la última quedan a medias) y la duración mediana.
 * Se cuentan salidas y no se toma el intervalo más común porque en la 201 el
 * programa trae intercaladas las salidas de la 201-AU. Si el programa no
 * llena ni una hora entera, el intervalo promedio de todo el día. null si ese
 * día no hay viajes.
 */
export function hourlyProgram(trips: readonly ScheduledTrip[]): HourlyProgram | null {
  if (trips.length === 0) return null;
  const sorted = [...trips].sort((a, b) => a[0] - b[0]);
  const first = sorted[0][0];
  const last = sorted[sorted.length - 1][0];
  const counts = new Map<number, number>();
  const durations = new Map<number, number[]>();
  for (const [start, duration] of sorted) {
    const hour = Math.floor(start / 60);
    counts.set(hour, (counts.get(hour) ?? 0) + 1);
    (durations.get(hour) ?? durations.set(hour, []).get(hour)!).push(duration);
  }
  const headway = new Map<number, number>();
  for (const [hour, count] of counts) {
    if (hour * 60 >= first && hour * 60 + 60 <= last + 1) headway.set(hour, 60 / count);
  }
  if (headway.size === 0 && sorted.length > 1) headway.set(Math.floor(first / 60), (last - first) / (sorted.length - 1));
  return {
    headway,
    duration: new Map([...durations].map(([hour, values]) => [hour, median(values)])),
  };
}

/** Valor de la hora más cercana con dato (a igual distancia, la anterior). */
function nearestHour(values: ReadonlyMap<number, number>, hour: number): number | null {
  let best: number | null = null;
  let bestDistance = Infinity;
  for (const [h, value] of values) {
    const distance = Math.abs(h - hour);
    if (distance < bestDistance || (distance === bestDistance && h < hour)) {
      best = value;
      bestDistance = distance;
    }
  }
  return best;
}

/**
 * Salidas de un sentido en un día: las ventanas de Transapp, recorridas con el
 * intervalo del programa de la DTPR a esa hora, y la última salida en el fin
 * de la ventana. La duración es la del programa a esa hora, escalada por el
 * largo del trazado nuevo contra el del programa (`lengthRatio`). Sin
 * intervalo en todo el día (un solo viaje), una salida al inicio de cada
 * ventana.
 */
export function synthesizeTrips(
  windows: ReadonlyArray<readonly [number, number]>,
  program: HourlyProgram,
  lengthRatio: number,
): ScheduledTrip[] {
  const trips: ScheduledTrip[] = [];
  const durationAt = (minute: number) =>
    Math.max(1, Math.round((nearestHour(program.duration, Math.floor(minute / 60)) ?? 0) * lengthRatio));
  for (const [start, end] of windows) {
    // El intervalo puede no ser entero (14 salidas por hora): se acumula sin
    // redondear y cada salida se redondea al minuto.
    let at = start;
    for (;;) {
      const minute = Math.round(at);
      trips.push([minute, durationAt(minute)]);
      const headway = nearestHour(program.headway, Math.floor(minute / 60));
      if (!headway) break;
      const next = at + headway;
      if (Math.round(next) >= end) {
        // La última salida es la del fin de la ventana, si no es casi la misma.
        if (end - minute >= Math.min(5, headway / 2)) trips.push([end, durationAt(end)]);
        break;
      }
      at = next;
    }
  }
  return trips.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
}

/**
 * Fracción (0..1) del trazado a la que queda cada paradero, en orden y sin
 * retroceder (un trazado que vuelve por la misma calle no se confunde).
 */
export function stopFractions(path: readonly LatLng[], stops: readonly LatLng[]): number[] {
  const measures = pathMeasures(path);
  const total = measures[measures.length - 1] ?? 0;
  if (total <= 0) return stops.map(() => 0);
  let from = 0;
  let previous: LatLng | null = null;
  return stops.map((stop) => {
    // Busca solo un poco más allá del paradero anterior: el regreso por la
    // misma calle queda fuera de la ventana.
    const to = previous ? from + Math.max(2000, distanceMeters(previous, stop) * 3) : Infinity;
    const { along } = projectOntoPath(stop, path, measures, from, to);
    from = along;
    previous = stop;
    return Math.min(1, along / total);
  });
}

/** Largo de un trazado en metros. */
export function pathLength(path: readonly LatLng[]): number {
  const measures = pathMeasures(path);
  return measures[measures.length - 1] ?? 0;
}

/**
 * El recorrido del visor de un servicio de Transapp que ninguna línea usa: el
 * inverso de visorServiceName, para que un servicio nuevo de la app entre al
 * visor sin escribirlo a mano. Con la letra de la variante ("80T", sentido I)
 * es un recorrido de un sentido con ese código ("80T", sentido 0; los sentidos
 * sueltos se juntan después con one-way-pairs); con el sentido pegado
 * ("305I", "B03R") es la línea sin él; con la Y ("02CY", "301Y"), la variante
 * con la Y. null si el nombre no tiene ninguna de esas formas: ese servicio
 * queda sin línea y el sync lo avisa.
 */
export function newLineOfService(
  name: string,
  direction: TransappDirection,
): { ref: string; directionId: 0 | 1 } | null {
  const fromRow: 0 | 1 = direction === 'I' ? 0 : 1;
  const suffixed = /^((?:\d{3}|B\d{2})(?:AU)?)([IR])$/.exec(name);
  const candidate = suffixed
    ? { ref: suffixed[1], directionId: (suffixed[2] === 'I' ? 0 : 1) as 0 | 1 }
    : /^\d{2}[A-Z]Y$/.test(name)
      ? { ref: `${name.slice(0, 3)}-Y`, directionId: fromRow }
      : /^\d{3}Y$/.test(name) || /^\d{2}[A-Z]$/.test(name)
        ? { ref: name, directionId: fromRow }
        : null;
  return candidate && visorServiceName(candidate.ref, candidate) === name ? candidate : null;
}

export interface TransappNewLine {
  /** Código del visor, con la regla de visorServiceName: "20NF" = 20N ida + 20F regreso, "50S-Y" = 50SY. */
  ref: string;
  directions: readonly (0 | 1)[];
  /** Línea del GTFS de la DTPR que deja de existir porque esta la reemplaza. */
  replaces?: string;
  /** Sentido de la DTPR cuyo programa le da la frecuencia a un sentido, si lo hay. */
  programs?: Partial<Record<0 | 1, readonly [ref: string, directionId: 0 | 1]>>;
  /** Línea de la DTPR de la que toma el operador, si las del mismo número no tienen uno solo. */
  operatorFrom?: string;
  /** Destino por sentido cuando el letrero de Transapp está mal escrito. */
  destinations?: Partial<Record<0 | 1, string>>;
}

/**
 * Líneas de Transapp que el GTFS de la DTPR no tiene y piden un ajuste a mano.
 * Las demás entran solas (newLineOfService; así 20NF, 30ZH y 80BV desde el
 * 15-12-2026). Las "Y" son variantes de un solo sentido, como la 02C-Y y la
 * 80J-Y, y como ellas llevan en el letrero la variante sin la Y. La 02H
 * recorre lo que la DTPR llamaba 02L-Y (Hualpensan 02L - Los Copihues): la
 * 02LH la reemplaza y toma su programa. Una línea se suma aquí solo si entra
 * mal sola: nunca para que pase un caso de ejemplo.
 */
export const TRANSAPP_NEW_LINES: readonly TransappNewLine[] = [
  { ref: '02LH', directions: [0, 1], replaces: '02L-Y', programs: { 1: ['02L-Y', 1] } },
  { ref: '50S-Y', directions: [0], operatorFrom: '50SU' },
  // Transapp escribe "Noguen"; terminan en el Zoológico, donde la 70F de la DTPR dice "Nonguén".
  { ref: '70F-Y', directions: [1], destinations: { 1: 'Nonguén' } },
  { ref: '70H-Y', directions: [1], destinations: { 1: 'Nonguén' } },
];
