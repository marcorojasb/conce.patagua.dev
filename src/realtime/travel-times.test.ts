import { describe, expect, it } from 'vitest';
import { emptyTravelTimes, travelTimesFixture } from './travel-times.fixtures';
import { parseTravelTimes, travelBand, travelDayType } from './travel-times';

const NOW = Date.parse('2026-12-09T13:00:00Z');

describe('parseTravelTimes', () => {
  it('lee los sentidos bien formados y deja fuera los demás', () => {
    const good = { s: ['1', '2', '3'], t: [[60, 70]], src: ['12'], r: [120], w: [240], h: [420] };
    const parsed = parseTravelTimes({
      generatedAt: '2026-12-09T05:00:00Z',
      dayType: 0,
      days: 21,
      serviceDays: 3,
      bands: [[0, 24]],
      directions: { '99X#0': good, '88Z#0': { ...good, t: [[60]] }, '77A#1': { ...good, w: [] } },
    });
    expect(parsed?.bands).toEqual([[0, 24]]);
    expect([...(parsed?.directions.keys() ?? [])]).toEqual(['99X#0']);
    expect(parsed?.directions.get('99X#0')).toEqual({ stops: ['1', '2', '3'], t: [[60, 70]], src: ['12'], r: [120], w: [240], h: [420] });
  });

  it('sin medición (recién instalado o vencido) es null', () => {
    expect(parseTravelTimes(emptyTravelTimes(0))).toBeNull();
    expect(parseTravelTimes({ ...travelTimesFixture(NOW, 0), dayType: 4 })).toBeNull();
    expect(parseTravelTimes(null)).toBeNull();
  });

  it('el ejemplo de los smokes trae todos los sentidos de micro del visor', () => {
    const parsed = parseTravelTimes(travelTimesFixture(NOW, 1));
    expect(parsed?.dayType).toBe(1);
    expect(parsed?.directions.size).toBeGreaterThan(150);
    expect(parsed?.directions.get('30QE#0')?.stops.length).toBeGreaterThan(10);
  });
});

describe('travelDayType y travelBand', () => {
  it('hábil, sábado y domingo o festivo, en la hora de Chile', () => {
    expect(travelDayType(new Date('2026-12-09T13:00:00Z'))).toBe(0); // miércoles
    expect(travelDayType(new Date('2026-12-12T13:00:00Z'))).toBe(1); // sábado
    expect(travelDayType(new Date('2026-12-13T13:00:00Z'))).toBe(2); // domingo
    expect(travelDayType(new Date('2026-12-25T13:00:00Z'))).toBe(2); // viernes de Navidad
    // Viernes 23:30 en Chile es sábado 02:30 UTC: sigue siendo viernes.
    expect(travelDayType(new Date('2026-12-12T02:30:00Z'))).toBe(0);
  });

  it('la franja de la hora de Chile', () => {
    const bands = [
      [0, 7],
      [7, 9],
      [9, 24],
    ] as const;
    expect(travelBand(bands, new Date('2026-12-09T10:59:00Z'))).toBe(1); // 07:59
    expect(travelBand(bands, new Date('2026-12-09T12:00:00Z'))).toBe(2); // 09:00
    expect(travelBand(bands, new Date('2026-12-09T03:30:00Z'))).toBe(0); // 00:30
  });
});
