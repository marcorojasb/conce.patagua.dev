// Micros con GPS que avanzan entre reportes. El GPS llega con ~45 s de atraso
// (el recolector lo midió: p90 60 s) y el visor lo consulta cada 30 s, así que
// la posición que se dibuja va típicamente 300 m o más atrás de la micro. Aquí
// se estima dónde va ahora: la posición del último reporte se proyecta sobre
// el trazado de su sentido y avanza, tramo a tramo entre paraderos, a la
// velocidad que midió el recolector en la última hora (/api/speeds; un tramo
// sin medir usa la mediana de los medidos del mismo sentido o de la red).
//
// Es una estimación y se marca como tal (estela desde el último GPS y tooltip).
// No se mueve una micro lejos de su trazado (desvío, depósito), con el rumbo
// contrario al del sentido, en la cabecera (ahí esperan la salida), con un
// reporte de hace pocos segundos, ni más allá del último paradero. Se proyecta
// a lo más AHEAD.maxMs: más viejo, el punto ámbar ya dice que la posición no es
// confiable.

import type { BusSpeeds } from '@/lib/bus-speeds';
import { GPS_STALE_AFTER_MS } from '@/realtime/route-vehicles';
import type { LatLngTuple, RouteDirection, Stop } from '@/types/transport';

export const AHEAD = {
  /** Más lejos que esto del trazado, la micro no va por su recorrido. */
  maxOffsetM: 60,
  /** Lo más que se proyecta desde el reporte. */
  maxMs: GPS_STALE_AFTER_MS,
  /** Con un reporte más nuevo que esto no se mueve. */
  minMs: 5_000,
  /** Primeros metros del trazado: la cabecera, donde las micros esperan su salida. */
  headM: 200,
  /** Un avance menor no se marca (ni estela ni "estimada"). */
  minAheadM: 15,
  /** Velocidades medidas hace más que esto no sirven (el recolector se detuvo). */
  speedsMaxAgeMs: 45 * 60_000,
  /** Una estela lleva a lo más estos puntos. */
  maxTrailPoints: 24,
} as const;

const M_PER_DEG_LAT = 111_320;
const DEG = Math.PI / 180;

function stopSourceId(stop: Pick<Stop, 'id'>): string {
  return stop.id.startsWith('gtfs-stop-') ? stop.id.slice('gtfs-stop-'.length) : stop.id;
}

/**
 * El trazado de un sentido en metros (plano local, sin pasar por el mapa) con
 * sus paraderos ubicados en orden sobre él: el tramo i va del paradero i al
 * i + 1 y su clave es la de /api/speeds ("<stop_id>><stop_id>").
 */
export class DirectionTrack {
  readonly length: number;
  readonly stopAlong: readonly number[];
  /** Id del visor de cada paradero ubicado, en el orden de `stopAlong`. */
  readonly stopIds: readonly string[];
  readonly keys: readonly string[];
  private readonly lat0: number;
  private readonly lng0: number;
  private readonly kx: number;
  private readonly xs: Float64Array;
  private readonly ys: Float64Array;
  private readonly cum: Float64Array;

  constructor(path: readonly LatLngTuple[], stops: readonly Pick<Stop, 'id' | 'lat' | 'lng'>[]) {
    this.lat0 = path[0]?.[0] ?? 0;
    this.lng0 = path[0]?.[1] ?? 0;
    this.kx = M_PER_DEG_LAT * Math.cos(this.lat0 * DEG);
    const n = path.length;
    this.xs = new Float64Array(n);
    this.ys = new Float64Array(n);
    this.cum = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      this.xs[i] = (path[i][1] - this.lng0) * this.kx;
      this.ys[i] = (path[i][0] - this.lat0) * M_PER_DEG_LAT;
      if (i > 0) this.cum[i] = this.cum[i - 1] + Math.hypot(this.xs[i] - this.xs[i - 1], this.ys[i] - this.ys[i - 1]);
    }
    this.length = n > 0 ? this.cum[n - 1] : 0;

