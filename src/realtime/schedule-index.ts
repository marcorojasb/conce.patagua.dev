// Índice de horarios por clave de simulación (`<routeId>#<directionId>` o id
// de patrón) que comparten la ficha de recorrido, el modo Horario del mapa y
// el fondo de pantalla. El GTFS se carga en un chunk aparte (cientos de KB) y
// recibe encima las listas del operador (la 201 de lunes a viernes); la ficha
// lo muestra tal cual y la simulación además lo ralea por flota. En un feriado
// de lunes a viernes esas claves vuelven al programa del GTFS
// (`scheduleIndexWithHolidays`), como en la ficha de paradero.

import { KNOWN_FLEETS, type KnownFleet } from '@/data/fleets';
import { OPERATOR_TIMETABLES, type OperatorTimetable } from '@/data/operator-timetables';
import { capToFleet } from '@/lib/schedule-program';
import { DAY_INDEXES, STATIC_ROUTE_SCHEDULES } from '@/realtime/static-service-schedules';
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
 * El programa del GTFS de cada sentido con lista del operador: lo que vale en
 * un feriado de lunes a viernes, porque la lista es de días hábiles (AGENTS.md).
 */
export function holidayProgramsOf(
  gtfs: Readonly<Record<string, RouteSchedule>>,
  timetables: readonly OperatorTimetable[] = OPERATOR_TIMETABLES,
): Record<string, RouteSchedule> {
  const programs: Record<string, RouteSchedule> = {};
  for (const { scheduleKey } of timetables) {
    if (gtfs[scheduleKey]) programs[scheduleKey] = gtfs[scheduleKey];
  }
  return programs;
}

/**
 * El índice tal como vale en una semana alrededor de hoy: en los días de la
 * semana que son feriado (`holidayWeekdaysAround`), las claves de
 * `holidayPrograms` vuelven al programa del GTFS. Sin feriados devuelve
 * `index` mismo; no muta nada.
 */
export function scheduleIndexWithHolidays(
  index: Readonly<Record<string, RouteSchedule>>,
  holidayPrograms: Readonly<Record<string, RouteSchedule>>,
  holidayWeekdays: readonly number[],
): Readonly<Record<string, RouteSchedule>> {
  if (holidayWeekdays.length === 0) return index;
  const out: Record<string, RouteSchedule> = { ...index };
  for (const [key, program] of Object.entries(holidayPrograms)) {
    const current = index[key];
    if (!current) continue;
    const schedule = [...current] as RouteSchedule;
    for (const day of holidayWeekdays) schedule[day] = program[day];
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

/** `holidayProgramsOf` del mismo chunk; si falla, se olvida la promesa para poder reintentar. */
export function loadHolidayPrograms(): Promise<Record<string, RouteSchedule>> {
  holidayPromise ??= import('@/data/gtfs-schedule.generated').then(
    (gtfs) => holidayProgramsOf(gtfs.ROUTE_DIRECTION_SCHEDULES),
    (err: unknown) => {
      holidayPromise = null;
      throw err;
    },
  );
  return holidayPromise;
}
