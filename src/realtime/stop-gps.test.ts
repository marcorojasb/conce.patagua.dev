import { describe, expect, it } from 'vitest';
import type { BusSpeeds } from '@/lib/bus-speeds';
import { GPS_ONLY_MAX_AGE_MS, PASSED_TOLERANCE_MS, UNLISTED_HORIZON_MS, isGone, type LiveArrival } from '@/realtime/live-arrivals';
import { GPS_MAX_AGE_MS, type GpsVehicle, type ServiceGps } from '@/realtime/route-vehicles';
import {
  STOP_GPS,
  approachArrivals,
  approachingVehicles,
  gtfsStopId,
  listedPositionAt,
  sourceRejected,
  stopGpsSelection,
  stopGpsVehicles,
  stopHoldMs,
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
  it('todos los que pasan, también los dos servicios de la 201 en cada sentido', () => {
    const selection = stopGpsSelection('gtfs-stop-C', [R201]);
    // C está en los dos sentidos.
    expect([...selection.pairs].sort()).toEqual(['201AUI:I', '201AUR:R', '201I:I', '201R:R']);
    expect(selection.targets.get('201AUI:I')?.direction.directionId).toBe(0);
    expect(selection.targets.get('201R:R')?.direction.directionId).toBe(1);
  });

  it('sin los sentidos que nacen o terminan en el paradero', () => {
    // A es la cabecera del norte y el final del sur; F, al revés.
    expect(stopGpsSelection('gtfs-stop-A', [R201]).pairs).toEqual([]);
    expect(stopGpsSelection('gtfs-stop-F', [R201]).pairs).toEqual([]);
  });

  it("todos en cada vuelta, aunque sean muchos: 56 sentidos, más que en O'Higgins esq. Orompello", () => {
    const many = Array.from({ length: 28 }, (_, i) => routeOf(`${10 + i}AB`));
    const selection = stopGpsSelection('gtfs-stop-C', many);
    expect(selection.pairs).toHaveLength(56);
    expect(new Set(selection.pairs).size).toBe(56);
    expect(selection.targets.size).toBe(56);
  });

  it('también los de recorridos fuera de su horario: una micro atrasada igual viene', () => {
    const asleep = routeOf('30QR', { serviceSpans: Array.from({ length: 7 }, () => []) });
    expect(stopGpsSelection('gtfs-stop-C', [asleep]).pairs).toEqual(['30Q:I', '30R:R']);
  });
});

describe('sourceRejected: cuándo se deja de pedir GPS un rato', () => {
  it('solo si la intermediaria dice que la fuente rechazó consultas; una falla o la lentitud, no', () => {
    expect(sourceRejected({ '201I:I': { status: 'rate_limited' }, '201R:R': ok([]) })).toBe(true);
    expect(sourceRejected({ '201I:I': { status: 'unavailable' }, '201R:R': ok([]) })).toBe(false);
    expect(sourceRejected({})).toBe(false);
    expect(STOP_GPS.pauseMs).toBe(60_000);
  });
});