    // Cada paradero en orden: entre los puntos del trazado desde el anterior,
    // el primero que quede casi tan cerca como el más cercano (así un paradero
    // por donde el recorrido vuelve a pasar no salta a la vuelta).
    const along: number[] = [];
    const ids: string[] = [];
    const keys: string[] = [];
    let from = 0;
    let previous: string | null = null;
    for (const stop of stops) {
      const candidates = this.candidates(this.toX(stop.lng), this.toY(stop.lat), from);
      if (candidates.length === 0) continue;
      const best = Math.min(...candidates.map((c) => c.d));
      const pick = candidates.find((c) => c.d <= best + 25)!;
      from = pick.along;
      along.push(pick.along);
      ids.push(stop.id);
      const id = stopSourceId(stop);
      if (previous != null) keys.push(`${previous}>${id}`);
      previous = id;
    }
    this.stopAlong = along;
    this.stopIds = ids;
    this.keys = keys;
  }

  private toX(lng: number): number {
    return (lng - this.lng0) * this.kx;
  }

  private toY(lat: number): number {
    return (lat - this.lat0) * M_PER_DEG_LAT;
  }

  /** El punto más cercano de cada tramo del trazado entre `from` y `to` metros, en orden. */
  private candidates(x: number, y: number, from: number, to = Number.POSITIVE_INFINITY): Array<{ along: number; d: number; i: number }> {
    const out: Array<{ along: number; d: number; i: number }> = [];
    for (let i = 0; i + 1 < this.xs.length; i++) {
      if (this.cum[i + 1] < from) continue;
      if (this.cum[i] > to) break;
      const ax = this.xs[i];
      const ay = this.ys[i];
      const dx = this.xs[i + 1] - ax;
      const dy = this.ys[i + 1] - ay;
      const len2 = dx * dx + dy * dy;
      let t = len2 > 0 ? ((x - ax) * dx + (y - ay) * dy) / len2 : 0;
      t = Math.max(0, Math.min(1, t));
      const along = this.cum[i] + t * (this.cum[i + 1] - this.cum[i]);
      if (along < from || along > to) continue;
      out.push({ along, d: Math.hypot(x - (ax + t * dx), y - (ay + t * dy)), i });
    }
    return out;
  }

  /**
   * Dónde queda un punto sobre el trazado: metros desde el inicio y distancia
   * al trazado. Con rumbo, se prefiere el pedazo que va en ese sentido (un
   * recorrido que pasa dos veces por la misma calle). `aligned` es false si
   * ningún pedazo cercano va en ese sentido. Con `within`, solo entre esos
   * metros del trazado.
   */
  project(
    lat: number,
    lng: number,
    bearing: number | null = null,
    within: { from: number; to: number } | null = null,
  ): { along: number; offset: number; aligned: boolean } | null {
    let best: { along: number; offset: number; aligned: boolean; score: number } | null = null;
    for (const c of this.candidates(this.toX(lng), this.toY(lat), within?.from ?? 0, within?.to)) {
      let aligned = true;
      if (bearing != null) {
        const heading = Math.atan2(this.xs[c.i + 1] - this.xs[c.i], this.ys[c.i + 1] - this.ys[c.i]) / DEG;
        aligned = Math.abs(((heading - bearing + 540) % 360) - 180) <= 100;
      }
      const score = c.d + (aligned ? 0 : 1_000);
      if (!best || score < best.score) best = { along: c.along, offset: c.d, aligned, score };
    }
    return best ? { along: best.along, offset: best.offset, aligned: best.aligned } : null;
  }

  /**
   * ¿El trazado pasa dos veces a `radiusM` o menos de este punto (la misma
   * calle a la ida y a la vuelta de una vuelta a la manzana, un cruce consigo
   * mismo)? Una sola pasada cerca del punto abarca a lo más unos 2 × radiusM
   * de recorrido; más de 4 × radiusM entre los pedazos cercanos son dos
   * pasadas. Sin rumbo no se sabe en cuál de las dos va una micro ahí.
   */
  passesTwice(lat: number, lng: number, radiusM: number): boolean {
    let lo = Number.POSITIVE_INFINITY;
    let hi = Number.NEGATIVE_INFINITY;
    for (const c of this.candidates(this.toX(lng), this.toY(lat), 0)) {
      if (c.d > radiusM) continue;
      lo = Math.min(lo, c.along);
      hi = Math.max(hi, c.along);
    }
    return hi - lo > 4 * radiusM;
  }

  private indexAt(along: number): number {
    // Último vértice con cum ≤ along.
    let lo = 0;
    let hi = this.cum.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this.cum[mid] <= along) lo = mid;
      else hi = mid - 1;
    }
    return Math.min(lo, Math.max(0, this.cum.length - 2));
  }

  /** El punto a `along` metros del inicio y el rumbo del trazado ahí (grados, 0 = N). */
  pointAt(along: number): { lat: number; lng: number; bearing: number } {
    const a = Math.max(0, Math.min(this.length, along));
    const i = this.indexAt(a);
    const span = this.cum[i + 1] - this.cum[i];
    const t = span > 0 ? (a - this.cum[i]) / span : 0;
    const x = this.xs[i] + t * (this.xs[i + 1] - this.xs[i]);
    const y = this.ys[i] + t * (this.ys[i + 1] - this.ys[i]);
    const bearing = (Math.atan2(this.xs[i + 1] - this.xs[i], this.ys[i + 1] - this.ys[i]) / DEG + 360) % 360;
    return { lat: this.lat0 + y / M_PER_DEG_LAT, lng: this.lng0 + x / this.kx, bearing };
  }

  /** El trazado entre dos distancias (a < b), con sus vértices intermedios. */
  slice(a: number, b: number, maxPoints: number = AHEAD.maxTrailPoints): LatLngTuple[] {
    const start = this.pointAt(a);
    const end = this.pointAt(b);
    const inner: LatLngTuple[] = [];
    for (let i = this.indexAt(a) + 1; i < this.cum.length && this.cum[i] < b; i++) {
      inner.push([this.lat0 + this.ys[i] / M_PER_DEG_LAT, this.lng0 + this.xs[i] / this.kx]);
    }
    // Los trazados vienen densificados: una estela larga se ralea, sin perder las puntas.
    const room = Math.max(0, maxPoints - 2);
    const step = inner.length > room ? inner.length / room : 1;
    const kept: LatLngTuple[] = [];
    for (let k = 0; k < inner.length && kept.length < room; k += step) kept.push(inner[Math.floor(k)]);
    return [[start.lat, start.lng], ...kept, [end.lat, end.lng]];
  }

  /** Tramo entre paraderos en que cae `along`: -1 antes del primero, keys.length desde el último. */
  segmentAt(along: number): number {
    let i = -1;
    // Último paradero con stopAlong ≤ along (varios en el mismo punto: el último).
    let lo = 0;
    let hi = this.stopAlong.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (this.stopAlong[mid] <= along) {
        i = mid;
        lo = mid + 1;
      } else hi = mid - 1;
    }
    return i;
  }

  /** Hasta dónde avanza una micro: el último paradero (el terminal) o el fin del trazado. */
  get end(): number {
    return this.stopAlong.length > 0 ? this.stopAlong[this.stopAlong.length - 1] : this.length;
  }
}

