// Avisos oficiales de cortes y eventos (src/realtime/official-notices.ts, de
// Transporte Informa Biobío) junto a lo que ve el GPS: si un desvío o un taco
// está donde y cuando la autoridad avisó un corte. Puro: los avisos y la hora
// entran como argumentos.
//
// Es «por el aviso» si el aviso corta o cambia el tránsito, tiene hora y un
// punto o una línea a OFFICIAL_NEAR_M o menos de un paradero del desvío (los
// saltados y sus dos puntas) o del taco, y lo del GPS empezó entre
// OFFICIAL_BEFORE_MIN antes de la hora del aviso y su fin, y sigue (o
// terminó) a lo más OFFICIAL_AFTER_MIN después del fin. Medido con la poda de
// Abdón Cifuentes del sábado 12-12-2026, avisada de 09:00 a 16:00: el GPS vio
// el desvío de 10:20 a 15:26, con su paradero saltado a 4 m de un punto del
// aviso, y el de la 60XL de 10:39 a 13:19, a 81 m. Una corrida o un desfile
// cortan las calles antes de su hora; un aviso sin hora o que dice que vuelve
// el tránsito no explica nada.
//
// Los cortes avisados de hoy (cortesOfDay) también se muestran solos, aunque
// el GPS no vea nada: en la ficha de avisos, en la de las líneas que pasan
// por ellos (noticeDirections) y en la de los paraderos de esas líneas que
// quedan cerca.

import { densifyPath, distanceMeters, distanceToPathMeters, type LatLng } from '@/lib/geo';
import { chileDate, chileWallTime, shiftIsoDate } from '@/lib/chile-time';
import { clockLabel, dayLabel } from '@/lib/service-notices';
import type { OfficialNoticeItem } from '@/realtime/official-notices';
import type { Route } from '@/types/transport';

/** Lo del GPS puede empezar hasta esto antes de la hora del aviso: las calles se cortan antes (min). */
export const OFFICIAL_BEFORE_MIN = 120;
/** Y seguir hasta esto después de su fin: después es otra cosa (min). */
export const OFFICIAL_AFTER_MIN = 120;
/** Un paradero a esto o menos de un punto o una línea del aviso (m). */
export const OFFICIAL_NEAR_M = 300;

type Placed = Pick<OfficialNoticeItem, 'points' | 'lines'>;

/** Metros de un punto al aviso: a su punto o su línea más cercanos. */
export function noticeMeters(p: LatLng, notice: Placed): number {
  let best = Infinity;
  for (const point of notice.points) best = Math.min(best, distanceToPathMeters(p, [point]));
  for (const line of notice.lines) best = Math.min(best, distanceToPathMeters(p, line));
  return best;
}

/**
 * Los avisos que explican algo que el GPS ve en estos puntos (sus paraderos)
 * desde `since` hasta `until` (cuando volvieron a pasar, o ahora si sigue), el
 * más cercano primero.
 */
export function officialNoticesAt(
  points: readonly LatLng[],
  since: number,
  until: number,
  notices: readonly OfficialNoticeItem[],
): OfficialNoticeItem[] {
  if (points.length === 0) return [];
  const hits: Array<{ notice: OfficialNoticeItem; meters: number }> = [];
  for (const notice of notices) {
    if (!notice.closes || !notice.from || !notice.to) continue;
    const from = Date.parse(notice.from);
    const to = Date.parse(notice.to);
    if (since < from - OFFICIAL_BEFORE_MIN * 60_000 || since > to || until > to + OFFICIAL_AFTER_MIN * 60_000) continue;
    const meters = Math.min(...points.map((p) => noticeMeters(p, notice)));
    if (meters <= OFFICIAL_NEAR_M) hits.push({ notice, meters });
  }
  return hits.sort((a, b) => a.meters - b.meters).map((h) => h.notice);
}

/**
 * La calle del aviso como la escriben los nombres de paraderos: la primera de
 * su ficha, con «'» en vez de «´» y mayúscula tras el apóstrofo
 * («O´higgins» → «O'Higgins»), «de» y «del» en minúscula en medio y «Avenida»
 * como «Av.». Sin calle, su comuna.
 */
