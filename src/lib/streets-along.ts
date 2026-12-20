// Por qué calles va un trazado: para decir en palabras por dónde no pasan las
// micros de un desvío y por dónde van («No pasan por 3 paraderos de Víctor
// Lamas»). Las calles con nombre llegan de quien llama (las del mapa base del
// visor, OpenStreetMap: scripts/rrss/basemap.ts); aquí solo se cuenta cuántos
// metros del trazado van encima de cada una.
//
// Un punto del trazado va por una calle si la tiene a SAME_STREET_M o menos y
// la calle sigue su mismo rumbo (a ANGLE_DEG o menos): así la esquina no le
// suma metros a la calle que cruza. Puro: entran el trazado y las calles.

import { densifyPath, distanceMeters, type LatLng } from '@/lib/geo';

/** Una calle con nombre, en uno o más trozos [lat, lng]. */
export interface NamedStreet {
  name: string;
  lines: ReadonlyArray<ReadonlyArray<LatLng>>;
  /**
   * Solo pistas exclusivas para buses («Corredor de Transporte Público
   * Avenida Paicaví»): no es el nombre con que se dice la calle, así que un
   * paso va por ella solo si no tiene otra calle cerca.
   */
  busway?: boolean;
}

/** Una calle del trazado y los metros que va por ella. */
export interface StreetStretch {
  name: string;
  meters: number;
}

/** Más lejos que esto de su eje, el trazado no va por esa calle. */
export const SAME_STREET_M = 18;
/** Más que esto entre el rumbo del trazado y el de la calle, la cruza. */
const ANGLE_DEG = 30;
/** Cada cuánto se mira el trazado. */
const STEP_M = 8;
const M_PER_DEG = 111_320;

type XY = [number, number];

/** Un trozo seguido del trazado por una misma calle, para rotularla en el mapa. */
export interface StreetRun {
  name: string;
  path: LatLng[];
  meters: number;
}

/** Cada paso de STEP_M del trazado con la calle por donde va (null si ninguna). */
function matchSteps(path: readonly LatLng[], streets: readonly NamedStreet[]): Array<{ from: LatLng; to: LatLng; meters: number; name: string | null }> {
  if (path.length < 2 || streets.length === 0) return [];
  const k = Math.cos((path[0][0] * Math.PI) / 180) * M_PER_DEG;
  const xy = ([lat, lng]: LatLng): XY => [lng * k, lat * M_PER_DEG];
  // Los trozos de calle por celda, para buscar solo cerca.
  const cell = 40;
  const grid = new Map<string, Array<{ name: string; a: XY; b: XY; busway: boolean }>>();
  for (const street of streets) {
    for (const line of street.lines) {
      for (let i = 1; i < line.length; i++) {
        const a = xy(line[i - 1]);
        const b = xy(line[i]);
        const keys = new Set<string>();
        const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / cell));
        for (let s = 0; s <= steps; s++) {
          const x = a[0] + ((b[0] - a[0]) * s) / steps;
          const y = a[1] + ((b[1] - a[1]) * s) / steps;
          keys.add(`${Math.floor(x / cell)},${Math.floor(y / cell)}`);
        }
        for (const key of keys) {
          const list = grid.get(key);
          const segment = { name: street.name, a, b, busway: street.busway === true };
          if (list) list.push(segment);
          else grid.set(key, [segment]);
        }
      }
    }
  }
  const points = densifyPath(path.map(([lat, lng]): LatLng => [lat, lng]), STEP_M);
  const out: Array<{ from: LatLng; to: LatLng; meters: number; name: string | null }> = [];
  for (let i = 1; i < points.length; i++) {
    const step = distanceMeters(points[i - 1], points[i]);
    if (step === 0) continue;
    const p0 = xy(points[i - 1]);
    const p1 = xy(points[i]);
    const mid: XY = [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2];
    const heading = Math.atan2(p1[1] - p0[1], p1[0] - p0[0]);
    const cx = Math.floor(mid[0] / cell);
    const cy = Math.floor(mid[1] / cell);
    // La más cercana; una de buses, solo si no hay otra (cuenta como si estuviera SAME_STREET_M más lejos).
    let best: { name: string; d: number } | null = null;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (const segment of grid.get(`${cx + dx},${cy + dy}`) ?? []) {
          const near = segmentDistance(mid, segment.a, segment.b);
          const d = near + (segment.busway ? SAME_STREET_M : 0);
          if (near > SAME_STREET_M || (best && d >= best.d)) continue;
          if (angleBetween(heading, Math.atan2(segment.b[1] - segment.a[1], segment.b[0] - segment.a[0])) > ANGLE_DEG) continue;
          best = { name: segment.name, d };
        }
      }
    }
    out.push({ from: points[i - 1], to: points[i], meters: step, name: best?.name ?? null });
  }
  return out;
}

/**
 * Las calles por donde va el trazado, en el orden en que las recorre, con los
 * metros de cada una (una calle que vuelve a aparecer suma a la primera vez).
 * Los tramos sin calle conocida no cuentan.
 */
