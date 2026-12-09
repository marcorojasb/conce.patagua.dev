import { describe, expect, it } from 'vitest';
import { distanceMeters } from '@/lib/geo';
import { oppositeOnlySentence, planJourney, planTransfers, planTrips, plannerPoolLabel, walkLimitLabel } from '@/lib/planner';
import { DEFAULT_WALK_FACTOR, ESTIMATED_WALK, type StreetWalk } from '@/lib/street-walk';
import type { LatLngTuple, Route, RouteDirection, Stop } from '@/types/transport';

// Una calle de oeste a este a la latitud -36,82: 0,004° de longitud son ~356 m.
const LAT = -36.82;
const lngAt = (i: number) => -73.06 + i * 0.004;

function stopsAlong(prefix: string, lat: number, indexes: number[]): Stop[] {
  return indexes.map((i) => ({ id: `${prefix}${i}`, name: `${prefix}${i}`, lat, lng: lngAt(i) }));
}

function direction(directionId: 0 | 1, destination: string, stops: Stop[]): RouteDirection {
  return {
    directionId,
    headsign: `Test - ${destination}`,
    destination,
    variant: `T${directionId === 0 ? 'I' : 'R'}`,
    stops,
    path: stops.map((s): LatLngTuple => [s.lat, s.lng]),
  };
}

function route(id: string, fields: Partial<Route>): Route {
  return {
    id,
    code: id,
    name: id,
    type: 'micro',
    color: '#0ea5e9',
    operator: 'Test',
    headway: '',
    hours: '',
    frequencyByDay: {},
    stops: [],
    path: [],
    ...fields,
  };
}

// Ida por una calle hacia el este; regreso por la paralela, 111 m al sur, hacia el oeste.
const outbound = stopsAlong('I', LAT, [0, 1, 2, 3, 4, 5]);
const inbound = stopsAlong('R', LAT - 0.001, [5, 4, 3, 2, 1, 0]);
const twoWay = route('dos-sentidos', {
  directions: [direction(0, 'Este', outbound), direction(1, 'Oeste', inbound)],
});

const east: [number, number] = [LAT - 0.001, lngAt(5)];
const west: [number, number] = [LAT - 0.001, lngAt(0)];

describe('planTrips', () => {
  it('toma el sentido en que A queda antes que B, con sus paraderos', () => {
    const { trips, oppositeOnly } = planTrips(east, west, [twoWay]);
    expect(oppositeOnly).toEqual([]);
    expect(trips).toHaveLength(1);
    const [trip] = trips;
    expect(trip.directionId).toBe(1);
    expect(trip.directionKey).toBe('dos-sentidos#1');
    expect(trip.destination).toBe('Oeste');
    expect(trip.board.id).toBe('R5');
    expect(trip.alight.id).toBe('R0');
    expect(trip.boardMeters).toBeLessThan(1);
    expect(trip.alightMeters).toBeLessThan(1);
    expect(trip.stopsBetween).toBe(5);
    // Cinco tramos de ~356 m por el trazado del sentido.
    expect(trip.km).toBeCloseTo(1.78, 1);
  });

  it('deja fuera lo que solo pasa en el orden contrario, y lo cuenta aparte', () => {
    // Los dos sentidos van hacia el este: de este a oeste no sirve ninguno.
    const oneWay = route('solo-al-este', {
      directions: [direction(0, 'Este', outbound), direction(1, 'Este', stopsAlong('S', LAT - 0.001, [0, 1, 2, 3, 4, 5]))],
    });
    // Pasa cerca de A, pero no de B: ni sirve ni se cuenta.
    const onlyNearA = route('solo-cerca-de-a', { directions: [direction(0, 'Norte', stopsAlong('N', LAT - 0.001, [5]))] });
    const { trips, oppositeOnly } = planTrips(east, west, [oneWay, onlyNearA, twoWay]);
    expect(trips.map((t) => t.route.id)).toEqual(['dos-sentidos']);
    expect(oppositeOnly.map((r) => r.id)).toEqual(['solo-al-este']);
  });

  it('con A y B junto al mismo paradero no hay pareja: ni sirve ni se cuenta «en el otro sentido»', () => {
    // Un solo paradero a menos de 400 m de A y de B, en los dos sentidos.
    const sole = route('un-paradero', {
      directions: [direction(0, 'Este', stopsAlong('U', LAT, [2])), direction(1, 'Oeste', stopsAlong('V', LAT, [2]))],
    });
    const plan = planTrips([LAT, lngAt(2) - 0.002], [LAT, lngAt(2) + 0.002], [sole]);
    expect(plan).toEqual({ trips: [], oppositeOnly: [], streets: false });
  });

  it('en el Biotrén el sentido sigue route.stops, hacia adelante o hacia atrás', () => {
    const stations = stopsAlong('E', LAT, [0, 1, 2, 3]);
    const train = route('bt-test', {
      type: 'biotren',
      stops: stations,
      path: stations.map((s): LatLngTuple => [s.lat, s.lng]),
    });
    const forward = planTrips([LAT, lngAt(1)], [LAT, lngAt(3)], [train]).trips[0];
    expect(forward.directionId).toBeNull();
    expect(forward.directionKey).toBe('forward');
    expect(forward.destination).toBe('E3');
    expect([forward.board.id, forward.alight.id, forward.stopsBetween]).toEqual(['E1', 'E3', 2]);

    const reverse = planTrips([LAT, lngAt(3)], [LAT, lngAt(0)], [train]).trips[0];
    expect(reverse.directionKey).toBe('reverse');
    expect(reverse.destination).toBe('E0');
    expect([reverse.board.id, reverse.alight.id, reverse.stopsBetween]).toEqual(['E3', 'E0', 3]);
    expect(reverse.km).toBeCloseTo(1.07, 1);
  });

  it('ordena por lo que se camina y no ofrece subir a más de 500 m a pie', () => {
    // La misma ida, corrida 300 m al norte (~390 m a pie con el factor típico): sirve, pero se camina más.
    const farther = route('mas-lejos', {
      directions: [direction(1, 'Oeste', stopsAlong('L', LAT - 0.001 + 0.0027, [5, 4, 3, 2, 1, 0]))],
    });
    const tooFar = route('demasiado-lejos', {
      directions: [direction(1, 'Oeste', stopsAlong('X', LAT - 0.001 + 0.005, [5, 4, 3, 2, 1, 0]))],
    });
    const { trips } = planTrips(east, west, [tooFar, farther, twoWay]);
    expect(trips.map((t) => t.route.id)).toEqual(['dos-sentidos', 'mas-lejos']);
  });
});

