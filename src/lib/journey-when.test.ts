import { describe, expect, it } from 'vitest';
import * as data from '@/data/routes';
import { chileWallTime, shiftIsoDate } from '@/lib/chile-time';
import { clockText, defaultWhen, planWhen, whenDays, whenInstant } from '@/lib/journey-when';
import { parseTravelTimes } from '@/realtime/travel-times';
import type { LatLngTuple, Route, Stop } from '@/types/transport';

// Miércoles 9-12-2026 a las 10:00 de Chile (horario de verano, UTC-3).
const NOW = new Date('2026-12-09T13:00:00Z');

describe('día y hora de Chile', () => {
  it('pasa de la hora de pared al instante, con el cambio de hora', () => {
    expect(chileWallTime('2026-12-09', 600).toISOString()).toBe('2026-12-09T13:00:00.000Z');
    expect(chileWallTime('2026-07-01', 600).toISOString()).toBe('2026-07-01T14:00:00.000Z');
    expect(chileWallTime('2026-12-31', 23 * 60 + 55).toISOString()).toBe('2027-01-01T02:55:00.000Z');
    expect(shiftIsoDate('2026-12-31', 1)).toBe('2027-01-01');
  });

  it('ofrece hoy y los seis días siguientes, con el festivo dicho', () => {
    const days = whenDays(new Date('2026-12-07T13:00:00Z'));
    expect(days).toHaveLength(7);
    expect(days.slice(0, 3).map((day) => day.label)).toEqual(['Hoy', 'Mañana · festivo', 'mié 9 dic']);
    expect(days[6]).toEqual({ date: '2026-12-13', label: 'dom 13 dic' });
  });

  it('al pasar a «Salir a las» propone en 15 min, y a «Llegar a las» en una hora, al paso de 5 min', () => {
    const at = new Date('2026-12-09T13:02:00Z');
    expect(defaultWhen('depart', at)).toEqual({ mode: 'depart', date: '2026-12-09', minutes: 10 * 60 + 20 });
    expect(defaultWhen('arrive', at)).toEqual({ mode: 'arrive', date: '2026-12-09', minutes: 11 * 60 + 5 });
    // A las 23:50, la salida propuesta ya es mañana.
    expect(defaultWhen('depart', new Date('2026-12-10T02:50:00Z'))).toMatchObject({ date: '2026-12-10', minutes: 5 });
    expect(clockText(5)).toBe('00:05');
    expect(whenInstant({ mode: 'depart', date: '2026-12-10', minutes: 8 * 60 }).toISOString()).toBe('2026-12-10T11:00:00.000Z');
  });
});

// Una micro de oeste a este, con tiempos del GPS de ejemplo: 60 s por tramo, espera 240 s y un día lento 20 % más largo.
const LAT = -36.82;
const stops: Stop[] = [0, 1, 2, 3, 4, 5].map((i) => ({ id: `gtfs-stop-W${i}`, name: `Paradero W${i}`, lat: LAT, lng: -73.06 + i * 0.004 }));
const weekdays = [[360, 1320]] as [number, number][];
const r77: Route = {
  id: 'gtfs-route-77W',
  code: '77W',
  name: '77W',
  type: 'micro',
  color: '#0ea5e9',
  operator: 'Test',
  headway: '',
  hours: '',
  frequencyByDay: {},
  stops: [],
  path: [],
  directions: [
    { directionId: 0, headsign: 'Test', destination: 'Este', variant: '77W', stops, path: stops.map((s): LatLngTuple => [s.lat, s.lng]) },
  ],
  serviceSpans: [weekdays, weekdays, weekdays, weekdays, weekdays, [], []],
};
const bands = [[0, 24]];
const travel = parseTravelTimes({
  network: 'test',
  generatedAt: '2026-12-09T05:00:00Z',
  dayType: 0,
  days: 21,
  serviceDays: 12,
  bands,
  directions: { '77W#0': { s: stops.map((s) => s.id.replace('gtfs-stop-', '')), t: [[60, 60, 60, 60, 60]], src: ['11111'], r: [120], w: [240], h: [420] } },
});
const at = (stop: Stop): [number, number] => [stop.lat, stop.lng];
const query = { origin: at(stops[0]), destination: at(stops[4]), routes: [r77], travel };

