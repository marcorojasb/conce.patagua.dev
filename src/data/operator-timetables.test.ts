import { describe, expect, it } from 'vitest';
import { GTFS_BUS_ROUTES } from '@/data/gtfs-bus-routes.generated';
import { knownFleetOfRoute } from '@/data/fleets';
import { OPERATOR_TIMETABLES, operatorListRuns, operatorTimetablesOfRoute } from '@/data/operator-timetables';
import { fixedIntervalProgram, peakInTransit } from '@/lib/schedule-program';

const find = (scheduleKey: string, day: 'weekday' | 'saturday' | 'sunday') =>
  OPERATOR_TIMETABLES.find((t) => t.scheduleKey === scheduleKey && t.days.includes(day))!;
const toConcepcion = find('gtfs-route-949#0', 'weekday');
const toSantaJuana = find('gtfs-route-949#1', 'weekday');
const saturdayToConcepcion = find('gtfs-route-949#0', 'saturday');
const saturdayToSantaJuana = find('gtfs-route-949#1', 'saturday');
const sundayToConcepcion = find('gtfs-route-949#0', 'sunday');
const sundayToSantaJuana = find('gtfs-route-949#1', 'sunday');

describe('salidas del operador de la 201 (kupos.cl, 25 nov 2026, 5 dic 2026, 6 dic 2026 y 8 dic 2026)', () => {
  it('trae 53 salidas desde Santa Juana y 60 desde Concepción, ordenadas', () => {
    expect(toConcepcion.trips).toHaveLength(53);
    expect(toSantaJuana.trips).toHaveLength(60);
    for (const timetable of OPERATOR_TIMETABLES) {
      const starts = timetable.trips.map(([start]) => start);
      expect(starts).toEqual([...starts].sort((a, b) => a - b));
      expect(new Set(starts).size).toBe(starts.length);
    }
    expect([toConcepcion.trips[0][0], toConcepcion.trips.at(-1)![0]]).toEqual([390, 1321]);
    expect([toSantaJuana.trips[0][0], toSantaJuana.trips.at(-1)![0]]).toEqual([375, 1385]);
  });

  it('dura lo que publica el operador, con sus dos excepciones', () => {
    const durations = (trips: readonly (readonly [number, number])[]) =>
      new Map(trips.map(([start, duration]) => [start, duration]));
    const sjCon = durations(toConcepcion.trips);
    const conSj = durations(toSantaJuana.trips);
    expect(sjCon.get(7 * 60 + 1)).toBe(143);
    expect(conSj.get(13 * 60 + 20)).toBe(120);
    expect(toConcepcion.trips.filter(([, d]) => d !== 114)).toEqual([[421, 143]]);
    expect(toSantaJuana.trips.filter(([, d]) => d !== 117)).toEqual([[800, 120]]);
  });

  it('reemplaza sentidos reales del GTFS, cada uno hacia su destino', () => {
    const route = GTFS_BUS_ROUTES.find((r) => r.id === 'gtfs-route-949');
    expect(route?.ref).toBe('201');
    const destination = (directionId: number) =>
      route?.directions?.find((d) => d.directionId === directionId)?.destination;
    expect(destination(0)).toBe('Concepción');
    expect(destination(1)).toBe('Santa Juana');
    for (const timetable of OPERATOR_TIMETABLES) {
      const [routeId, directionId] = timetable.scheduleKey.split('#');
      const directions = GTFS_BUS_ROUTES.find((r) => r.id === routeId)?.directions ?? [];
      expect(directions.map((d) => d.directionId)).toContain(Number(directionId));
    }
    // Una lista por sentido y tipo de día, sin dos para el mismo día; la del
    // domingo vale también los festivos.
    expect(
      OPERATOR_TIMETABLES.map((t) => `${t.scheduleKey} ${[...t.days, ...(t.holidays ? ['holiday'] : [])].join(',')}`),
    ).toEqual([
      'gtfs-route-949#0 weekday',
      'gtfs-route-949#1 weekday',
      'gtfs-route-949#0 saturday',
      'gtfs-route-949#1 saturday',
      'gtfs-route-949#0 sunday,holiday',
      'gtfs-route-949#1 sunday,holiday',
    ]);
    expect(operatorTimetablesOfRoute('gtfs-route-949')).toHaveLength(6);
    expect(operatorTimetablesOfRoute('gtfs-route-94')).toHaveLength(0);
  });

  it('el sábado trae 33 salidas desde Santa Juana y 34 desde Concepción (kupos.cl, 5 dic 2026)', () => {
    expect(saturdayToConcepcion.trips).toHaveLength(33);
    expect(saturdayToSantaJuana.trips).toHaveLength(34);
    expect([saturdayToConcepcion.trips[0][0], saturdayToConcepcion.trips.at(-1)![0]]).toEqual([390, 1262]);
    expect([saturdayToSantaJuana.trips[0][0], saturdayToSantaJuana.trips.at(-1)![0]]).toEqual([450, 1382]);
    expect(new Set(saturdayToConcepcion.trips.map(([, d]) => d))).toEqual(new Set([114]));
    expect(new Set(saturdayToSantaJuana.trips.map(([, d]) => d))).toEqual(new Set([117]));
    expect(saturdayToConcepcion.boardSourceLabel).toMatch(/kupos\.cl · 5 dic 2026/);
    expect([saturdayToConcepcion.readOn, saturdayToConcepcion.sameOn]).toEqual(['2026-12-05', undefined]);
    expect([saturdayToConcepcion.firstMayBeMissing, saturdayToSantaJuana.firstMayBeMissing]).toEqual([true, undefined]);
  });

  it('el domingo y los festivos traen 20 salidas desde Santa Juana y 21 desde Concepción (kupos.cl, 6 dic 2026 y 8 dic 2026)', () => {
    expect(sundayToConcepcion.trips).toHaveLength(20);
    expect(sundayToSantaJuana.trips).toHaveLength(21);
    expect([sundayToConcepcion.trips[0][0], sundayToConcepcion.trips.at(-1)![0]]).toEqual([390, 1245]);
    expect([sundayToSantaJuana.trips[0][0], sundayToSantaJuana.trips.at(-1)![0]]).toEqual([465, 1350]);
    expect(new Set(sundayToConcepcion.trips.map(([, d]) => d))).toEqual(new Set([114]));
    expect(new Set(sundayToSantaJuana.trips.map(([, d]) => d))).toEqual(new Set([117]));
    expect(sundayToConcepcion.boardSourceLabel).toMatch(/kupos\.cl · 6 dic 2026/);
    expect([sundayToConcepcion.readOn, sundayToConcepcion.sameOn]).toEqual(['2026-12-06', ['2026-12-08']]);
    expect(sundayToConcepcion.holidays).toBe(true);
  });

  it('en festivo vale solo la del domingo, caiga el día que caiga', () => {
    for (const day of ['weekday', 'saturday', 'sunday'] as const) {
      expect(OPERATOR_TIMETABLES.filter((t) => operatorListRuns(t, day, true))).toEqual([
        sundayToConcepcion,
        sundayToSantaJuana,
      ]);
    }
    expect(OPERATOR_TIMETABLES.filter((t) => operatorListRuns(t, 'weekday', false))).toEqual([toConcepcion, toSantaJuana]);
    expect(OPERATOR_TIMETABLES.filter((t) => operatorListRuns(t, 'sunday', false))).toEqual([
      sundayToConcepcion,
      sundayToSantaJuana,
    ]);
  });

  it('no es un programa a intervalo fijo y cabe en la flota de la 201', () => {
    expect(fixedIntervalProgram(toConcepcion.trips)).toBeNull();
    expect(fixedIntervalProgram(toSantaJuana.trips)).toBeNull();
    const fleet = knownFleetOfRoute('gtfs-route-949');
    expect(fleet?.buses).toBe(23);
    expect(peakInTransit([...toConcepcion.trips, ...toSantaJuana.trips]).peak).toBeLessThanOrEqual(fleet!.buses);
    expect(fixedIntervalProgram(saturdayToConcepcion.trips)).toBeNull();
    expect(fixedIntervalProgram(saturdayToSantaJuana.trips)).toBeNull();
    expect(
      peakInTransit([...saturdayToConcepcion.trips, ...saturdayToSantaJuana.trips]).peak,
    ).toBeLessThanOrEqual(fleet!.buses);
    expect(fixedIntervalProgram(sundayToConcepcion.trips)).toBeNull();
    expect(fixedIntervalProgram(sundayToSantaJuana.trips)).toBeNull();
    expect(peakInTransit([...sundayToConcepcion.trips, ...sundayToSantaJuana.trips]).peak).toBeLessThanOrEqual(fleet!.buses);
  });
});