describe('plannerPoolLabel', () => {
  it('concuerda en número y nunca dice «las 1»', () => {
    expect(plannerPoolLabel(0)).toBe('ninguna línea del mapa');
    expect(plannerPoolLabel(1)).toBe('la única línea del mapa');
    expect(plannerPoolLabel(2)).toBe('las 2 líneas del mapa');
    for (const n of [0, 1, 2]) expect(plannerPoolLabel(n)).not.toMatch(/las 1\b|\b0 líneas/);
  });
});

describe('oppositeOnlySentence', () => {
  it('concuerda en número', () => {
    expect(oppositeOnlySentence(1)).toBe('1 recorrido pasa cerca, pero en el otro sentido');
    expect(oppositeOnlySentence(2)).toBe('2 recorridos pasan cerca, pero en el otro sentido');
  });
});

// Una calle de sur a norte que cruza la de oeste a este en lngAt(3).
const latAt = (i: number) => LAT + i * 0.0036;
function northStops(prefix: string, lng: number, indexes: number[]): Stop[] {
  return indexes.map((i) => ({ id: `${prefix}${i}`, name: `${prefix}${i}`, lat: latAt(i), lng }));
}

describe('planTransfers y planJourney', () => {
  // Hacia el este por la calle de siempre; hacia el norte desde el cruce (100 m al este del paradero I3).
  const eastbound = route('al-este', { directions: [direction(0, 'Este', outbound)] });
  const northbound = route('al-norte', { directions: [direction(0, 'Norte', northStops('N', lngAt(3) + 0.0011, [0, 1, 2, 3, 4]))] });
  const a: [number, number] = [LAT, lngAt(0)];
  const b: [number, number] = [latAt(4), lngAt(3) + 0.0011];

  it('sin directo, combina dos micros: sube cerca de A, cambia a pie y baja cerca de B', () => {
    expect(planTrips(a, b, [eastbound, northbound]).trips).toEqual([]);
    const [only, ...rest] = planTransfers(a, b, [eastbound, northbound]);
    expect(rest).toEqual([]);
    expect(only.key).toBe('al-este#0>al-norte#0');
    expect([only.first.board.id, only.first.alight.id, only.second.board.id, only.second.alight.id]).toEqual(['I0', 'I3', 'N0', 'N4']);
    // ~98 m en línea recta, por el factor típico mientras no hay datos de calles.
    expect(only.transferMeters).toBeCloseTo(98 * DEFAULT_WALK_FACTOR, -1);
    expect([only.first.stopsBetween, only.second.stopsBetween]).toEqual([3, 4]);
  });

  it('no cambia si el paradero de la otra queda a más de 400 m a pie, ni de un recorrido al mismo', () => {
    const farNorth = route('al-norte-lejos', { directions: [direction(0, 'Norte', northStops('F', lngAt(5) + 0.004, [0, 1, 2, 3, 4]))] });
    expect(planTransfers(a, [latAt(4), lngAt(5) + 0.004], [eastbound, farNorth])).toEqual([]);
    expect(planTransfers(a, b, [eastbound])).toEqual([]);
  });

  it('junta en una combinación las que suben, cambian y bajan en los mismos paraderos', () => {
    const twin = route('al-norte-gemela', { directions: [direction(0, 'Norte', northStops('N', lngAt(3) + 0.0011, [0, 1, 2, 3, 4]))] });
    const transfers = planTransfers(a, b, [eastbound, northbound, twin]);
    expect(transfers).toHaveLength(1);
    expect(transfers[0].alsoSecond.map((r) => r.id)).toEqual(['al-norte-gemela']);
    expect(transfers[0].alsoFirst).toEqual([]);
  });

  it('con un directo no busca más; sin él, ofrece caminar hasta 1 km y las combinaciones', () => {
    expect(planJourney(east, west, [twoWay])).toEqual(planTrips(east, west, [twoWay]));
    // B a ~600 m al norte del último paradero de la ida (~780 m a pie): a 500 m no sirve, a 1 km sí.
    const plan = planJourney(a, [LAT + 0.0054, lngAt(5)], [eastbound, northbound]);
    expect(plan.trips).toEqual([]);
    expect(plan.wider?.map((t) => t.route.id)).toEqual(['al-este']);
    expect(plan.transfers).toBeDefined();
  });
});

