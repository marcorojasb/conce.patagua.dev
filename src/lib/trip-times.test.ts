import { describe, expect, it, vi } from 'vitest';
import * as data from '@/data/routes';
import { scheduledRuns, serviceDayOf, tripTimeOf, UNKNOWN_WAIT_MIN, type LegTime } from '@/lib/trip-times';

const leg = (fields: Partial<LegTime>): LegTime => ({
  rideS: 600,
  slowS: 720,
  waitS: 240,
  headwayS: 480,
  source: 'gps',
  schedule: null,
  departure: null,
  quality: 'linea',
  waitOtherBand: false,
  ...fields,
});

describe('tripTimeOf', () => {
  it('suma caminata, esperas y lo de arriba, un día normal y uno lento', () => {
    expect(tripTimeOf([leg({}), leg({ rideS: 300, slowS: 300, waitS: 120 })], 5)).toMatchObject({
      walkMin: 5,
      waitMin: 6,
      rideMin: 15,
      slowRideMin: 17,
      totalMin: 26,
      slowTotalMin: 28,
      rankMin: 26,
    });
  });

  it('una espera sin medir no se rellena: queda fuera del total y se ordena con 15 min', () => {
    const time = tripTimeOf([leg({}), leg({ waitS: null })], 0);
    expect(time.waitMin).toBeNull();
    expect(time.totalMin).toBe(24);
    expect(time.rankMin).toBe(24 + UNKNOWN_WAIT_MIN);
  });
});

describe('scheduledRuns', () => {
  it('el Biotrén va con el itinerario de EFE y en festivo la L2 no corre', () => {
    const l2 = data.ROUTES_BY_ID.get('bt-l2')!;
    const weekday = scheduledRuns(l2, null, 'forward', serviceDayOf(new Date('2026-12-09T13:00:00Z')));
    expect(weekday?.schedule).toBe('efe');
    expect(weekday?.runs.length).toBeGreaterThan(10);
    // Martes 8-12-2026, Inmaculada Concepción.
    expect(scheduledRuns(l2, null, 'forward', serviceDayOf(new Date('2026-12-08T13:00:00Z')))?.runs).toEqual([]);
  });

  it('la 201 va con la lista del operador; las demás micros, por el GPS', async () => {
    await vi.waitFor(() => expect(data.microRoutesReady).toBe(true), { timeout: 10_000 });
    const day = serviceDayOf(new Date('2026-12-09T13:00:00Z'));
    const r201 = data.ROUTES.find((route) => route.code === '201')!;
    expect(scheduledRuns(r201, 0, `${r201.id}#0`, day)?.schedule).toBe('operador');
    const other = data.ROUTES.find((route) => route.code === '30QE')!;
    expect(scheduledRuns(other, 0, `${other.id}#0`, day)).toBeNull();
  });
});
