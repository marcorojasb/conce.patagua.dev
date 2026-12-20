// Dónde iba cada micro en un rato de un día, para el video de redes
// (src/brand/day-video.ts, scripts/rrss/video.ts). Los recorridos llegan ya
// armados en un archivo (DayTracks): cada micro en cada servicio, con la hora
// y los metros por el trazado de cada posición que vio el GPS, y el trazado de
// cada servicio. Los arma el recolector, en su repositorio, que es privado:
// aquí no hay datos crudos ni patentes, y las micros van numeradas. Los metros
// se ubican sobre el trazado con la misma medida que el recolector: un plano
// equirectangular centrado en el primer punto del trazado (pathWalker).
//
// Entre dos posiciones seguidas de una micro, a lo más DAY_TRACK_GAP_S una de
// otra, la micro avanza por el trazado a velocidad pareja; después de la
// última, se queda quieta hasta DAY_TRACK_HOLD_S y luego no se dibuja (en el
// mapa del visor, una posición se ve vieja a los 2 min). «En la calle» cuenta
// las micros que se dibujan.

import { decodePolyline } from '@/lib/bus-speeds';

/** Versión del archivo de recorridos que se sabe leer. */
export const DAY_TRACKS_VERSION = 1;

export interface DayTracksService {
  /** Código de la línea en el visor («02AD»). */
  route: string;
  directionId: 0 | 1;
  /** Polilínea codificada (Google, 5 decimales): los metros de cada posición son por ella. */
  path: string;
}

export interface DayTrack {
  /** La micro, numerada desde 0 (sin patente). */
  micro: number;
  /** Servicio y sentido como en la fuente («02A:I»). */
  service: string;
  /** Segundos desde `from`, en orden (los de antes de `from`, negativos). */
  s: number[];
  /** Metros por el trazado del servicio en cada posición. */
  m: number[];
}

