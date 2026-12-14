import { describe, expect, it, vi } from 'vitest';
import * as data from '@/data/routes';
import type { BusSpeeds } from '@/lib/bus-speeds';
import { distanceMeters } from '@/lib/geo';
import { firstOf, fitFromWait } from '@/lib/common-lines';
import { recommendJourneys } from '@/lib/journey-cost';
import { planJourneys, TRANSFER_REACH_M, WALK_REACH_M, type JourneyQuery } from '@/lib/journeys';
import { DEFAULT_WALK_FACTOR, type StreetWalk } from '@/lib/street-walk';
import { UNKNOWN_WAIT_MIN } from '@/lib/trip-times';
import { parseTravelTimes, type TravelDirection, type TravelTimes } from '@/realtime/travel-times';
import { travelTimesFixture } from '@/realtime/travel-times.fixtures';
import type { LatLngTuple, Route, RouteDirection, Stop } from '@/types/transport';

// Miércoles 9-12-2026 a las 10:00 de Chile (horario de verano, UTC-3): franja 9–12.
const NOW = new Date('2026-12-09T13:00:00Z');
const BANDS = [
  [0, 9],
  [9, 12],
  [12, 24],
] as const;

// Una calle de oeste a este a la latitud -36,82: 0,004° de longitud son ~356 m.
const LAT = -36.82;
const lngAt = (i: number) => -73.06 + i * 0.004;
// Una calle de sur a norte que cruza la de oeste a este cerca de lngAt(3).
const latAt = (i: number) => LAT + i * 0.0036;
const NORTH_LNG = lngAt(3) + 0.0011;

const stopAt = (code: string, lat: number, lng: number): Stop => ({ id: `gtfs-stop-${code}`, name: `Paradero ${code}`, lat, lng });
const eastStops = (prefix: string, indexes: number[], lat = LAT) => indexes.map((i) => stopAt(`${prefix}${i}`, lat, lngAt(i)));
const northStops = (prefix: string, indexes: number[], lng = NORTH_LNG) => indexes.map((i) => stopAt(`${prefix}${i}`, latAt(i), lng));

function route(code: string, stops: Stop[], fields: Partial<Route> = {}): Route {
  const direction: RouteDirection = {
    directionId: 0,
    headsign: `Test - ${code}`,
    destination: `Destino ${code}`,
    variant: code,
    stops,
    path: stops.map((s): LatLngTuple => [s.lat, s.lng]),
  };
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
    directions: [direction],
    ...fields,
  };
}

const perBand = <T,>(value: T) => BANDS.map(() => value);

/** Tiempos del GPS de mentira: 60 s por tramo, espera 240 s, pasa cada 420 s (mediana y media) y un día lento 20 % más largo. */
function travel(directions: Record<string, Partial<Omit<TravelDirection, 'stops'>> & { stops: Stop[] }>): TravelTimes {
  const map = new Map<string, TravelDirection>();
  for (const [key, d] of Object.entries(directions)) {
    const legs = d.stops.length - 1;
    map.set(key, {
      t: perBand(Array(legs).fill(60)),
      src: perBand('1'.repeat(legs)),
      r: perBand(120),
      w: perBand(240),
      h: perBand(420),
      m: perBand(420),
      ...d,
      stops: d.stops.map((s) => s.id.replace(/^gtfs-stop-/, '')),
    });
  }
  return { generatedAt: '2026-12-09T05:00:00Z', dayType: 0, days: 21, serviceDays: 12, bands: BANDS, directions: map };
}

/** Calles de mentira: la línea recta, salvo lo que diga `blocked` (sin camino corto entre dos paraderos). */
function fakeWalk(blocked: Array<[string, string]> = []): StreetWalk {
  const straight = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => distanceMeters([a.lat, a.lng], [b.lat, b.lng]);
  const ids = (code: string) => `gtfs-stop-${code}`;
  return {
    streets: true,
    toStop: (point, stop) => distanceMeters(point, [stop.lat, stop.lng]),
    between: (a, b) =>
      blocked.some(([x, y]) => (ids(x) === a.id && ids(y) === b.id) || (ids(x) === b.id && ids(y) === a.id)) ? Infinity : straight(a, b),
  };
}

const plan = (query: Partial<JourneyQuery> & Pick<JourneyQuery, 'origin' | 'destination' | 'routes'>) =>
  planJourneys({ travel: null, now: NOW, walk: fakeWalk(), ...query });

const at = (stop: Stop): [number, number] => [stop.lat, stop.lng];

