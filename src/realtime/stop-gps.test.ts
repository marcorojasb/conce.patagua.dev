import { describe, expect, it } from 'vitest';
import type { BusSpeeds } from '@/lib/bus-speeds';
import { GPS_ONLY_MAX_AGE_MS, type LiveArrival } from '@/realtime/live-arrivals';
import { GPS_MAX_AGE_MS, type GpsVehicle, type ServiceGps } from '@/realtime/route-vehicles';
import {
  STOP_GPS,
  approachArrivals,
  approachingVehicles,
  emptyStopGpsMemory,
  rememberStopGps,
  stopGpsSelection,
} from '@/realtime/stop-gps';
import type { LatLngTuple, Route, RouteDirection, ServiceSpans, Stop } from '@/types/transport';

// Un recorrido sintético recto hacia el norte: un vértice cada 50 m y un
// paradero cada 300 m (A en 0 m, B en 300 m, …, F en 1500 m). El regreso va
// por la misma calle hacia el sur.
const LAT0 = -36.827;
const LNG0 = -73.05;
const M_PER_DEG_LAT = 111_320;
const latAt = (m: number) => LAT0 + m / M_PER_DEG_LAT;
const lngEast = (m: number) => LNG0 + m / (M_PER_DEG_LAT * Math.cos(LAT0 * (Math.PI / 180)));
const PATH: LatLngTuple[] = Array.from({ length: 31 }, (_, i) => [latAt(i * 50), LNG0]);
const STOPS: Stop[] = ['A', 'B', 'C', 'D', 'E', 'F'].map((id, i) => ({ id: `gtfs-stop-${id}`, name: id, lat: latAt(i * 300), lng: LNG0 }));

const NOW = Date.UTC(2026, 11, 9, 13, 0, 0); // miércoles 10:00 en Chile
const ALL_DAY: ServiceSpans = Array.from({ length: 7 }, () => [[0, 1440]]);

function routeOf(code: string, extra: Partial<Route> = {}): Route {
  const forward: RouteDirection = { directionId: 0, headsign: `${code} norte`, destination: 'Norte', path: PATH, stops: STOPS };
  const back: RouteDirection = {
    directionId: 1,
    headsign: `${code} sur`,
    destination: 'Sur',
    path: [...PATH].reverse(),
    stops: [...STOPS].reverse(),
  };
  return {
    id: `gtfs-route-${code}`,
    code,
    name: code,
    type: 'micro',
    color: '#123456',
    operator: 'Prueba',
    headway: '',
    hours: '',
    frequencyByDay: {},
    stops: STOPS,
    path: PATH,
    directions: [forward, back],
    serviceSpans: ALL_DAY,
    ...extra,
  };
}

const R201 = routeOf('201');

function bus(plate: string | null, m: number, fields: Partial<GpsVehicle> = {}): GpsVehicle {
  return {
    service: '201I',
    direction: 'I',
    plate,
    lat: latAt(m),
    lng: LNG0,
    bearing: 0,
    reportedAt: NOW - 30_000,
    universalAccess: false,
    electric: false,
    ...fields,
  };
}

const ok = (vehicles: GpsVehicle[]): ServiceGps => ({ status: 'ok', fetchedAt: NOW - 5_000, vehicles });

function speedsOf(segments: Record<string, number>, generatedAt = NOW - 10 * 60_000): BusSpeeds {
  return {
    network: 'abcdef',
    generatedAt,
    windowMinutes: 60,
    segments: new Map(Object.entries(segments).map(([key, kmh]) => [key, [kmh, 3] as const])),
  };
}

/** Todos los tramos del norte a 36 km/h (10 m/s). */
const STEADY = speedsOf({ 'A>B': 36, 'B>C': 36, 'C>D': 36, 'D>E': 36, 'E>F': 36 });

