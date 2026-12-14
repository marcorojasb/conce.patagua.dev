// Ferias libres en el visor (src/data/ferias.generated.ts, de ODEPA): cuáles
// se ponen hoy y si un desvío o un taco que ve el GPS está donde hoy hay
// feria. Puro: las ferias y la hora entran como argumentos.
//
// Una feria ocupa la calle más que su horario: se arma de madrugada y se
// limpia en la tarde. Del 9 al 14 de diciembre de 2026 el GPS vio desvíos de
// 16 tramos junto a ferias de ese día, desde 2,9 h antes de abrir hasta 3,6 h
// después de cerrar (FERIA_BEFORE_MIN, FERIA_AFTER_MIN), y a lo más a 187 m
// de su tramo de calle o a 395 m del punto de ODEPA cuando no hay tramo
// (FERIA_NEAR_M, FERIA_POINT_NEAR_M); ninguno de los otros 21 tramos de esos
// días queda dentro de esas cifras junto a una feria de ese día.

import type { Feria } from '@/data/ferias.generated';
import { chileClock, chileDate } from '@/lib/chile-time';
import type { LatLng } from '@/lib/geo';

/** Desde cuánto antes de abrir y hasta cuánto después de cerrar la feria ocupa la calle (minutos). */
export const FERIA_BEFORE_MIN = 4 * 60;
export const FERIA_AFTER_MIN = 4 * 60;
/** Lo último que puede empezar algo por la feria: una hora después de cerrar (después es otra cosa). */
export const FERIA_START_AFTER_MIN = 60;
/** A esto o menos del tramo de calle de la feria. */
export const FERIA_NEAR_M = 350;
/** Sin tramo, a esto o menos del punto de ODEPA: la feria puede seguir por su calle. */
export const FERIA_POINT_NEAR_M = 450;
/** Sin horario de ODEPA: todo el día de feria. */
const ALL_DAY = { opens: 0, closes: 24 * 60 };

const M_PER_DEG_LAT = 111_320;

/** Metros del punto `p` al segmento a–b (equirrectangular: sobra a esta escala). */
function toSegmentMeters(p: LatLng, a: LatLng, b: LatLng): number {
  const mLng = M_PER_DEG_LAT * Math.cos((p[0] * Math.PI) / 180);
  const ax = (a[1] - p[1]) * mLng;
  const ay = (a[0] - p[0]) * M_PER_DEG_LAT;
  const dx = (b[1] - a[1]) * mLng;
  const dy = (b[0] - a[0]) * M_PER_DEG_LAT;
  const len = dx * dx + dy * dy;
  const t = len > 0 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len)) : 0;
  return Math.hypot(ax + t * dx, ay + t * dy);
}

/** Metros de un punto a la feria: a su tramo de calle o, sin tramo, a su punto. */
export function feriaMeters(p: LatLng, feria: Pick<Feria, 'lat' | 'lng' | 'path'>): number {
  const path = feria.path;
  if (!path || path.length === 0) return toSegmentMeters(p, [feria.lat, feria.lng], [feria.lat, feria.lng]);
  if (path.length === 1) return toSegmentMeters(p, path[0], path[0]);
  let best = Infinity;
  for (let i = 1; i < path.length; i++) best = Math.min(best, toSegmentMeters(p, path[i - 1], path[i]));
  return best;
}

/** Si el punto está junto a la feria: cerca de su tramo o, sin tramo, de su punto. */
const isNear = (p: LatLng, feria: Feria) => feriaMeters(p, feria) <= (feria.path ? FERIA_NEAR_M : FERIA_POINT_NEAR_M);

/** El horario de la feria en minutos desde las 00:00. */
const hoursOf = (feria: Feria) => (feria.opens != null && feria.closes != null ? { opens: feria.opens, closes: feria.closes } : ALL_DAY);

/**
 * Si la feria se pone el día de `at` (en Chile). Una del mes, solo la semana
 * que dice («Segundo lunes de cada mes»: un lunes del 8 al 14); una que no dice
 * qué día («Una vez al mes (Primera Semana)») no se sabe: no.
 */
export function feriaDay(feria: Pick<Feria, 'days' | 'monthWeek'>, at: number): boolean {
  const date = new Date(at);
  if (!feria.days.includes(chileClock(date).day)) return false;
  return feria.monthWeek == null || Math.ceil(Number(chileDate(date).slice(8, 10)) / 7) === feria.monthWeek;
}

/**
 * Si a la hora `at` la feria está en la calle: su día, desde FERIA_BEFORE_MIN
 * antes de abrir hasta FERIA_AFTER_MIN después de cerrar.
 */
export function feriaInStreet(feria: Feria, at: number): boolean {
  if (!feriaDay(feria, at)) return false;
  const clock = chileClock(new Date(at));
  const { opens, closes } = hoursOf(feria);
  return clock.minutes >= opens - FERIA_BEFORE_MIN && clock.minutes <= closes + FERIA_AFTER_MIN;
}

/**
 * Las ferias de hoy junto a algo que el GPS ve desde `since` (un desvío o un
 * taco) en estos puntos (sus paraderos), la más cercana primero: tiene que
 * empezar el día de la feria, entre que se arma y una hora después de que
 * cierra, y seguir mientras está en la calle (`now`). Un desvío solo puede
 * ser por una feria en la calle (`onStreet`); un taco, por cualquiera.
 */