/**
 * Cuánto avanza en `seconds` desde `along`, tramo a tramo con su velocidad
 * (m/s, de `speedOf(i)`; i = -1 antes del primer paradero). Sin velocidad para
 * un tramo, se queda donde llegó.
 */
export function advanceAlong(track: DirectionTrack, along: number, seconds: number, speedOf: (segment: number) => number | null): number {
  const end = track.end;
  let at = Math.min(along, end);
  let left = seconds;
  for (let guard = 0; left > 0 && at < end && guard < 1_000; guard++) {
    const i = track.segmentAt(at);
    const v = speedOf(i);
    if (v == null || !(v > 0)) break;
    const next = i + 1 < track.stopAlong.length ? track.stopAlong[i + 1] : end;
    const segmentEnd = Math.min(next, end);
    const room = segmentEnd - at;
    if (room <= 0) {
      // Dos paraderos en el mismo punto: segmentAt ya da el último; por si acaso, se pasa al siguiente.
      at = segmentEnd + 1e-6;
      continue;
    }
    const needed = room / v;
    if (needed >= left) {
      at += v * left;
      left = 0;
    } else {
      at = segmentEnd;
      left -= needed;
    }
  }
  return Math.min(at, end);
}

/**
 * Lo contrario de advanceAlong: cuántos segundos tarda en ir de `from` a `to`
 * metros (from ≤ to), tramo a tramo con la velocidad medida del tramo
 * (`measured(i)`, m/s) o, si no la tiene, con `fallback`. `measuredM` son los
 * metros que se recorren con velocidad medida. null si un pedazo no tiene
 * ninguna velocidad.
 */
