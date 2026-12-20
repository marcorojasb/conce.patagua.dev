import { describe, expect, it, vi } from 'vitest';
import * as data from '@/data/routes';
import { scheduledRuns, serviceDayOf, slowExtraS, tripTimeOf, UNKNOWN_WAIT_MIN, type LegTime } from '@/lib/trip-times';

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

  it('lo lento antes de un tren con horario se come en el andén: el día lento vuelve a contar desde su salida', () => {
    const train = leg({ rideS: 900, slowS: 900, source: 'horario', schedule: 'efe', departure: 620, headwayS: 900 });
    // La micro de antes tarda 2 min más un día lento y la anunciada en vivo puede llegar 5 min tarde: el tren sale igual.
    const before = leg({ slowWaitS: 240 + 300 });
    expect(slowExtraS([before])).toBe(120 + 300);
    expect(slowExtraS([before, train])).toBe(0);
    // Lo de después del tren sí suma.
    expect(slowExtraS([before, train, leg({})])).toBe(120);
    const time = tripTimeOf([before, train, leg({})], 0);
    expect(time.slowTotalMin - time.totalMin).toBe(2);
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