describe('cuándo salir', () => {
  it('«Ahora» y «Salir a las» parten a esa hora y dicen a qué hora se llega', () => {
    expect(travel).not.toBeNull();
    const now = planWhen(query, { mode: 'now', date: '2026-12-09', minutes: 0 }, NOW.getTime());
    const [journey] = now.plan.journeys;
    // 4 min de espera y 4 tramos de 60 s (5 min un día lento).
    expect(journey.time).toMatchObject({ totalMin: 8, slowTotalMin: 9 });
    expect(now.clocks.get(journey.key)).toEqual({
      leave: NOW.getTime(),
      arrive: NOW.getTime() + 8 * 60_000,
      arriveSlow: NOW.getTime() + 9 * 60_000,
    });
    const later = planWhen(query, { mode: 'depart', date: '2026-12-10', minutes: 8 * 60 }, NOW.getTime());
    expect(later.start.toISOString()).toBe('2026-12-10T11:00:00.000Z');
    expect(later.clocks.get(later.plan.journeys[0].key)?.arrive).toBe(Date.parse('2026-12-10T11:08:00Z'));
  });

  it('a una hora en que la micro no corre no la ofrece y la nombra', () => {
    const night = planWhen(query, { mode: 'depart', date: '2026-12-09', minutes: 23 * 60 + 30 }, NOW.getTime());
    expect(night.plan.journeys).toEqual([]);
    expect(night.plan.notRunning.map((route) => route.code)).toEqual(['77W']);
  });

  it('«Llegar a las»: sale lo justo para llegar a tiempo un día lento', () => {
    const by = planWhen(query, { mode: 'arrive', date: '2026-12-09', minutes: 10 * 60 + 30 }, NOW.getTime());
    const [journey] = by.plan.journeys;
    const deadline = Date.parse('2026-12-09T13:30:00Z');
    expect(by.clocks.get(journey.key)).toEqual({ leave: deadline - 9 * 60_000, arrive: deadline - 60_000, arriveSlow: deadline });
    // Ya no corre a las 22:20: para llegar a las 22:30 no hay forma.
    const tooLate = planWhen(query, { mode: 'arrive', date: '2026-12-09', minutes: 22 * 60 + 30 }, NOW.getTime());
    expect(tooLate.plan.journeys).toEqual([]);
  });

  it('«Llegar a las» con el Biotrén: sale para el tren que llega a tiempo, y uno que llega tarde no se muestra', () => {
    const l1 = data.ROUTES_BY_ID.get('bt-l1')!;
    const [hualqui, , , pedroMedina] = l1.stops;
    const train = { origin: at(hualqui), destination: at(pedroMedina), routes: [l1], travel: null };
    const deadline = Date.parse('2026-12-09T12:00:00Z'); // miércoles 09:00
    const by = planWhen(train, { mode: 'arrive', date: '2026-12-09', minutes: 9 * 60 }, NOW.getTime());
    expect(by.plan.journeys.length).toBeGreaterThan(0);
    for (const journey of by.plan.journeys) {
      const clock = by.clocks.get(journey.key)!;
      expect(clock.arriveSlow).toBeLessThanOrEqual(deadline + 30_000);
      // Sale de A para llegar a la estación 2 min antes del tren: la espera se hace antes de salir.
      expect(journey.legs[0].time.waitS).toBeLessThanOrEqual(120);
      expect(clock.leave).toBeGreaterThanOrEqual(by.start.getTime());
      expect(clock.arriveSlow - clock.leave).toBe(journey.time!.slowTotalMin * 60_000);
    }
  });

  it('«Salir a las» con el Biotrén primero: sale para ese tren y el total no cuenta la espera en casa', () => {
    const l1 = data.ROUTES_BY_ID.get('bt-l1')!;
    const [hualqui, , , pedroMedina] = l1.stops;
    const train = { origin: at(hualqui), destination: at(pedroMedina), routes: [l1], travel: null };
    // Miércoles 08:10: el de las 08:30 desde Hualqui (20 min de espera con «Ahora»).
    const now = planWhen(train, { mode: 'now', date: '', minutes: 0 }, Date.parse('2026-12-09T11:10:00Z'));
    const later = planWhen(train, { mode: 'depart', date: '2026-12-09', minutes: 8 * 60 + 10 }, NOW.getTime());
    const [fromNow] = now.plan.journeys;
    const [fromLater] = later.plan.journeys;
    expect(fromNow.legs[0].time.waitS).toBe(20 * 60);
    expect(fromLater.legs[0].time.waitS).toBe(120);
    expect(fromLater.time!.totalMin).toBe(fromNow.time!.totalMin - 18);
    expect(later.clocks.get(fromLater.key)?.leave).toBe(Date.parse('2026-12-09T11:28:00Z'));
  });
});