describe('una micro', () => {
  const east = eastStops('I', [0, 1, 2, 3, 4, 5]);
  const r99 = route('99X', east);

  it('suma caminata, espera media y los tramos medidos en la franja de la salida, con un día lento', () => {
    const { journeys, timed } = plan({ origin: at(east[0]), destination: at(east[4]), routes: [r99], travel: travel({ '99X#0': { stops: east } }) });
    expect(timed).toBe(true);
    expect(journeys).toHaveLength(1);
    const [journey] = journeys;
    expect(journey.legs.map(({ trip }) => [trip.board.id, trip.alight.id])).toEqual([['gtfs-stop-I0', 'gtfs-stop-I4']]);
    // Sin caminar; 4 tramos de 60 s (288 s un día lento) y 4 min de espera.
    expect(journey.time).toMatchObject({ walkMin: 0, waitMin: 4, rideMin: 4, slowRideMin: 5, totalMin: 8, slowTotalMin: 9, rankMin: 8 });
    expect(journey.legs[0].time).toMatchObject({ source: 'gps', quality: 'linea', headwayS: 420, waitOtherBand: false });
    expect(journey.fare.total.adult).toBe(580);
  });

  it('sin el 70 % de los tramos medidos, o sin datos del GPS, queda sin minutos («sin medición»)', () => {
    const half = travel({ '99X#0': { stops: east, t: perBand([60, 0, 0, 60, 60]) } });
    const [journey] = plan({ origin: at(east[0]), destination: at(east[4]), routes: [r99], travel: half }).journeys;
    expect(journey.time).toBeNull();
    expect(journey.legs[0].measured).toBe(false);
    expect(journey.estimateMin).toBeGreaterThan(0);
    const [none] = plan({ origin: at(east[0]), destination: at(east[4]), routes: [r99] }).journeys;
    expect(none.time).toBeNull();
  });

  it('completa pocos tramos sin dato con la velocidad de los medidos', () => {
    // 3 de 4 medidos (75 %): 180 s por 3 tramos de igual largo, el cuarto a la misma velocidad.
    const most = travel({ '99X#0': { stops: east, t: perBand([60, 0, 60, 60, 60]) } });
    const [journey] = plan({ origin: at(east[0]), destination: at(east[4]), routes: [r99], travel: most }).journeys;
    expect(journey.legs[0].time.rideS).toBeCloseTo(240, 0);
  });

  it('solo se toma si a esa hora corre (sus horas de servicio); si no, la nombra', () => {
    // De lunes a viernes de 06:00 a 10:03; sábado y domingo no corre.
    const weekdays = [[360, 603]] as [number, number][];
    const short = route('98X', east, { serviceSpans: [weekdays, weekdays, weekdays, weekdays, weekdays, [], []] });
    const times = travel({ '98X#0': { stops: east }, '99X#0': { stops: east } });
    // Miércoles 10:00 junto al paradero: alcanza a subirse.
    const atStop = plan({ origin: at(east[0]), destination: at(east[4]), routes: [short], travel: times });
    expect(atStop.journeys).toHaveLength(1);
    expect(atStop.notRunning).toEqual([]);
    // A ~9 min a pie del paradero ya dejó de correr al llegar.
    const away: [number, number] = [LAT - 0.0063, lngAt(0)];
    const late = plan({ origin: away, destination: at(east[4]), routes: [short], travel: times });
    expect(late.journeys).toEqual([]);
    // El sábado no corre en todo el día, y se dice.
    const saturday = plan({ origin: at(east[0]), destination: at(east[4]), routes: [short], travel: times, now: new Date('2026-12-12T13:00:00Z') });
    expect(saturday.journeys).toEqual([]);
    expect(saturday.notRunning.map((r) => r.code)).toEqual(['98X']);
    // Sin horas de servicio no se adivina: corre.
    expect(plan({ origin: away, destination: at(east[4]), routes: [r99], travel: times }).journeys).toHaveLength(1);
  });

  it('sin intervalos medidos deja la espera sin medir y la ordena con 15 min', () => {
    const unknown = travel({ '99X#0': { stops: east, w: [0, 0, 0], h: [0, 0, 0] } });
    const [journey] = plan({ origin: at(east[0]), destination: at(east[4]), routes: [r99], travel: unknown }).journeys;
    expect(journey.time).toMatchObject({ waitMin: null, totalMin: 4, rankMin: 4 + UNKNOWN_WAIT_MIN });
  });
});

