import {
  BIOTREN_HOLIDAY,
  STATIC_SERVICE_PATTERNS,
  staticPatternRuns,
  type StaticServicePattern,
} from '@/data/static-service-patterns';
import type { RouteSchedule, ScheduledTrip } from '@/types/transport';

export const DAY_INDEXES = {
  weekday: [0, 1, 2, 3, 4],
  saturday: [5],
  sunday: [6],
} as const;

function emptySchedule(): RouteSchedule {
  return [[], [], [], [], [], [], []];
}

export function expandFrequencyWindow(pattern: StaticServicePattern): ScheduledTrip[] {
  if (pattern.trips) return pattern.trips.map(([start, duration]): ScheduledTrip => [start, duration]);

  // Un headway <= 0 colgaría el `for` en el module load (este builder corre al
  // importar el archivo). Se trata como "sin intervalo útil": un único viaje a
  // la hora de inicio, igual que hace getNextStopServices en stop-services.ts.
  if (pattern.headwayMin <= 0) return [[pattern.startMin, pattern.durationMin]];

  const trips: ScheduledTrip[] = [];
  for (let start = pattern.startMin; start <= pattern.endMin; start += pattern.headwayMin) {
    trips.push([start, pattern.durationMin]);
  }
  return trips;
}

export function buildStaticRouteSchedules(
  patterns: StaticServicePattern[] = STATIC_SERVICE_PATTERNS,
): Record<string, RouteSchedule> {
  const schedules: Record<string, RouteSchedule> = {};
  for (const pattern of patterns) {
    const schedule = (schedules[pattern.id] ??= emptySchedule());
    const trips = expandFrequencyWindow(pattern);
    for (const day of pattern.days) {
      for (const index of DAY_INDEXES[day]) {
        schedule[index].push(...trips);
      }
    }
  }
  return schedules;
}

export const STATIC_ROUTE_SCHEDULES = buildStaticRouteSchedules();

/**
 * Lo que vale en un festivo, todos los días de la semana, en los patrones de
 * las líneas con regla de festivo (BIOTREN_HOLIDAY): en la L1, el del domingo
 * con sus viajes y los demás vacíos; en la L2, todos vacíos. Va junto a
 * `holidaySchedulesOf` (schedule-index.ts).
 */
export function buildStaticHolidaySchedules(
  patterns: StaticServicePattern[] = STATIC_SERVICE_PATTERNS,
): Record<string, RouteSchedule> {
  const schedules: Record<string, RouteSchedule> = {};
  for (const pattern of patterns) {
    if (!BIOTREN_HOLIDAY[pattern.routeId]) continue;
    const runs = staticPatternRuns(pattern, 'weekday', true);
    const trips = runs ? expandFrequencyWindow(pattern) : [];
    schedules[pattern.id] = Array.from({ length: 7 }, () => trips.map(([start, duration]): ScheduledTrip => [start, duration])) as RouteSchedule;
  }
  return schedules;
}

export const STATIC_HOLIDAY_SCHEDULES = buildStaticHolidaySchedules();
