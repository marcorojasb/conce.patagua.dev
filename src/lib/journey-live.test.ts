import { describe, expect, it } from 'vitest';
import { distanceMeters } from '@/lib/geo';
import { APP_ERROR, appErrorFor, applyLiveArrivals, liveStopsFor } from '@/lib/journey-live';
import { planWhen } from '@/lib/journey-when';
import type { StreetWalk } from '@/lib/street-walk';
import { walkMinutesOf } from '@/lib/journeys';
import type { LiveArrival, StopInfoSnapshot } from '@/realtime/live-arrivals';
import type { TravelTimes } from '@/realtime/travel-times';
import type { LatLngTuple, Route, Stop } from '@/types/transport';

// Miércoles 9-12-2026, 10:00 de Chile.
const NOW = Date.parse('2026-12-09T13:00:00Z');
const MIN = 60_000;
const LAT = -36.82;
const stops: Stop[] = [0, 1, 2, 3, 4, 5].map((i) => ({ id: `gtfs-stop-3700${i}`, name: `Paradero ${i}`, lat: LAT, lng: -73.06 + i * 0.004 }));

const route: Route = {
  id: 'gtfs-route-95X',
  code: '95X',
  name: '95X',
  type: 'micro',
  color: '#0ea5e9',
  operator: 'Test',
  headway: '',
  hours: '',
  frequencyByDay: {},
  stops: [],
  path: [],
  directions: [{ directionId: 0, headsign: 'Test', destination: 'Este', variant: '95X', stops, path: stops.map((s): LatLngTuple => [s.lat, s.lng]) }],
};

const travel: TravelTimes = {
  generatedAt: '2026-12-09T05:00:00Z',
  dayType: 0,
  days: 21,
  serviceDays: 12,
  bands: [[0, 24]],
  directions: new Map([['95X#0', { stops: stops.map((s) => s.id.slice('gtfs-stop-'.length)), t: [[60, 60, 60, 60, 60]], src: ['11111'], r: [120], w: [240], h: [420] }]]),
};

const walk: StreetWalk = {
  streets: true,
  toStop: (point, stop) => distanceMeters(point, [stop.lat, stop.lng]),
  between: (a, b) => distanceMeters([a.lat, a.lng], [b.lat, b.lng]),
};

// A unos 180 m al oeste del primer paradero: se camina hasta él.
const origin: [number, number] = [LAT, -73.06 - 0.002];
const destination: [number, number] = [LAT, stops[4].lng];
const searched = () => planWhen({ origin, destination, routes: [route], walk, travel }, { mode: 'now', date: '2026-12-09', minutes: 600 }, NOW);

const arrival = (minutes: number, fields: Partial<LiveArrival> = {}): LiveArrival => ({
  route: '95X',
  direction: 'I',
  arrivalAt: NOW + minutes * MIN,
  timeLabel: null,
  distanceM: null,
  plate: null,
  tripId: null,
  departsAt: null,
  position: null,
  realtime: true,
  universalAccess: false,
  electric: false,
  seenAt: NOW,
  ...fields,
});

const snapshot = (arrivals: LiveArrival[], fetchedAt = NOW): Map<string, StopInfoSnapshot> =>
  new Map([['P37000', { fetchedAt, arrivals, routeInfo: [], alerts: [] }]]);

describe('error de la app por plazo', () => {
  it('a más plazo, más error', () => {
    expect(appErrorFor(1)).toBe(APP_ERROR[0]);
    expect(appErrorFor(12).typicalMin).toBe(3);
    expect(appErrorFor(45)).toBe(APP_ERROR.at(-1));
    for (let i = 1; i < APP_ERROR.length; i++) expect(APP_ERROR[i].typicalMin).toBeGreaterThan(APP_ERROR[i - 1].typicalMin);
  });
});

describe('llegadas en vivo en el planificador', () => {
  it('consulta el paradero de subida de las primeras opciones, sin repetir', () => {
    expect(liveStopsFor(searched().plan.journeys)).toEqual(['P37000']);
  });

  it('la espera pasa a ser hasta la micro anunciada que se alcanza caminando, con el error de la app', () => {
    const planned = searched();
    const [before] = planned.plan.journeys;
    const walkMin = walkMinutesOf(before.legs[0].trip.boardMeters);
    expect(walkMin).toBeGreaterThan(1);
    // La de 1 min pasa antes de llegar; la de 9 min se alcanza aun si pasa 2 min antes (error típico a 5–10 min).
    const live = applyLiveArrivals(planned, snapshot([arrival(1), arrival(9), arrival(20)]), NOW);
    const [journey] = live.plan.journeys;
    const leg = journey.legs[0].time;
    expect(leg.live).toMatchObject({ code: '95X', announcedMin: 9, passInMin: 9, typicalErrorMin: 2 });
    expect(leg.waitS).toBe(Math.round(((9 + 0.1) * MIN - walkMin * MIN) / 1000));
    // Un día lento, la micro llega con el error del 90 %.
    expect(leg.slowWaitS! - leg.waitS!).toBe(Math.round(6.9 * 60));
    expect(journey.time!.slowTotalMin - journey.time!.totalMin).toBeGreaterThanOrEqual(7);
    expect(live.clocks.get(journey.key)!.arrive).toBe(NOW + journey.time!.totalMin * MIN);
  });

  it('sin una micro con GPS que se alcance, o con el dato viejo, queda la espera media del GPS', () => {
    const planned = searched();
    const cases = [
      snapshot([]),
      snapshot([arrival(1)]),
      snapshot([arrival(9, { realtime: false })]),
      snapshot([arrival(9, { departsAt: NOW + 5 * MIN })]),
      snapshot([arrival(9, { route: '10A' })]),
      snapshot([arrival(9)], NOW - 11 * MIN),
    ];
    for (const snapshots of cases) expect(applyLiveArrivals(planned, snapshots, NOW)).toBe(planned);
  });
});
