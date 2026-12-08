import { describe, expect, it } from 'vitest';
import { runsSundayOnHolidays } from '@/data/bus-feeds';
import { KNOWN_FLEETS } from '@/data/fleets';
import { GTFS_BUS_ROUTES } from '@/data/gtfs-bus-routes.generated';
import { ROUTE_DIRECTION_SCHEDULES } from '@/data/gtfs-schedule.generated';
import { OPERATOR_TIMETABLES } from '@/data/operator-timetables';
import { peakInTransit } from '@/lib/schedule-program';
import {
  capToKnownFleets,
  holidaySchedulesOf,
  loadHolidaySchedules,
  loadScheduleIndex,
  scheduleIndexWithHolidays,
  withOperatorTimetables,
} from '@/realtime/schedule-index';
import { STATIC_SERVICE_PATTERNS } from '@/data/static-service-patterns';
import { STATIC_HOLIDAY_SCHEDULES, STATIC_ROUTE_SCHEDULES } from '@/realtime/static-service-schedules';
import type { ScheduledTrip } from '@/types/transport';

const SJ_CON = 'gtfs-route-949#0';
const CON_SJ = 'gtfs-route-949#1';

function keysOfRoutes(index: Record<string, unknown>, routeIds: readonly string[]): string[] {
  return Object.keys(index).filter((key) => routeIds.includes(key.slice(0, key.lastIndexOf('#'))));
}

describe('withOperatorTimetables', () => {
  it('reemplaza todos los días la 201, cada día con su lista, y no muta el GTFS', () => {
    const before = ROUTE_DIRECTION_SCHEDULES[SJ_CON][0].length;
    const index = withOperatorTimetables(ROUTE_DIRECTION_SCHEDULES);
    for (const key of [SJ_CON, CON_SJ]) {
      const listOf = (day: 'weekday' | 'saturday' | 'sunday') =>
        OPERATOR_TIMETABLES.find((t) => t.scheduleKey === key && t.days.includes(day))!;
      for (let day = 0; day < 5; day++) expect(index[key][day]).toEqual(listOf('weekday').trips);
      expect(index[key][5]).toEqual(listOf('saturday').trips);
      expect(index[key][6]).toEqual(listOf('sunday').trips);
    }
    expect(index['gtfs-route-540#0']).toBe(ROUTE_DIRECTION_SCHEDULES['gtfs-route-540#0']);
    expect(ROUTE_DIRECTION_SCHEDULES[SJ_CON][0]).toHaveLength(before);
    // Las ventanas de Transapp con el programa de la 201 y la 201-AU juntas.
    expect(before).toBe(250);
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
    expect(index[SJ_CON][6]).toHaveLength(20);
    expect(index['bt-l2-coronel-concepcion-weekday'][0].length).toBeGreaterThan(0);
    expect(await loadScheduleIndex()).toBe(index);
  });
});

