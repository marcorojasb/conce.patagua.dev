import { describe, expect, it } from 'vitest';
import { distanceMeters } from '@/lib/geo';
import { APP_ERROR, appErrorFor, applyLiveArrivals, liveStopsFor, withLiveFirst } from '@/lib/journey-live';
import { planWhen } from '@/lib/journey-when';
import type { StreetWalk } from '@/lib/street-walk';
import { walkMinutesOf, type Journey } from '@/lib/journeys';
import { SCHEDULE_MARGIN_MIN, type LegTime } from '@/lib/trip-times';
import { parseAppError, type AppErrorTable } from '@/realtime/app-error';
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

/** Por tipo de día, bloque de horas y plazo (3 × 7 × 5). */
const appGrid = (value: (h: number, b: number) => number) =>
  Array.from({ length: 3 }, () => Array.from({ length: 7 }, (_, h) => Array.from({ length: 5 }, (_, b) => value(h, b))));

/**
 * Una medición del error de la app: a las 10 de un día hábil (bloque 2) y a
 * 5–10 min (plazo 2), la app se atrasa 1 min y lo corregido yerra ±1,8 (±6
 * el 90 %); `lines` y `stops`, lo que se apartan los sentidos y paraderos.
 */
function measured(fields: { n?: number; lines?: { route: string; universal?: boolean; bias: number[] }[]; stops?: Record<string, number[]> } = {}): AppErrorTable {
  return parseAppError({
    at: new Date(NOW - 3_600_000).toISOString(),
    days: ['2026-12-08'],
    bands: [2, 5, 10, 20],
    hours: [6, 9, 12, 15, 17, 20],
    bias: appGrid((h, b) => (h === 2 ? [0, 0.5, 1, 1.5, 2][b] : 9)),
    typical: appGrid((h, b) => (h === 2 ? [0.6, 1.2, 1.8, 2.4, 3][b] : 9)),
    p90: appGrid((h, b) => (h === 2 ? [2, 4, 6, 8, 10][b] : 9)),
    n: appGrid(() => fields.n ?? 500),
    lines: (fields.lines ?? []).map((l) => ({ directionId: 0, universal: false, ...l })),
    stops: fields.stops ?? {},
  })!;
}

describe('llegadas en vivo con los minutos de la app corregidos', () => {
  const at = (minutes: number) => [0, 0, minutes, 0, 0];

  it('a lo anunciado se le suma lo de su hora y plazo, lo de su línea y lo de su paradero de subida', () => {
    const planned = searched();
    const walkMin = walkMinutesOf(planned.plan.journeys[0].legs[0].trip.boardMeters);
    const table = measured({ lines: [{ route: '95X', bias: at(1.5) }], stops: { '37000': at(0.7), '37001': at(5) } });
    const live = applyLiveArrivals(planned, snapshot([arrival(9)]), NOW, table);
    const leg = live.plan.journeys[0].legs[0].time;
    // 9 anunciados + 1 de las 10 a ese plazo + 1,5 de la 95X + 0,7 del paradero 37000 (el 37001 no es el de subida).
    expect(leg.live).toMatchObject({ code: '95X', announcedMin: 9, passAt: NOW + 12.2 * MIN, passInMin: 12, typicalErrorMin: 1.8 });
    expect(leg.waitS).toBe(Math.round((12.2 - walkMin) * 60));
    // Un día lento, el error del 90 % de lo corregido.
    expect(leg.slowWaitS! - leg.waitS!).toBe(6 * 60);
  });

  it('con pocos anuncios medidos a esa hora y plazo, queda el error fijo por plazo', () => {
    const planned = searched();
    const fixed = applyLiveArrivals(planned, snapshot([arrival(9)]), NOW);
    const few = applyLiveArrivals(planned, snapshot([arrival(9)]), NOW, measured({ n: 10, lines: [{ route: '95X', bias: at(1.5) }] }));
    expect(few.plan.journeys[0].legs[0].time).toEqual(fixed.plan.journeys[0].legs[0].time);
    expect(fixed.plan.journeys[0].legs[0].time.live).toMatchObject({ passAt: NOW + 9.1 * MIN, typicalErrorMin: 2 });
  });

  it('una micro que según lo medido ya pasó no se espera, aunque la app la anuncie', () => {
    const planned = searched();
    // A 9 min, pero en ese paradero pasan 20 min antes de lo anunciado: no queda en el pasado, y no se alcanza.
    expect(applyLiveArrivals(planned, snapshot([arrival(9)]), NOW, measured({ stops: { '37000': at(-20) } }))).toBe(planned);
    // Con otra que sí se alcanza, es esa: a 25 min, 2 más por la hora y nada del paradero a ese plazo.
    const later = applyLiveArrivals(planned, snapshot([arrival(9), arrival(25)]), NOW, measured({ stops: { '37000': at(-20) } }));
    expect(later.plan.journeys[0].legs[0].time.live).toMatchObject({ announcedMin: 25, passAt: NOW + 27 * MIN });
  });

  it('en la 201, sus buses con acceso universal se corrigen con lo suyo', () => {
    const t201: Route = { ...route, id: 'gtfs-route-T201', code: '201', name: '201', directions: route.directions!.map((d) => ({ ...d, variant: '201' })) };
    const travel201: TravelTimes = { ...travel, directions: new Map([['201#0', travel.directions.get('95X#0')!]]) };
    const planned = planWhen({ origin, destination, routes: [t201], walk, travel: travel201 }, { mode: 'now', date: '2026-12-09', minutes: 600 }, NOW);
    const table = measured({ lines: [{ route: '201', bias: at(3) }, { route: '201', universal: true, bias: at(-2) }] });
    const both = applyLiveArrivals(planned, snapshot([arrival(9, { route: '201I' }), arrival(9, { route: '201AUI' })]), NOW, table);
    // La 201 AU pasa a los 9 + 1 - 2 = 8 min, antes que la otra (9 + 1 + 3 = 13).
    expect(both.plan.journeys[0].legs[0].time.live).toMatchObject({ code: '201', passAt: NOW + 8 * MIN });
    const one = applyLiveArrivals(planned, snapshot([arrival(9, { route: '201I' })]), NOW, table);
    expect(one.plan.journeys[0].legs[0].time.live).toMatchObject({ passAt: NOW + 13 * MIN });
  });
});