describe('líneas que hacen lo mismo', () => {
  const east = eastStops('I', [0, 1, 2, 3, 4, 5]);
  const legs = (seconds: number) => perBand(Array(5).fill(seconds));
  const codesOf = (journey: { legs: { trip: { route: Route }; also: Route[] }[] }) =>
    [journey.legs[0].trip.route.code, ...journey.legs[0].also.map((r) => r.code)].sort();

  it('van en un solo tramo, con la espera de la primera que pase según cuán parejas pasan', () => {
    const fast = [route('11A', east), route('12B', east)];
    const times = travel({ '11A#0': { stops: east, t: legs(180) }, '12B#0': { stops: east, t: legs(180) } });
    const { journeys } = plan({ origin: at(east[0]), destination: at(east[4]), routes: fast, travel: times });
    const grouped = journeys.find((journey) => journey.legs[0].also.length > 0);
    expect(grouped).toBeDefined();
    expect(codesOf(grouped!)).toEqual(['11A', '12B']);
    const [leg] = grouped!.legs;
    // Cada una pasa cada 420 s y se espera 240 s (c² = 0,14): juntas, más que la mitad (120 s), que daría si pasaran al azar.
    const fit = fitFromWait(240, 420);
    expect(leg.time.waitS).toBeCloseTo(firstOf([fit, fit]).wait, 6);
    expect(leg.time.waitS).toBeGreaterThan(140);
    expect(leg.time.rideS).toBeCloseTo(720, 6);
    expect(leg.slower).toEqual([]);
  });

  it('no junta la que tarda más que lo que cuesta esperar a las rápidas', () => {
    const routes = [route('11A', east), route('12B', east), route('13C', east), route('14D', east)];
    const times = travel({
      '11A#0': { stops: east, t: legs(180) },
      '12B#0': { stops: east, t: legs(180) },
      // 1.200 s del I0 al I4 contra 720, pasando igual de seguido: esperar a la 11A o la 12B cuesta menos.
      '13C#0': { stops: east, t: legs(300) },
      // 1.600 s: da una vuelta.
      '14D#0': { stops: east, t: legs(400) },
    });
    const { journeys } = plan({ origin: at(east[0]), destination: at(east[4]), routes, travel: times });
    const grouped = journeys.find((journey) => journey.legs[0].also.length > 0);
    expect(codesOf(grouped!)).toEqual(['11A', '12B']);
    expect(journeys.every((journey) => journey.legs[0].trip.route.code !== '14D' && !journey.legs[0].also.some((r) => r.code === '14D'))).toBe(true);
  });

  it('junta una lenta si las rápidas pasan poco, y dice que tarda bastante más', () => {
    const routes = [route('21A', east), route('22B', east)];
    const rare = { w: perBand(900), h: perBand(1600), m: perBand(1600) };
    const times = travel({
      '21A#0': { stops: east, t: legs(120), ...rare },
      // 1.080 s del I0 al I4 contra 480, igual de seguido: esperar 15 min a la 21A cuesta más que esa diferencia.
      '22B#0': { stops: east, t: legs(270), ...rare },
    });
    const { journeys } = plan({ origin: at(east[0]), destination: at(east[4]), routes, travel: times });
    const grouped = journeys.find((journey) => journey.legs[0].trip.board.id === east[0].id && journey.legs[0].trip.alight.id === east[4].id);
    expect(codesOf(grouped!)).toEqual(['21A', '22B']);
    const [leg] = grouped!.legs;
    const fit = fitFromWait(900, 1600);
    expect(leg.time.waitS).toBeCloseTo(firstOf([fit, fit]).wait, 6);
    // Pasan igual de seguido: la mitad de las veces cada una, (480 + 1.080) / 2.
    expect(leg.time.rideS).toBeCloseTo(780, 3);
    expect(leg.slower.map((s) => [s.route.code, s.extraMin])).toEqual([['22B', 5]]);
  });

  it('una sin espera medida se junta, pero no acorta la espera que se dice', () => {
    const routes = [route('11A', east), route('31X', east)];
    const times = travel({ '11A#0': { stops: east, t: legs(180) }, '31X#0': { stops: east, t: legs(180), w: [0, 0, 0], h: [0, 0, 0], m: [0, 0, 0] } });
    const { journeys } = plan({ origin: at(east[0]), destination: at(east[4]), routes, travel: times });
    const grouped = journeys.find((journey) => journey.legs[0].also.length > 0);
    expect(codesOf(grouped!)).toEqual(['11A', '31X']);
    expect(grouped!.legs[0].time.waitS).toBe(240);
    expect(grouped!.legs[0].trip.route.code).toBe('11A');
  });
});

describe('con cambios', () => {
  // Hacia el este hasta I5; hacia el norte desde el cruce (100 m al este de I3).
  const east = eastStops('I', [0, 1, 2, 3, 4, 5]);
  const north = northStops('N', [0, 1, 2, 3, 4]);
  const eastbound = route('20E', east);
  const northbound = route('30N', north);
  const times = travel({ '20E#0': { stops: east }, '30N#0': { stops: north } });
  const a = at(east[0]);
  const b = at(north[4]);

  it('sin directo, combina dos micros: sube cerca de A, cambia a pie y baja cerca de B, y paga dos pasajes', () => {
    const { journeys } = plan({ origin: a, destination: b, routes: [eastbound, northbound], travel: times });
    expect(journeys.length).toBeGreaterThan(0);
    const [journey] = journeys;
    expect(journey.legs.map(({ trip }) => trip.route.code)).toEqual(['20E', '30N']);
    expect(journey.legs[0].trip.board.id).toBe('gtfs-stop-I0');
    expect(journey.legs[1].trip.board.id).toBe('gtfs-stop-N0');
    expect(journey.legs[1].trip.alight.id).toBe('gtfs-stop-N4');
    // Cambia a pie en el cruce, sin repetir la misma micro.
    expect(journey.transfers[0]).toBeGreaterThan(50);
    expect(journey.transfers[0]).toBeLessThan(TRANSFER_REACH_M);
    expect(journey.fare.parts).toHaveLength(2);
    expect(journey.fare.total.adult).toBe(1160);
    expect(journey.time?.waitMin).toBe(8);
  });

  it('no cambia donde por calles no hay camino corto, aunque en línea recta queden cerca', () => {
    const river = fakeWalk(east.map((s) => [s.id.replace('gtfs-stop-', ''), 'N0'] as [string, string]));
    const { journeys, notRunning } = plan({ origin: a, destination: b, routes: [eastbound, northbound], travel: times, walk: river });
    expect(journeys.filter((journey) => journey.legs.length > 1)).toEqual([]);
    expect(notRunning).toEqual([]);
  });

  it('llega con hasta tres micros (dos cambios)', () => {
    // La que va al norte sigue hasta ~2,4 km de A y de ahí sale una hacia el oeste, a una B a más de 2 km de A y de
    // la segunda: a la tercera no se llega a pie desde A.
    const longNorth = northStops('N', [0, 1, 2, 3, 4, 5, 6]);
    const west = [3, 2, 1, 0, -1, -2, -3].map((i) => stopAt(`W${i}`, latAt(6) + 0.0005, i === 3 ? NORTH_LNG : lngAt(i)));
    const routes = [eastbound, route('30N', longNorth), route('40W', west)];
    const all = travel({ '20E#0': { stops: east }, '30N#0': { stops: longNorth }, '40W#0': { stops: west } });
    const { journeys } = plan({ origin: a, destination: at(west.at(-1)!), routes, travel: all });
    expect(journeys.map((journey) => journey.legs.map(({ trip }) => trip.route.code))).toContainEqual(['20E', '30N', '40W']);
  });

  it('sin datos de calles lo dice: streets en false y la caminata es la línea recta por el factor típico', () => {
    const estimated = planJourneys({ origin: a, destination: b, routes: [eastbound, northbound], travel: times, now: NOW });
    expect(estimated.streets).toBe(false);
    const [journey] = estimated.journeys;
    const straight = distanceMeters(at(journey.legs[0].trip.alight), at(journey.legs[1].trip.board));
    expect(journey.transfers[0]).toBeCloseTo(straight * DEFAULT_WALK_FACTOR, -1);
  });
});

