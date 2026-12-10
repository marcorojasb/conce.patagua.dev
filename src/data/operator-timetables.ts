// Salidas que vende el operador cuando el GTFS solo trae un programa a
// intervalo fijo (ver src/lib/schedule-program.ts).
//
// La 201 (Transportes Santa Juana, servicio «Ejecutivo», $1.000): lista de
// salidas a la venta en kupos.cl, leída de las páginas HTML públicas, sin API.
// La página muestra solo el día de la consulta: la del miércoles 25-11-2026
// (igual el jueves 3-12-2026) vale de lunes a viernes, la del sábado
// 5-12-2026 los sábados y la del domingo 6-12-2026 los domingos y festivos: la
// del martes festivo 8-12-2026 trajo las mismas salidas que el domingo
// (`holidays`). No dice qué salidas hacen los buses con acceso universal (los
// «201 AU», que el visor junta con la 201). La página de la empresa en kupos.cl
// (/es/pasajes/bus/transportes-santa-juana) dice que desde Santa Juana la
// primera sale a las 05:30, pero la lista del día empieza a las 06:30: la
// página lista solo lo que sigue a la venta cuando se genera (de madrugada),
// así que pueden faltar las primeras (docs/research/kupos-201-2026-12-03.md).
// Reemplaza las 275 + 229 salidas del programa GTFS (con las de la 201-AU) en
// día hábil, que pedirían 86 micros en ruta a la vez para una flota de 23.
//
// Imports relativos y solo de tipo: data-quality.ts carga este archivo con
// Node, sin el alias "@/".
import type { ScheduledTrip } from '../types/transport.ts';
import type { StaticServiceDay } from './static-service-patterns.ts';

export interface OperatorTimetable {
  /** Sentido del GTFS cuyas salidas reemplaza esos días: "<routeId>#<directionId>". */
  scheduleKey: string;
  /** "201 → Concepción, sábado": fuentes de la ficha, pruebas y calidad de datos. */
  label: string;
  /** De dónde salen, como lo nombra el operador ("Santa Juana"): la ficha de paradero lo muestra. */
  origin: string;
  /** Días de la semana en que vale, cuando no son festivo. */
  days: readonly StaticServiceDay[];
  /**
   * También vale los festivos, caigan el día que caigan (CHILE_HOLIDAYS): una
   * sola por sentido. Un sentido sin lista de festivo vuelve al programa del
   * GTFS ese día.
   */
  holidays?: true;
  /** [salidaMin, duraciónMin] ordenadas por salida, tal como las publica el operador. */
  trips: readonly ScheduledTrip[];
  sourceLabel: string;
  /** Pie del tablero de salidas de la ficha: fuente, fecha y lo que la lista no asegura, en una línea. */
  boardSourceLabel: string;
  sourceUrl: string;
  note: string;
}

