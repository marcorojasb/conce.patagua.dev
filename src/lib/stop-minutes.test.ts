import { describe, expect, it } from 'vitest';
import { stopMinutes, travelKey } from './stop-minutes';
import type { TravelTimes } from '@/realtime/travel-times';
import type { Stop } from '@/types/transport';

const BANDS = [
  [0, 6],
  [6, 12],
  [12, 24],
] as const;

// Cinco paraderos a ~1 km uno de otro, hacia el norte.
const STOPS: Stop[] = [0, 1, 2, 3, 4].map((i) => ({ id: `gtfs-stop-${100 + i}`, name: `P${i}`, lat: -36.8 + i * 0.009, lng: -73.05 }));
const ROUTE = { code: '99X', type: 'micro' as const, network: 'GTFS Gran Concepción' };

function travel(t: number[][], src = t.map((row) => '1'.repeat(row.length)), ids = STOPS.map((s) => s.id.replace('gtfs-stop-', ''))): TravelTimes {
  return {
    generatedAt: '2026-12-11T12:00:00Z',
    dayType: 0,
    days: 21,
    serviceDays: 3,
    bands: BANDS,
    directions: new Map([[travelKey(ROUTE, 0), { stops: ids, t, src, r: t.map(() => 125), w: t.map(() => 300), h: t.map(() => 480) }]]),
  };
}

// Miércoles 9 de diciembre de 2026 a las 18:00 de Chile: franja 12–24.
const EVENING = new Date('2026-12-09T18:00:00-03:00');
const MORNING = new Date('2026-12-09T08:00:00-03:00');

describe('stopMinutes', () => {
  it('suma los tramos de la franja de ahora desde el primer paradero', () => {
    const measured = travel([
      [60, 60, 60, 60],
      [120, 120, 120, 120],
      [90, 150, 120, 180],
    ]);
    expect(stopMinutes(measured, ROUTE, 0, STOPS, EVENING)).toEqual({ minutes: [0, 2, 4, 6, 9], totalMin: 9, band: [12, 24] });
    expect(stopMinutes(measured, ROUTE, 0, STOPS, MORNING)?.minutes).toEqual([0, 2, 4, 6, 8]);
  });

  it('un tramo sin dato va a la velocidad de los medidos del sentido', () => {
    const measured = travel([[0, 0, 0, 0], [0, 0, 0, 0], [120, 0, 120, 120]]);
    const result = stopMinutes(measured, ROUTE, 0, STOPS, EVENING)!;
    // Los tramos miden lo mismo (~1 km): el que falta tarda lo que los otros.
    expect(result.minutes).toEqual([0, 2, 4, 6, 8]);
  });

  it('sin el 70 % de los tramos medidos, sin minutos', () => {
    expect(stopMinutes(travel([[0, 0, 0, 0], [0, 0, 0, 0], [120, 0, 0, 120]]), ROUTE, 0, STOPS, EVENING)).toBeNull();
  });

  it('sin medición del sentido, de la franja o sin tiempos de viaje, nada', () => {
    const measured = travel([[60, 60, 60, 60], [60, 60, 60, 60], [60, 60, 60, 60]]);
    expect(stopMinutes(measured, ROUTE, 1, STOPS, EVENING)).toBeNull();
    expect(stopMinutes(null, ROUTE, 0, STOPS, EVENING)).toBeNull();
    expect(stopMinutes(measured, ROUTE, 0, STOPS.slice(0, 1), EVENING)).toBeNull();
    const noBand = { ...measured, bands: [[6, 12]] as const };
    expect(stopMinutes(noBand, ROUTE, 0, STOPS, EVENING)).toBeNull();
  });

  it('un paradero que el sentido medido no tiene cuenta como tramo sin dato', () => {
    const ids = ['100', '101', '102', '104'];
    const measured = travel([[60, 60, 60], [60, 60, 60], [120, 120, 240]], undefined, ids);
    // 102 → 104 se salta el 103: ese tramo del visor queda sin dato, igual que 103 → 104.
    const result = stopMinutes(measured, ROUTE, 0, STOPS, EVENING);
    expect(result).toBeNull();
  });
});
