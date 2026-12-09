import { describe, expect, it } from 'vitest';
import { ROUTES_BY_ID } from '@/data/routes';
import { planTrips, type PlannedTransfer, type PlannedTrip } from '@/lib/planner';
import { byTotalTime, legTime, transferTime, tripTime, UNKNOWN_WAIT_MIN, type TripTime } from '@/lib/trip-times';
import type { TravelDirection, TravelTimes } from '@/realtime/travel-times';
import type { Route, Stop } from '@/types/transport';

// Miércoles 9-12-2026 a las 10:00 de Chile (horario de verano, UTC-3): franja 9–12.
const NOW = new Date('2026-12-09T13:00:00Z');
const BANDS = [
  [0, 9],
  [9, 12],
  [12, 24],
] as const;

const stop = (code: string): Stop => ({ id: `gtfs-stop-${code}`, name: `Paradero ${code}`, lat: -36.82, lng: -73.05 });

function route(code: string): Route {
  return {
    id: `gtfs-route-${code}`,
    code,
    name: code,
    type: 'micro',
    color: '#0ea5e9',
    operator: 'Test',
    headway: '',
    hours: '',
    frequencyByDay: {},
    stops: [],
    path: [],
  };
}

function trip(code: string, from: string, to: string, stopsBetween: number, boardMeters = 150, alightMeters = 75): PlannedTrip {
  return {
    route: route(code),
    directionId: 0,
    directionKey: `gtfs-route-${code}#0`,
    destination: 'Centro',
    board: stop(from),
    boardMeters,
    alight: stop(to),
    alightMeters,
    stopsBetween,
    km: 1,
  };
}

const perBand = <T,>(value: T) => BANDS.map(() => value);

function travel(directions: Record<string, Partial<TravelDirection> & { stops: string[] }>): TravelTimes {
  const map = new Map<string, TravelDirection>();
  for (const [key, d] of Object.entries(directions)) {
    const legs = d.stops.length - 1;
    map.set(key, {
      t: perBand(Array(legs).fill(60)),
      src: perBand('1'.repeat(legs)),
      r: perBand(120),
      w: perBand(240),
      h: perBand(420),
      ...d,
    });
  }
  return { generatedAt: '2026-12-09T05:00:00Z', dayType: 0, days: 21, serviceDays: 12, bands: BANDS, directions: map };
}

describe('tripTime', () => {
  it('suma caminata, espera media y los tramos medidos en la franja de la salida, con un día lento', () => {
    const data = travel({
      '99X#0': {
        stops: ['S1', 'S2', 'S3', 'S4', 'S5', 'S6'],
        t: [Array(5).fill(10), [60, 70, 80, 90, 500], Array(5).fill(10)],
      },
    });
    const time = tripTime(trip('99X', 'S1', 'S5', 4), { travel: data, now: NOW })!;
    // 150 m y 75 m a pie: 2 + 1 min; 300 s arriba, 360 s un día lento (×1,2); espera 240 s.
    expect(time).toMatchObject({ walkMin: 3, waitMin: 4, rideMin: 5, slowRideMin: 6, totalMin: 12, slowTotalMin: 13, rankMin: 12 });
    expect(time.legs[0]).toMatchObject({ source: 'gps', quality: 'linea', headwayS: 420, waitOtherBand: false });
  });

  it('completa pocos tramos sin dato con el promedio de los medidos; con muchos, no da minutos', () => {
    const data = travel({
      '99X#0': { stops: ['S1', 'S2', 'S3', 'S4', 'S5'], t: perBand([60, 0, 90, 90]) },
      '88Z#0': { stops: ['S1', 'S2', 'S3', 'S4', 'S5'], t: perBand([60, 0, 0, 90]) },
    });
    // 3 de 4 medidos (75 %): 240 s / 3 × 4 = 320 s.
    expect(legTime(trip('99X', 'S1', 'S5', 4), { travel: data, now: NOW })?.rideS).toBe(320);
    // 2 de 4 (50 %): sin minutos.
    expect(tripTime(trip('88Z', 'S1', 'S5', 4), { travel: data, now: NOW })).toBeNull();
    // Paraderos que el sentido medido no tiene, o al revés del sentido: sin minutos.
    expect(tripTime(trip('99X', 'S1', 'S9', 4), { travel: data, now: NOW })).toBeNull();
    expect(tripTime(trip('99X', 'S4', 'S2', 2), { travel: data, now: NOW })).toBeNull();
    // Sin datos del GPS o sin el sentido: sin minutos.
    expect(tripTime(trip('99X', 'S1', 'S5', 4), { travel: null, now: NOW })).toBeNull();
    expect(tripTime(trip('77A', 'S1', 'S5', 4), { travel: data, now: NOW })).toBeNull();
  });

  it('dice si lo medido es de la línea, de las que van por los mismos paraderos o de otra hora', () => {
    const data = travel({
      '99X#0': { stops: ['S1', 'S2', 'S3', 'S4'], src: perBand('221') },
      '88Z#0': { stops: ['S1', 'S2', 'S3', 'S4'], src: perBand('234') },
    });
    expect(legTime(trip('99X', 'S1', 'S4', 3), { travel: data, now: NOW })?.quality).toBe('par');
    expect(legTime(trip('88Z', 'S1', 'S4', 3), { travel: data, now: NOW })?.quality).toBe('respaldo');
  });

  it('sin intervalos en la franja usa la espera de la más cercana; sin ninguna, la deja sin medir y la ordena con 15 min', () => {
    const data = travel({
      '99X#0': { stops: ['S1', 'S2', 'S3'], w: [0, 0, 600], h: [0, 0, 900] },
      '88Z#0': { stops: ['S1', 'S2', 'S3'], w: [0, 0, 0], h: [0, 0, 0] },
    });
    const other = tripTime(trip('99X', 'S1', 'S3', 2), { travel: data, now: NOW })!;
    expect(other.waitMin).toBe(10);
    expect(other.legs[0]).toMatchObject({ waitOtherBand: true, headwayS: 900 });
    const unknown = tripTime(trip('88Z', 'S1', 'S3', 2), { travel: data, now: NOW })!;
    expect(unknown.waitMin).toBeNull();
    expect(unknown.totalMin).toBe(5); // 3 min a pie + 2 arriba
    expect(unknown.rankMin).toBe(5 + UNKNOWN_WAIT_MIN);
  });
});

