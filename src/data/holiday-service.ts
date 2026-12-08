// Cómo corre cada línea en un festivo (CHILE_HOLIDAYS, src/lib/chile-time.ts),
// en un solo lugar, y la frase que lo cuenta en las fichas:
// - Las micros de Transapp, como el domingo (calendar_dates de su GTFS;
//   `runsSundayOnHolidays`, bus-feeds.ts). La 201, con la lista de los
//   festivos del operador (operator-timetables.ts).
// - El Biotrén, según EFE Sur: la L1 solo con el Tren Laja–Talcahuano, como
//   el domingo, y la L2 sin trenes (`BIOTREN_HOLIDAY`, static-service-patterns.ts).
// - La 302 y la 304 (GTFS de la DTPR, sin `calendar_dates`): ninguna fuente
//   dice cómo corren, así que siguen con su día y la ficha lo avisa.
// - Los rurales subsidiados corren como su día de la semana: sus bases dicen
//   que los días de operación «incluyen los días festivos» (rural-schedule.ts).

import { routeFeed, runsSundayOnHolidays } from '@/data/bus-feeds';
import { BIOTREN_HOLIDAY } from '@/data/static-service-patterns';
import type { Route } from '@/types/transport';

/**
 * En un festivo, la línea sale como el domingo, no corre, sigue con su día
 * de la semana (con fuente) o sigue con su día porque no hay dato.
 */
export type HolidayService = 'sunday' | 'none' | 'own-day' | 'unknown';

type HolidayRoute = Pick<Route, 'id' | 'code' | 'type'>;

export function holidayServiceOf(route: HolidayRoute): HolidayService {
  if (route.type === 'biotren') return BIOTREN_HOLIDAY[route.id] ?? 'unknown';
  if (runsSundayOnHolidays(route)) return 'sunday';
  if (route.id.startsWith('gtfs-route-') && routeFeed(route) === 'dtpr') return 'unknown';
  return 'own-day';
}

/**
 * Frase de un festivo para la ficha de la línea, o null donde la etiqueta
 * «hoy, martes festivo» ya basta (las micros de Transapp, que salen como el
 * domingo y lo dicen en su horario). `dayName`: el día de la semana de hoy.
 */
export function holidayNoteOf(route: HolidayRoute, dayName: string): string | null {
  const service = holidayServiceOf(route);
  if (route.type === 'biotren') {
    if (service === 'none') return `Hoy es festivo: la ${route.code} no corre (EFE Sur no hace servicio en feriados).`;
    if (service === 'sunday')
      return `Hoy es festivo: el Biotrén no hace servicio y en la ${route.code} solo salen los Tren Laja–Talcahuano, como el domingo.`;
  }
  if (service === 'unknown')
    return `Hoy es festivo y ninguna fuente dice cómo corre la ${route.code} en festivo: se muestra su horario de un ${dayName}.`;
  return null;
}

/**
 * Frase de un festivo para la ficha de un paradero o estación con estas
 * líneas, o null si ninguna la necesita: una por línea que no corre o que
 * sale distinto, juntas en una sola oración.
 */
export function stopHolidayNoteOf(routes: readonly HolidayRoute[], dayName: string): string | null {
  const notes = routes.flatMap((route) => {
    const note = holidayNoteOf(route, dayName);
    return note ? [{ route, service: holidayServiceOf(route) }] : [];
  });
  if (notes.length === 0) return null;
  const codes = (service: HolidayService) =>
    joinCodes(notes.filter((n) => n.service === service).map((n) => n.route.code));
  const parts: string[] = [];
  const none = codes('none');
  const sunday = codes('sunday');
  const unknown = codes('unknown');
  if (none) parts.push(`la ${none} no corre`);
  if (sunday) parts.push(`en la ${sunday} solo salen los Tren Laja–Talcahuano, como el domingo`);
  if (unknown) parts.push(`no hay dato de cómo corre la ${unknown}: va su horario de un ${dayName}`);
  return `Hoy es festivo: ${parts.join('; ')}.`;
}

function joinCodes(codes: readonly string[]): string {
  if (codes.length <= 1) return codes[0] ?? '';
  return `${codes.slice(0, -1).join(', ')} y la ${codes[codes.length - 1]}`;
}