export function feriasAt(
  points: readonly LatLng[],
  since: number,
  now: number,
  ferias: readonly Feria[],
  { onStreetOnly = false }: { onStreetOnly?: boolean } = {},
): Feria[] {
  if (points.length === 0) return [];
  const start = chileClock(new Date(since));
  const hits: Array<{ feria: Feria; meters: number }> = [];
  for (const feria of ferias) {
    if (onStreetOnly && !feria.onStreet) continue;
    if (!feriaDay(feria, since) || !feriaInStreet(feria, now)) continue;
    // Empezó en el mismo día de Chile que ahora: el día de la semana coincide y no pasó más de un día.
    if (now - since > 24 * 3_600_000 || start.day !== chileClock(new Date(now)).day) continue;
    const { opens, closes } = hoursOf(feria);
    if (start.minutes < opens - FERIA_BEFORE_MIN || start.minutes > closes + FERIA_START_AFTER_MIN) continue;
    if (!points.some((p) => isNear(p, feria))) continue;
    hits.push({ feria, meters: Math.min(...points.map((p) => feriaMeters(p, feria))) });
  }
  return hits.sort((a, b) => a.meters - b.meters).map((h) => h.feria);
}

/** Las ferias que se ponen el día de `at`, en el orden de la lista. */
export function feriasOfDay(ferias: readonly Feria[], at: number): Feria[] {
  return ferias.filter((f) => feriaDay(f, at));
}

/** «Avenida» va como «Av.», como en los nombres de los paraderos; sin los paréntesis de ODEPA. */
const tidy = (text: string) =>
  text
    .replace(/\([^)]*\)/g, '')
    .replace(/\bAvenida\b/g, 'Av.')
    .replace(/\s+/g, ' ')
    .trim();

/** «a, b y c». */
const joinAnd = (items: readonly string[]) => (items.length <= 1 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} y ${items[items.length - 1]}`);

/**
 * Dónde se pone: «Reconquista, de Bremen a Curanilahue»; con varias calles,
 * «Reconquista, Grecia y Suecia»; fuera de la calle, el lugar que dice ODEPA
 * («Plaza Lomas Coloradas»).
 */
export function feriaPlace(feria: Pick<Feria, 'street' | 'from' | 'to' | 'onStreet'>): string {
  const streets = feria.street.split('/').map(tidy).filter(Boolean);
  if (!feria.onStreet) return joinAnd(streets);
  const from = feria.from?.split('/').map(tidy).filter(Boolean) ?? [];
  const to = feria.to?.split('/').map(tidy).filter(Boolean) ?? [];
  if (streets.length === 1 && from.length === 1 && to.length === 1) return `${streets[0]}, de ${from[0]} a ${to[0]}`;
  return joinAnd(streets);
}

const clock = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

/** «09:30–15:30»; vacío sin horario. */
export function feriaHours(feria: Pick<Feria, 'opens' | 'closes'>): string {
  return feria.opens != null && feria.closes != null ? `${clock(feria.opens)}–${clock(feria.closes)}` : '';
}

const DAY_NAMES = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábados', 'domingos'];

/** «Los martes y viernes», «Todos los días»; una que no es de cada semana, como lo dice ODEPA («Segundo lunes de cada mes»). */
export function feriaDays(feria: Pick<Feria, 'days' | 'daysText' | 'monthWeek'>): string {
  if (feria.days.length === 0 || feria.monthWeek != null) {
    const text = feria.daysText.trim();
    return text ? text.charAt(0).toUpperCase() + text.slice(1).toLowerCase() : '';
  }
  if (feria.days.length === 7) return 'Todos los días';
  return `Los ${joinAnd(feria.days.map((d) => DAY_NAMES[d]))}`;
}

/** Palabras que van en minúscula dentro de un nombre. */
const LINKS = new Set(['a', 'al', 'de', 'del', 'el', 'en', 'la', 'las', 'los', 'y']);

/**
 * El nombre para mostrar: el de ODEPA sin lo que aclara entre paréntesis (la
 * calle, que ya dice dónde se pone: «Feria Arenal (Malaquias Concha)» →
 * «Feria Arenal»), con «Feria» delante si no lo trae («Barrio Norte» →
 * «Feria Barrio Norte»), «libre» en minúscula detrás de «Feria» y mayúscula
 * en las palabras que no son de enlace («Ester roa Rebolledo» → «Ester Roa
 * Rebolledo»).
 */
export function feriaName(feria: Pick<Feria, 'name'>): string {
  const words = feria.name.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim().split(' ');
  if (!/^feria$/i.test(words[0])) words.unshift('Feria');
  return words
    .map((word, i) => {
      if (i === 0) return 'Feria';
      if (i === 1 && /^libre$/i.test(word)) return 'libre';
      return LINKS.has(word.toLowerCase()) ? word.toLowerCase() : word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(' ');
}

/**
 * Solo las calles, sin de qué esquina a cuál: «Av. Central», «Reconquista,
 * Grecia y Suecia»; fuera de la calle, el lugar («Plaza Lomas Coloradas»). Lo
 * que dicen los avisos junto a «Feria libre»: el tramo lo dibuja el mapa.
 */
export function feriaStreets(feria: Pick<Feria, 'street'>): string {
  return joinAnd(feria.street.split('/').map(tidy).filter(Boolean));
}