describe('micros y cambios que no valen la pena', () => {
  const codes = (journeys: { legs: { trip: { route: Route } }[] }[]) => journeys.map((journey) => journey.legs.map(({ trip }) => trip.route.code));

  it('subirse a una micro para un trecho corto y después cambiar no se muestra: otra espera, otro cambio y otro pasaje por lo que se camina', () => {
    // La 60H va del I0 a ~700 m, al lado de donde parte la 50M.
    const hop = [0, 1, 2].map((i) => stopAt(`H${i}`, LAT + 0.0003, lngAt(i)));
    const main = eastStops('M', [2, 3, 4, 5, 6, 7, 8]);
    const r60 = route('60H', hop);
    const r50 = route('50M', main);
    const times = travel({ '60H#0': { stops: hop }, '50M#0': { stops: main } });
    const { journeys } = plan({ origin: at(hop[0]), destination: at(main[6]), routes: [r60, r50], travel: times });
    expect(codes(journeys)).toEqual([['50M']]);
    expect(journeys[0].legs[0].trip.board.id).toBe('gtfs-stop-M2');
  });

  it('una micro de más se muestra solo si con algún peso de los estudios (caminar, esperar, cambiar, pasaje) le gana a ir directo', () => {
    // Directa por una calle paralela a ~133 m (se camina 267 m más) o dos micros por la de A y B, cambiando en el I4.
    const first = eastStops('I', [0, 1, 2, 3, 4]);
    const second = eastStops('I', [4, 5, 6, 7, 8]);
    const parallel = eastStops('D', [0, 1, 2, 3, 4, 5, 6, 7, 8], LAT - 0.0012);
    const routes = [route('20E', first), route('80F', second), route('70D', parallel)];
    const query = { origin: at(first[0]), destination: at(second[4]), routes };
    // La directa tarda lo mismo que las dos: llegar 0,4 min después y caminar 267 m más no paga otro pasaje.
    const same = travel({ '20E#0': { stops: first }, '80F#0': { stops: second }, '70D#0': { stops: parallel } });
    expect(codes(plan({ ...query, travel: same }).journeys)).toEqual([['70D']]);
    // Si la directa tarda 5 min más (100 s por tramo), tampoco: otro cambio y otro pasaje (aun el de estudiante) no valen eso.
    const bitSlower = travel({ '20E#0': { stops: first }, '80F#0': { stops: second }, '70D#0': { stops: parallel, t: perBand(Array(8).fill(100)) } });
    expect(codes(plan({ ...query, travel: bitSlower }).journeys)).toEqual([['70D']]);
    // Si tarda 12 min más (150 s por tramo), sí: las dos micros se muestran, primero.
    const slow = travel({ '20E#0': { stops: first }, '80F#0': { stops: second }, '70D#0': { stops: parallel, t: perBand(Array(8).fill(150)) } });
    expect(codes(plan({ ...query, travel: slow }).journeys)).toEqual([['20E', '80F'], ['70D']]);
  });
});