describe('approachingVehicles: las que vienen según su GPS y su trazado', () => {
  const selection = stopGpsSelection('gtfs-stop-E', [R201]);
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
    const both = stopGpsSelection('gtfs-stop-E', [R201]);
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

describe('stopGpsVehicles: las que ya pasaron', () => {
  const selection = stopGpsSelection('gtfs-stop-E', [R201]);
  const of = (services: Record<string, ServiceGps>) => stopGpsVehicles('gtfs-stop-E', selection, services, NOW);

  it('en su trazado, en su sentido y más allá del paradero ya pasó; recién pasándolo todavía viene', () => {
    const out = of({ '201I:I': ok([bus('PRUE14', 1300), bus('PRUE15', 1230), bus('PRUE16', 400), bus(null, 1400)]) });
    expect(out.passed).toEqual(['PRUE14']);
    expect(out.approaching.map((a) => a.vehicle.plate)).toEqual(['PRUE15', 'PRUE16']);
  });

  it('no se da por pasada una lejos de su trazado, al revés de su sentido o con un GPS viejo', () => {
    const out = of({
      '201I:I': ok([
        bus('PRUE17', 1300, { lng: lngEast(80) }),
        bus('PRUE18', 1300, { bearing: 180 }),
        bus('PRUE19', 1300, { reportedAt: NOW - GPS_MAX_AGE_MS - 1_000 }),
      ]),
    });
    expect(out.passed).toEqual([]);
  });

  it('una patente que otro servicio ve venir no se da por pasada', () => {
    const out = of({
      '201I:I': ok([bus('PRUE20', 1300)]),
      '201AUI:I': ok([bus('PRUE20', 900, { service: '201AUI' })]),
    });
    expect(out.passed).toEqual([]);
    expect(out.approaching.map((a) => a.vehicle.plate)).toEqual(['PRUE20']);
  });
});

describe('stopGpsVehicles con la lista: la posición de una micro que el GPS no trae en esta consulta', () => {
  const selection = stopGpsSelection('gtfs-stop-E', [R201]);
  /** Una llegada de la lista, con la posición de su GPS (la lista trae la misma que el GPS). */
  const listedAt = (plate: string | null, m: number, fields: Partial<LiveArrival> = {}): LiveArrival => ({
    route: '201I',
    direction: 'I',
    arrivalAt: NOW + 60_000,
    timeLabel: '1 min',
    distanceM: 500,
    plate,
    tripId: null,
    departsAt: null,
    position: { lat: latAt(m), lng: LNG0 },
    realtime: true,
    universalAccess: false,
    electric: false,
    seenAt: NOW,
    ...fields,
  });
  // Consultado en NOW − 5 s (ok): posiciones de 15, 35 y 85 s al consultarlo.
  const gps = (): Record<string, ServiceGps> => ({
    '201I:I': ok([
      bus('PRUE30', 200, { reportedAt: NOW - 20_000 }),
      bus('PRUE31', 300, { reportedAt: NOW - 40_000 }),
      bus('PRUE32', 250, { reportedAt: NOW - 90_000 }),
    ]),
  });
  /** La lista se consultó 10 s antes que el GPS (la caché de la intermediaria). */
  const LIST_AT = NOW - 10_000;
  const withList = (arrivals: LiveArrival[], services: Record<string, ServiceGps> = gps()) => {
    const positionAt = listedPositionAt(services, LIST_AT);
    return stopGpsVehicles('gtfs-stop-E', selection, services, NOW, positionAt == null ? null : { arrivals, positionAt });
  };

  it('la hora de su posición: la de la consulta de la lista menos la edad mediana del GPS al consultarlo', () => {
    expect(listedPositionAt(gps(), LIST_AT)).toBe(LIST_AT - 35_000);
    expect(listedPositionAt({ '201I:I': ok([bus('PRUE30', 200, { reportedAt: null })]) }, LIST_AT)).toBeNull();
    expect(listedPositionAt({ '201I:I': { status: 'rate_limited' } }, LIST_AT)).toBeNull();
  });

  it('se suma a su par con esa hora y sin rumbo, y lleva los minutos del visor', () => {
    const out = withList([listedAt('PRUE33', 700)]);
    const added = out.approaching.find((a) => a.vehicle.plate === 'PRUE33')!;
    expect(added.pair).toBe('201I:I');
    expect(added.positionAt).toBe(LIST_AT - 35_000);
    expect(added.vehicle.bearing).toBeNull();
    expect(Math.round(added.along)).toBe(700);
    const [arrival] = approachArrivals([added], STEADY, NOW);
    expect(arrival.gps?.timed).toBe(true);
    // 500 m a 36 km/h: 50 s desde su posición.
    expect(arrival.arrivalAt).toBe(LIST_AT - 35_000 + 50_000);
  });

  it('no se repite si el GPS la trae, en este u otro de sus sentidos', () => {
    const services = { ...gps(), '201AUI:I': ok([bus('PRUE34', 400, { service: '201AUI' })]) };
    const out = withList([listedAt('PRUE31', 900), listedAt('PRUE34', 900)], services);
    expect(out.approaching.filter((a) => a.vehicle.plate === 'PRUE31').map((a) => Math.round(a.along))).toEqual([300]);
    expect(out.approaching.filter((a) => a.vehicle.plate === 'PRUE34').map((a) => Math.round(a.along))).toEqual([400]);
  });

  it('solo las que la lista trae en vivo, con patente y posición; no las que esperan en la cabecera', () => {
    const out = withList([
      listedAt('PRUE35', 700, { realtime: false }),
      listedAt('PRUE36', 700, { departsAt: NOW + 5 * 60_000 }),
      listedAt(null, 700),
      listedAt('PRUE37', 700, { position: null }),
      listedAt('PRUE38', 700, { direction: null }),
    ]);
    expect(out.approaching.map((a) => a.vehicle.plate)).toEqual(['PRUE30', 'PRUE31', 'PRUE32']);
  });

  it('nunca se da por pasada: sin rumbo ni hora propia, puede ser otra vuelta del recorrido', () => {
    const out = withList([listedAt('PRUE39', 1300)]);
    expect(out.passed).toEqual([]);
    expect(out.approaching.map((a) => a.vehicle.plate)).not.toContain('PRUE39');
  });

  it('en un par que no respondió o que no es del paradero no se suma', () => {
    const down = { ...gps(), '201AUI:I': { status: 'rate_limited' } as const };
    expect(withList([listedAt('PRUE41', 700, { route: '201AUI' })], down).approaching.map((a) => a.vehicle.plate)).not.toContain('PRUE41');
    expect(withList([listedAt('PRUE42', 700, { route: '99X' })]).approaching.map((a) => a.vehicle.plate)).not.toContain('PRUE42');
  });

  it('sin rumbo no se usa donde el recorrido pasa dos veces cerca; con rumbo, el GPS sí dice en cuál va', () => {
    // La 10A sube 900 m al norte y baja 30 m al este hasta los 450 m; el
    // paradero L3 queda en la bajada, a la altura de los 600 m (1.230 m de recorrido).
    const up: LatLngTuple[] = Array.from({ length: 19 }, (_, i) => [latAt(i * 50), LNG0]);
    const down: LatLngTuple[] = Array.from({ length: 10 }, (_, i) => [latAt(900 - i * 50), lngEast(30)]);
    const stop = (id: string, m: number, east = 0): Stop => ({ id: `gtfs-stop-${id}`, name: id, lat: latAt(m), lng: lngEast(east) });
    const loopStops = [stop('L0', 0), stop('L1', 450), stop('L2', 900, 15), stop('L3', 600, 30), stop('L4', 450, 30)];
    const loop: Route = {
      ...routeOf('10AN'),
      directions: [{ directionId: 0, headsign: '10A', destination: 'Vuelta', path: [...up, ...down], stops: loopStops }],
    };
    const loopSelection = stopGpsSelection('gtfs-stop-L3', [loop]);
    expect(loopSelection.pairs).toEqual(['10A:I']);
    const at = (plate: string, m: number, east: number): LiveArrival => ({
      ...listedAt(plate, m),
      route: '10A',
      position: { lat: latAt(m), lng: lngEast(east) },
    });
    const services = { '10A:I': ok([bus('PRUE50', 300, { service: '10A' })]) };
    const positionAt = listedPositionAt(services, LIST_AT)!;
    const out = stopGpsVehicles('gtfs-stop-L3', loopSelection, services, NOW, {
      arrivals: [at('PRUE51', 700, 15), at('PRUE52', 250, 0)],
      positionAt,
    });
    // A los 700 m, entre la subida y la bajada: no se sabe si le faltan 530 m o 1.130 m.
    expect(out.approaching.map((a) => a.vehicle.plate)).toEqual(['PRUE50', 'PRUE52']);
    expect(out.passed).toEqual([]);
    // Con rumbo, la misma posición se ubica en su pasada.
    const withBearing = (bearing: number) =>
      stopGpsVehicles('gtfs-stop-L3', loopSelection, { '10A:I': ok([bus('PRUE53', 700, { service: '10A', lng: lngEast(15), bearing })]) }, NOW)
        .approaching.map((a) => Math.round(a.stopAlong - a.along));
    expect(withBearing(0)).toEqual([1230 - 700]);
    expect(withBearing(180)).toEqual([1230 - 1130]);
  });
});

describe('approachArrivals: la hora que estima el visor', () => {
  const selection = stopGpsSelection('gtfs-stop-E', [R201]);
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
    expect(arrival.gps).toMatchObject({ timed: true, positionAt: NOW - 30_000, bearing: 0 });
    expect(arrival.gps!.alongM).toBeCloseTo(800, 0);
  });

  it('con poco del camino medido no da minutos: la velocidad de respaldo solo ordena', () => {
    // De 400 a 1200 m solo B>C (200 de 800 m) tiene velocidad: el resto va con la mediana.
    const [arrival] = approachArrivals(at(400), speedsOf({ 'B>C': 36 }), NOW);
    expect(arrival.gps!.timed).toBe(false);
    expect(arrival.arrivalAt).toBe(NOW + 50_000);
    // Sin velocidades (o de un recolector detenido) tampoco.
    expect(approachArrivals(at(400), null, NOW)[0].gps!.timed).toBe(false);
    expect(approachArrivals(at(400), speedsOf({ 'B>C': 36 }, NOW - 2 * 3600_000), NOW)[0].gps!.timed).toBe(false);
  });

  it(`a ${STOP_GPS.passedM} m o menos ya está en el paradero: llega aunque ese trecho no tenga velocidad medida`, () => {
    // E está en 1200 m; a 1170 m le faltan 30 m y D>E no tiene velocidad.
    const [close] = approachArrivals(at(1170), speedsOf({ 'B>C': 36 }), NOW);
    expect(close.gps).toMatchObject({ timed: true });
    expect(close.arrivalAt - NOW).toBeLessThan(30_000);
    expect(approachArrivals(at(1170), null, NOW)[0].gps!.timed).toBe(true);
    // A 100 m, sin medida, no: podría tardar.
    expect(approachArrivals(at(1100), speedsOf({ 'B>C': 36 }), NOW)[0].gps!.timed).toBe(false);
  });

  it(`también las que llegarían en más de ${UNLISTED_HORIZON_MS / 60_000} min: si la lista las trae, valen sus minutos del GPS`, () => {
    // 800 m a 1 km/h: 48 min.
    const slow = speedsOf({ 'A>B': 1, 'B>C': 1, 'C>D': 1, 'D>E': 1, 'E>F': 1 });
    const [far] = approachArrivals(at(400), slow, NOW);
    expect(far.arrivalAt - NOW).toBeGreaterThan(UNLISTED_HORIZON_MS);
    expect(far.gps!.timed).toBe(true);
  });

  it('una que según su GPS ya debía haber pasado va dada por ida (así la lista no la vuelve a mostrar); recién en el paradero, llega ya', () => {
    const [gone] = approachArrivals(at(1230, { reportedAt: NOW - 3 * 60_000 }), STEADY, NOW);
    expect(gone.arrivalAt).toBe(NOW - 3 * 60_000);
    expect(isGone(gone, NOW)).toBe(true);
    const [arriving] = approachArrivals(at(1230, { reportedAt: NOW - 20_000 }), STEADY, NOW);
    expect(arriving.arrivalAt).toBe(NOW - 20_000);
    expect(arriving.gps).toMatchObject({ alongM: 0, timed: true });
    expect(isGone(arriving, NOW)).toBe(false);
  });

  it('con lo que duran las paradas en el paradero (holdMs), la que ya llegó se da por ida al pasar ese rato', () => {
    // En el paradero hace 25 s: con paradas de 10 s (más el margen, 20 s) ya se fue; con 46 s (56 s), sigue.
    const [short] = approachArrivals(at(1230, { reportedAt: NOW - 25_000 }), STEADY, NOW, 0, 20_000);
    expect(short.gps).toMatchObject({ timed: true, holdMs: 20_000 });
    expect(isGone(short, NOW)).toBe(true);
    const [long] = approachArrivals(at(1230, { reportedAt: NOW - 25_000 }), STEADY, NOW, 0, 56_000);
    expect(isGone(long, NOW)).toBe(false);
    expect(isGone(long, NOW + 32_000)).toBe(true);
    // Sin minutos del visor (poco camino medido) no lleva holdMs: vale PASSED_TOLERANCE_MS.
    const [untimed] = approachArrivals(at(400), speedsOf({ 'B>C': 36 }), NOW, 0, 20_000);
    expect(untimed.gps).not.toHaveProperty('holdMs');
    expect(isGone(untimed, untimed.arrivalAt + PASSED_TOLERANCE_MS - 1_000)).toBe(false);
  });

  it('con el equipo corrido, las horas quedan en su reloj', () => {
    const [arrival] = approachArrivals(at(400), STEADY, NOW, 6 * 60_000);
    expect(arrival.arrivalAt).toBe(NOW + 50_000 + 6 * 60_000);
    expect(arrival.gps!.positionAt).toBe(NOW - 30_000 + 6 * 60_000);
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

describe('stopHoldMs: hasta cuándo puede seguir en el paradero una micro que ya llegó', () => {
  const withDwell = (stops: Record<string, [number, number]>, network: [number, number] | null, generatedAt = NOW - 10 * 60_000): BusSpeeds => ({
    ...speedsOf({ 'A>B': 36 }, generatedAt),
    stopDwell: new Map(Object.entries(stops)),
    networkDwell: network,
  });

  it('la mediana de la última hora en ese paradero más el margen', () => {
    expect(gtfsStopId('gtfs-stop-37506')).toBe('37506');
    expect(stopHoldMs(withDwell({ '37506': [46, 180] }, [11, 9500]), 'gtfs-stop-37506', NOW)).toBe((46 + STOP_GPS.dwellMarginS) * 1000);
  });

  it('la de la red si el paradero junta pocas paradas', () => {
    expect(stopHoldMs(withDwell({ '37506': [46, 180] }, [11, 9500]), 'gtfs-stop-38535', NOW)).toBe((11 + STOP_GPS.dwellMarginS) * 1000);
  });

  it('sin esa medida, o con velocidades viejas, null (vale PASSED_TOLERANCE_MS)', () => {
    expect(stopHoldMs(withDwell({}, null), 'gtfs-stop-37506', NOW)).toBeNull();
    expect(stopHoldMs(STEADY, 'gtfs-stop-37506', NOW)).toBeNull();
    expect(stopHoldMs(null, 'gtfs-stop-37506', NOW)).toBeNull();
    expect(stopHoldMs(withDwell({ '37506': [46, 180] }, [11, 9500], NOW - 2 * 3600_000), 'gtfs-stop-37506', NOW)).toBeNull();
  });
});
