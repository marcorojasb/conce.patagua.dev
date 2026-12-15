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

import { distanceToPathMeters, type LatLng } from '@/lib/geo';
import { chileDate } from '@/lib/chile-time';
import { clockLabel, dayLabel } from '@/lib/service-notices';
import type { OfficialNoticeItem } from '@/realtime/official-notices';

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
 * no es hoy: «el domingo 20 · 08:00–14:00»), y si dura más, «hasta el jueves
 * 10» (o «hasta mañana a las 06:00», «hasta las 06:00»). Vacío sin hora.
 */
export function noticeHours(notice: Pick<OfficialNoticeItem, 'from' | 'to'>, now: number): string {
  if (!notice.from || !notice.to) return '';
  const from = Date.parse(notice.from);
  // Lo que termina a medianoche es del día anterior.
  const to = Date.parse(notice.to);
  const lastDay = chileDate(new Date(to - 1));
  if (chileDate(new Date(from)) === lastDay) {
    const hours = `${clockLabel(from)}–${clockLabel(to).replace(/^00:00$/, '24:00')}`;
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