describe('cuánto se camina', () => {
  const codes = (journeys: { legs: { trip: { route: Route } }[] }[]) => journeys.map((journey) => journey.legs.map(({ trip }) => trip.route.code).join('+'));

  it('sin tope fijo a pie: toma un paradero a más de 1 km si así se ahorra un cambio, y lo decide el costo', () => {
    // La 40D va por la calle de B; A queda ~1,15 km al sur del I1. Desde A sale la 41S, que llega al norte a ~55 m del I1.
    const east = eastStops('I', [0, 1, 2, 3, 4, 5]);
    const south = [0.01035, 0.0052, 0.0005].map((d, i) => stopAt(`S${i}`, LAT - d, lngAt(1)));
    const routes = [route('40D', east), route('41S', south)];
    const times = travel({ '40D#0': { stops: east }, '41S#0': { stops: south } });
    const { journeys } = plan({ origin: at(south[0]), destination: at(east[5]), routes, travel: times });
    const direct = journeys.find((journey) => journey.legs.length === 1)!;
    expect(codes([direct])).toEqual(['40D']);
    expect(direct.legs[0].trip.board.id).toBe('gtfs-stop-I1');
    expect(direct.legs[0].trip.boardMeters).toBeGreaterThan(1000);
    // Las dos micros llegan antes, pero otra espera, el cambio y otro pasaje cuestan más que caminar 15 min:
    // con el pasaje adulto se recomienda ir a pie; con el de estudiante, el cambio sale más a cuenta.
    expect(codes(journeys)).toEqual(['41S+40D', '40D']);
    expect(recommendJourneys(journeys, 'adult').key).toBe(direct.key);
  });

  it('otra forma de partir se mide con el costo: caminar 1,5 km para llegar a la misma hora no entra, una cercana algo más lenta sí', () => {
    // A y B, a ~5,3 km, en la calle de la 60A, que tarda 25 min arriba. La 61B va por otra calle desde ~1,5 km al
    // sur de A y tarda 5; la 62C, desde ~300 m al norte de A, tarda 25.
    const east = eastStops('I', [0, 3, 6, 9, 12, 15]);
    const far = [stopAt('P0', LAT - 0.0135, lngAt(0)), stopAt('P1', LAT - 0.0135, lngAt(6)), stopAt('P2', LAT - 0.0135, lngAt(12)), stopAt('P3', LAT - 0.0068, lngAt(15)), stopAt('P4', LAT, lngAt(15) + 0.0001)];
    const near = [stopAt('Q0', LAT + 0.0027, lngAt(0)), stopAt('Q1', LAT + 0.0027, lngAt(6)), stopAt('Q2', LAT + 0.0027, lngAt(12)), stopAt('Q3', LAT + 0.0001, lngAt(15))];
    const routes = [route('60A', east), route('61B', far), route('62C', near)];
    const times = travel({
      '60A#0': { stops: east, t: perBand(Array(5).fill(300)) },
      '61B#0': { stops: far, t: perBand(Array(4).fill(75)) },
      '62C#0': { stops: near, t: perBand(Array(3).fill(500)) },
    });
    // Entre la calle de la 60A y la de la 62C no hay paso a pie (como con la vía del tren al medio): llegar al Q3
    // bajando de la 60A no deja fuera a la 62C.
    const walk = fakeWalk(east.flatMap((i) => near.map((q) => [i.id, q.id].map((id) => id.replace('gtfs-stop-', '')) as [string, string])));
    const { journeys } = plan({ origin: at(east[0]), destination: at(east[5]), routes, travel: times, walk });
    // La 61B llega a la misma hora (y antes un día lento), pero con 20 min a pie: no vale la pena ni como reemplazo.
    expect(codes(journeys)).toEqual(['60A', '62C']);
  });

  it('ninguna opción que pierde contra ir todo a pie: caminar hasta B para subir y volver no va, y se dice', () => {
    // A en el K0 y B en el K4 (~1,4 km); la línea no pasa por el K0 al K3, así que solo quedaría subir en B.
    const east = eastStops('K', [0, 1, 2, 3, 4, 5]);
    const bypassed = [{ route: '97X', directionId: 0 as const, stops: ['K0', 'K1', 'K2', 'K3'] }];
    const result = plan({ origin: at(east[0]), destination: at(east[4]), routes: [route('97X', east)], travel: travel({ '97X#0': { stops: east } }), bypassed });
    expect(result.journeys).toEqual([]);
    // ~1.426 m a 75 m por minuto.
    expect(result.onFoot).toMatchObject({ minutes: 20 });
    expect(result.onFoot!.meters).toBeCloseTo(distanceMeters(at(east[0]), at(east[4])), 0);
  });

  it('dice cuánto es todo a pie solo si conviene tanto como alguna micro con algún peso', () => {
    const east = eastStops('I', [0, 1, 2, 3, 4, 5]);
    const routes = [route('99X', east)];
    const times = travel({ '99X#0': { stops: east } });
    // A ~700 m: la micro tarda 6 min con la espera y a pie son 10, pero sin pasaje: para un adulto, caminar sale mejor.
    const near = plan({ origin: at(east[0]), destination: at(east[2]), routes, travel: times });
    expect(codes(near.journeys)).toEqual(['99X']);
    expect(near.onFoot).toMatchObject({ minutes: 10 });
    // A ~1,4 km, 8 min contra 19 a pie: con ningún peso conviene caminar.
    const far = plan({ origin: at(east[0]), destination: at(east[4]), routes, travel: times });
    expect(codes(far.journeys)).toEqual(['99X']);
    expect(far.onFoot).toBeNull();
    // Sin nada con qué comparar (no corre ninguna), no se dice.
    const none = plan({ origin: at(east[0]), destination: at(east[2]), routes: [], travel: times });
    expect(none.onFoot).toBeNull();
  });
});