function min(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

/** "06:30 06:40 …" con la duración de casi todas y las salidas que duran otra cosa. */
function departures(list: string, durationMin: number, exceptions: Record<string, number> = {}): ScheduledTrip[] {
  return list
    .trim()
    .split(/\s+/)
    .map((hhmm): ScheduledTrip => [min(hhmm), exceptions[hhmm] ?? durationMin]);
}

const KUPOS_SOURCE_LABEL = 'Transportes Santa Juana · salidas a la venta en kupos.cl (25 nov 2026)';
// El pie del tablero, uno para los dos sentidos: quién, de dónde, de cuándo y
// lo que cambia el viaje (desde Santa Juana pueden faltar las primeras). El
// resto (el 05:30 de la empresa, que no distingue el acceso universal y qué
// días vale) lo dice la nota de «Sobre estos datos».
const KUPOS_BOARD_SOURCE_LABEL = 'Transportes Santa Juana · kupos.cl · 25 nov 2026 · pueden faltar las primeras desde Santa Juana';
const KUPOS_NOTE =
  'Lista de venta del operador del miércoles 25 nov 2026, igual el jueves 3 dic 2026: el visor la usa de lunes a viernes. No dice qué salidas hacen los buses con acceso universal (201 AU). La página de la empresa en kupos.cl (/es/pasajes/bus/transportes-santa-juana) dice que desde Santa Juana la primera sale a las 05:30, pero la lista del día empieza a las 06:30: puede que falten las primeras.';

// La página desde Santa Juana se generó a las 06:12, con la de 06:30 ya agotada:
// pueden faltar salidas anteriores. La de Concepción, a las 03:59, está completa.
const KUPOS_SATURDAY_SOURCE_LABEL = 'Transportes Santa Juana · salidas a la venta en kupos.cl (5 dic 2026)';
const KUPOS_SATURDAY_BOARD_SOURCE_LABEL = 'Transportes Santa Juana · kupos.cl · 5 dic 2026 · pueden faltar las primeras desde Santa Juana';
const KUPOS_SATURDAY_NOTE =
  'Lista de venta del operador del sábado 5 dic 2026: el visor la usa los sábados. No dice qué salidas hacen los buses con acceso universal (201 AU). La página desde Santa Juana se generó a las 06:12, así que puede que falten salidas antes de las 06:30.';

// Igual que el sábado: la página desde Santa Juana se generó a las 06:12 y la de
// Concepción, a las 03:57. La del martes festivo 8-12-2026 trajo las mismas
// salidas desde Concepción (21 de 21, página de las 04:01) y desde Santa Juana
// las mismas sin la de 06:30 (página de las 06:19, cuando ya pudo haber
// salido de la venta): vale también los festivos.
const KUPOS_SUNDAY_SOURCE_LABEL = 'Transportes Santa Juana · salidas a la venta en kupos.cl (6 dic 2026 y 8 dic 2026)';
const KUPOS_SUNDAY_BOARD_SOURCE_LABEL = 'Transportes Santa Juana · kupos.cl · 6 dic 2026 · pueden faltar las primeras desde Santa Juana';
const KUPOS_SUNDAY_NOTE =
  'Lista de venta del operador del domingo 6 dic 2026, igual el martes festivo 8 dic 2026: el visor la usa los domingos y los festivos. No dice qué salidas hacen los buses con acceso universal (201 AU). La página desde Santa Juana se generó a las 06:12 (el festivo, a las 06:19, ya sin la de 06:30), así que puede que falten salidas antes de las 06:30.';

export const OPERATOR_TIMETABLES: readonly OperatorTimetable[] = [
  {
    scheduleKey: 'gtfs-route-949#0',
    label: '201 → Concepción, lun–vie',
    origin: 'Santa Juana',
    days: ['weekday'],
    // 1 h 54 min; la de 07:01, 2 h 23 min.
    trips: departures(
      '06:30 06:40 06:50 07:01 07:10 07:15 07:30 07:45 07:50 08:01 08:10 08:20 08:35 08:55 09:10 09:20 09:40 ' +
        '10:01 10:20 10:40 11:01 11:20 11:40 12:01 12:10 12:20 12:40 13:00 13:20 13:40 14:01 14:30 14:45 15:00 ' +
        '15:15 15:30 15:45 16:01 16:10 16:20 16:40 17:01 17:10 17:20 17:40 18:05 18:15 18:30 19:15 19:30 20:05 ' +
        '21:05 22:01',
      114,
      { '07:01': 143 },
    ),
    sourceLabel: KUPOS_SOURCE_LABEL,
    boardSourceLabel: KUPOS_BOARD_SOURCE_LABEL,
    sourceUrl: 'https://kupos.cl/en/bus/tickets/santa-juana/concepcion',
    note: KUPOS_NOTE,
  },
  {
    scheduleKey: 'gtfs-route-949#1',
    label: '201 → Santa Juana, lun–vie',
    origin: 'Concepción',
    days: ['weekday'],
    // 1 h 57 min; la de 13:20, 2 h.
    trips: departures(
      '06:15 06:40 07:01 07:15 07:30 07:45 08:01 08:20 08:40 09:01 09:15 09:30 09:45 10:01 10:15 10:30 10:45 ' +
        '11:01 11:20 11:40 12:01 12:15 12:30 13:01 13:20 13:40 14:01 14:10 14:20 14:40 15:01 15:10 15:20 15:40 ' +
        '16:01 16:15 16:30 16:45 16:50 17:01 17:05 17:20 17:30 17:35 17:45 18:01 18:10 18:15 18:30 18:40 18:50 ' +
        '19:01 19:20 19:40 20:01 20:25 21:01 21:30 22:05 23:05',
      117,
      { '13:20': 120 },
    ),
    sourceLabel: KUPOS_SOURCE_LABEL,
    boardSourceLabel: KUPOS_BOARD_SOURCE_LABEL,
    sourceUrl: 'https://kupos.cl/en/bus/tickets/concepcion/santa-juana',
    note: KUPOS_NOTE,
  },
  {
    scheduleKey: 'gtfs-route-949#0',
    label: '201 → Concepción, sábado',
    origin: 'Santa Juana',
    days: ['saturday'],
    // 1 h 54 min todas.
    trips: departures(
      '06:30 07:01 07:30 08:02 08:30 09:01 09:30 10:01 10:20 10:40 11:02 11:30 12:01 12:30 13:02 13:30 14:01 ' +
        '14:20 14:40 15:01 15:20 15:40 16:02 16:30 17:02 17:30 18:02 18:30 19:01 19:30 20:01 20:30 21:02',
      114,
    ),
    sourceLabel: KUPOS_SATURDAY_SOURCE_LABEL,
    boardSourceLabel: KUPOS_SATURDAY_BOARD_SOURCE_LABEL,
    sourceUrl: 'https://kupos.cl/en/bus/tickets/santa-juana/concepcion',
    note: KUPOS_SATURDAY_NOTE,
  },
  {
    scheduleKey: 'gtfs-route-949#1',
    label: '201 → Santa Juana, sábado',
    origin: 'Concepción',
    days: ['saturday'],
    // 1 h 57 min todas.
    trips: departures(
      '07:30 08:01 08:30 09:02 09:30 10:02 10:30 11:01 11:30 12:01 12:20 12:40 13:02 13:30 14:02 14:30 15:02 ' +
        '15:30 16:02 16:20 16:40 17:01 17:20 17:40 18:02 18:30 19:02 19:30 20:02 20:30 21:02 21:30 22:02 23:02',
      117,
    ),
    sourceLabel: KUPOS_SATURDAY_SOURCE_LABEL,
    boardSourceLabel: KUPOS_SATURDAY_BOARD_SOURCE_LABEL,
    sourceUrl: 'https://kupos.cl/en/bus/tickets/concepcion/santa-juana',
    note: KUPOS_SATURDAY_NOTE,
  },
  {
    scheduleKey: 'gtfs-route-949#0',
    label: '201 → Concepción, domingo y festivos',
    origin: 'Santa Juana',
    days: ['sunday'],
    holidays: true,
    // 1 h 54 min todas.
    trips: departures(
      '06:30 07:30 08:30 09:30 10:30 11:30 12:01 12:30 13:30 14:01 14:30 15:30 16:01 16:30 17:30 18:01 18:30 ' +
        '19:30 20:30 20:45',
      114,
    ),
    sourceLabel: KUPOS_SUNDAY_SOURCE_LABEL,
    boardSourceLabel: KUPOS_SUNDAY_BOARD_SOURCE_LABEL,
    sourceUrl: 'https://kupos.cl/en/bus/tickets/santa-juana/concepcion',
    note: KUPOS_SUNDAY_NOTE,
  },
  {
    scheduleKey: 'gtfs-route-949#1',
    label: '201 → Santa Juana, domingo y festivos',
    origin: 'Concepción',
    days: ['sunday'],
    holidays: true,
    // 1 h 57 min todas.
    trips: departures(
      '07:45 08:30 09:30 10:01 10:30 11:30 12:30 13:30 14:01 14:30 15:30 16:01 16:30 17:30 18:01 18:30 19:30 ' +
        '20:01 20:30 21:30 22:30',
      117,
    ),
    sourceLabel: KUPOS_SUNDAY_SOURCE_LABEL,
    boardSourceLabel: KUPOS_SUNDAY_BOARD_SOURCE_LABEL,
    sourceUrl: 'https://kupos.cl/en/bus/tickets/concepcion/santa-juana',
    note: KUPOS_SUNDAY_NOTE,
  },
];

export function operatorTimetablesOfRoute(routeId: string): OperatorTimetable[] {
  return OPERATOR_TIMETABLES.filter((timetable) => timetable.scheduleKey.startsWith(`${routeId}#`));
}

/** La lista vale ese día: en festivo, solo la de los festivos; si no, la de su tipo de día. */
export function operatorListRuns(timetable: OperatorTimetable, day: StaticServiceDay, holiday: boolean): boolean {
  return holiday ? timetable.holidays === true : timetable.days.includes(day);
}