describe('stopGpsSelection: qué sentidos del paradero se consultan', () => {
  it('los dos servicios de la 201 en el sentido que pasa; primero el que la lista no trae', () => {
    const selection = stopGpsSelection('gtfs-stop-C', [R201], [{ route: '201I', direction: 'I' }], new Date(NOW));
    // C está en los dos sentidos: los que la lista no trae (201AU de ida, los dos de regreso) van antes que la 201 de ida.
    expect(selection.pairs).toEqual(['201AUI:I', '201R:R', '201AUR:R', '201I:I']);
    expect(selection.targets.get('201AUI:I')?.direction.directionId).toBe(0);
    expect(selection.targets.get('201R:R')?.direction.directionId).toBe(1);
  });

  it('sin los sentidos que nacen o terminan en el paradero', () => {
    // A es la cabecera del norte y el final del sur; F, al revés.
    expect(stopGpsSelection('gtfs-stop-A', [R201], [], new Date(NOW)).pairs).toEqual([]);
    expect(stopGpsSelection('gtfs-stop-F', [R201], [], new Date(NOW)).pairs).toEqual([]);
  });

  it('las que la lista trae con más micros, después; las de recorridos fuera de servicio, al final', () => {
    const asleep = routeOf('30QR', { serviceSpans: Array.from({ length: 7 }, () => []) });
    const listed = [
      { route: '201I', direction: 'I' as const },
      { route: '201I', direction: 'I' as const },
      { route: '201AUI', direction: 'I' as const },
    ];
    const selection = stopGpsSelection('gtfs-stop-C', [asleep, R201], listed, new Date(NOW));
    expect(selection.pairs).toEqual(['201R:R', '201AUR:R', '201AUI:I', '201I:I', '30Q:I', '30R:R']);
  });

  it(`a lo más ${STOP_GPS.maxPairs} sentidos por vuelta, pero conoce todos los del paradero`, () => {
    const routes = ['10AB', '11CD', '12EF', '13GH', '14JK'].map((code) => routeOf(code));
    const selection = stopGpsSelection('gtfs-stop-C', routes, [], new Date(NOW));
    expect(selection.pairs).toHaveLength(STOP_GPS.maxPairs);
    expect(selection.targets.size).toBe(10);
  });
});

describe('stopGpsSelection: las tandas rotan por todos los sentidos del paradero', () => {
  const routes = ['10AB', '11CD', '12EF', '13GH', '14JK'].map((code) => routeOf(code));
  const asked = (pairs: readonly string[], at: number) => Object.fromEntries(pairs.map((pair) => [pair, at]));

  it('la vuelta siguiente empieza por los que no se pidieron', () => {
    const first = stopGpsSelection('gtfs-stop-C', routes, [], new Date(NOW));
    const second = stopGpsSelection('gtfs-stop-C', routes, [], new Date(NOW + 30_000), { askedAt: asked(first.pairs, NOW) });
    const left = [...first.targets.keys()].filter((pair) => !first.pairs.includes(pair));
    expect(left).toHaveLength(2);
    expect(second.pairs.slice(0, 2)).toEqual(left);
    expect(new Set([...first.pairs, ...second.pairs]).size).toBe(10);
  });

  it(`55 sentidos (O'Higgins esq. Orompello) se recorren todos en ${Math.ceil(55 / STOP_GPS.maxPairs)} vueltas`, () => {
    const many = Array.from({ length: 28 }, (_, i) => routeOf(`${10 + i}AB`));
    let askedAt: Record<string, number> = {};
    const seen = new Set<string>();
    let rounds = 0;
    for (; seen.size < 55 && rounds < 20; rounds += 1) {
      const at = NOW + rounds * 30_000;
      const { pairs, targets } = stopGpsSelection('gtfs-stop-C', many, [], new Date(at), { askedAt });
      expect(targets.size).toBe(56);
      expect(pairs).toHaveLength(STOP_GPS.maxPairs);
      for (const pair of pairs) seen.add(pair);
      askedAt = { ...askedAt, ...asked(pairs, at) };
    }
    expect(rounds).toBe(Math.ceil(56 / STOP_GPS.maxPairs));
  });

  it('en régimen, cada sentido se vuelve a pedir cada N / 8 vueltas, aunque la lista cambie', () => {
    // 10 sentidos: cada uno, cada 2 vueltas (1 min), también si la lista empieza a traer una línea.
    const lastAsked = new Map<string, number>();
    let askedAt: Record<string, number> = {};
    for (let round = 0; round < 12; round += 1) {
      const at = NOW + round * 30_000;
      const listed = round >= 5 ? [{ route: '13G', direction: 'I' as const }] : [];
      const { pairs } = stopGpsSelection('gtfs-stop-C', routes, listed, new Date(at), { askedAt });
      for (const pair of pairs) lastAsked.set(pair, at);
      askedAt = { ...askedAt, ...asked(pairs, at) };
      // Desde la segunda vuelta, ninguno lleva más de una vuelta sin pedirse.
      if (round >= 1) {
        expect(lastAsked.size).toBe(10);
        for (const when of lastAsked.values()) expect(at - when).toBeLessThanOrEqual(30_000);
      }
    }
  });

  it('con 8 sentidos o menos se piden todos en cada vuelta', () => {
    const first = stopGpsSelection('gtfs-stop-C', [R201], [], new Date(NOW));
    const next = stopGpsSelection('gtfs-stop-C', [R201], [], new Date(NOW + 30_000), { askedAt: asked(first.pairs, NOW) });
    expect(next.pairs.sort()).toEqual([...first.pairs].sort());
  });
});