describe('lo que suma el costo del viaje', () => {
  it('esperar pesa más que ir arriba: no se descarta la que espera menos aunque llegue un poco después', () => {
    // Del mismo punto a ~5 km: la A espera 10 min y va 5, siempre igual; la B espera 2 y va 14 (un día lento, 60 % más).
    const a = route('A', eastStops('I', [0, 14]));
    const b = route('B', [stopAt('J0', LAT, lngAt(0)), stopAt('I14', LAT, lngAt(14))]);
    const times = travel({
      'A#0': { stops: a.directions![0].stops, t: perBand([300]), w: perBand(600), h: perBand(1200), r: perBand(100) },
      'B#0': { stops: b.directions![0].stops, t: perBand([840]), w: perBand(120), h: perBand(240), r: perBand(160) },
    });
    const { journeys } = plan({ origin: at(a.directions![0].stops[0]), destination: at(a.directions![0].stops[1]), routes: [a, b], travel: times });
    // La A llega antes y un mal día también; la B, contando lo que pesa esperar, sale mejor: van las dos.
    expect(journeys.map((journey) => journey.legs[0].trip.route.code).sort()).toEqual(['A', 'B']);
  });
});

describe('con horario', () => {
  it('Biotrén: espera lo que falta para el próximo tren en la estación; de noche no sale y lo dice', async () => {
    const l1 = data.ROUTES_BY_ID.get('bt-l1')!;
    const [hualqui, , , pedroMedina] = l1.stops;
    // Miércoles 08:10: de Hualqui sale el de las 08:30.
    const morning = plan({ origin: at(hualqui), destination: at(pedroMedina), routes: [l1], now: new Date('2026-12-09T11:10:00Z') });
    const [journey] = morning.journeys;
    expect(journey.legs[0].time).toMatchObject({ source: 'horario', schedule: 'efe', waitS: 20 * 60, headwayS: 45 * 60 });
    expect(journey.time).not.toBeNull();
    expect(journey.legs[0].time.rideS).toBeGreaterThan(0);
    expect(journey.legs[0].time.rideS).toBeLessThan(56 * 60 * 0.5);
    // A las 00:30, sin trenes en las próximas 3 horas: ninguna opción, y la L1 se nombra.
    const night = plan({ origin: at(hualqui), destination: at(pedroMedina), routes: [l1], now: new Date('2026-12-10T03:30:00Z') });
    expect(night.journeys).toEqual([]);
    expect(night.notRunning.map((r) => r.id)).toEqual(['bt-l1']);
  });

  it('L2 con L1 en Concepción es un solo pasaje, entre la primera y la última estación', () => {
    const [l1, l2] = [data.ROUTES_BY_ID.get('bt-l1')!, data.ROUTES_BY_ID.get('bt-l2')!];
    const coronel = l2.stops[0];
    const lorenzoArenas = l1.stops.find((s) => s.name === 'Lorenzo Arenas')!;
    const { journeys } = plan({ origin: at(coronel), destination: at(lorenzoArenas), routes: [l1, l2], now: new Date('2026-12-09T11:10:00Z') });
    const train = journeys.find((journey) => journey.legs.length === 2);
    expect(train?.legs.map(({ trip }) => trip.route.code)).toEqual(['L2', 'L1']);
    expect(train?.fare.parts).toHaveLength(1);
    expect(train?.fare.parts[0].legs).toEqual([0, 1]);
  });
});

