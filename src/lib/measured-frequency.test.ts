import { describe, expect, it } from 'vitest';
import { parseFrequency, type MeasuredFrequency } from '@/realtime/frequency';
import { frequencyFixture } from '@/realtime/frequency.fixtures';
import {
  directionKey,
  headwayByHour,
  headwayRange,
  hoursBetween,
  keysMeasuredAt,
  measuredDaysLabel,
  measuredHours,
  serviceHourStart,
  serviceMinute,
  waitRange,
} from './measured-frequency';

const NOW = Date.parse('2026-12-09T21:00:00Z');
const weekday = parseFrequency(frequencyFixture(NOW, 0))!;

function perHour(values: Record<number, number>, source: MeasuredFrequency['source']): MeasuredFrequency {
  const h = Array.from({ length: 24 }, (_, hour) => values[hour] ?? 0);
  return {
    generatedAt: '2026-12-09T04:00:00Z',
    dayType: 0,
    window: 28,
    days: 3,
    source,
    directions: new Map([['99X#0', { h, w: h.map((v) => Math.round(v * 0.7)), m: null, stops: null }]]),
  };
}

describe('headwayByHour', () => {
  it('minutos enteros por hora, null sin dato', () => {
    const byHour = headwayByHour(weekday, directionKey('30QE', 0))!;
    expect(byHour[18]).toBe(14); // 822 s
    expect(byHour[21]).toBe(26); // 1586 s
    expect(headwayByHour(weekday, directionKey('30QE', 1))![3]).toBeNull();
    expect(headwayByHour(weekday, 'NOEXISTE#0')).toBeNull();
    expect(headwayByHour(null, directionKey('30QE', 0))).toBeNull();
  });
});

describe('hoursBetween', () => {
  it('las horas de la primera a la última salida, también pasada la medianoche', () => {
    expect(hoursBetween(300, 1290)).toEqual([5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21]);
    expect(hoursBetween(22 * 60, 25 * 60 + 30)).toEqual([22, 23, 0, 1]);
  });
});

describe('measuredHours', () => {
  it('con las franjas, solo dentro del horario del sentido: la franja de madrugada no pinta las 02', () => {
    const hours = measuredHours(weekday, directionKey('30QE', 0), [300, 1260]);
    expect(hours[0]).toBe(5);
    expect(hours.at(-1)).toBe(21);
    expect(hours).not.toContain(2);
  });

  it('una hora sin dato dentro del horario queda fuera', () => {
    // La 30E no tiene micros medidas a las 06 (franja 6–7 en 0).
    expect(measuredHours(weekday, directionKey('30QE', 1), [360, 1320])[0]).toBe(7);
  });

  it('con la medición por hora valen las horas medidas, en el orden del día de servicio', () => {
    const service = perHour({ 1: 1800, 6: 600, 23: 1200 }, 'service');
    expect(measuredHours(service, '99X#0', [360, 1320])).toEqual([6, 23, 1]);
    const bands = perHour({ 1: 1800, 6: 600, 23: 1200 }, 'travel-times');
    expect(measuredHours(bands, '99X#0', [360, 1320])).toEqual([6]);
  });
});

describe('headwayRange y waitRange', () => {
  it('lo más seguido y lo más espaciado de varios sentidos en esas horas', () => {
    const keys = [directionKey('30QE', 0), directionKey('30QE', 1)];
    expect(headwayRange(weekday, keys, [18])).toEqual({ min: 13, max: 14 });
    expect(waitRange(weekday, keys, [18])).toEqual({ min: 9, max: 10 });
    expect(headwayRange(weekday, keys, [3])).toEqual({ min: 10, max: 10 }); // solo la 30Q tiene la franja de madrugada
    expect(headwayRange(weekday, ['NOEXISTE#0'], [18])).toBeNull();
  });
});

describe('keysMeasuredAt', () => {
  it('solo los sentidos que a esa hora corren según su horario y tienen micros medidas', () => {
    const q = { key: directionKey('30QE', 0), window: [300, 1260] as const };
    const e = { key: directionKey('30QE', 1), window: [360, 1320] as const };
    expect(keysMeasuredAt(weekday, [q, e], 18)).toEqual([q.key, e.key]);
    expect(keysMeasuredAt(weekday, [q, e], 22)).toEqual([e.key]); // la 30Q ya no sale a las 22
    expect(keysMeasuredAt(weekday, [q, e], 6)).toEqual([q.key]); // la 30E no tiene micros medidas a las 06
    expect(keysMeasuredAt(weekday, [{ ...q, window: [420, 540] }], 18)).toEqual([]);
  });
});

describe('horas del día de servicio', () => {
  it('las 00 a 03 van después de las 23', () => {
    expect(serviceHourStart(5)).toBe(300);
    expect(serviceHourStart(1)).toBe(25 * 60);
    expect(serviceMinute(90)).toBe(1530);
    expect(serviceMinute(600)).toBe(600);
  });
});

describe('measuredDaysLabel', () => {
  it('nombra los días medidos de ese tipo', () => {
    expect(measuredDaysLabel({ dayType: 0, days: 3 })).toBe('3 días hábiles');
    expect(measuredDaysLabel({ dayType: 1, days: 1 })).toBe('1 sábado');
    expect(measuredDaysLabel({ dayType: 2, days: 2 })).toBe('2 domingos o festivos');
  });
});