export function streetsAlong(path: readonly LatLng[], streets: readonly NamedStreet[]): StreetStretch[] {
  const meters = new Map<string, number>();
  for (const step of matchSteps(path, streets)) if (step.name) meters.set(step.name, (meters.get(step.name) ?? 0) + step.meters);
  return [...meters].map(([name, m]) => ({ name, meters: m }));
}

/** Los trozos seguidos del trazado por cada calle, en orden: un paso sin calle o por otra corta el trozo. */
export function streetRuns(path: readonly LatLng[], streets: readonly NamedStreet[]): StreetRun[] {
  const runs: StreetRun[] = [];
  let current: StreetRun | null = null;
  for (const step of matchSteps(path, streets)) {
    if (step.name && current?.name === step.name) {
      current.path.push(step.to);
      current.meters += step.meters;
      continue;
    }
    current = step.name ? { name: step.name, path: [step.from, step.to], meters: step.meters } : null;
    if (current) runs.push(current);
  }
  return runs;
}

/** Cuánto del trazado se mira a cada lado de un paradero para saber su calle. */
const STOP_WINDOW_M = 30;

/** Metros planos alrededor de `at`: x al este, y al norte. */
function planeAt(at: LatLng): (p: LatLng) => XY {
  const k = Math.cos((at[0] * Math.PI) / 180) * M_PER_DEG;
  return ([lat, lng]) => [lng * k, lat * M_PER_DEG];
}

/** El punto del trazado más cercano a `p`: a cuántos metros de su inicio y a qué distancia. */
function nearestAlong(path: readonly LatLng[], p: XY, xy: (p: LatLng) => XY): { along: number; d: number } {
  let best = { d: Infinity, along: 0 };
  let walked = 0;
  for (let i = 1; i < path.length; i++) {
    const a = xy(path[i - 1]);
    const b = xy(path[i]);
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const t = length > 0 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / (length * length))) : 0;
    const d = Math.hypot(p[0] - a[0] - t * (b[0] - a[0]), p[1] - a[1] - t * (b[1] - a[1]));
    if (d < best.d) best = { d, along: walked + t * length };
    walked += length;
  }
  return best;
}

/**
 * La calle de un paradero: por la que va el trazado de su línea entre
 * STOP_WINDOW_M antes y después del punto más cercano al paradero (la que
 * lleva más metros ahí). Null si por ahí no va por una calle conocida.
 */
export function streetAt(path: readonly LatLng[], at: LatLng, streets: readonly NamedStreet[]): string | null {
  if (path.length < 2 || streets.length === 0) return null;
  const xy = planeAt(at);
  const { along } = nearestAlong(path, xy(at), xy);
  const piece = slicePath(path, along - STOP_WINDOW_M, along + STOP_WINDOW_M, xy);
  const top = streetsAlong(piece, streets).sort((a, b) => b.meters - a.meters)[0];
  return top?.name ?? null;
}

/** Lo más lejos de un paradero que puede pasar la calle de su nombre («Paicaví esq. Paredes»): en la fuente hay paraderos a 70 m de la esquina. */
export const NAMED_STREET_M = 120;
/** Cuánto de esa calle se devuelve a cada lado de su punto más cercano al paradero, para ponerle el nombre en el mapa. */
const NAMED_RUN_M = 150;

/**
 * La calle del mapa base que nombra un paradero (la esquina de «Paicaví esq.
 * Paredes»): la de ese nombre (sameStreetName) que pasa más cerca de `at`, a
 * NAMED_STREET_M o menos, con el nombre como lo escribe el mapa y su trozo
 * hasta NAMED_RUN_M a cada lado, para rotularla. Null si no hay.
 */
export function streetNamed(name: string, at: LatLng, streets: readonly NamedStreet[]): StreetRun | null {
  const xy = planeAt(at);
  const p = xy(at);
  let best: { name: string; line: LatLng[]; d: number } | null = null;
  for (const street of streets) {
    if (!sameStreetName(street.name, name)) continue;
    for (const line of joinLines(street.lines, xy)) {
      for (let i = 1; i < line.length; i++) {
        const d = segmentDistance(p, xy(line[i - 1]), xy(line[i]));
        if (d <= NAMED_STREET_M && (!best || d < best.d)) best = { name: street.name, line, d };
      }
    }
  }
  if (!best) return null;
  const on = nearestAlong(best.line, p, xy).along;
  const run = slicePath(best.line, on - NAMED_RUN_M, on + NAMED_RUN_M, xy);
  return { name: best.name, path: run, meters: pathMeters(run) };
}