describe('con «Ahora», lo de hoy', () => {
  // Paraderos cada ~356 m: 60 s por tramo son ~21 km/h.
  const east = eastStops('H', [0, 1, 2, 3, 4, 5]);
  const r96 = route('96X', east);
  const times = travel({ '96X#0': { stops: east } });
  const speeds = (segments: Array<[string, number, number]>, ageMin = 5): BusSpeeds => ({
    network: 'abcdef',
    generatedAt: NOW.getTime() - ageMin * 60_000,
    windowMinutes: 60,
    segments: new Map(segments.map(([key, kmh, n]) => [key, [kmh, n] as const])),
  });
  const base = { origin: at(east[0]), destination: at(east[4]), routes: [r96], travel: times };

  it('un tramo con taco en la última hora suma lo que tarda hoy', () => {
    // H1 → H2 a la mitad de la velocidad: 120 s en vez de 60.
    const [journey] = plan({ ...base, live: { speeds: speeds([['H1>H2', 10.7, 3]]), detours: [] } }).journeys;
    const leg = journey.legs[0].time;
    expect(leg.rideS).toBeCloseTo(300, -1);
    expect(leg.todayDeltaS).toBeGreaterThan(50);
    expect(leg.todayDeltaS).toBeLessThan(70);
    // El día lento típico (20 % más) ya no se suma encima del taco.
    expect(leg.slowS).toBeCloseTo(leg.rideS, 0);
  });

  it('sin «Ahora», con una sola micro medida o con velocidades viejas, lo típico', () => {
    // Una foto de hace 20 min ya es vieja: el recolector la rehace cada 5.
    const old = [20, 60].map((age) => ({ speeds: speeds([['H1>H2', 10.7, 3]], age), detours: [] }));
    for (const live of [null, { speeds: speeds([['H1>H2', 10.7, 1]]), detours: [] }, ...old]) {
      const [journey] = plan({ ...base, live }).journeys;
      expect(journey.legs[0].time.rideS).toBe(240);
      expect(journey.legs[0].time.todayDeltaS).toBeUndefined();
    }
  });

  it('un tramo cambia a lo más 2,5 veces lo típico', () => {
    const [journey] = plan({ ...base, live: { speeds: speeds([['H1>H2', 1, 4]]), detours: [] } }).journeys;
    expect(journey.legs[0].time.rideS).toBeCloseTo(240 + 90, 0);
  });

  it('no sube en un paradero que la línea se está saltando hoy; si no queda cómo, la nombra', () => {
    const skipFirst = plan({ ...base, live: { speeds: null, detours: [{ route: '96X', directionId: 0, stops: ['H0'] }] } });
    expect(skipFirst.journeys[0].legs[0].trip.board.id).toBe('gtfs-stop-H1');
    expect(skipFirst.skipping).toEqual([]);
    // Saltándose todo lo que queda antes de B, no hay opción y se dice.
    const skipAll = plan({ ...base, live: { speeds: null, detours: [{ route: '96X', directionId: 0, stops: ['H0', 'H1', 'H2', 'H3'] }] } });
    expect(skipAll.journeys).toHaveLength(0);
    expect(skipAll.skipping.map((route) => route.code)).toEqual(['96X']);
    // Sin «Ahora», el desvío de hoy no cuenta.
    expect(plan(base).journeys[0].legs[0].trip.board.id).toBe('gtfs-stop-H0');
  });

  it('una línea que no pasa ahora no promete su espera de siempre: el tramo dice cuánto lleva sin pasar', () => {
    const stalled = [{ routeId: r96.id, directionId: 0 as const, minutes: 38 }];
    const [usual] = plan({ ...base, live: { speeds: null, detours: [] } }).journeys;
    expect(usual.legs[0].time).toMatchObject({ waitS: 240, headwayS: 420 });
    expect(usual.legs[0].time.stalledMin).toBeUndefined();
    const [now] = plan({ ...base, live: { speeds: null, detours: [], stalled } }).journeys;
    expect(now.legs[0].time).toMatchObject({ waitS: null, headwayS: null, stalledMin: 38 });
    // Se ordena como una espera que no se sabe, y el total lo dice («8+ min»).
    expect(now.time).toMatchObject({ waitMin: null, rankMin: usual.time!.rankMin - 4 + 15 });
    // Sin «Ahora», nada; tampoco una línea que no pasa en otro sentido.
    expect(plan(base).journeys[0].legs[0].time.waitS).toBe(240);
    const other = plan({ ...base, live: { speeds: null, detours: [], stalled: [{ ...stalled[0], directionId: 1 }] } }).journeys[0];
    expect(other.legs[0].time).toMatchObject({ waitS: 240 });
  });

  it('entre líneas juntas, la espera es la de las que pasan, y la cuenta de los grupos no se mezcla con la de siempre', () => {
    const stops = eastStops('Q', [0, 1, 2, 3, 4]);
    const [s1, s2] = [route('81X', stops), route('82X', stops)];
    const together = { origin: at(stops[0]), destination: at(stops[4]), routes: [s1, s2], travel: travel({ '81X#0': { stops }, '82X#0': { stops } }) };
    const stalledNow = { speeds: null, detours: [], stalled: [{ routeId: s2.id, directionId: 0 as const, minutes: 30 }] };
    // Primero con la 82X sin pasar: la espera es la de la 81X sola.
    const [alone] = plan({ ...together, live: stalledNow }).journeys;
    expect(alone.legs[0].time.waitS).toBe(240);
    // Después, como siempre: las dos juntas, igual que en una red recién armada.
    const [after] = plan({ ...together, live: { speeds: null, detours: [] } }).journeys;
    plan(base);
    const [fresh] = plan({ ...together, live: { speeds: null, detours: [] } }).journeys;
    expect(after.legs[0].time.waitS).toBeLessThan(240);
    expect(after.legs[0].time.waitS).toBe(fresh.legs[0].time.waitS);
    expect(after.legs[0].also.map((r) => r.code)).toEqual(fresh.legs[0].also.map((r) => r.code));
    // Y otra vez sin pasar, después de la cuenta de siempre: la misma de antes.
    expect(plan({ ...together, live: stalledNow }).journeys[0].legs[0].time.waitS).toBe(240);
  });

  it('un sentido con dos desvíos (o un desvío y un aviso) se salta los paraderos de los dos', () => {
    const both = plan({
      ...base,
      live: {
        speeds: null,
        detours: [
          { route: '96X', directionId: 0, stops: ['H0'] },
          { route: '96X', directionId: 0, stops: ['H1'] },
        ],
      },
    });
    expect(both.journeys[0].legs[0].trip.board.id).toBe('gtfs-stop-H2');
  });
});