/** Calles de mentira: la línea recta, salvo lo que diga `blocked` (sin camino corto) o `detour` (un factor por paradero). */
function fakeWalk({ blocked = [] as Array<[string, string]>, detour = {} as Record<string, number> } = {}): StreetWalk {
  const straight = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => distanceMeters([a.lat, a.lng], [b.lat, b.lng]);
  return {
    streets: true,
    toStop: (point, stop) => distanceMeters(point, [stop.lat, stop.lng]) * (detour[stop.id] ?? 1),
    between: (a, b) =>
      blocked.some(([x, y]) => (x === a.id && y === b.id) || (x === b.id && y === a.id)) ? Infinity : straight(a, b),
  };
}

describe('caminando por calles', () => {
  const eastbound = route('al-este', { directions: [direction(0, 'Este', outbound)] });
  const northbound = route('al-norte', { directions: [direction(0, 'Norte', northStops('N', lngAt(3) + 0.0011, [0, 1, 2, 3, 4]))] });
  const a: [number, number] = [LAT, lngAt(0)];
  const b: [number, number] = [latAt(4), lngAt(3) + 0.0011];

  it('no cambia de micro donde por calles no hay camino corto, aunque en línea recta queden a 100 m', () => {
    expect(planTransfers(a, b, [eastbound, northbound], { walk: fakeWalk() })).toHaveLength(1);
    // Un río o una vía del tren entre I3 y N0 (y entre I4 y N0, la otra opción).
    const river = fakeWalk({ blocked: [['I3', 'N0'], ['I4', 'N0'], ['I2', 'N0'], ['I5', 'N0']] });
    expect(planTransfers(a, b, [eastbound, northbound], { walk: river })).toEqual([]);
  });

  it('el paradero que en línea recta queda cerca pero por calles lejos no es el de subida', () => {
    // Desde un punto entre I0 e I1: I0 queda más cerca en línea recta, pero hay que rodear.
    const point: [number, number] = [LAT + 0.0005, lngAt(0) + 0.0015];
    const plain = planTrips(point, [LAT, lngAt(5)], [eastbound], 500, fakeWalk());
    expect(plain.trips[0].board.id).toBe('I0');
    const around = planTrips(point, [LAT, lngAt(5)], [eastbound], 500, fakeWalk({ detour: { I0: 2.5 } }));
    expect(around.trips[0].board.id).toBe('I1');
    expect(around.streets).toBe(true);
  });

  it('sin datos de calles se dice: el plan queda con streets en false', () => {
    expect(planJourney(east, west, [twoWay], ESTIMATED_WALK).streets).toBe(false);
    expect(planJourney(east, west, [twoWay], fakeWalk()).streets).toBe(true);
  });
});

describe('walkLimitLabel', () => {
  it('en metros bajo 1 km y en km desde ahí', () => {
    expect(walkLimitLabel(400)).toBe('400 m');
    expect(walkLimitLabel(1000)).toBe('1 km');
    expect(walkLimitLabel(1500)).toBe('1,5 km');
  });
});
