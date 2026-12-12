// Índice de horarios por clave de simulación (`<routeId>#<directionId>` o id
// de patrón) que comparten la ficha de recorrido, las micros estimadas del mapa y
// el fondo de pantalla. El GTFS se carga en un chunk aparte (cientos de KB) y
// recibe encima las listas del operador (la 201, cada día la suya); la ficha
// lo muestra tal cual y la simulación además lo ralea por flota. En un feriado
// (`scheduleIndexWithHolidays`) las líneas de Transapp van con el programa del
// domingo y las claves con lista del operador, con la de los festivos (la del
// domingo en la 201) o, si no la tienen, con ese programa, como en la ficha de
// paradero; los patrones del Biotrén, con BIOTREN_HOLIDAY (la L1 como el
// domingo, la L2 sin trenes).

import { HOLIDAY_PROGRAM_DAY, runsSundayOnHolidays } from '@/data/bus-feeds';
import { KNOWN_FLEETS, type KnownFleet } from '@/data/fleets';
import { OPERATOR_TIMETABLES, type OperatorTimetable } from '@/data/operator-timetables';
import { capToFleet } from '@/lib/schedule-program';
import { DAY_INDEXES, STATIC_HOLIDAY_SCHEDULES, STATIC_ROUTE_SCHEDULES } from '@/realtime/static-service-schedules';
import type { RouteSchedule, ScheduledTrip } from '@/types/transport';

/**
 * Copia del índice GTFS con los días que reemplaza cada lista del operador
 * (tuplas y arreglos nuevos; no muta). Si la clave no existe, la ignora: la
 * calidad de datos la reporta como error.
 */
export function withOperatorTimetables(
  gtfs: Readonly<Record<string, RouteSchedule>>,
  timetables: readonly OperatorTimetable[] = OPERATOR_TIMETABLES,
): Record<string, RouteSchedule> {
  const index: Record<string, RouteSchedule> = { ...gtfs };
  for (const timetable of timetables) {
    const current = index[timetable.scheduleKey];
    if (!current) continue;
    const schedule = [...current] as RouteSchedule;
    for (const day of timetable.days) {
      for (const dayIndex of DAY_INDEXES[day]) {
        schedule[dayIndex] = timetable.trips.map(([start, duration]): ScheduledTrip => [start, duration]);
      }
    }
    index[timetable.scheduleKey] = schedule;
  }
  return index;
}

/**
 * Copia del índice donde los sentidos de cada flota conocida (claves
 * "<routeId>#<n>" cuyo routeId está en fleet.routeIds) pasan por
 * capToFleet(…, fleet.buses).
 */
export function capToKnownFleets(
  index: Readonly<Record<string, RouteSchedule>>,
  fleets: readonly KnownFleet[] = KNOWN_FLEETS,
): Record<string, RouteSchedule> {
  const capped: Record<string, RouteSchedule> = { ...index };
  for (const fleet of fleets) {
    const keys = Object.keys(index).filter((key) => {
      const hash = key.lastIndexOf('#');
      return hash > 0 && fleet.routeIds.includes(key.slice(0, hash));
    });
    if (keys.length === 0) continue;
    const schedules = capToFleet(
      keys.map((key) => index[key]),
      fleet.buses,
    );
    keys.forEach((key, i) => {
      capped[key] = schedules[i];
    });
  }
  return capped;
}

/**
 * Lo que vale en un feriado, todos los días de la semana, en cada sentido que
 * en festivo no sigue su día: en las líneas que lo corren como domingo
 * (`sundayOnHolidays`, las de Transapp), el programa del domingo; en los que
 * tienen lista del operador, su lista de los festivos (`holidays`) o, si no
 * tiene, ese programa (el del domingo o, fuera de Transapp, el de cada día).
 * Los demás no se guardan: en festivo siguen con su día.
 */