describe('rememberStopGps: lo que dejan las tandas', () => {
  const answer = (fetchedAt: number, plate: string): ServiceGps => ({ status: 'ok', fetchedAt, vehicles: [bus(plate, 400)] });

  it('guarda cada par pedido con su hora, aunque no haya respondido', () => {
    const memory = rememberStopGps(emptyStopGpsMemory('gtfs-stop-E'), { '201I:I': answer(NOW, 'PRUE20') }, ['201I:I', '201AUI:I'], NOW);
    expect(memory.askedAt).toEqual({ '201I:I': NOW, '201AUI:I': NOW });
    expect(Object.keys(memory.services)).toEqual(['201I:I']);
    expect(memory.pausedUntil).toBe(0);
  });

  it('un par que esta vez falló conserva lo último bueno; uno más viejo no pisa al nuevo', () => {
    let memory = rememberStopGps(emptyStopGpsMemory('gtfs-stop-E'), { '201I:I': answer(NOW, 'PRUE21') }, ['201I:I'], NOW);
    memory = rememberStopGps(memory, { '201I:I': { status: 'unavailable' } }, ['201I:I'], NOW + 30_000);
    expect(memory.services['201I:I'].vehicles[0].plate).toBe('PRUE21');
    expect(memory.askedAt['201I:I']).toBe(NOW + 30_000);
    memory = rememberStopGps(memory, { '201I:I': answer(NOW - 10_000, 'PRUE22') }, ['201I:I'], NOW + 60_000);
    expect(memory.services['201I:I'].vehicles[0].plate).toBe('PRUE21');
  });

  it(`si la intermediaria llegó a su tope, pausa ${STOP_GPS.pauseMs / 1000} s`, () => {
    const memory = rememberStopGps(emptyStopGpsMemory('gtfs-stop-E'), { '201I:I': { status: 'rate_limited' } }, ['201I:I'], NOW);
    expect(memory.pausedUntil).toBe(NOW + STOP_GPS.pauseMs);
  });

  it('una micro de una tanda anterior sigue viniendo mientras su GPS no pase de GPS_MAX_AGE_MS', () => {
    const selection = stopGpsSelection('gtfs-stop-E', [R201], [], new Date(NOW));
    let memory = rememberStopGps(emptyStopGpsMemory('gtfs-stop-E'), { '201I:I': answer(NOW - 5_000, 'PRUE23') }, ['201I:I'], NOW);
    memory = rememberStopGps(memory, { '201AUI:I': { status: 'ok', fetchedAt: NOW + 25_000, vehicles: [] } }, ['201AUI:I'], NOW + 30_000);
    expect(approachingVehicles('gtfs-stop-E', selection, memory.services, NOW + 30_000).map((a) => a.vehicle.plate)).toEqual(['PRUE23']);
    // Su reporte es de NOW − 30 s: pasado GPS_MAX_AGE_MS ya no cuenta.
    expect(approachingVehicles('gtfs-stop-E', selection, memory.services, NOW - 30_000 + GPS_MAX_AGE_MS + 1_000)).toEqual([]);
  });
});

describe('approachingVehicles: las que vienen según su GPS y su trazado', () => {
  const selection = stopGpsSelection('gtfs-stop-E', [R201], [], new Date(NOW));
  const viene = (vehicles: GpsVehicle[]) =>
    approachingVehicles('gtfs-stop-E', selection, { '201I:I': ok(vehicles) }, NOW).map((a) => a.vehicle.plate);

  it('una micro en su trazado, en su sentido y antes del paradero viene', () => {
    const [a] = approachingVehicles('gtfs-stop-E', selection, { '201I:I': ok([bus('PRUE01', 400)]) }, NOW);
    expect(a.along).toBeCloseTo(400, 0);
    expect(a.stopAlong).toBeCloseTo(1200, 0);
    expect(a.positionAt).toBe(NOW - 30_000);
  });

  it('no en la cabecera, ni al revés de su sentido, ni lejos de su trazado, ni ya pasada', () => {
    expect(viene([bus('PRUE02', 100)])).toEqual([]);
    expect(viene([bus('PRUE03', 400, { bearing: 180 })])).toEqual([]);
    expect(viene([bus('PRUE04', 400, { lng: lngEast(80) })])).toEqual([]);
    expect(viene([bus('PRUE05', 1300)])).toEqual([]);
    // Recién pasándolo (o detenida en él) todavía cuenta; sin rumbo no se puede saber el sentido, y cuenta.
    expect(viene([bus('PRUE06', 1230), bus('PRUE07', 400, { bearing: null })])).toEqual(['PRUE06', 'PRUE07']);
  });

  it('no con un GPS de más de GPS_MAX_AGE_MS, que el mapa ya no dibuja', () => {
    expect(viene([bus('PRUE08', 400, { reportedAt: NOW - GPS_MAX_AGE_MS - 1_000 })])).toEqual([]);
    expect(GPS_ONLY_MAX_AGE_MS).toBe(GPS_MAX_AGE_MS);
  });

  it('una patente en dos servicios queda una vez, con su GPS más nuevo', () => {
    const both = stopGpsSelection('gtfs-stop-E', [R201], [], new Date(NOW));
    const out = approachingVehicles(
      'gtfs-stop-E',
      both,
      {
        '201I:I': ok([bus('PRUE09', 400, { reportedAt: NOW - 60_000 })]),
        '201AUI:I': ok([bus('PRUE09', 500, { service: '201AUI', reportedAt: NOW - 20_000 })]),
      },
      NOW,
    );
    expect(out).toHaveLength(1);
    expect(out[0].pair).toBe('201AUI:I');
    expect(out[0].along).toBeCloseTo(500, 0);
  });

  it('un par que no respondió o sin micros no aporta', () => {
    expect(approachingVehicles('gtfs-stop-E', selection, { '201I:I': { status: 'rate_limited' } }, NOW)).toEqual([]);
    expect(approachingVehicles('gtfs-stop-E', selection, {}, NOW)).toEqual([]);
  });
});