export interface DayTracks {
  version: number;
  /** Día de Chile («2026-12-12») y su tipo (0 hábil, 1 sábado, 2 domingo o festivo). */
  day: string;
  dayType: 0 | 1 | 2;
  /** Desde y hasta cuándo, en ms Unix. */
  from: number;
  to: number;
  services: Record<string, DayTracksService>;
  tracks: DayTrack[];
  /** Micros de cada ciclo de 15 min, como las cuenta el recolector: para comparar. */
  cycles?: Array<{ at: number; vehicles: number }>;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNumbers = (v: unknown): v is number[] => Array.isArray(v) && v.every((x) => typeof x === 'number' && Number.isFinite(x));

/** Lee y revisa el archivo de recorridos; si algo no cuadra, dice qué. */
export function parseDayTracks(raw: unknown): DayTracks {
  if (!isRecord(raw)) throw new Error('El archivo de recorridos no es un objeto.');
  if (raw.version !== DAY_TRACKS_VERSION) throw new Error(`El archivo de recorridos es de la versión ${String(raw.version)}; se lee la ${DAY_TRACKS_VERSION}.`);
  if (typeof raw.day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(raw.day)) throw new Error('Falta el día de los recorridos.');
  if (raw.dayType !== 0 && raw.dayType !== 1 && raw.dayType !== 2) throw new Error('Falta el tipo de día de los recorridos.');
  if (typeof raw.from !== 'number' || typeof raw.to !== 'number' || !(raw.to > raw.from)) throw new Error('Los recorridos no dicen bien desde y hasta cuándo.');
  if (!isRecord(raw.services)) throw new Error('Faltan los trazados de los servicios.');
  const services: Record<string, DayTracksService> = {};
  for (const [key, s] of Object.entries(raw.services)) {
    if (!isRecord(s) || typeof s.route !== 'string' || typeof s.path !== 'string' || (s.directionId !== 0 && s.directionId !== 1)) {
      throw new Error(`El servicio ${key} no trae su línea, sentido y trazado.`);
    }
    if (!decodePolyline(s.path)) throw new Error(`El trazado del servicio ${key} está cortado.`);
    services[key] = { route: s.route, directionId: s.directionId, path: s.path };
  }
  if (!Array.isArray(raw.tracks)) throw new Error('Faltan los recorridos.');
  const tracks = raw.tracks.map((t, i): DayTrack => {
    if (!isRecord(t) || typeof t.micro !== 'number' || typeof t.service !== 'string' || !isNumbers(t.s) || !isNumbers(t.m) || t.s.length !== t.m.length) {
      throw new Error(`El recorrido ${i} no trae micro, servicio, horas y metros parejos.`);
    }
    if (!services[t.service]) throw new Error(`El recorrido ${i} es del servicio ${t.service}, que no tiene trazado.`);
    for (let k = 1; k < t.s.length; k++) if (t.s[k] <= t.s[k - 1]) throw new Error(`El recorrido ${i} no tiene las horas en orden.`);
    return { micro: t.micro, service: t.service, s: t.s, m: t.m };
  });
  const cycles = Array.isArray(raw.cycles)
    ? raw.cycles.filter((c): c is { at: number; vehicles: number } => isRecord(c) && typeof c.at === 'number' && typeof c.vehicles === 'number')
    : undefined;
  return { version: DAY_TRACKS_VERSION, day: raw.day, dayType: raw.dayType, from: raw.from, to: raw.to, services, tracks, ...(cycles ? { cycles } : {}) };
}

// ── Por metros sobre el trazado ────────────────────────────────────────────

export type LatLng = readonly [number, number];

const EARTH_RADIUS_M = 6_371_008.8;
const RAD = Math.PI / 180;

export interface PathWalker {
  /** Los puntos del trazado, [lat, lng]. */
  points: ReadonlyArray<LatLng>;
  /** Largo del trazado, en metros. */
  length: number;
  /** El punto a `meters` del comienzo, [lat, lng] (fuera del trazado, el extremo). */
  at(meters: number): [number, number];
  /** Los puntos del trazado entre dos distancias, en orden de `from` a `to`. */
  slice(from: number, to: number): Array<[number, number]>;
}

/**
 * Para recorrer un trazado por metros con la medida del recolector: un plano
 * equirectangular centrado en su primer punto (el error, en 30 o 40 km, es
 * menor al 0,5 %). Así cada posición cae donde la midió el recolector.
 */
export function pathWalker(points: ReadonlyArray<LatLng>): PathWalker {
  if (points.length < 2) throw new Error('Un trazado necesita al menos dos puntos.');
  const lat0 = points[0][0];
  const kx = EARTH_RADIUS_M * RAD * Math.cos(lat0 * RAD);
  const ky = EARTH_RADIUS_M * RAD;
  const cum = new Float64Array(points.length);
  for (let i = 1; i < points.length; i++) {
    const dx = (points[i][1] - points[i - 1][1]) * kx;
    const dy = (points[i][0] - points[i - 1][0]) * ky;
    cum[i] = cum[i - 1] + Math.hypot(dx, dy);
  }
  const length = cum[points.length - 1];
  const segmentOf = (d: number) => {
    let lo = 0;
    let hi = cum.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (cum[mid] <= d) lo = mid;
      else hi = mid;
    }
    return lo;
  };
  const at = (meters: number): [number, number] => {
    const d = Math.max(0, Math.min(length, meters));
    const i = segmentOf(d);
    const span = cum[i + 1] - cum[i];
    const t = span > 0 ? (d - cum[i]) / span : 0;
    return [points[i][0] + (points[i + 1][0] - points[i][0]) * t, points[i][1] + (points[i + 1][1] - points[i][1]) * t];
  };
  return {
    points,
    length,
    at,
    slice(from, to) {
      const a = Math.max(0, Math.min(length, Math.min(from, to)));
      const b = Math.max(0, Math.min(length, Math.max(from, to)));
      const out: Array<[number, number]> = [at(a)];
      for (let i = segmentOf(a) + 1; i < cum.length && cum[i] < b; i++) out.push([points[i][0], points[i][1]]);
      out.push(at(b));
      return from <= to ? out : out.reverse();
    },
  };
}

// ── Dónde iba cada micro ───────────────────────────────────────────────────

/** Entre dos posiciones seguidas a lo más esto, en segundos, la micro avanza por el trazado entre una y otra. */
export const DAY_TRACK_GAP_S = 5 * 60;
/** Después de su última posición, la micro se queda quieta a lo más esto, en segundos; luego no se dibuja. */
export const DAY_TRACK_HOLD_S = 2 * 60;
/** El rastro de cada micro: por dónde anduvo en los últimos minutos, en segundos. */
export const DAY_TRACK_TRAIL_S = 3 * 60;

export interface MicroAt {
  micro: number;
  /** El recorrido de donde sale (índice en `tracks`). */
  track: number;
  service: string;
  /** Metros por el trazado de su servicio. */
  meters: number;
  /** Entre dos posiciones (avanza) o quieta después de la última. */
  moving: boolean;
}