describe('feriados', () => {
  const index = withOperatorTimetables(ROUTE_DIRECTION_SCHEDULES);
  const sundayRoutes = new Set(
    GTFS_BUS_ROUTES.filter((route) => runsSundayOnHolidays({ id: route.id, code: route.ref })).map((route) => route.id),
  );
  const sundayOnHolidays = (routeId: string) => sundayRoutes.has(routeId);
  const holiday = holidaySchedulesOf(ROUTE_DIRECTION_SCHEDULES, sundayOnHolidays);
  const TUESDAY = 1;
  const SUNDAY = 6;
  const holidayListOf = (key: string) => OPERATOR_TIMETABLES.find((t) => t.scheduleKey === key && t.holidays)!;
  const dtprIds = GTFS_BUS_ROUTES.filter((route) => ['302', '304'].includes(route.ref)).map((route) => route.id);
  const dtprKeys = keysOfRoutes(ROUTE_DIRECTION_SCHEDULES, dtprIds);
  // La 401 a Tomé: de Transapp, sin lista del operador.
  const TOME = 'gtfs-route-540#0';

  it('las líneas de Transapp van todos los días con el programa del domingo; la 302 y la 304 no se guardan', () => {
    expect(dtprIds).toHaveLength(2);
    expect(dtprKeys.length).toBeGreaterThan(0);
    for (const key of dtprKeys) expect(holiday[key]).toBeUndefined();
    const keys = Object.keys(ROUTE_DIRECTION_SCHEDULES).filter((key) => !dtprKeys.includes(key));
    expect(Object.keys(holiday).sort()).toEqual(keys.sort());
    for (const key of keys.filter((k) => k !== SJ_CON && k !== CON_SJ)) {
      for (let day = 0; day < 7; day++) expect(holiday[key][day]).toBe(ROUTE_DIRECTION_SCHEDULES[key][SUNDAY]);
    }
  });

  it('la 201 va todos los días con la lista de los festivos', () => {
    for (const key of [SJ_CON, CON_SJ]) {
      expect(holidayListOf(key).days).toEqual(['sunday']);
      for (let day = 0; day < 7; day++) expect(holiday[key][day]).toEqual(holidayListOf(key).trips);
    }
    // Copias: no comparte arreglos con la lista ni entre días.
    expect(holiday[SJ_CON][0]).not.toBe(holiday[SJ_CON][1]);
    expect(holiday[SJ_CON][0][0]).not.toBe(holidayListOf(SJ_CON).trips[0]);
  });

  it('un sentido con lista pero sin la de los festivos vuelve al programa: el del domingo en Transapp', () => {
    const withoutHoliday = OPERATOR_TIMETABLES.map((t) => ({ ...t, holidays: undefined }));
    const programs = holidaySchedulesOf(ROUTE_DIRECTION_SCHEDULES, sundayOnHolidays, withoutHoliday);
    for (let day = 0; day < 7; day++) expect(programs[SJ_CON][day]).toBe(ROUTE_DIRECTION_SCHEDULES[SJ_CON][SUNDAY]);
    // Fuera de Transapp, el programa de cada día.
    const weekdays = holidaySchedulesOf(ROUTE_DIRECTION_SCHEDULES, () => false, withoutHoliday);
    expect(Object.keys(weekdays).sort()).toEqual([SJ_CON, CON_SJ]);
    expect(weekdays[SJ_CON]).toBe(ROUTE_DIRECTION_SCHEDULES[SJ_CON]);
  });

  it('sin feriado en la semana el índice queda igual, el mismo objeto', () => {
    expect(scheduleIndexWithHolidays(index, holiday, [])).toBe(index);
  });

  it('el día feriado la 201 va con la lista del domingo y las demás de Transapp con el programa del domingo', () => {
    const dated = scheduleIndexWithHolidays(index, holiday, [TUESDAY]);
    for (const key of [SJ_CON, CON_SJ]) {
      expect(dated[key][TUESDAY]).toEqual(index[key][SUNDAY]);
      for (const day of [0, 2, 3, 4, 5, 6]) expect(dated[key][day]).toBe(index[key][day]);
    }
    expect(dated[SJ_CON][TUESDAY]).toHaveLength(20);
    expect(dated[CON_SJ][TUESDAY]).toHaveLength(21);
    expect(dated[TOME][TUESDAY]).toBe(index[TOME][SUNDAY]);
    for (const day of [0, 2, 3, 4, 5, 6]) expect(dated[TOME][day]).toBe(index[TOME][day]);
    // La 302 y la 304 siguen con el martes.
    for (const key of dtprKeys) expect(dated[key]).toBe(index[key]);
    // No muta el índice: el martes sigue con la lista de días hábiles.
    expect(index[SJ_CON][TUESDAY]).toHaveLength(53);
  });

  it('un sábado festivo (Sábado Santo) también va con la del domingo', () => {
    const SATURDAY = 5;
    const dated = scheduleIndexWithHolidays(index, holiday, [4, SATURDAY]);
    expect(index[SJ_CON][SATURDAY]).toHaveLength(33);
    expect(dated[SJ_CON][SATURDAY]).toEqual(index[SJ_CON][SUNDAY]);
    expect(dated[CON_SJ][SATURDAY]).toEqual(index[CON_SJ][SUNDAY]);
    expect(dated[SJ_CON][4]).toEqual(index[SJ_CON][SUNDAY]);
    expect(dated[TOME][SATURDAY]).toBe(index[TOME][SUNDAY]);
  });

  it('loadHolidaySchedules sale del mismo chunk, con las líneas del chunk de recorridos', async () => {
    const loaded = await loadHolidaySchedules();
    expect(Object.keys(loaded).sort()).toEqual([...Object.keys(holiday), ...Object.keys(STATIC_HOLIDAY_SCHEDULES)].sort());
    expect(loaded[SJ_CON]).toEqual(holiday[SJ_CON]);
    expect(loaded[TOME]).toEqual(holiday[TOME]);
    expect(await loadHolidaySchedules()).toBe(loaded);
  });
});

describe('el Biotrén en feriado (EFE Sur)', () => {
  const idsOf = (routeId: string) => STATIC_SERVICE_PATTERNS.filter((p) => p.routeId === routeId);

  it('la L2 no corre: todos sus patrones, vacíos los siete días', () => {
    const patterns = idsOf('bt-l2');
    expect(patterns.length).toBeGreaterThan(0);
    for (const { id } of patterns) expect(STATIC_HOLIDAY_SCHEDULES[id]).toEqual([[], [], [], [], [], [], []]);
  });

  it('la L1 corre con el patrón del domingo (Tren Laja–Talcahuano) y los demás vacíos', () => {
    for (const pattern of idsOf('bt-l1')) {
      const schedule = STATIC_HOLIDAY_SCHEDULES[pattern.id];
      const sunday = STATIC_ROUTE_SCHEDULES[pattern.id][6];
      for (let day = 0; day < 7; day++) {
        expect(schedule[day]).toEqual(pattern.days.includes('sunday') ? sunday : []);
      }
    }
    // Desde el Mercado, las cuatro del domingo: 08:30, 12:30, 16:01 y 20:01 (las del feriado según Sabes.cl, 2024).
    const fromMercado = STATIC_HOLIDAY_SCHEDULES['bt-l1-mercado-hualqui-sunday'];
    expect(fromMercado[1].map(([start]) => start)).toEqual([510, 750, 961, 1201]);
  });
});