/** Abreviaturas de los nombres de paradero (src/lib/stop-name.ts), enteras para comparar. */
const WHOLE_WORDS: Readonly<Record<string, string>> = {
  av: 'avenida',
  avda: 'avenida',
  pje: 'pasaje',
  psje: 'pasaje',
  gral: 'general',
  sta: 'santa',
  sto: 'santo',
  sgto: 'sargento',
  dr: 'doctor',
  univ: 'universidad',
  cno: 'camino',
  pto: 'puerto',
  pdte: 'presidente',
  mons: 'monsenor',
  alte: 'almirante',
  sn: 'san',
  bdo: 'bernardo',
  cp: 'capitan',
  nva: 'nueva',
  pque: 'parque',
};
/** El tipo de vía delante del nombre: «Avenida Paicaví» y «Paicaví» son la misma calle. */
const STREET_KINDS = new Set(['avenida', 'calle', 'pasaje', 'camino']);
/** El lado de la calle al final de un nombre de paradero: «Argomedo Oriente» es la esquina de Argomedo. */
const SIDES = new Set(['norte', 'sur', 'oriente', 'poniente', 'nte', 'ote', 'pte']);

/** Las palabras de un nombre de calle para comparar: sin tildes, mayúsculas ni puntos, y con las abreviaturas enteras. */
function streetWords(name: string): string[] {
  const words = name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[.'’]/g, '')
    .split(/[\s-]+/)
    .filter(Boolean)
    .map((w) => WHOLE_WORDS[w] ?? w);
  return words.length > 1 && STREET_KINDS.has(words[0]) ? words.slice(1) : words;
}

/**
 * Si dos nombres dicen la misma calle: iguales sin tildes, mayúsculas,
 * puntos ni el tipo de vía delante, con las abreviaturas enteras («Gral.
 * Cruz» y «General Cruz»), o uno al final del otro si el más corto termina en
 * una palabra de cuatro letras o más («Cruz» y «General Cruz»). Al nombre de
 * un paradero se le quita además el lado de la calle del final («Argomedo
 * Oriente» y «Argomedo»).
 */
export function sameStreetName(street: string, other: string): boolean {
  const a = streetWords(street);
  const forms = [streetWords(other)];
  const b = forms[0];
  if (b.length > 1 && SIDES.has(b[b.length - 1])) forms.push(b.slice(0, -1));
  return forms.some((words) => {
    const [short, long] = words.length <= a.length ? [words, a] : [a, words];
    if (short.length === 0 || short[short.length - 1].length < 4) return short.join(' ') === long.join(' ') && short.length > 0;
    return long.slice(long.length - short.length).join(' ') === short.join(' ');
  });
}

/** Dos trozos de una calle se juntan si uno termina a esto o menos de donde empieza el otro. */
const JOIN_M = 2;

/** Los trozos de una calle unidos donde uno sigue al otro (las teselas cortan las calles en sus bordes). */
function joinLines(lines: ReadonlyArray<ReadonlyArray<LatLng>>, xy: (p: LatLng) => XY): LatLng[][] {
  const out = lines.filter((line) => line.length > 1).map((line) => [...line]);
  const near = (a: LatLng, b: LatLng) => {
    const [x0, y0] = xy(a);
    const [x1, y1] = xy(b);
    return Math.hypot(x1 - x0, y1 - y0) <= JOIN_M;
  };
  for (let joined = true; joined; ) {
    joined = false;
    for (let i = 0; i < out.length && !joined; i++) {
      for (let j = 0; j < out.length && !joined; j++) {
        if (i === j) continue;
        const a = out[i];
        const b = out[j];
        // a sigue en b, tal cual o dado vuelta.
        const next = near(a[a.length - 1], b[0]) ? b : near(a[a.length - 1], b[b.length - 1]) ? [...b].reverse() : null;
        if (!next) continue;
        out[i] = [...a, ...next.slice(1)];
        out.splice(j, 1);
        joined = true;
      }
    }
  }
  return out;
}

/** El trozo del trazado entre `from` y `to` metros de su inicio (medidos con `xy`). */
function slicePath(path: readonly LatLng[], from: number, to: number, xy: (p: LatLng) => XY): LatLng[] {
  const out: LatLng[] = [];
  let walked = 0;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1];
    const b = path[i];
    const [ax, ay] = xy(a);
    const [bx, by] = xy(b);
    const length = Math.hypot(bx - ax, by - ay);
    const lerp = (m: number): LatLng => {
      const t = length > 0 ? (m - walked) / length : 0;
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    };
    if (walked + length >= from && walked <= to) {
      if (out.length === 0) out.push(walked >= from ? a : lerp(from));
      out.push(walked + length <= to ? b : lerp(to));
    }
    walked += length;
  }
  return out;
}

/** Los metros del trazado. */
export function pathMeters(path: readonly LatLng[]): number {
  let total = 0;
  for (let i = 1; i < path.length; i++) total += distanceMeters(path[i - 1], path[i]);
  return total;
}

/** Diferencia entre dos rumbos sin sentido (una calle se recorre para los dos lados), en grados: 0 a 90. */
function angleBetween(a: number, b: number): number {
  let d = Math.abs(a - b) % Math.PI;
  if (d > Math.PI / 2) d = Math.PI - d;
  return (d * 180) / Math.PI;
}

function segmentDistance(p: XY, a: XY, b: XY): number {
  const vx = b[0] - a[0];
  const vy = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * vx + (p[1] - a[1]) * vy) / (vx * vx + vy * vy || 1)));
  return Math.hypot(p[0] - a[0] - t * vx, p[1] - a[1] - t * vy);
}
