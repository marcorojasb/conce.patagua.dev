import { describe, expect, it, vi } from 'vitest';
import { GTFS_BUS_ROUTES } from '@/data/gtfs-bus-routes.generated';
import * as routesModule from '@/data/routes';
import { parseSpeeds } from '@/lib/bus-speeds';
import { speedsFixture } from '@/lib/bus-speeds.fixtures';
import {
  buildGpsMapVehicles,
  gpsVehicleFeed,
  publishGpsVehicles,
  stopGpsOnMap,
  type GpsMapInput,
} from '@/realtime/gps-vehicle-feed';
import { indexLiveServices, type LiveArrival, type LiveView } from '@/realtime/live-arrivals';
import {
  INITIAL_ROUTE_VEHICLES_STATE,
  applyRouteVehicles,
  gpsServicesFor,
  parseRouteVehiclesResponse,
  type RouteVehiclesState,
} from '@/realtime/route-vehicles';
import { routeVehiclesFixtures } from '@/realtime/route-vehicles.fixtures';
import type { Route, RouteDirection } from '@/types/transport';
import type { MapVehicle } from '@/types/ui-contracts';

const NOW = Date.UTC(2026, 10, 24, 15, 56, 0);

// Recorridos del visor como los arma src/data/routes.ts desde el GTFS oficial.
const ROUTES: Route[] = GTFS_BUS_ROUTES.map(
  (r) =>
    ({
      id: r.id,
      code: r.ref,
      color: r.colour ?? '#334155',
      type: 'micro',
      network: r.network,
      directions: (r.directions ?? []).map(
        (d): RouteDirection => ({ ...d, stops: [] }),
      ),
    }) as unknown as Route,
);
const byCode = (code: string): Route => {
  const route = ROUTES.find((r) => r.code === code);
  if (!route) throw new Error(`sin ${code}`);
  return route;
};
const LIVE_SERVICES = indexLiveServices(ROUTES);

/**
 * Estado tras consultar los pares de las líneas dadas con las respuestas de
 * ejemplo en `at`; `moveLat` corre todas las micros hacia el norte.
 */
function polled(routes: Route[], at: number, previous: RouteVehiclesState = INITIAL_ROUTE_VEHICLES_STATE, moveLat = 0) {
  const selection = gpsServicesFor(routes);
  const response = routeVehiclesFixtures(at).responseFor(selection.pairs);
  for (const service of Object.values(response.services)) {
    if (service.status === 'ok') service.vehicles = service.vehicles.map((v) => ({ ...v, lat: v.lat + moveLat }));
  }
  const parsed = parseRouteVehiclesResponse(response, at);
  if (!parsed.ok) throw new Error(parsed.error);
  const state = applyRouteVehicles(previous, parsed, selection.pairs);
  return { selection, state };
}

function input(routes: Route[], state: RouteVehiclesState, now: number, stop: GpsMapInput['stop'] = null): GpsMapInput {
  return {
    byService: state.byService,
    routeByPair: gpsServicesFor(routes).routeByPair,
    routesById: new Map(routes.map((r) => [r.id, r])),
    liveServices: LIVE_SERVICES,
    stop,
    now,
  };
}

/** Consulta de las llegadas del paradero en estas pruebas. */
const STOP_AT = NOW - 10_000;

function arrival(fields: Partial<LiveArrival> & Pick<LiveArrival, 'route' | 'plate'>) {
  return {
    direction: null,
    seenAt: STOP_AT,
    arrivalAt: NOW + 5 * 60_000,
    timeLabel: '5 min',
    distanceM: 1200,
    tripId: null,
    realtime: true,
    position: { lat: -36.83, lng: -73.06 },
    ...fields,
  } as LiveArrival & { position: { lat: number; lng: number } };
}