/** Los recorridos listos para preguntar dónde iba cada micro. */
export interface DayPlayer {
  data: DayTracks;
  walkers: ReadonlyMap<string, PathWalker>;
  /** Las micros en la calle a los `t` segundos desde `from`: una por micro. */
  at(t: number): MicroAt[];
  /** Los metros de un recorrido a los `t` segundos, o null si a esa hora no se dibuja. */
  metersAt(track: DayTrack, t: number): { meters: number; moving: boolean } | null;
  /** El rastro de una micro hasta `t`: los puntos de su calle desde DAY_TRACK_TRAIL_S antes (o desde que apareció), [lat, lng]. */
  trail(at: MicroAt, t: number): Array<[number, number]>;
  /** Dónde va una micro, [lat, lng]. */
  position(at: MicroAt): [number, number];
}

/** La última posición en o antes de `t` (índice), o -1. */
function lastIndexAtOrBefore(s: readonly number[], t: number): number {
  let lo = 0;
  let hi = s.length - 1;
  if (hi < 0 || s[0] > t) return -1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (s[mid] <= t) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

export function dayPlayer(data: DayTracks): DayPlayer {
  const walkers = new Map<string, PathWalker>();
  for (const [key, service] of Object.entries(data.services)) {
    walkers.set(key, pathWalker((decodePolyline(service.path) ?? []).map(([lat, lng]): LatLng => [lat, lng])));
  }
  const metersAt: DayPlayer['metersAt'] = (track, t) => {
    const i = lastIndexAtOrBefore(track.s, t);
    if (i < 0) return null;
    const { s, m } = track;
    if (i + 1 < s.length && s[i + 1] - s[i] <= DAY_TRACK_GAP_S) {
      const k = (t - s[i]) / (s[i + 1] - s[i]);
      return { meters: m[i] + (m[i + 1] - m[i]) * k, moving: true };
    }
    if (t - s[i] <= DAY_TRACK_HOLD_S) return { meters: m[i], moving: false };
    return null;
  };
  return {
    data,
    walkers,
    metersAt,
    at(t) {
      // Una micro puede estar en dos servicios a la vez (el cambio de sentido cae entre dos posiciones): vale la que avanza y, si no, la más nueva.
      const best = new Map<number, { at: MicroAt; last: number }>();
      data.tracks.forEach((track, index) => {
        const found = metersAt(track, t);
        if (!found) return;
        const last = track.s[lastIndexAtOrBefore(track.s, t)];
        const known = best.get(track.micro);
        if (known && (known.at.moving !== found.moving ? known.at.moving : known.last >= last)) return;
        best.set(track.micro, { at: { micro: track.micro, track: index, service: track.service, meters: found.meters, moving: found.moving }, last });
      });
      return [...best.values()].map((b) => b.at);
    },
    trail(at, t) {
      const track = data.tracks[at.track];
      const walker = walkers.get(track.service);
      if (!walker) return [];
      // Desde lo más atrás que se dibujaba, de a pasos de 30 s (lo que reporta el GPS).
      let from = at.meters;
      for (let back = 30; back <= DAY_TRACK_TRAIL_S; back += 30) {
        const earlier = metersAt(track, t - back);
        if (!earlier) break;
        from = earlier.meters;
      }
      return from === at.meters ? [] : walker.slice(from, at.meters);
    },
    position(at) {
      return walkers.get(at.service)!.at(at.meters);
    },
  };
}

/** Cada cuánto se cuentan las micros en la calle para la curva del rato (el video y el carrusel), en segundos. */
export const DAY_SERIES_STEP_S = 5 * 60;

/** Cuántas micros había en la calle cada `stepS` segundos, de `from` a `to`. */
export function microsSeries(player: DayPlayer, stepS: number): Array<{ t: number; micros: number }> {
  const span = (player.data.to - player.data.from) / 1000;
  const out: Array<{ t: number; micros: number }> = [];
  for (let t = 0; t <= span + 1e-9; t += stepS) out.push({ t, micros: player.at(t).length });
  return out;
}

/** Las micros distintas que anduvieron en el rato. */
export function distinctMicros(data: DayTracks): number {
  const span = (data.to - data.from) / 1000;
  return new Set(data.tracks.filter((t) => t.s.some((s) => s >= 0 && s <= span)).map((t) => t.micro)).size;
}
