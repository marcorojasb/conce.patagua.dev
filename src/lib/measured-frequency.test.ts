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
  measuredStopEdges,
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

describe('measuredStopEdges', () => {
  /** Un sentido de 7 paraderos con sus primeras, últimas y días. */
  function line(first: (number | null)[], last: (number | null)[], days = first.map(() => 2), ids = ['A', 'B', 'C', 'D', 'E', 'F', 'G'], measuredDays = 3): MeasuredFrequency {
    const h = Array.from({ length: 24 }, () => 600);
    return {
      generatedAt: '2026-12-11T04:00:00Z',
      dayType: 0,
      window: 28,
      days: measuredDays,
      source: 'service',
      directions: new Map([['99X#0', { h, w: h, m: null, stops: { ids, first, last, days } }]]),
    };
  }
  const FIRST = [400, 402, 404, 406, 408, 410, 412];
  const LAST = [1300, 1302, 1304, 1306, 1308, 1310, 1312];

  it('la primera y la última del paradero cuando calzan con sus vecinos y el orden del recorrido', () => {
    expect(measuredStopEdges(line(FIRST, LAST), '99X#0', 'gtfs-stop-D')).toEqual({ first: 406, last: 1306 });
    expect(measuredStopEdges(line(FIRST, LAST), '99X#1', 'gtfs-stop-D')).toBeNull();
    expect(measuredStopEdges(line(FIRST, LAST), '99X#0', 'gtfs-stop-Z')).toBeNull();
    expect(measuredStopEdges(null, '99X#0', 'gtfs-stop-D')).toBeNull();
  });

  it('en las puntas del sentido no hay vecino de un lado: no vale', () => {
    expect(measuredStopEdges(line(FIRST, LAST), '99X#0', 'gtfs-stop-A')).toBeNull();
    expect(measuredStopEdges(line(FIRST, LAST), '99X#0', 'gtfs-stop-G')).toBeNull();
  });

  it('un vecino con otra hora (la medición cambia de micro) descarta esa punta', () => {
    const jump = [...LAST];
    jump[4] = 1240;
    expect(measuredStopEdges(line(FIRST, jump), '99X#0', 'gtfs-stop-D')).toEqual({ first: 406, last: null });
  });

  it('la última que el GPS dejó de ver antes del final no vale: más atrás una micro pasó después', () => {
    // El último viaje se apagó en E: de E en adelante la última es la micro anterior, una hora antes.
    const off = [1300, 1302, 1304, 1306, 1250, 1252, 1254];
    expect(measuredStopEdges(line(FIRST, off), '99X#0', 'gtfs-stop-F')?.last ?? null).toBeNull();
    expect(measuredStopEdges(line(FIRST, off), '99X#0', 'gtfs-stop-C')?.last).toBe(1304);
  });

  it('la primera que el GPS vio recién avanzado el viaje no vale: más adelante una micro pasó antes', () => {
    // El primer viaje se prendió en D: antes de D la primera es la micro siguiente, 40 min después.
    const late = [440, 442, 444, 406, 408, 410, 412];
    expect(measuredStopEdges(line(late, LAST), '99X#0', 'gtfs-stop-B')?.first ?? null).toBeNull();
    expect(measuredStopEdges(line(late, LAST), '99X#0', 'gtfs-stop-E')?.first).toBe(408);
  });

  it('pide al menos 2 días y la mitad de los medidos, aquí y en los vecinos', () => {
    expect(measuredStopEdges(line(FIRST, LAST, [2, 2, 2, 1, 2, 2, 2]), '99X#0', 'gtfs-stop-D')).toBeNull();
    expect(measuredStopEdges(line(FIRST, LAST, [2, 2, 1, 2, 2, 2, 2]), '99X#0', 'gtfs-stop-D')).toBeNull();
    expect(measuredStopEdges(line(FIRST, LAST, [3, 3, 3, 3, 3, 3, 3], undefined, 8), '99X#0', 'gtfs-stop-D')).toBeNull();
    expect(measuredStopEdges(line(FIRST, LAST, [4, 4, 4, 4, 4, 4, 4], undefined, 8), '99X#0', 'gtfs-stop-D')).toEqual({ first: 406, last: 1306 });
  });

  it('si el sentido pasa dos veces por el paradero, la más temprana y la más tarde', () => {
    const ids = ['A', 'B', 'X', 'C', 'D', 'X', 'E'];
    const edges = measuredStopEdges(line(FIRST, LAST, undefined, ids), '99X#0', 'gtfs-stop-X');
    expect(edges).toEqual({ first: 404, last: 1310 });
  });
});
