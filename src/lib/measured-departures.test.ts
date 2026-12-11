import { describe, expect, it } from 'vitest';
import { hoursWithoutGps, measuredDepartures, withMeasuredFrequency, WEEKDAYS_OF_DAY_TYPE } from '@/lib/measured-departures';
import type { MeasuredFrequency } from '@/realtime/frequency';
import type { RouteSchedule, ScheduledTrip } from '@/types/transport';

/** Intervalos en segundos por hora de reloj: `value` en las horas dadas, 0 en las demás. */
function hourly(hours: readonly number[], value: number): number[] {
  return Array.from({ length: 24 }, (_, hour) => (hours.includes(hour) ? value : 0));
}

/** Un programa cada 5 min de 06:00 a 22:00 con viajes de 60 min. */
const PROGRAM: ScheduledTrip[] = Array.from({ length: (22 - 6) * 12 + 1 }, (_, i) => [6 * 60 + i * 5, 60]);

describe('measuredDepartures', () => {
  it('sale al intervalo medido, alineado a la mitad del viaje', () => {
    const trips = measuredDepartures(hourly([7], 15 * 60), PROGRAM)!;
    // Las micros que van por la mitad del recorrido de 07:00 a 08:00 cada 15 min salieron media hora antes.
    expect(trips).toEqual([
      [6 * 60 + 30, 60],
      [6 * 60 + 45, 60],
      [7 * 60, 60],
      [7 * 60 + 15, 60],
    ]);
  });

  it('cambia de intervalo con la hora y salta las horas sin medición', () => {
    const h = hourly([7], 10 * 60);
    h[9] = 30 * 60;
    const starts = measuredDepartures(h, PROGRAM)!.map(([start]) => start);
    expect(starts).toEqual([390, 400, 410, 420, 430, 440, 510, 540]);
  });

  it('cada viaje dura lo que el programa a esa hora', () => {
    const program: ScheduledTrip[] = [
      [6 * 60, 50],
      [8 * 60, 80],
    ];
    const trips = measuredDepartures(hourly([6, 8], 30 * 60), program)!;
    expect(trips.find(([start]) => start < 7 * 60)?.[1]).toBe(50);
    expect(trips.find(([start]) => start > 7 * 60)?.[1]).toBe(80);
  });

  it('con las franjas, solo dentro de las horas permitidas; sin programa o sin medición, nada', () => {
    const trips = measuredDepartures(hourly([5, 6, 7], 20 * 60), PROGRAM, new Set([7]))!;
    expect(trips.every(([start]) => start >= 6 * 60 + 30 && start < 8 * 60)).toBe(true);
    expect(measuredDepartures(hourly([7], 600), [])).toBeNull();
    expect(measuredDepartures(hourly([], 600), PROGRAM)).toBeNull();
  });

  it('en una hora que el GPS no pudo medir quedan las salidas del programa', () => {
    const h = hourly([7, 9], 20 * 60);
    const trips = measuredDepartures(h, PROGRAM, null, new Set([8]))!;
    const middles = trips.map(([start, duration]) => start + duration / 2);
    // De 08:00 a 09:00 van por la mitad las del programa (cada 5 min); antes y después, cada 20.
    expect(middles.filter((m) => m >= 8 * 60 && m < 9 * 60)).toHaveLength(12);
    expect(middles.filter((m) => m >= 7 * 60 && m < 8 * 60)).toHaveLength(3);
    expect(trips.every((trip, i) => i === 0 || trip[0] > trips[i - 1][0])).toBe(true);
    // Una hora con intervalo medido manda aunque esté en la lista.
    expect(measuredDepartures(h, PROGRAM, null, new Set([7]))).toEqual(measuredDepartures(h, PROGRAM));
  });

  it('las horas sin GPS son las de `a` ≥ 50 % sin intervalo', () => {
    const h = hourly([7], 600);
    const a = Array.from({ length: 24 }, (_, hour) => (hour === 7 || hour === 12 ? 80 : hour === 13 ? 49 : 0));
    expect([...(hoursWithoutGps(a, h) ?? [])]).toEqual([12]);
    expect(hoursWithoutGps(undefined, h)).toBeNull();
    expect(hoursWithoutGps(Array(24).fill(10), h)).toBeNull();
  });

  it('nunca antes de las 04:00 y de madrugada en minutos sobre 24:00', () => {
    const h = hourly([4, 0], 30 * 60);
    const trips = measuredDepartures(h, PROGRAM)!;
    expect(Math.min(...trips.map(([start]) => start))).toBeGreaterThanOrEqual(4 * 60);
    expect(trips.some(([start]) => start >= 1440)).toBe(true);
  });
});