describe('transferTime', () => {
  it('suma las dos micros y la caminata del cambio; la segunda se espera a la hora en que se llega', () => {
    // La primera llega pasadas las 12:00: la segunda va con la franja 12–24.
    const data = travel({
      '99X#0': { stops: ['S1', 'S2', 'S3'], t: perBand([600, 600]) },
      '88Z#0': { stops: ['T1', 'T2', 'T3'], t: perBand([120, 120]), w: [60, 60, 900] },
    });
    const transfer: PlannedTransfer = {
      key: 'x',
      first: { ...trip('99X', 'S1', 'S3', 2, 150, 0), directionKey: 'gtfs-route-99X#0' },
      second: { ...trip('88Z', 'T1', 'T3', 2, 0, 75) },
      transferMeters: 100,
      alsoFirst: [],
      alsoSecond: [],
    };
    const noon = new Date('2026-12-09T14:50:00Z'); // 11:50 de Chile
    const time = transferTime(transfer, { travel: data, now: noon })!;
    // A pie: 2 + 2 (100 m de cambio) + 1; esperas: 4 + 15 min (la segunda ya en la franja 12–24).
    expect(time).toMatchObject({ walkMin: 5, waitMin: 19, rideMin: 24 });
    expect(time.totalMin).toBe(5 + 19 + 24);
    expect(transferTime({ ...transfer, second: trip('77A', 'T1', 'T3', 2) }, { travel: data, now: noon })).toBeNull();
  });
});

describe('Biotrén según el itinerario', () => {
  it('espera lo que falta para el próximo tren en la estación y reparte la duración por los kilómetros', () => {
    const l1 = ROUTES_BY_ID.get('bt-l1')!;
    const [hualqui, , , pedroMedina] = l1.stops;
    const { trips } = planTrips([hualqui.lat, hualqui.lng], [pedroMedina.lat, pedroMedina.lng], [l1], 100);
    expect(trips[0]?.directionKey).toBe('forward');
    // Miércoles 08:10: de Hualqui sale el de las 08:30 (56 min hasta el Mercado).
    const leg = legTime(trips[0], { travel: null, now: new Date('2026-12-09T11:10:00Z') })!;
    expect(leg).toMatchObject({ source: 'horario', waitS: 20 * 60, headwayS: 45 * 60 });
    expect(leg.rideS).toBeGreaterThan(0);
    expect(leg.rideS).toBeLessThan(56 * 60 * 0.5);
    // De noche, sin trenes en las próximas 3 horas: sin minutos.
    expect(legTime(trips[0], { travel: null, now: new Date('2026-12-10T03:30:00Z') })).toBeNull();
  });
});

describe('byTotalTime', () => {
  it('del más rápido al más lento; los sin minutos al final, en su orden', () => {
    const time = (rankMin: number) => ({ rankMin, slowTotalMin: rankMin }) as TripTime;
    const items = ['a', 'b', 'c', 'd', 'e'];
    const times: Record<string, TripTime | null> = { a: null, b: time(30), c: null, d: time(20), e: time(30) };
    expect(byTotalTime(items, (item) => times[item])).toEqual(['d', 'b', 'e', 'a', 'c']);
  });
});
