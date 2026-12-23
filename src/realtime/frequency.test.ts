import { describe, expect, it } from 'vitest';
import { emptyFrequency, frequencyFixture } from './frequency.fixtures';
import { measuredHeadwayAt, parseFrequency, serviceMoment } from './frequency';

const NOW = Date.parse('2026-12-11T20:00:00Z');
const hours = (value: number) => Array.from({ length: 24 }, () => value);

describe('parseFrequency', () => {
  it('lee los sentidos bien formados y deja fuera los demás', () => {
    const parsed = parseFrequency({
      network: 'v1',
      generatedAt: '2026-12-11T04:00:00Z',
      dayType: 0,
      days: 3,
      source: 'service',
      directions: {
        '30QE#0': {
          h: hours(840),
          w: hours(600),
          m: hours(6),
          t: hours(2400),
          r: hours(2.4),
          s: ['1', '2', '3'],
          f: [370, 372, null],
          l: [1430, 1445, null],
          d: [3, 3, 0],
        },
        // Sin primera y última que calcen: queda con su frecuencia.
        '401#1': { h: hours(300), w: hours(200), s: ['1', '2'], f: [370], l: [1430], d: [3] },
        '10TK#1': { h: hours(300), w: hours(200), a: hours(0).map((_, hour) => (hour === 12 ? 64 : 0)), r: hours(-1) },
        '24F#0': { h: hours(300), w: hours(200), a: hours(120) },
        '88Z#0': { h: hours(300).slice(1), w: hours(200) },
        '77A#1': { h: hours(-5), w: hours(200) },
      },
    });
    expect(parsed?.source).toBe('service');
    expect(parsed?.days).toBe(3);
    expect([...(parsed?.directions.keys() ?? [])]).toEqual(['30QE#0', '401#1', '10TK#1', '24F#0']);
    // `a` va solo si viene bien (0 a 100 por hora).
    expect(parsed?.directions.get('10TK#1')?.a?.[12]).toBe(64);
    expect(parsed?.directions.get('24F#0')?.a).toBeUndefined();
    expect(parsed?.directions.get('30QE#0')?.stops).toEqual({ ids: ['1', '2', '3'], first: [370, 372, null], last: [1430, 1445, null], days: [3, 3, 0] });
    expect(parsed?.directions.get('30QE#0')?.m?.[8]).toBe(6);
    // Duración del viaje y micros en ruta, si vienen bien.
    expect(parsed?.directions.get('30QE#0')?.t?.[8]).toBe(2400);
    expect(parsed?.directions.get('30QE#0')?.r?.[8]).toBe(2.4);
    expect(parsed?.directions.get('10TK#1')?.r).toBeUndefined();
    expect(parsed?.directions.get('401#1')).toEqual({ h: hours(300), w: hours(200), m: null, stops: null });
  });

  it('sin medición (recién instalado, vencido o mal formado) es null', () => {
    expect(parseFrequency(emptyFrequency(0))).toBeNull();
    expect(parseFrequency({ ...frequencyFixture(NOW, 0), dayType: 3 })).toBeNull();
    expect(parseFrequency({ ...frequencyFixture(NOW, 0), source: 'program' })).toBeNull();
    expect(parseFrequency(null)).toBeNull();
  });

  it('el ejemplo de los smokes trae todos los sentidos de micro con los de verdad del 11-12-2026', () => {
    const weekday = parseFrequency(frequencyFixture(NOW, 0));
    expect(weekday?.directions.size).toBeGreaterThan(150);
    expect(weekday?.directions.get('30QE#0')?.h[18]).toBe(822);
    const sunday = parseFrequency(frequencyFixture(NOW, 2));
    expect(sunday?.directions.get('30QE#0')?.h[18]).toBe(Math.round(822 * 1.6));
  });
});

describe('serviceMoment', () => {
  it('el día de servicio va de 04:00 a 04:00, en la hora de Chile', () => {
    expect(serviceMoment(new Date('2026-12-11T20:00:00Z'))).toEqual({ dayType: 0, hour: 17, minute: 1020 }); // viernes 17:00
    expect(serviceMoment(new Date('2026-12-12T04:30:00Z'))).toEqual({ dayType: 0, hour: 1, minute: 1530 }); // sábado 01:30: noche del viernes
    expect(serviceMoment(new Date('2026-12-12T08:00:00Z'))).toEqual({ dayType: 1, hour: 5, minute: 300 }); // sábado 05:00
    expect(serviceMoment(new Date('2026-12-13T15:00:00Z'))).toEqual({ dayType: 2, hour: 12, minute: 720 }); // domingo
    expect(serviceMoment(new Date('2026-12-14T05:00:00Z'))).toEqual({ dayType: 2, hour: 2, minute: 1560 }); // lunes 02:00: noche del domingo
  });

  it('un festivo cuenta como domingo, también su madrugada siguiente', () => {
    expect(serviceMoment(new Date('2026-12-08T15:00:00Z'))).toEqual({ dayType: 2, hour: 12, minute: 720 }); // martes 8, Inmaculada Concepción
    expect(serviceMoment(new Date('2026-12-09T05:00:00Z'))).toEqual({ dayType: 2, hour: 2, minute: 1560 });
    expect(serviceMoment(new Date('2026-12-09T08:00:00Z'))).toEqual({ dayType: 0, hour: 5, minute: 300 });
  });
});

describe('measuredHeadwayAt', () => {
  const frequency = parseFrequency(frequencyFixture(NOW, 0));

  it('minutos enteros del intervalo y de la espera a esa hora', () => {
    // 30Q de 17 a 20 h: cada 822 s, espera 605 s.
    expect(measuredHeadwayAt(frequency, '30QE', 0, 18)).toEqual({ headwayMin: 14, waitMin: 10 });
  });

  it('null en una hora sin medición, en un sentido sin medición o sin frecuencia', () => {
    expect(measuredHeadwayAt(frequency, '30QE', 1, 3)).toBeNull(); // la 30E de madrugada: menos de 8 intervalos
    expect(measuredHeadwayAt(frequency, 'NOEXISTE', 0, 18)).toBeNull();
    expect(measuredHeadwayAt(null, '30QE', 0, 18)).toBeNull();
  });

  it('sin espera medida queda solo el intervalo', () => {
    const only = parseFrequency({
      network: 'v1',
      generatedAt: '2026-12-11T04:00:00Z',
      dayType: 0,
      days: 3,
      source: 'travel-times',
      directions: { '201#0': { h: hours(20), w: hours(0) } },
    });
    expect(measuredHeadwayAt(only, '201', 0, 9)).toEqual({ headwayMin: 1, waitMin: null });
  });
});