describe('withMeasuredFrequency', () => {
  const day = (trips: ScheduledTrip[]): RouteSchedule => [trips, trips, trips, trips, trips, trips, trips];
  const frequency = (source: MeasuredFrequency['source']): MeasuredFrequency => ({
    generatedAt: '2026-12-11T12:00:00Z',
    dayType: 0,
    window: 28,
    days: 5,
    source,
    directions: new Map([
      ['30QE#0', { h: hourly([7, 8, 9, 10], 15 * 60), w: hourly([7, 8, 9, 10], 600), m: null, stops: null }],
      ['201#0', { h: hourly([7, 8], 30 * 60), w: hourly([7, 8], 900), m: null, stops: null }],
    ]),
  });
  const index: Record<string, RouteSchedule> = {
    'gtfs-route-30#0': day(PROGRAM),
    'gtfs-route-30#1': day(PROGRAM),
    'gtfs-route-201#0': day(PROGRAM),
  };
  const codeOf = (key: string) => ({ 'gtfs-route-30#0': '30QE#0', 'gtfs-route-30#1': '30QE#1', 'gtfs-route-201#0': '201#0' })[key] ?? null;

  it('cambia solo los días de ese tipo de los sentidos medidos, y nunca una lista del operador', () => {
    const out = withMeasuredFrequency(index, frequency('service'), codeOf, WEEKDAYS_OF_DAY_TYPE[0], new Set(['gtfs-route-201#0']));
    const measured = out['gtfs-route-30#0'];
    for (const weekday of [0, 1, 2, 3, 4]) expect(measured[weekday].length).toBeLessThan(PROGRAM.length / 4);
    expect(measured[5]).toBe(PROGRAM);
    expect(measured[6]).toBe(PROGRAM);
    expect(out['gtfs-route-30#1']).toBe(index['gtfs-route-30#1']);
    expect(out['gtfs-route-201#0']).toBe(index['gtfs-route-201#0']);
    expect(index['gtfs-route-30#0'][0]).toBe(PROGRAM);
  });

  it('un sentido sin GPS a mediodía sigue con su programa en esas horas', () => {
    const measured: MeasuredFrequency = {
      ...frequency('service'),
      directions: new Map([
        ['30QE#0', { h: hourly([7, 8, 9, 10, 14, 15], 15 * 60), w: hourly([7, 8], 600), m: null, a: hourly([12, 13], 70), stops: null }],
      ]),
    };
    const out = withMeasuredFrequency(index, measured, codeOf, [0], new Set());
    const middles = out['gtfs-route-30#0'][0].map(([start, duration]) => start + duration / 2);
    expect(middles.filter((m) => m >= 12 * 60 && m < 14 * 60)).toHaveLength(24);
    expect(middles.filter((m) => m >= 11 * 60 && m < 12 * 60)).toHaveLength(0);
  });

  it('con las franjas de los tiempos de viaje, solo en el horario de servicio del programa', () => {
    const short = day(PROGRAM.filter(([start]) => start < 8 * 60));
    const out = withMeasuredFrequency({ 'gtfs-route-30#0': short }, frequency('travel-times'), codeOf, [0], new Set());
    expect(out['gtfs-route-30#0'][0].every(([start, duration]) => start + duration / 2 < 8 * 60 + 60)).toBe(true);
    const all = withMeasuredFrequency({ 'gtfs-route-30#0': short }, frequency('service'), codeOf, [0], new Set());
    expect(Math.max(...all['gtfs-route-30#0'][0].map(([start]) => start))).toBeGreaterThan(9 * 60);
  });
});