export function holidaySchedulesOf(
  gtfs: Readonly<Record<string, RouteSchedule>>,
  sundayOnHolidays: (routeId: string) => boolean,
  timetables: readonly OperatorTimetable[] = OPERATOR_TIMETABLES,
): Record<string, RouteSchedule> {
  const schedules: Record<string, RouteSchedule> = {};
  for (const [key, schedule] of Object.entries(gtfs)) {
    const hash = key.lastIndexOf('#');
    if (hash > 0 && sundayOnHolidays(key.slice(0, hash))) {
      const sunday = schedule[HOLIDAY_PROGRAM_DAY];
      schedules[key] = [sunday, sunday, sunday, sunday, sunday, sunday, sunday];
    }
  }
  const listed = new Set<string>();
  for (const { scheduleKey } of timetables) {
    if (!gtfs[scheduleKey] || listed.has(scheduleKey)) continue;
    listed.add(scheduleKey);
    const list = timetables.find((t) => t.scheduleKey === scheduleKey && t.holidays);
    if (!list) {
      schedules[scheduleKey] ??= gtfs[scheduleKey];
      continue;
    }
    const day = () => list.trips.map(([start, duration]): ScheduledTrip => [start, duration]);
    schedules[scheduleKey] = [day(), day(), day(), day(), day(), day(), day()];
  }
  return schedules;
}

/**
 * El índice tal como vale en una semana alrededor de hoy: en los días de la
 * semana que son feriado (`holidayWeekdaysAround`), las claves de
 * `holidaySchedules` van con lo de ese día en él. Sin feriados devuelve
 * `index` mismo; no muta nada.
 */
export function scheduleIndexWithHolidays(
  index: Readonly<Record<string, RouteSchedule>>,
  holidaySchedules: Readonly<Record<string, RouteSchedule>>,
  holidayWeekdays: readonly number[],
): Readonly<Record<string, RouteSchedule>> {
  if (holidayWeekdays.length === 0) return index;
  const out: Record<string, RouteSchedule> = { ...index };
  for (const [key, holidaySchedule] of Object.entries(holidaySchedules)) {
    const current = index[key];
    if (!current) continue;
    const schedule = [...current] as RouteSchedule;
    for (const day of holidayWeekdays) schedule[day] = holidaySchedule[day];
    out[key] = schedule;
  }
  return out;
}

let indexPromise: Promise<Record<string, RouteSchedule>> | null = null;
let holidayPromise: Promise<Record<string, RouteSchedule>> | null = null;

/**
 * Un solo import() del chunk de horarios GTFS, compartido:
 * { ...withOperatorTimetables(gtfs.ROUTE_DIRECTION_SCHEDULES), ...STATIC_ROUTE_SCHEDULES }.
 * Si falla, se olvida la promesa para poder reintentar.
 */
export function loadScheduleIndex(): Promise<Record<string, RouteSchedule>> {
  indexPromise ??= import('@/data/gtfs-schedule.generated').then(
    (gtfs) => ({
      ...withOperatorTimetables(gtfs.ROUTE_DIRECTION_SCHEDULES),
      ...STATIC_ROUTE_SCHEDULES,
    }),
    (err: unknown) => {
      indexPromise = null;
      throw err;
    },
  );
  return indexPromise;
}

/**
 * `holidaySchedulesOf` del mismo chunk, con las líneas que en festivo van
 * como domingo según el chunk de recorridos (el que routes.ts ya carga al
 * iniciar); si falla, se olvida la promesa para poder reintentar.
 */
export function loadHolidaySchedules(): Promise<Record<string, RouteSchedule>> {
  holidayPromise ??= Promise.all([
    import('@/data/gtfs-schedule.generated'),
    import('@/data/gtfs-bus-routes.generated'),
  ]).then(
    ([gtfs, { GTFS_BUS_ROUTES }]) => {
      const sunday = new Set(
        GTFS_BUS_ROUTES.filter((route) => runsSundayOnHolidays({ id: route.id, code: route.ref })).map((route) => route.id),
      );
      return {
        ...holidaySchedulesOf(gtfs.ROUTE_DIRECTION_SCHEDULES, (routeId) => sunday.has(routeId)),
        // El Biotrén: la L1 como el domingo, la L2 sin trenes (BIOTREN_HOLIDAY).
        ...STATIC_HOLIDAY_SCHEDULES,
      };
    },
    (err: unknown) => {
      holidayPromise = null;
      throw err;
    },
  );
  return holidayPromise;
}