describe('approachArrivals: la hora que estima el visor', () => {
  const selection = stopGpsSelection('gtfs-stop-E', [R201], [], new Date(NOW));
  const at = (m: number, fields: Partial<GpsVehicle> = {}) =>
    approachingVehicles('gtfs-stop-E', selection, { '201I:I': ok([bus('PRUE10', m, fields)]) }, NOW);

  it('desde su GPS, con la velocidad medida de cada tramo', () => {
    // 800 m a 10 m/s desde un reporte de hace 30 s: llega en 50 s.
    const [arrival] = approachArrivals(at(400), STEADY, NOW);
    expect(arrival).toMatchObject<Partial<LiveArrival>>({
      route: '201I',
      direction: 'I',
      plate: 'PRUE10',
      realtime: true,
      arrivalAt: NOW + 50_000,
      distanceM: null,
      tripId: null,
    });
    expect(arrival.gpsOnly).toMatchObject({ timed: true, positionAt: NOW - 30_000, bearing: 0 });
    expect(arrival.gpsOnly!.alongM).toBeCloseTo(800, 0);
  });

  it('con poco del camino medido no da minutos: la velocidad de respaldo solo ordena', () => {
    // De 400 a 1200 m solo B>C (200 de 800 m) tiene velocidad: el resto va con la mediana.
    const [arrival] = approachArrivals(at(400), speedsOf({ 'B>C': 36 }), NOW);
    expect(arrival.gpsOnly!.timed).toBe(false);
    expect(arrival.arrivalAt).toBe(NOW + 50_000);
    // Sin velocidades (o de un recolector detenido) tampoco.
    expect(approachArrivals(at(400), null, NOW)[0].gpsOnly!.timed).toBe(false);
    expect(approachArrivals(at(400), speedsOf({ 'B>C': 36 }, NOW - 2 * 3600_000), NOW)[0].gpsOnly!.timed).toBe(false);
  });

  it(`solo las que llegarían en ${STOP_GPS.horizonMs / 60_000} min`, () => {
    const slow = speedsOf({ 'A>B': 1, 'B>C': 1, 'C>D': 1, 'D>E': 1, 'E>F': 1 });
    expect(approachArrivals(at(400), slow, NOW)).toEqual([]);
  });

  it('una que según su GPS ya debía haber pasado no viene; recién en el paradero, llega ya', () => {
    expect(approachArrivals(at(1230, { reportedAt: NOW - 3 * 60_000 }), STEADY, NOW)).toEqual([]);
    const [arriving] = approachArrivals(at(1230, { reportedAt: NOW - 20_000 }), STEADY, NOW);
    expect(arriving.arrivalAt).toBe(NOW - 20_000);
    expect(arriving.gpsOnly).toMatchObject({ alongM: 0, timed: true });
  });

  it('con el equipo corrido, las horas quedan en su reloj', () => {
    const [arrival] = approachArrivals(at(400), STEADY, NOW, 6 * 60_000);
    expect(arrival.arrivalAt).toBe(NOW + 50_000 + 6 * 60_000);
    expect(arrival.gpsOnly!.positionAt).toBe(NOW - 30_000 + 6 * 60_000);
  });

  it('en orden de llegada', () => {
    const many = approachingVehicles(
      'gtfs-stop-E',
      selection,
      { '201I:I': ok([bus('PRUE11', 400), bus('PRUE12', 900), bus('PRUE13', 600)]) },
      NOW,
    );
    expect(approachArrivals(many, STEADY, NOW).map((a) => a.plate)).toEqual(['PRUE12', 'PRUE13', 'PRUE11']);
  });
});
