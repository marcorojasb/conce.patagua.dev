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
 * Frase corta de un festivo para la ficha de la línea (la línea ya va en la
 * cabecera), o null donde la etiqueta «hoy, martes festivo» ya basta (las
 * micros de Transapp, que salen como el domingo y lo dicen en su horario).
 * `dayName`: el día de la semana de hoy.
 */
export function holidayNoteOf(route: HolidayRoute, dayName: string): string | null {
  const service = holidayServiceOf(route);
  if (route.type === 'biotren') {
    if (service === 'none') return 'Festivo: no corre, EFE Sur no hace servicio en feriados.';
    if (service === 'sunday') return 'Festivo: como el domingo, solo los Tren Laja–Talcahuano.';
  }
  if (service === 'unknown') return `Festivo sin dato de la fuente: va su horario de un ${dayName}.`;
  return null;
}

/** Líneas de un paradero que un festivo cambian igual, con lo que les pasa. */
export interface StopHolidayGroup<R extends HolidayRoute> {
  service: Exclude<HolidayService, 'own-day'>;
  routes: R[];
  /** Lo que les pasa, sin nombrarlas: la ficha pone sus insignias delante. */
  text: string;
}

/**
 * Lo que cambia un festivo en un paradero o estación con estas líneas: un
 * grupo por lo que les pasa (no corre, como el domingo, sin dato), o vacío
 * si ninguna lo necesita.
 */
export function stopHolidayGroupsOf<R extends HolidayRoute>(
  routes: readonly R[],
  dayName: string,
): StopHolidayGroup<R>[] {
  const texts: Record<StopHolidayGroup<R>['service'], string> = {
    none: 'no corre',
    sunday: 'solo Tren Laja–Talcahuano, como el domingo',
    unknown: `sin dato: horario de un ${dayName}`,
  };
  return (['none', 'sunday', 'unknown'] as const).flatMap((service) => {
    const group = routes.filter((route) => holidayNoteOf(route, dayName) !== null && holidayServiceOf(route) === service);
    return group.length > 0 ? [{ service, routes: group, text: texts[service] }] : [];
  });
}