export function noticeStreet(notice: Pick<OfficialNoticeItem, 'streets' | 'comuna'>): string {
  const street = notice.streets[0]?.trim();
  if (!street) return notice.comuna;
  return street
    .replace(/[´’`]/g, "'")
    .replace(/\bAvenida\b/g, 'Av.')
    .replace(/'(\p{Ll})/gu, (_, c: string) => `'${c.toUpperCase()}`)
    .replace(/(?<=\S\s)(De|Del)(?=\s)/g, (w) => w.toLowerCase())
    .replace(/\s+/g, ' ');
}

/**
 * Su horario dicho desde `now`: «09:00–16:00» si es de un día (con el día si
 * no es hoy: «el domingo 20 · 08:00–14:00»; «todo el día» de 00:00 a 24:00),
 * y si dura más, «hasta el jueves 10» (o «hasta mañana a las 06:00», «hasta
 * las 06:00»). Si nadie dijo el fin (`estimatedEnd`), «desde las 10:58».
 * Vacío sin hora.
 */
export function noticeHours(notice: Pick<OfficialNoticeItem, 'from' | 'to'> & { estimatedEnd?: boolean }, now: number): string {
  if (!notice.from || !notice.to) return '';
  const from = Date.parse(notice.from);
  if (notice.estimatedEnd) {
    const day = dayLabel(from, now);
    return day === 'hoy' ? `desde las ${clockLabel(from)}` : `desde ${day} a las ${clockLabel(from)}`;
  }
  // Lo que termina a medianoche es del día anterior.
  const to = Date.parse(notice.to);
  const lastDay = chileDate(new Date(to - 1));
  if (chileDate(new Date(from)) === lastDay) {
    const allDay = clockLabel(from) === '00:00' && clockLabel(to) === '00:00';
    const hours = allDay ? 'todo el día' : `${clockLabel(from)}–${clockLabel(to).replace(/^00:00$/, '24:00')}`;
    const day = dayLabel(from, now);
    return day === 'hoy' ? hours : `${day} · ${hours}`;
  }
  const day = dayLabel(to, now);
  // Una noche: hasta la mañana siguiente, con su hora.
  if (to - from <= 24 * 3_600_000) return day === 'hoy' ? `hasta las ${clockLabel(to)}` : `hasta ${day} a las ${clockLabel(to)}`;
  return day === 'hoy' ? `hasta hoy a las ${clockLabel(to)}` : `hasta ${day}`;
}

/** Qué es: obras o trabajos en la calle, un evento (corrida, desfile) u otro corte. */
export function noticeKind(notice: Pick<OfficialNoticeItem, 'kind'>): 'obra' | 'evento' | 'otro' {
  const kind = notice.kind.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  if (/trabajo|obra|faena|poda/.test(kind)) return 'obra';
  if (/evento|actividad|deport|desfile|corrida/.test(kind)) return 'evento';
  return 'otro';
}

/** Una micro a esto o menos de la calle cortada va por ella (m): el trazado y la calle del aviso no calzan al metro. */
export const CORTE_STREET_M = 25;
/** Y la recorre al menos esto (m), o el 60 % de la calle si es más corta: una línea que solo la cruza en una esquina no pasa por el corte. */
export const CORTE_ALONG_M = 60;
/** A esto o menos de un lugar suelto del aviso, uno que no está en su calle (m). */
export const CORTE_POINT_M = 40;
/** Cada cuánto se mira la calle cortada (m). */
const CORTE_STEP_M = 10;

/** Si corta una calle y dice desde y hasta cuándo: lo demás (un choque en X) no se muestra solo. */
const isCorte = (notice: OfficialNoticeItem): boolean => notice.closes && notice.blocks && notice.from != null && notice.to != null;

/**
 * Los cortes avisados de hoy que no terminaron: cortan el tránsito, dicen
 * desde y hasta cuándo y empiezan antes de que termine el día en Chile (uno
 * de varios días, mientras dura). El que empieza antes, primero.
 */
export function cortesOfDay(notices: readonly OfficialNoticeItem[], now: number): OfficialNoticeItem[] {
  const tomorrow = chileWallTime(shiftIsoDate(chileDate(new Date(now)), 1), 0).getTime();
  return notices
    .filter((n) => isCorte(n) && Date.parse(n.to!) > now && Date.parse(n.from!) < tomorrow)
    .sort((a, b) => Date.parse(a.from!) - Date.parse(b.from!) || a.id.localeCompare(b.id));
}

/** Si rige ahora o empieza dentro de OFFICIAL_BEFORE_MIN: lo que cuenta el chip del mapa (las calles se cortan antes). */
export function corteSoon(notice: Pick<OfficialNoticeItem, 'from' | 'to'>, now: number): boolean {
  if (!notice.from || !notice.to) return false;
  return Date.parse(notice.from) - OFFICIAL_BEFORE_MIN * 60_000 <= now && now < Date.parse(notice.to);
}

/** Un sentido de una línea que pasa por un corte. */
export interface CorteDirection {
  routeId: string;
  directionId: 0 | 1;
}

type Segment = [LatLng, LatLng];

/** El lado de las celdas donde se buscan los trozos de un trazado cerca de un punto (m). */
const GRID_M = 50;

/**
 * Para buscar rápido los trozos de un trazado a `margin` o menos de un punto:
 * cada trozo va en las celdas que toca su caja agrandada en `margin`, así que
 * los que están cerca de un punto están en la celda del punto.
 */
function segmentGrid(segments: readonly Segment[], margin: number, lat: number): (p: LatLng) => readonly Segment[] {
  const mLng = 111_320 * Math.cos((lat * Math.PI) / 180);
  const cellLat = GRID_M / 111_320;
  const cellLng = GRID_M / mLng;
  const grid = new Map<string, Segment[]>();
  for (const segment of segments) {
    const [a, b] = segment;
    const i0 = Math.floor((Math.min(a[0], b[0]) - margin / 111_320) / cellLat);
    const i1 = Math.floor((Math.max(a[0], b[0]) + margin / 111_320) / cellLat);
    const j0 = Math.floor((Math.min(a[1], b[1]) - margin / mLng) / cellLng);
    const j1 = Math.floor((Math.max(a[1], b[1]) + margin / mLng) / cellLng);
    for (let i = i0; i <= i1; i++) {
      for (let j = j0; j <= j1; j++) {
        const key = `${i},${j}`;
        const list = grid.get(key);
        if (list) list.push(segment);
        else grid.set(key, [segment]);
      }
    }
  }
  return (p) => grid.get(`${Math.floor(p[0] / cellLat)},${Math.floor(p[1] / cellLng)}`) ?? [];
}

/** Una calle cortada mirada cada CORTE_STEP_M, con lo recorrido hasta cada punto. */
interface SampledStreet {
  points: LatLng[];
  along: number[];
}

function sampleStreet(street: readonly LatLng[]): SampledStreet {
  const points = densifyPath([...street], CORTE_STEP_M);
  const along = [0];
  for (let i = 1; i < points.length; i++) along.push(along[i - 1] + distanceMeters(points[i - 1], points[i]));
  return { points, along };
}

/**
 * Si un trazado recorre una calle cortada: sus puntos a CORTE_STREET_M o
 * menos del trazado se extienden a lo largo de la calle por CORTE_ALONG_M o
 * más (o el 60 % de la calle si es más corta). Uno que la cruza solo la toca
 * en un trecho de unos 2 × CORTE_STREET_M.
 */
function runsAlong(street: SampledStreet, near: (p: LatLng, meters: number) => boolean): boolean {
  let first = Infinity;
  let last = -Infinity;
  street.points.forEach((p, i) => {
    if (!near(p, CORTE_STREET_M)) return;
    first = Math.min(first, street.along[i]);
    last = Math.max(last, street.along[i]);
  });
  return last - first >= Math.min(CORTE_ALONG_M, 0.6 * street.along[street.along.length - 1]);
}

/**
 * Los sentidos de las micros que pasan por un corte: los que recorren una
 * calle cortada (runsAlong) y los que pasan a CORTE_POINT_M o menos de uno de
 * sus lugares sueltos (los que no quedan en una de sus calles: las esquinas
 * de la calle cortada son sus puntas). Sin lugar, ninguno. En la poda de
 * Abdón Cifuentes (dos puntos, sin calle): 14 sentidos de 7 líneas, entre
 * ellos los 7 que el GPS vio desviarse ese sábado.
 */
export function noticeDirections(notice: Pick<OfficialNoticeItem, 'points' | 'lines'>, routes: readonly Route[]): CorteDirection[] {
  const streets = notice.lines.filter((line) => line.length > 1);
  const loose = notice.points.filter((p) => !streets.some((line) => distanceToPathMeters(p, line) <= CORTE_STREET_M));
  const all = [...streets.flat(), ...loose];
  if (all.length === 0) return [];
  const sampled = streets.map(sampleStreet);
  // Solo los trozos de cada trazado que caen cerca del aviso: un trazado tiene miles de puntos.
  const margin = Math.max(CORTE_STREET_M, CORTE_POINT_M);
  const lats = all.map((p) => p[0]);
  const lngs = all.map((p) => p[1]);
  const dLat = margin / 111_320;
  const dLng = margin / (111_320 * Math.cos((lats[0] * Math.PI) / 180));
  const south = Math.min(...lats) - dLat;
  const north = Math.max(...lats) + dLat;
  const west = Math.min(...lngs) - dLng;
  const east = Math.max(...lngs) + dLng;
  const out: CorteDirection[] = [];
  for (const route of routes) {
    // El Biotrén no pasa por las calles.
    if (route.type !== 'micro') continue;
    for (const direction of route.directions ?? []) {
      const path = direction.path;
      const segments: Segment[] = [];
      for (let i = 1; i < path.length; i++) {
        const [a, b] = [path[i - 1], path[i]];
        if (Math.max(a[0], b[0]) < south || Math.min(a[0], b[0]) > north || Math.max(a[1], b[1]) < west || Math.min(a[1], b[1]) > east) continue;
        segments.push([
          [a[0], a[1]],
          [b[0], b[1]],
        ]);
      }
      if (segments.length === 0) continue;
      const cell = segmentGrid(segments, margin, lats[0]);
      const near = (p: LatLng, meters: number) => cell(p).some((segment) => distanceToPathMeters(p, segment) <= meters);
      if (sampled.some((street) => runsAlong(street, near)) || loose.some((p) => near(p, CORTE_POINT_M))) {
        out.push({ routeId: route.id, directionId: direction.directionId });
      }
    }
  }
  return out;
}