describe('buildGpsMapVehicles', () => {
  const lines = [byCode('24MF'), byCode('401'), byCode('421')];

  it('solo micros con GPS de las respuestas, todas kind "gps", con letrero del sentido y color de la línea', () => {
    const { state } = polled(lines, NOW);
    const vehicles = buildGpsMapVehicles(input(lines, state, NOW));
    // 24F:R: 3 de 4 (la de 7 min no); 24M:I: 2. La 401 responde sin micros y la 421 no se pudo consultar.
    expect(vehicles).toHaveLength(5);
    expect(vehicles.every((v) => v.kind === 'gps')).toBe(true);
    const r24 = byCode('24MF');
    expect(vehicles.every((v) => v.routeId === r24.id && v.color === r24.color)).toBe(true);
    const f = vehicles.find((v) => v.id === '24F:R#PRUE51')!;
    expect(f).toMatchObject({ directionId: 1, code: '24F', bearing: 239, stale: false, lat: -36.8221, lng: -73.0478 });
    expect(f.tooltip).toEqual({ destination: expect.any(String), status: 'GPS hace 20 s', detail: 'Patente PRUE51' });
    expect(vehicles.find((v) => v.id === '24M:I#PRUE55')).toMatchObject({ directionId: 0, code: '24M' });
  });

  it('marca los buses con acceso universal: el de la 201 AU, el de otra línea con el ícono 31 y la eléctrica', () => {
    const r201 = [byCode('201')];
    const { state } = polled(r201, NOW);
    const vehicles = buildGpsMapVehicles(input(r201, state, NOW));
    expect(vehicles).toHaveLength(1);
    expect(vehicles[0]).toMatchObject({ id: '201AUI:I#PRUE57', routeId: byCode('201').id, directionId: 0, code: '201', universalAccess: true });
    expect(vehicles[0].tooltip).toMatchObject({ status: 'GPS hace 30 s', detail: 'Patente PRUE57' });

    const { state: s24 } = polled(lines, NOW);
    const byId = new Map(buildGpsMapVehicles(input(lines, s24, NOW)).map((v) => [v.id, v]));
    expect(byId.get('24M:I#PRUE56')).toMatchObject({ code: '24M', universalAccess: true });
    // Eléctrica según la fuente: lo lleva la micro (y su globo, con el rayo) y, como las eléctricas del
    // Gran Concepción son de alto estándar, también va con acceso universal.
    expect(byId.get('24M:I#PRUE55')).toMatchObject({ electric: true, universalAccess: true });
    expect(byId.get('24M:I#PRUE56')!.electric).toBe(false);
  });

  it('vieja pasados 2 min y fuera pasados 5 min', () => {
    const { state } = polled(lines, NOW);
    const at = (now: number) => buildGpsMapVehicles(input(lines, state, now));
    const ids = (vehicles: MapVehicle[]) => vehicles.map((v) => v.id).sort();

    // PRUE53 tiene 4 min: vieja. PRUE51 (20 s) no.
    const first = at(NOW);
    expect(first.find((v) => v.id === '24F:R#PRUE53')?.stale).toBe(true);
    expect(first.filter((v) => v.stale)).toHaveLength(1);
    expect(ids(first)).not.toContain('24F:R#PRUE54');

    // 100 s después PRUE51 cumple 2 min: todavía no es vieja; a los 2 min y 1 s, sí.
    expect(at(NOW + 100_000).find((v) => v.id === '24F:R#PRUE51')?.stale).toBe(false);
    expect(at(NOW + 101_000).find((v) => v.id === '24F:R#PRUE51')?.stale).toBe(true);

    // PRUE53 cumple 5 min a los 60 s y deja de dibujarse pasado eso.
    expect(ids(at(NOW + 60_000))).toContain('24F:R#PRUE53');
    expect(ids(at(NOW + 61_000))).not.toContain('24F:R#PRUE53');
  });

  it('ids estables entre consultas aunque la micro se mueva', () => {
    const one = polled(lines, NOW);
    const two = polled(lines, NOW + 30_000, one.state, 0.002);
    const a = buildGpsMapVehicles(input(lines, one.state, NOW));
    const b = buildGpsMapVehicles(input(lines, two.state, NOW + 30_000));
    expect(b.map((v) => v.id).sort()).toEqual(a.map((v) => v.id).sort());
    const moved = b.find((v) => v.id === '24F:R#PRUE51')!;
    expect(moved.lat).toBeCloseTo(-36.8201, 6);
  });

  it('salta servicios que no se consultaron y recorridos desconocidos', () => {
    // El estado trae todos los servicios de ejemplo, pero solo se consultó la 24MF.
    const parsed = parseRouteVehiclesResponse(routeVehiclesFixtures(NOW).ok, NOW);
    if (!parsed.ok) throw new Error(parsed.error);
    const all = Object.keys(parsed.services);
    const state = applyRouteVehicles(INITIAL_ROUTE_VEHICLES_STATE, parsed, all);
    const only24 = buildGpsMapVehicles(input([byCode('24MF')], state, NOW));
    expect(new Set(only24.map((v) => v.routeId))).toEqual(new Set([byCode('24MF').id]));
    // Un par consultado cuyo recorrido no está entre los dados tampoco se dibuja.
    const orphan = { ...input([byCode('24MF')], state, NOW), routesById: new Map<string, Route>() };
    expect(buildGpsMapVehicles(orphan)).toEqual([]);
  });

  it('suma las micros con GPS del paradero abierto, sin repetir patente: queda la más nueva', () => {
    const { state } = polled(lines, NOW);
    const stop = {
      ageMs: 10_000,
      fetchedAt: STOP_AT,
      stale: false,
      arrivals: [
        // Misma patente que en /api/route-vehicles (dato de hace 20 s): el del paradero es más nuevo.
        arrival({ route: '24F', direction: 'R', plate: 'PRUE51', position: { lat: -36.823, lng: -73.049 } }),
        // Misma patente que una de 4 min: también gana el paradero, y deja de ser vieja.
        arrival({ route: '24F', direction: 'R', plate: 'PRUE53', position: { lat: -36.842, lng: -73.092 } }),
        // Línea que no está en el mapa: igual se dibuja, con su letrero.
        arrival({ route: '30E', direction: 'R', plate: 'PRUE30' }),
        // Servicio que el visor no conoce: no se dibuja.
        arrival({ route: '99Z', direction: 'I', plate: 'PRUE99' }),
      ],
    };
    const vehicles = buildGpsMapVehicles(input(lines, state, NOW, stop));
    expect(vehicles).toHaveLength(6);
    expect(vehicles.filter((v) => v.id === '24F:R#PRUE51')).toHaveLength(1);
    // La posición es la del paradero, pero conserva el rumbo del reporte de la línea (20 s, no viejo).
    expect(vehicles.find((v) => v.id === '24F:R#PRUE51')).toMatchObject({ lat: -36.823, lng: -73.049, bearing: 239 });
    // El reporte de 4 min ya era viejo: su rumbo no se arrastra.
    expect(vehicles.find((v) => v.id === '24F:R#PRUE53')).toMatchObject({ lat: -36.842, stale: false, bearing: null });
    expect(vehicles.find((v) => v.id === '30E:R#PRUE30')).toMatchObject({
      kind: 'gps',
      routeId: byCode('30QE').id,
      directionId: 1,
      code: '30E',
    });
    expect(vehicles.some((v) => v.id.includes('PRUE99'))).toBe(false);

    // Una que espera en la cabecera se dibuja en su GPS, y el rótulo dice cuándo sale.
    const waiting = buildGpsMapVehicles(
      input(lines, state, NOW, {
        ...stop,
        arrivals: [arrival({ route: '30E', direction: 'R', plate: 'PRUE50', departsAt: NOW + 15 * 60_000 })],
      }),
    ).find((v) => v.id === '30E:R#PRUE50');
    expect(waiting?.tooltip).toMatchObject({ status: 'GPS hace 10 s', note: 'en cabecera, sale 13:11', detail: 'Patente PRUE50' });

    // Si el dato del paradero es más viejo, se queda la posición de /api/route-vehicles.
    const older = buildGpsMapVehicles(input(lines, state, NOW, { ...stop, ageMs: 60_000 }));
    expect(older.find((v) => v.id === '24F:R#PRUE51')).toMatchObject({ lat: -36.8221, bearing: 239 });
  });

  it('una micro que la fuente ya no anuncia en el paradero envejece desde la última vez que la anunció', () => {
    const none = INITIAL_ROUTE_VEHICLES_STATE;
    const stop = (seenAt: number) => ({
      ageMs: 10_000,
      fetchedAt: STOP_AT,
      stale: false,
      arrivals: [arrival({ route: '30E', direction: 'R', plate: 'PRUE30', seenAt })],
    });
    expect(buildGpsMapVehicles(input([], none, NOW, stop(STOP_AT)))[0].stale).toBe(false);
    // Anunciada por última vez 2 min antes del dato: su posición tiene 2 min 10 s.
    expect(buildGpsMapVehicles(input([], none, NOW, stop(STOP_AT - 2 * 60_000)))[0].stale).toBe(true);
    // Más de 5 min: el mapa ya no la dibuja.
    expect(buildGpsMapVehicles(input([], none, NOW, stop(STOP_AT - 5 * 60_000)))).toEqual([]);

    // Si su línea está en el mapa, vale el reporte de la línea, aunque sea de hace 4 min:
    // la posición que la fuente dio en el paradero es de antes de dejar de anunciarla.
    const { state } = polled(lines, NOW);
    const held = {
      ...stop(STOP_AT - 30_000),
      arrivals: [arrival({ route: '24F', direction: 'R', plate: 'PRUE53', seenAt: STOP_AT - 30_000, position: { lat: -36.842, lng: -73.092 } })],
    };
    const prue53 = buildGpsMapVehicles(input(lines, state, NOW, held)).filter((v) => v.id === '24F:R#PRUE53');
    expect(prue53).toHaveLength(1);
    expect(prue53[0]).toMatchObject({ stale: true, bearing: 245 });
    expect(prue53[0].lat).not.toBe(-36.842);
  });

  it('una que la lista no trae y el GPS ve venir: con la hora y el rumbo de su reporte, y el globo lo dice', () => {
    const none = INITIAL_ROUTE_VEHICLES_STATE;
    const stop = (positionAt: number) => ({
      ageMs: 10_000,
      fetchedAt: STOP_AT,
      stale: false,
      arrivals: [
        arrival({
          route: '30E',
          direction: 'R',
          plate: 'PRUE31',
          // La consulta de la lista es de antes: no por eso es una que «dejó de anunciar».
          seenAt: STOP_AT - 60_000,
          gps: { alongM: 900, positionAt, bearing: 123, timed: true },
          unlisted: true,
        }),
      ],
    });
    const [fresh] = buildGpsMapVehicles(input([], none, NOW, stop(NOW - 20_000)));
    expect(fresh).toMatchObject({ id: '30E:R#PRUE31', kind: 'gps', bearing: 123, stale: false });
    expect(fresh.tooltip.note).toBe('la app no la anuncia en el paradero');
    expect(buildGpsMapVehicles(input([], none, NOW, stop(NOW - 3 * 60_000)))[0].stale).toBe(true);
    expect(buildGpsMapVehicles(input([], none, NOW, stop(NOW - 5 * 60_000 - 1_000)))).toEqual([]);
  });

  it('el rumbo solo se hereda del mismo sentido; el rótulo de salida sobrevive al dato más nuevo de la línea', () => {
    const { state } = polled(lines, NOW);
    // PRUE51 va en el 24F de regreso (rumbo 239); el paradero la da en el otro sentido, esperando su próximo viaje.
    const otherWay = buildGpsMapVehicles(
      input(lines, state, NOW, {
        ageMs: 10_000,
        fetchedAt: STOP_AT,
        stale: false,
        arrivals: [arrival({ route: '24F', direction: 'I', plate: 'PRUE51', departsAt: NOW + 15 * 60_000 })],
      }),
    );
    expect(otherWay.filter((v) => v.id.endsWith('#PRUE51'))).toHaveLength(1);
    expect(otherWay.find((v) => v.id === '24F:I#PRUE51')).toMatchObject({ bearing: null });

    // Mismo sentido, pero el reporte de la línea (20 s) es más nuevo que el del paradero (60 s): queda
    // el de la línea, con su posición y rumbo, y sigue diciendo que está en la cabecera.
    const kept = buildGpsMapVehicles(
      input(lines, state, NOW, {
        ageMs: 60_000,
        fetchedAt: STOP_AT,
        stale: false,
        arrivals: [arrival({ route: '24F', direction: 'R', plate: 'PRUE51', departsAt: NOW + 15 * 60_000 })],
      }),
    ).find((v) => v.id === '24F:R#PRUE51');
    expect(kept).toMatchObject({ lat: -36.8221, bearing: 239 });
    expect(kept?.tooltip.note).toBe('en cabecera, sale 13:11');
  });

  it('con velocidades, cada micro avanza por su trazado desde el último GPS y lo dice', async () => {
    // Con paraderos (el visor los resuelve en src/data/routes.ts): sin ellos no hay tramos.
    await vi.waitFor(() => expect(routesModule.microRoutesReady).toBe(true), { timeout: 10_000 });
    const r24 = routesModule.ROUTES.find((r) => r.code === '24MF')!;
    const real = [r24];
    const { state } = polled(real, NOW);
    const speeds = parseSpeeds(speedsFixture(NOW))!;
    const still = new Map(buildGpsMapVehicles(input(real, state, NOW)).map((v) => [v.id, v]));
    const moved = new Map(buildGpsMapVehicles({ ...input(real, state, NOW), speeds }).map((v) => [v.id, v]));
    expect([...moved.keys()].sort()).toEqual([...still.keys()].sort());

    // PRUE52 (45 s, sobre el trazado de la 24F): avanza a la mediana medida de la red, 17,1 km/h
    // (ningún tramo de ejemplo es de la 24F), unos 210 m.
    const f = moved.get('24F:R#PRUE52')!;
    expect(f.aheadM).toBeCloseTo(45 * (17.1 / 3.6), 0);
    expect(f.lat).not.toBe(still.get('24F:R#PRUE52')!.lat);
    expect(f.trail!.length).toBeGreaterThanOrEqual(2);
    expect(f.trail!.at(-1)![0]).toBeCloseTo(f.lat, 9);
    expect(f.trail!.at(-1)![1]).toBeCloseTo(f.lng, 9);
    expect(f.tooltip).toMatchObject({ status: 'GPS hace 40 s', note: 'estimada ~210 m adelante', detail: 'Patente PRUE52' });
    // PRUE53 (4 min, vieja): avanza solo lo de 2 min y sigue marcada como vieja.
    const old = moved.get('24F:R#PRUE53')!;
    expect(old.stale).toBe(true);
    expect(old.aheadM).toBeCloseTo(120 * (17.1 / 3.6), 0);
    // PRUE51 reporta a ~460 m del trazado de su sentido (un desvío): queda donde reportó.
    expect(moved.get('24F:R#PRUE51')).toMatchObject({ lat: -36.8221, lng: -73.0478, bearing: 239 });
    expect(moved.get('24F:R#PRUE51')).not.toHaveProperty('aheadM');

    // Sin velocidades, o con velocidades de un recolector detenido, se dibujan donde reportaron.
    expect(still.get('24F:R#PRUE52')).not.toHaveProperty('aheadM');
    const stopped = parseSpeeds(speedsFixture(NOW - 2 * 60 * 60_000))!;
    const atFix = buildGpsMapVehicles({ ...input(real, state, NOW), speeds: stopped }).find((v) => v.id === '24F:R#PRUE52')!;
    expect(atFix).toMatchObject({ lat: -36.8294, lng: -73.0672, bearing: 250 });
    expect(atFix.trail).toBeUndefined();
  });

  it('las del paradero envejecen igual: viejas pasados 2 min y fuera pasados 5 min', () => {
    const view = (ageMs: number): LiveView => ({
      kind: ageMs > 2 * 60_000 ? 'stale' : 'live',
      arrivals: [
        arrival({ route: '30E', direction: 'R', plate: 'PRUE30', seenAt: NOW - ageMs }),
        arrival({ route: '30E', plate: null, realtime: false, seenAt: NOW - ageMs }),
      ],
      notes: [],
      alerts: [],
      ageMs,
      fetchedAt: NOW - ageMs,
      lastFailure: null,
    });
    const none = INITIAL_ROUTE_VEHICLES_STATE;
    // Solo las con GPS y posición.
    expect(stopGpsOnMap(view(30_000))).toMatchObject({ ageMs: 30_000, stale: false });
    expect(stopGpsOnMap(view(30_000))?.arrivals).toHaveLength(1);
    const old = stopGpsOnMap(view(2 * 60_000 + 1_000));
    expect(old?.stale).toBe(true);
    expect(buildGpsMapVehicles(input([], none, NOW, old))[0].stale).toBe(true);
    // A los 6 min la ficha todavía las lista (hasta 10 min), pero el mapa ya no: la regla es una.
    expect(stopGpsOnMap(view(6 * 60_000))).toBeNull();
    const expired = { ...old!, ageMs: 5 * 60_000 + 1_000 };
    expect(buildGpsMapVehicles(input([], none, NOW, expired))).toEqual([]);
  });
});

describe('gpsVehicleFeed', () => {
  it('es la fuente "gps": entrega lo último al suscribirse y cada publicación; [] al apagar', () => {
    expect(gpsVehicleFeed.kind).toBe('gps');
    const lines = [byCode('24MF')];
    const { state } = polled(lines, NOW);
    const vehicles = buildGpsMapVehicles(input(lines, state, NOW));

    const seen: (readonly MapVehicle[])[] = [];
    const unsubscribe = gpsVehicleFeed.subscribe((v) => seen.push(v));
    publishGpsVehicles(vehicles);
    publishGpsVehicles(vehicles);
    const late: (readonly MapVehicle[])[] = [];
    const unsubscribeLate = gpsVehicleFeed.subscribe((v) => late.push(v));
    publishGpsVehicles([]);
    publishGpsVehicles([]);
    unsubscribe();
    unsubscribeLate();
    publishGpsVehicles(vehicles);

    expect(seen.map((v) => v.length)).toEqual([0, 5, 0]);
    expect(late.map((v) => v.length)).toEqual([5, 0]);
    expect(seen.flat().every((v) => v.kind === 'gps')).toBe(true);
    publishGpsVehicles([]);
  });
});