describe('paraderos por donde las micros van por otra calle', () => {
  const east = eastStops('K', [0, 1, 2, 3, 4, 5]);
  const r97 = route('97X', east);
  const times = travel({ '97X#0': { stops: east } });
  const base = { origin: at(east[0]), destination: at(east[4]), routes: [r97], travel: times };

  it('no sube ni baja ahí a ninguna hora; si no queda cómo, la nombra una vez', () => {
    const bypassed = [{ route: '97X', directionId: 0 as const, stops: ['K0', 'K4'] }];
    // Sin «Ahora» también: no es un desvío de hoy.
    const [journey] = plan({ ...base, bypassed }).journeys;
    expect(journey.legs[0].trip.board.id).toBe('gtfs-stop-K1');
    expect(journey.legs[0].trip.alight.id).not.toBe('gtfs-stop-K4');
    const all = [{ route: '97X', directionId: 0 as const, stops: ['K0', 'K1', 'K2', 'K3'] }];
    const none = plan({ ...base, bypassed: all });
    expect(none.journeys).toHaveLength(0);
    expect(none.bypassing.map((r) => r.code)).toEqual(['97X']);
    expect(none.skipping).toEqual([]);
    // Con «Ahora» y además un desvío de hoy en el mismo paradero, se dice como de otra calle y no dos veces.
    const live = plan({ ...base, bypassed: all, live: { speeds: null, detours: [{ route: '97X', directionId: 0, stops: ['K0'] }] } });
    expect(live.bypassing.map((r) => r.code)).toEqual(['97X']);
    expect(live.skipping).toEqual([]);
    // Otro sentido u otra línea no cuentan.
    expect(plan({ ...base, bypassed: [{ route: '97X', directionId: 1, stops: ['K0'] }] }).journeys[0].legs[0].trip.board.id).toBe('gtfs-stop-K0');
  });
});

describe('los viajes de referencia, con los tiempos de ejemplo', () => {
  const TRIPS: Record<string, [[number, number], [number, number]]> = {
    'Talcahuano a la UdeC': [[-36.724, -73.117], [-36.8297, -73.0367]],
    'Coronel a la Plaza': [[-37.03, -73.15], [-36.827, -73.0503]],
    'Chiguayante al Trébol': [[-36.925, -73.028], [-36.7939, -73.0667]],
    'Penco a Hualpén': [[-36.7395, -72.996], [-36.793, -73.105]],
    'Lota a la UdeC': [[-37.089, -73.156], [-36.8297, -73.0367]],
    'Tomé a Concepción': [[-36.6175, -72.957], [-36.827, -73.0503]],
    'Santa Juana a Concepción': [[-37.174, -72.937], [-36.827, -73.0503]],
    'el aeropuerto al centro': [[-36.7766, -73.0607], [-36.827, -73.0503]],
  };

  it.each(Object.entries(TRIPS))('de %s hay opciones, de la más rápida a la más lenta', async (_, [origin, destination]) => {
    await vi.waitFor(() => expect(data.microRoutesReady).toBe(true), { timeout: 10_000 });
    const times = parseTravelTimes(travelTimesFixture(NOW.getTime(), 0));
    const { journeys } = planJourneys({ origin, destination, routes: data.ROUTES, travel: times, now: NOW });
    expect(journeys.length).toBeGreaterThan(0);
    expect(journeys.length).toBeLessThanOrEqual(8);
    const timed = journeys.filter((journey) => journey.time != null);
    for (let i = 1; i < timed.length; i++) expect(timed[i].time!.rankMin).toBeGreaterThanOrEqual(timed[i - 1].time!.rankMin);
    // Las sin minutos van al final.
    const firstUntimed = journeys.findIndex((journey) => journey.time == null);
    if (firstUntimed >= 0) expect(journeys.slice(firstUntimed).every((journey) => journey.time == null)).toBe(true);
    for (const journey of journeys) {
      expect(journey.legs.length).toBeLessThanOrEqual(3);
      expect(journey.legs[0].trip.boardMeters).toBeLessThanOrEqual(WALK_REACH_M);
      expect(journey.legs.at(-1)!.trip.alightMeters).toBeLessThanOrEqual(WALK_REACH_M);
      for (const meters of journey.transfers) expect(meters).toBeLessThanOrEqual(TRANSFER_REACH_M);
    }
  });

  it('de Coronel a Concepción ofrece el Biotrén saliendo para alcanzar un tren', async () => {
    await vi.waitFor(() => expect(data.microRoutesReady).toBe(true), { timeout: 10_000 });
    const times = parseTravelTimes(travelTimesFixture(NOW.getTime(), 0));
    const [origin, destination] = TRIPS['Coronel a la Plaza'];
    // El primer tren que se alcanza a pie desde A después de las 10:00, hasta la estación Concepción.
    const l2 = data.ROUTES_BY_ID.get('bt-l2')!;
    const concepcion = l2.stops.find((stop) => stop.name === 'Concepción')!;
    const [probe] = planJourneys({ origin, destination: at(concepcion), routes: [l2], travel: times, now: NOW }).journeys;
    const waitS = probe.legs[0].time.waitS!;
    // Saliendo 3 min antes de lo justo, ese tren va entre las opciones.
    const now = new Date(NOW.getTime() + (waitS - 3 * 60) * 1000);
    const { journeys } = planJourneys({ origin, destination, routes: data.ROUTES, travel: times, now });
    expect(journeys.some((journey) => journey.legs.some(({ trip }) => trip.route.type === 'biotren'))).toBe(true);
  });
});
