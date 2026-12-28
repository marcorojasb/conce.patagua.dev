import { describe, expect, it } from 'vitest';
import {
  departureHeadways,
  HOUR_RATIO_DIRECTIONS,
  hoursWithoutGps,
  measuredDepartures,
  networkRatio,
  withMeasuredFrequency,
  WEEKDAYS_OF_DAY_TYPE,
} from '@/lib/measured-departures';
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

  it('una hora con pocas micros no se salta las siguientes: el intervalo que queda sigue con el ritmo de la otra hora', () => {
    // A las 6 sale una cada 5 h (casi ninguna); a las 7 y a las 8, cada 15 min.
    const h = hourly([7, 8], 15 * 60);
    h[6] = 5 * 3600;
    const middles = measuredDepartures(h, PROGRAM)!.map(([start, duration]) => start + duration / 2);
    // De las 06:00 a las 07:00 se gasta un quinto del intervalo; los cuatro quintos que faltan, a 15 min: 07:12.
    expect(middles).toEqual([360, 432, 447, 462, 477, 492, 507, 522, 537]);
  });

  it('con las micros en ruta: una cada duración ÷ micros en ruta, juntas en la parte de la hora con servicio', () => {
    const h = hourly([20, 21, 22], 10 * 60);
    const trip = hourly([20, 21, 22], 40 * 60);
    const onRoute = hourly([20, 21, 22], 2);
    onRoute[22] = 0.5;
    const window: [number, number] = [6 * 60, 22 * 60 + 20];
    const middles = measuredDepartures(h, PROGRAM, null, null, { trip, onRoute, window })!.map(([start, duration]) => start + duration / 2);
    // Dos a la vez con viajes de 40 min: una cada 20 min (el intervalo mediano decía 10).
    expect(middles.filter((m) => m >= 21 * 60 && m < 22 * 60)).toHaveLength(3);
    // A las 22 corren 20 min: media micro en promedio de la hora es una y media en esos 20 min, una cada 26 min 40 s;
    // la que iría por la mitad a las 22:26 ya está fuera del horario.
    expect(middles.filter((m) => m >= 22 * 60)).toEqual([22 * 60]);
  });

  it('sin duración medida, cada viaje dura lo que el programa a esa hora', () => {
    const program: ScheduledTrip[] = [
      [6 * 60, 50],
      [8 * 60, 80],
    ];
    const trips = measuredDepartures(hourly([6, 8], 30 * 60), program)!;
    expect(trips.find(([start]) => start < 7 * 60)?.[1]).toBe(50);
    expect(trips.find(([start]) => start > 7 * 60)?.[1]).toBe(80);
  });

  it('con duración medida, cada viaje dura lo que midió el GPS a la hora de su mitad', () => {
    const trip = hourly([7], 45 * 60);
    const trips = measuredDepartures(hourly([7, 8], 15 * 60), PROGRAM, null, null, { trip })!;
    const byMiddle = (hour: number) => trips.filter(([start, duration]) => Math.floor((start + duration / 2) / 60) === hour);
    expect(byMiddle(7).map(([, duration]) => duration)).toEqual([45, 45, 45, 45]);
    // A las 8 no midió la duración: la del programa (60 min).
    expect(byMiddle(8).every(([, duration]) => duration === 60)).toBe(true);
    // Siguen alineadas a la mitad del viaje: la que va por la mitad a las 07:00 salió 22,5 min antes (al minuto).
    expect(trips[0]).toEqual([Math.round(7 * 60 - 22.5), 45]);
  });

  it('con el horario medido, ningún viaje de una hora medida sale antes de la primera ni llega después de la última', () => {
    const h = hourly([6, 7, 8, 21, 22], 20 * 60);
    const trips = measuredDepartures(h, PROGRAM, null, null, { window: [6 * 60 + 40, 22 * 60 + 10] })!;
    expect(Math.min(...trips.map(([start]) => start))).toBeGreaterThanOrEqual(6 * 60 + 40);
    expect(Math.max(...trips.map(([start, duration]) => start + duration))).toBeLessThanOrEqual(22 * 60 + 10);
    // Sin horario, salen en toda la hora.
    expect(measuredDepartures(h, PROGRAM)!.length).toBeGreaterThan(trips.length);
    // Las horas del programa (sin GPS) no se recortan: la app dice que corren.
    const late = measuredDepartures(hourly([6, 7, 8], 20 * 60), PROGRAM, null, new Set([21]), { window: [6 * 60 + 40, 20 * 60] })!;
    expect(late.filter(([start, duration]) => Math.floor((start + duration / 2) / 60) === 21)).toHaveLength(12);
  });

  it('sin duración medida en esa hora, la del programa por la corrección', () => {
    const trips = measuredDepartures(hourly([7], 15 * 60), PROGRAM, null, null, { ratioAt: () => ({ headway: null, duration: 0.75 }) })!;
    expect(trips.every(([, duration]) => duration === 45)).toBe(true);
  });

  it('con las franjas, solo dentro de las horas permitidas; sin programa o sin medición, nada', () => {
    const trips = measuredDepartures(hourly([5, 6, 7], 20 * 60), PROGRAM, new Set([7]))!;
    expect(trips.every(([start]) => start >= 6 * 60 + 30 && start < 8 * 60)).toBe(true);
    expect(measuredDepartures(hourly([7], 600), [])).toBeNull();
    expect(measuredDepartures(hourly([], 600), PROGRAM)).toBeNull();
  });

  it('en una hora que el GPS no pudo medir va el programa corregido: más espaciado, nunca más seguido', () => {
    const h = hourly([7, 9], 20 * 60);
    const middlesIn = (trips: ScheduledTrip[], hour: number) =>
      trips.map(([start, duration]) => start + duration / 2).filter((m) => m >= hour * 60 && m < (hour + 1) * 60);
    const twice = measuredDepartures(h, PROGRAM, null, new Set([8]), { ratioAt: () => ({ headway: 2, duration: null }) })!;
    // El programa pasa cada 5 min; corregido, cada 10.
    expect(middlesIn(twice, 8)).toHaveLength(6);
    const denser = measuredDepartures(h, PROGRAM, null, new Set([8]), { ratioAt: () => ({ headway: 0.5, duration: null }) })!;
    expect(middlesIn(denser, 8)).toHaveLength(12);
  });

  it('una hora del programa que abre el servicio parte con el primer viaje del programa', () => {
    const late: ScheduledTrip[] = PROGRAM.filter(([start]) => start >= 6 * 60 + 40);
    const trips = measuredDepartures(hourly([], 0), late, null, new Set([7, 8]))!;
    expect(trips[0][0]).toBe(6 * 60 + 40);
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

describe('departureHeadways', () => {
  it('con la duración y las micros en ruta, una cada t / r; sin eso, el intervalo mediano; sin intervalo, nada', () => {
    const headways = departureHeadways({ h: hourly([7, 8], 600), t: hourly([6, 7], 1200), r: hourly([6, 7, 8], 1.5) });
    // Ley de Little: 1,5 micros a la vez con viajes de 20 min es una cada 13 min 20 s (el intervalo mediano decía 10).
    expect(headways[7]).toBe(800);
    expect(headways[8]).toBe(600);
    // Sin intervalo medido no se inventa una hora.
    expect(headways[6]).toBe(0);
    expect(departureHeadways({ h: hourly([7], 600) })[7]).toBe(600);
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
    const { schedules: out, measured: keys } = withMeasuredFrequency(index, frequency('service'), codeOf, WEEKDAYS_OF_DAY_TYPE[0], new Set(['gtfs-route-201#0']));
    expect([...keys]).toEqual(['gtfs-route-30#0']);
    const measured = out['gtfs-route-30#0'];
    for (const weekday of [0, 1, 2, 3, 4]) expect(measured[weekday].length).toBeLessThan(PROGRAM.length / 4);
    expect(measured[5]).toBe(PROGRAM);
    expect(measured[6]).toBe(PROGRAM);
    expect(out['gtfs-route-30#1']).toBe(index['gtfs-route-30#1']);
    expect(out['gtfs-route-201#0']).toBe(index['gtfs-route-201#0']);
    expect(index['gtfs-route-30#0'][0]).toBe(PROGRAM);
  });

  it('con las micros en ruta, salen cada duración ÷ micros en ruta', () => {
    const measured: MeasuredFrequency = {
      ...frequency('service'),
      directions: new Map([
        ['30QE#0', { h: hourly([7, 8, 9], 10 * 60), w: hourly([7, 8, 9], 600), m: null, t: hourly([7, 8, 9], 40 * 60), r: hourly([7, 8, 9], 2), stops: null }],
      ]),
    };
    const middles = withMeasuredFrequency(index, measured, codeOf, [0], new Set()).schedules['gtfs-route-30#0'][0].map(
      ([start, duration]) => start + duration / 2,
    );
    // Dos a la vez con viajes de 40 min: una cada 20 min, no cada 10 como el intervalo mediano.
    expect(middles.filter((m) => m >= 8 * 60 && m < 9 * 60)).toHaveLength(3);
  });

  it('un sentido sin GPS a mediodía sigue en esas horas con su programa, corregido con lo que el GPS le mide en las otras', () => {
    const measured: MeasuredFrequency = {
      ...frequency('service'),
      directions: new Map([
        ['30QE#0', { h: hourly([7, 8, 9, 10, 14, 15], 15 * 60), w: hourly([7, 8], 600), m: null, a: hourly([12, 13], 70), stops: null }],
      ]),
    };
    const out = withMeasuredFrequency(index, measured, codeOf, [0], new Set()).schedules;
    const middles = out['gtfs-route-30#0'][0].map(([start, duration]) => start + duration / 2);
    // El programa pasa cada 5 min y el GPS las ve cada 15 en sus otras horas: cada 15 también a mediodía.
    expect(middles.filter((m) => m >= 12 * 60 && m < 14 * 60)).toHaveLength(8);
    expect(middles.filter((m) => m >= 11 * 60 && m < 12 * 60)).toHaveLength(0);
  });

  it('un sentido que el GPS nunca midió va con el programa corregido por la red, si la corrección lo deja', () => {
    const network: MeasuredFrequency = {
      ...frequency('service'),
      directions: new Map(
        Array.from({ length: HOUR_RATIO_DIRECTIONS }, (_, i) => [
          `M${i}#0`,
          { h: hourly([7, 8, 9, 10], 15 * 60), w: hourly([7, 8, 9, 10], 600), m: null, t: hourly([7, 8, 9, 10], 45 * 60), stops: null },
        ]),
      ),
    };
    const many: Record<string, RouteSchedule> = { 'gtfs-route-302#0': day(PROGRAM), 'gtfs-route-11#0': day(PROGRAM) };
    for (let i = 0; i < HOUR_RATIO_DIRECTIONS; i++) many[`gtfs-route-m${i}#0`] = day(PROGRAM);
    const code = (key: string) => (key.startsWith('gtfs-route-m') ? `M${key.slice('gtfs-route-m'.length)}` : key.replace('gtfs-route-', ''));
    // La 11 tiene flota conocida: no entra a la corrección.
    const out = withMeasuredFrequency(many, network, code, [0], new Set(), (key) => !key.startsWith('gtfs-route-11#'));
    expect(out.network?.byHour[8]).toEqual({ headway: 3, duration: 0.75 });
    expect([...out.corrected]).toEqual(['gtfs-route-302#0']);
    expect(out.measured.has('gtfs-route-302#0')).toBe(false);
    const corrected = out.schedules['gtfs-route-302#0'][0];
    // Cada 15 min en vez de cada 5, y viajes de 45 min en vez de 60, en todas las horas del programa.
    expect(corrected.length).toBeGreaterThan(PROGRAM.length / 3 - 4);
    expect(corrected.length).toBeLessThan(PROGRAM.length / 3 + 4);
    expect(corrected.every(([, duration]) => duration === 45)).toBe(true);
    expect(out.schedules['gtfs-route-11#0']).toBe(many['gtfs-route-11#0']);
    // Sin quién la mida, ninguna corrección.
    expect(withMeasuredFrequency(many, network, code, [0], new Set()).corrected.size).toBe(0);
  });

  it('con las franjas de los tiempos de viaje, solo en el horario de servicio del programa', () => {
    const short = day(PROGRAM.filter(([start]) => start < 8 * 60));
    const out = withMeasuredFrequency({ 'gtfs-route-30#0': short }, frequency('travel-times'), codeOf, [0], new Set()).schedules;
    expect(out['gtfs-route-30#0'][0].every(([start, duration]) => start + duration / 2 < 8 * 60 + 60)).toBe(true);
    const all = withMeasuredFrequency({ 'gtfs-route-30#0': short }, frequency('service'), codeOf, [0], new Set()).schedules;
    expect(Math.max(...all['gtfs-route-30#0'][0].map(([start]) => start))).toBeGreaterThan(9 * 60);
  });
});

describe('networkRatio', () => {
  const ratios = (headway: number | null, duration: number | null, hours: readonly number[]) => ({
    headway: Array.from({ length: 24 }, (_, hour) => (hours.includes(hour) ? headway : null)),
    duration: Array.from({ length: 24 }, (_, hour) => (hours.includes(hour) ? duration : null)),
  });

  it('por hora, la mediana de los sentidos; con pocos sentidos esa hora, la de todo el día', () => {
    const samples = [
      ...Array.from({ length: HOUR_RATIO_DIRECTIONS }, () => ratios(2, 0.8, [8])),
      ratios(4, 1.2, [22]),
      ratios(6, 1.2, [22]),
    ];
    const network = networkRatio(samples);
    expect(network.byHour[8]).toEqual({ headway: 2, duration: 0.8 });
    expect(network.day).toEqual({ headway: 2, duration: 0.8 });
    expect(network.byHour[22]).toEqual(network.day);
    expect(networkRatio([]).day).toEqual({ headway: null, duration: null });
  });
});
