import { describe, expect, it } from 'vitest';
import { barScale, journeyBar } from '@/lib/journey-bar';
import type { Journey, JourneyLeg } from '@/lib/journeys';
import { walkingMinutes } from '@/lib/nearby';
import { tripTimeOf, type LegTime } from '@/lib/trip-times';

const legTime = (ride: number, wait: number | null, slow = ride): LegTime => ({
  rideS: ride * 60,
  slowS: slow * 60,
  waitS: wait == null ? null : wait * 60,
  headwayS: null,
  source: 'gps',
  schedule: null,
  departure: null,
  quality: 'linea',
  waitOtherBand: false,
});

function journey(times: LegTime[], meters: { board: number; alight: number; transfers?: number[] }, measured = true): Journey {
  const legs = times.map((time, i) => ({
    time,
    measured,
    trip: { boardMeters: i === 0 ? meters.board : 0, alightMeters: i === times.length - 1 ? meters.alight : 0, route: { color: `#00000${i}` } },
  })) as unknown as JourneyLeg[];
  const transfers = meters.transfers ?? [];
  const walkMin = [meters.board, ...transfers, meters.alight].reduce((sum, m) => sum + (m < 15 ? 0 : walkingMinutes(m)), 0);
  return {
    key: 'x',
    legs,
    transfers,
    walkMeters: meters.board + meters.alight + transfers.reduce((a, b) => a + b, 0),
    time: measured ? tripTimeOf(times, walkMin) : null,
    estimateMin: 0,
    fare: { parts: [], total: { adult: null, student: null, senior: null }, known: { adult: 0, student: 0, senior: 0 } },
  };
}

describe('journeyBar', () => {
  it('caminar, esperar, micro, cambio, micro, caminar, en orden', () => {
    const bar = journeyBar(journey([legTime(20, 4, 26), legTime(10, 6, 12)], { board: 400, alight: 300, transfers: [150] }));
    expect(bar?.pieces.map((p) => p.kind)).toEqual(['walk', 'wait', 'ride', 'walk', 'wait', 'ride', 'walk']);
    // Cada micro en el color de su línea.
    expect(bar?.pieces.flatMap((p) => (p.kind === 'ride' ? [p.color] : []))).toEqual(['#000000', '#000001']);
    expect(bar?.slowExtra).toBe(8);
    expect(bar?.unknownWait).toBe(false);
  });

  it('suma lo mismo que el total de la opción', () => {
    const j = journey([legTime(20, 4), legTime(10, 6)], { board: 400, alight: 300, transfers: [150] });
    expect(Math.round(journeyBar(j)?.minutes ?? 0)).toBe(j.time?.totalMin);
  });

  it('sin trecho a pie junto al paradero ni en un cambio en el mismo paradero', () => {
    const bar = journeyBar(journey([legTime(20, 4), legTime(10, 6)], { board: 0, alight: 10, transfers: [0] }));
    expect(bar?.pieces.map((p) => p.kind)).toEqual(['wait', 'ride', 'wait', 'ride']);
  });

  it('una espera que no se sabe no se dibuja', () => {
    const bar = journeyBar(journey([legTime(20, null)], { board: 200, alight: 200 }));
    expect(bar?.pieces.map((p) => p.kind)).toEqual(['walk', 'ride', 'walk']);
    expect(bar?.unknownWait).toBe(true);
  });

  it('sin medición no hay barra', () => {
    expect(journeyBar(journey([legTime(20, 4)], { board: 200, alight: 200 }, false))).toBeNull();
  });
});

describe('barScale', () => {
  it('la barra más larga con su día lento ocupa todo el ancho', () => {
    const short = journeyBar(journey([legTime(20, 4, 30)], { board: 0, alight: 0 }));
    const long = journeyBar(journey([legTime(40, 5)], { board: 0, alight: 0 }));
    expect(barScale([short, long, null])).toBe(45);
    expect(barScale([null])).toBe(0);
  });
});
