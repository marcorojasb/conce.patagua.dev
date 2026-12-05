import { describe, expect, it } from 'vitest';
import { KNOWN_FLEETS } from '@/data/fleets';
import { ROUTE_DIRECTION_SCHEDULES } from '@/data/gtfs-schedule.generated';
import { OPERATOR_TIMETABLES } from '@/data/operator-timetables';
import { peakInTransit } from '@/lib/schedule-program';
import {
  capToKnownFleets,
  holidayProgramsOf,
  loadHolidayPrograms,
  loadScheduleIndex,
  scheduleIndexWithHolidays,
  withOperatorTimetables,
} from '@/realtime/schedule-index';
import type { ScheduledTrip } from '@/types/transport';

const SJ_CON = 'gtfs-route-949#0';
const CON_SJ = 'gtfs-route-949#1';

function keysOfRoutes(index: Record<string, unknown>, routeIds: readonly string[]): string[] {
  return Object.keys(index).filter((key) => routeIds.includes(key.slice(0, key.lastIndexOf('#'))));
}

describe('withOperatorTimetables', () => {
  it('reemplaza de lunes a sábado la 201, cada día con su lista, y no muta el GTFS', () => {
    const before = ROUTE_DIRECTION_SCHEDULES[SJ_CON][0].length;
    const index = withOperatorTimetables(ROUTE_DIRECTION_SCHEDULES);
    for (const key of [SJ_CON, CON_SJ]) {
      const listOf = (day: 'weekday' | 'saturday') =>
        OPERATOR_TIMETABLES.find((t) => t.scheduleKey === key && t.days.includes(day))!;
      for (let day = 0; day < 5; day++) expect(index[key][day]).toEqual(listOf('weekday').trips);
      expect(index[key][5]).toEqual(listOf('saturday').trips);
      expect(index[key][6]).toBe(ROUTE_DIRECTION_SCHEDULES[key][6]);
    }
    expect(index['gtfs-route-540#0']).toBe(ROUTE_DIRECTION_SCHEDULES['gtfs-route-540#0']);
    expect(ROUTE_DIRECTION_SCHEDULES[SJ_CON][0]).toHaveLength(before);
    // 220 de la 201 y 55 de la 201-AU, que el sync junta con ella.
    expect(before).toBe(275);
  });

  it('ignora una lista cuyo sentido no existe', () => {
    const index = withOperatorTimetables(ROUTE_DIRECTION_SCHEDULES, [
      { ...OPERATOR_TIMETABLES[0], scheduleKey: 'gtfs-route-0#0' },
    ]);
    expect(index).not.toHaveProperty(['gtfs-route-0#0']);
    expect(Object.keys(index)).toHaveLength(Object.keys(ROUTE_DIRECTION_SCHEDULES).length);
  });
});

describe('capToKnownFleets', () => {
  const index = withOperatorTimetables(ROUTE_DIRECTION_SCHEDULES);
  const capped = capToKnownFleets(index);

  it('nunca pone más micros en ruta que buses tiene la flota, también al cruzar medianoche', () => {
    for (const fleet of KNOWN_FLEETS) {
      const keys = keysOfRoutes(capped, fleet.routeIds);
      expect(keys.length, fleet.id).toBeGreaterThan(0);
      for (let day = 0; day < 7; day++) {
        const yesterday = (day + 6) % 7;
        const trips: ScheduledTrip[] = [
          ...keys.flatMap((key) => capped[key][day]),
          ...keys.flatMap((key) => capped[key][yesterday].map(([s, d]): ScheduledTrip => [s - 1440, d])),
        ];
        expect(peakInTransit(trips).peak, `${fleet.id} día ${day}`).toBeLessThanOrEqual(fleet.buses);
      }
    }
  });

  it('deja igual lo que ya cabe y ralea lo que no', () => {
    const tome = KNOWN_FLEETS.find((f) => f.id === 'tome')!;
    for (const key of keysOfRoutes(index, tome.routeIds)) {
      for (let day = 0; day < 7; day++) expect(capped[key][day]).toBe(index[key][day]);
    }
    const un80 = KNOWN_FLEETS.find((f) => f.id === 'un80')!;
    const weekdayTrips = (source: typeof index) =>
      keysOfRoutes(source, un80.routeIds).reduce((sum, key) => sum + source[key][0].length, 0);
    expect(weekdayTrips(capped)).toBeLessThan(weekdayTrips(index));
    // La lista del operador de la 201 no se ralea.
    expect(capped[SJ_CON][0]).toBe(index[SJ_CON][0]);
  });

  it('no toca los recorridos sin flota conocida', () => {
    expect(capped['gtfs-route-877#0']).toBe(index['gtfs-route-877#0']);
  });
});

