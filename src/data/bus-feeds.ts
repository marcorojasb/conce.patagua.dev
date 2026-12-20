// De dónde sale cada dato de las micros (scripts/sync-gtfs-official.ts): la
// red vigente (líneas, recorridos, paraderos y horario de servicio) de la
// copia fija del GTFS que publica la app Transapp; la frecuencia, del programa
// de 2025 del GTFS oficial de la DTPR, que no trae las líneas nuevas. La 302 y
// la 304 (Coronel–Lota), que Transapp no trae, siguen enteras de la DTPR.

import { GTFS_CONCEPCION_SOURCE as SOURCE } from '@/data/gtfs-stops.generated';
import { formatIsoDate } from '@/lib/chile-time';
import type { Route } from '@/types/transport';

/** Día de la copia del GTFS de Transapp ("8-12-2026"). */
export const NETWORK_COPY_DATE = formatIsoDate(SOURCE.network.fetchedAt.slice(0, 10));
/** Desde cuándo rige la red del GTFS de Transapp ("1-09-2026"). */
export const NETWORK_SINCE = formatIsoDate(SOURCE.network.calendarStart);

// La DTPR versiona como "Gran Concepción20250228": la fecha del programa va al final.
const programMatch = /(\d{4})(\d{2})(\d{2})\s*$/.exec(SOURCE.program.feedVersion ?? '');
/** Fecha del programa de la DTPR ("28-02-2025"), o null si la versión no la trae. */
export const PROGRAM_DATE = programMatch ? formatIsoDate(`${programMatch[1]}-${programMatch[2]}-${programMatch[3]}`) : null;
export const PROGRAM_VERSION = SOURCE.program.feedVersion;
export const PROGRAM_URL = SOURCE.program.url;
/** Fin del calendario declarado del programa de la DTPR (ISO). */
export const PROGRAM_END = SOURCE.program.feedEndDate;

const DTPR_ROUTES: ReadonlySet<string> = new Set(SOURCE.dtprRoutes);
const WITHOUT_PROGRAM: ReadonlySet<string> = new Set(SOURCE.withoutProgram);

/** De qué GTFS sale el recorrido: el de Transapp o, la 302 y la 304, el de la DTPR. */
export function routeFeed(route: Pick<Route, 'code'>): 'transapp' | 'dtpr' {
  return DTPR_ROUTES.has(route.code) ? 'dtpr' : 'transapp';
}

/** La línea tiene frecuencia del programa de la DTPR (las nuevas de 2026 no). */
export function routeHasProgram(route: Pick<Route, 'code'>): boolean {
  return !WITHOUT_PROGRAM.has(route.code);
}

/** Cita corta de lo que dibuja el visor de un recorrido de micro: trazado y paraderos. */
export function routeTraceSource(route: Pick<Route, 'code'>): string {
  return routeFeed(route) === 'dtpr'
    ? PROGRAM_DATE
      ? `GTFS de la DTPR del ${PROGRAM_DATE}`
      : 'GTFS de la DTPR'
    : `GTFS de Transapp del ${NETWORK_COPY_DATE}`;
}

/**
 * Transapp corre los festivos con el horario del domingo: los
 * `calendar_dates` de su GTFS cambian el servicio L por el D en cada uno. Sus
 * líneas van así en todo el visor (barra, mapa, fichas y micros estimadas).
 * La 302 y la 304 salen de la DTPR, cuyo calendario no dice nada de los
 * festivos: siguen con su día de la semana (holiday-service.ts lo avisa en
 * la ficha). Qué día es festivo
 * lo dice `CHILE_HOLIDAYS` (src/lib/chile-time.ts), no la lista de Transapp,
 * que no corre San Pedro y San Pablo al lunes ni trae Pueblos Indígenas.
 */
export function runsSundayOnHolidays(route: Pick<Route, 'id' | 'code'>): boolean {
  return route.id.startsWith('gtfs-route-') && routeFeed(route) === 'transapp';
}

/** Domingo (0 = lunes): el día del programa que vale en un festivo para las líneas de Transapp. */
export const HOLIDAY_PROGRAM_DAY = 6;

/** Día del programa con que sale el recorrido un día de la semana, festivo o no. */
export function programDayOf(route: Pick<Route, 'id' | 'code'>, day: number, holiday: boolean): number {
  return holiday && runsSundayOnHolidays(route) ? HOLIDAY_PROGRAM_DAY : day;
}