export function secondsAlong(
  track: DirectionTrack,
  from: number,
  to: number,
  measured: (segment: number) => number | null,
  fallback: number | null,
): { seconds: number; measuredM: number } | null {
  const end = Math.min(to, track.length);
  let at = Math.max(0, from);
  let seconds = 0;
  let measuredM = 0;
  for (let guard = 0; at < end && guard < 10_000; guard++) {
    const i = track.segmentAt(at);
    const next = i + 1 < track.stopAlong.length ? track.stopAlong[i + 1] : end;
    const pieceEnd = Math.min(next, end);
    if (pieceEnd <= at) {
      // Dos paraderos en el mismo punto: se pasa al siguiente.
      at = pieceEnd + 1e-6;
      continue;
    }
    const own = i >= 0 && i < track.keys.length ? measured(i) : null;
    const v = own != null && own > 0 ? own : fallback;
    if (v == null || !(v > 0)) return null;
    seconds += (pieceEnd - at) / v;
    if (own != null && own > 0) measuredM += pieceEnd - at;
    at = pieceEnd;
  }
  return { seconds, measuredM };
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

const tracks = new WeakMap<RouteDirection, DirectionTrack>();

/** El trazado en metros de un sentido, armado una vez por visita. */
export function directionTrack(direction: RouteDirection): DirectionTrack {
  let track = tracks.get(direction);
  if (!track) {
    track = new DirectionTrack(direction.path, direction.stops);
    tracks.set(direction, track);
  }
  return track;
}

/** Velocidades de un sentido en m/s: las medidas por tramo y la de respaldo. */
export interface TrackSpeeds {
  bySegment: Array<number | null>;
  fallback: number | null;
}

const speedCache = new WeakMap<BusSpeeds, { cityMedian: number | null; byTrack: WeakMap<DirectionTrack, TrackSpeeds> }>();

/**
 * Las velocidades de un sentido: la medida en la última hora de cada tramo
 * (null si no se midió) y la de respaldo, la mediana de los medidos del
 * sentido o, sin ninguno, la de la red.
 */
export function trackSpeeds(track: DirectionTrack, speeds: BusSpeeds): TrackSpeeds {
  let entry = speedCache.get(speeds);
  if (!entry) {
    entry = { cityMedian: median([...speeds.segments.values()].map(([kmh]) => kmh)), byTrack: new WeakMap() };
    speedCache.set(speeds, entry);
  }
  let out = entry.byTrack.get(track);
  if (!out) {
    const bySegment = track.keys.map((key) => {
      const measured = speeds.segments.get(key);
      return measured ? measured[0] / 3.6 : null;
    });
    const own = median(bySegment.filter((v): v is number => v != null));
    const fallback = own ?? (entry.cityMedian != null ? entry.cityMedian / 3.6 : null);
    out = { bySegment, fallback };
    entry.byTrack.set(track, out);
  }
  return out;
}

export interface AheadEstimate {
  lat: number;
  lng: number;
  bearing: number;
  /** Metros que avanzó desde la posición del último GPS. */
  aheadM: number;
  /** Del punto del último GPS (sobre el trazado) a la posición estimada. */
  trail: LatLngTuple[];
}

/** Velocidades que sirven a esta hora, o null (sin medir, o de un recolector detenido). */
export function usableSpeeds(speeds: BusSpeeds | null, now: number): BusSpeeds | null {
  if (!speeds || speeds.segments.size === 0) return null;
  if (speeds.generatedAt != null && now - speeds.generatedAt > AHEAD.speedsMaxAgeMs) return null;
  return speeds;
}

const projections = new WeakMap<DirectionTrack, Map<string, ReturnType<DirectionTrack['project']>>>();

/**
 * Dónde va ahora una micro con GPS de `ageMs`: null si no corresponde moverla
 * (ver la cabecera del archivo) o si no hay velocidades.
 */
export function estimateAhead(
  direction: RouteDirection,
  fix: { lat: number; lng: number; bearing: number | null },
  ageMs: number,
  speeds: BusSpeeds,
): AheadEstimate | null {
  if (ageMs < AHEAD.minMs) return null;
  const track = directionTrack(direction);
  if (track.stopAlong.length < 2) return null;
  // La proyección es lo caro y no cambia mientras no llegue otro reporte.
  let byFix = projections.get(track);
  if (!byFix) projections.set(track, (byFix = new Map()));
  const key = `${fix.lat}|${fix.lng}|${fix.bearing}`;
  let projected = byFix.get(key);
  if (projected === undefined) {
    if (byFix.size > 200) byFix.clear();
    projected = track.project(fix.lat, fix.lng, fix.bearing);
    byFix.set(key, projected);
  }
  if (!projected || !projected.aligned || projected.offset > AHEAD.maxOffsetM || projected.along < AHEAD.headM) return null;
  const { bySegment, fallback } = trackSpeeds(track, speeds);
  const seconds = Math.min(ageMs, AHEAD.maxMs) / 1000;
  const to = advanceAlong(track, projected.along, seconds, (i) => (i >= 0 && i < bySegment.length ? bySegment[i] : null) ?? fallback);
  const aheadM = to - projected.along;
  if (aheadM < AHEAD.minAheadM) return null;
  const point = track.pointAt(to);
  return { lat: point.lat, lng: point.lng, bearing: point.bearing, aheadM, trail: track.slice(projected.along, to) };
}