describe('loadScheduleIndex', () => {
  it('junta el GTFS con las listas del operador y los itinerarios de EFE', async () => {
    const index = await loadScheduleIndex();
    expect(index[SJ_CON][0]).toHaveLength(53);
    expect(index[SJ_CON][5]).toHaveLength(33);
    expect(index[SJ_CON][6]).toBe(ROUTE_DIRECTION_SCHEDULES[SJ_CON][6]);
    expect(index['bt-l2-coronel-concepcion-weekday'][0].length).toBeGreaterThan(0);
    expect(await loadScheduleIndex()).toBe(index);
  });
});

describe('feriados', () => {
  const index = withOperatorTimetables(ROUTE_DIRECTION_SCHEDULES);
  const programs = holidayProgramsOf(ROUTE_DIRECTION_SCHEDULES);
  const TUESDAY = 1;

  it('guarda el programa del GTFS solo de los sentidos con lista del operador', () => {
    expect(Object.keys(programs).sort()).toEqual([SJ_CON, CON_SJ]);
    expect(programs[SJ_CON]).toBe(ROUTE_DIRECTION_SCHEDULES[SJ_CON]);
  });

  it('sin feriado en la semana el índice queda igual, el mismo objeto', () => {
    expect(scheduleIndexWithHolidays(index, programs, [])).toBe(index);
  });

  it('el día feriado la 201 vuelve al programa; los demás días y recorridos no cambian', () => {
    const dated = scheduleIndexWithHolidays(index, programs, [TUESDAY]);
    for (const key of [SJ_CON, CON_SJ]) {
      expect(dated[key][TUESDAY]).toBe(ROUTE_DIRECTION_SCHEDULES[key][TUESDAY]);
      for (const day of [0, 2, 3, 4, 5, 6]) expect(dated[key][day]).toBe(index[key][day]);
    }
    expect(dated[SJ_CON][TUESDAY]).toHaveLength(275);
    expect(dated['gtfs-route-540#0']).toBe(index['gtfs-route-540#0']);
    // No muta el índice: el martes sigue con la lista del operador.
    expect(index[SJ_CON][TUESDAY]).toHaveLength(53);
  });

  it('un sábado festivo (Sábado Santo) también vuelve al programa', () => {
    const SATURDAY = 5;
    const dated = scheduleIndexWithHolidays(index, programs, [4, SATURDAY]);
    expect(index[SJ_CON][SATURDAY]).toHaveLength(33);
    expect(dated[SJ_CON][SATURDAY]).toBe(ROUTE_DIRECTION_SCHEDULES[SJ_CON][SATURDAY]);
    expect(dated[CON_SJ][SATURDAY]).toBe(ROUTE_DIRECTION_SCHEDULES[CON_SJ][SATURDAY]);
  });

  it('loadHolidayPrograms sale del mismo chunk', async () => {
    const loaded = await loadHolidayPrograms();
    expect(loaded[SJ_CON]).toBe(ROUTE_DIRECTION_SCHEDULES[SJ_CON]);
    expect(await loadHolidayPrograms()).toBe(loaded);
  });
});