describe('en vivo con un tren o la 201 después', () => {
  // La opción de la 95X y, después, en la misma parada, un tren que sale a la hora `departure` (minuto del día de Chile).
  const withTrain = (departure: number, headwayS: number | null = 900, more: Partial<LegTime>[] = []): Journey => {
    const [journey] = searched().plan.journeys;
    const [bus] = journey.legs;
    const train = (fields: Partial<LegTime>) => ({
      ...bus,
      time: { ...bus.time, source: 'horario' as const, schedule: 'efe' as const, waitS: 300, rideS: 600, slowS: 600, ...fields },
    });
    const legs = [bus, train({ departure, headwayS }), ...more.map(train)];
    return { ...journey, legs, transfers: legs.slice(1).map(() => 0) };
  };
  // La 95X anunciada: 6 min de espera; un día lento, 7 min más.
  const announced = (journey: Journey): LegTime => ({ ...journey.legs[0].time, waitS: 360, slowWaitS: 360 + 420 });
  const start = new Date(NOW); // 10:00 de Chile: minuto 600.
  const offsets = (journey: Journey) => {
    const bus = journey.legs[0].time;
    const walkS = walkMinutesOf(journey.legs[0].trip.boardMeters) * 60;
    return { normalS: walkS + 360 + bus.rideS, lateS: walkS + 360 + 420 + bus.slowS };
  };

  it('si aun un mal día se llega con margen, es el mismo tren y la espera en el andén es lo que queda', () => {
    const probe = withTrain(0);
    const { normalS, lateS } = offsets(probe);
    const departure = 600 + Math.ceil((lateS + SCHEDULE_MARGIN_MIN * 60) / 60) + 1;
    const journey = withTrain(departure);
    const legs = withLiveFirst(journey, announced(journey), start, NOW)!;
    expect(legs[1].time).toMatchObject({ departure, headwayS: 900, waitS: Math.round((departure - 600) * 60 - normalS) });
  });

  it('si ya no se alcanza, el tren siguiente; si tampoco, o no se sabe cuál es, queda lo planeado', () => {
    const probe = withTrain(0);
    const { normalS, lateS } = offsets(probe);
    const departure = 600 + Math.floor((lateS + SCHEDULE_MARGIN_MIN * 60) / 60) - 1;
    const journey = withTrain(departure);
    const legs = withLiveFirst(journey, announced(journey), start, NOW)!;
    expect(legs[1].time).toMatchObject({ departure: departure + 15, headwayS: null, waitS: Math.round((departure + 15 - 600) * 60 - normalS) });
    for (const missed of [withTrain(departure, null), withTrain(departure, 60), withTrain(departure, 900, [{ departure: departure + 30, headwayS: 900 }])]) {
      expect(withLiveFirst(missed, announced(missed), start, NOW)).toBeNull();
    }
  });

  it('con el tren alcanzado, lo atrasado de la micro anunciada no alarga el día lento', () => {
    const probe = withTrain(0);
    const { lateS } = offsets(probe);
    const journey = withTrain(600 + Math.ceil((lateS + SCHEDULE_MARGIN_MIN * 60) / 60) + 1);
    const planned = searched();
    const withIt = { ...planned, plan: { ...planned.plan, journeys: [journey] } };
    const live = applyLiveArrivals(withIt, snapshot([arrival(9)]), NOW);
    const [after] = live.plan.journeys;
    expect(after.legs[0].time.live).toBeDefined();
    expect(after.legs[1].time.departure).toBe(journey.legs[1].time.departure);
    expect(after.time!.slowTotalMin).toBe(after.time!.totalMin);
    expect(live.clocks.get(after.key)!.arrive).toBe(NOW + after.time!.totalMin * MIN);
  });
});
