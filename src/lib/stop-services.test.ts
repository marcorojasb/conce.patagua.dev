import { beforeAll, describe, expect, it, vi } from 'vitest';
import {
  SERVICE_DAY_START_MIN,
  formatServiceClock,
  getLastStopServices,
  getNextStopServices,
  nextPassOf,
  operatorListRoutesAt,
  serviceHoursOfDay,
  stopPositionAlong,
  type MeasuredEdges,
} from './stop-services';
import * as routesModule from '@/data/routes';
import { STATIC_SERVICE_PATTERNS } from '@/data/static-service-patterns';
import { OPERATOR_TIMETABLES } from '@/data/operator-timetables';
import { STOP_SERVICE_WINDOWS, type StopServiceWindow } from '@/data/gtfs-stop-services.generated';
import { STOP_FREQUENCY } from '@/data/gtfs-stop-frequency.generated';
import type { Route, Stop } from '@/types/transport';

const HEADSIGN_10A = 'Vía Láctea 10A - Centinela';
const HEADSIGN_10N = 'Vía Láctea 10N - Los Bloques';

function busRoute(id: string): Route {
  return {
    id,
    code: '10AN',
    name: 'Vía Láctea 10N - Los Bloques - Vía Láctea 10A - Centinela',
    type: 'micro',
    color: '#000',
    operator: 'Vía Láctea',
    headway: '',
    hours: '',
    stops: [],
    path: [],
    directions: [
      { directionId: 0, headsign: HEADSIGN_10A, variant: '10A', destination: 'Centinela', path: [], stops: [] },
      { directionId: 1, headsign: HEADSIGN_10N, variant: '10N', destination: 'Los Bloques', path: [], stops: [] },
    ],
  };
}

const ROUTE = busRoute('gtfs-route-835');

// 2026-05-18 es lunes; en mayo Chile está en CLT (-04).
describe('próximas pasadas desde ventanas GTFS', () => {
  it('proyecta la próxima con el intervalo de la ventana y usa el destino del sentido', () => {
    const windows: StopServiceWindow[] = [['gtfs-route-835', HEADSIGN_10A, 0, 360, 600, 15, 17]];
    const snapshot = getNextStopServices({
      stopId: 'gtfs-stop-1',
      routes: [ROUTE],
      windows,
      now: new Date('2026-05-18T08:07:00-04:00'),
    });
    expect(snapshot.services).toEqual([
      {
        routeId: 'gtfs-route-835',
        variant: '10A',
        destination: 'Centinela',
        scheduledMin: 495,
        minutesUntil: 8,
        source: 'gtfs-window',
        headwayMin: 15,
        passesInDay: 17,
        windowEdge: undefined,
      },
    ]);
  });

  it('una fila por recorrido y sentido: si hoy queda servicio no repite el de mañana', () => {
    const windows: StopServiceWindow[] = [
      ['gtfs-route-835', HEADSIGN_10A, 0, 360, 1320, 10, 97],
      ['gtfs-route-835', HEADSIGN_10A, 1, 360, 1320, 10, 97],
      ['gtfs-route-835', HEADSIGN_10N, 0, 380, 1300, 10, 93],
    ];
    const snapshot = getNextStopServices({
      stopId: 'gtfs-stop-1',
      routes: [ROUTE],
      windows,
      now: new Date('2026-05-18T12:01:00-04:00'),
    });
    expect(snapshot.services.map((s) => [s.variant, s.scheduledMin])).toEqual([
      ['10A', 730],
      ['10N', 730],
    ]);
  });

  it('pasa al día siguiente cuando hoy ya no queda servicio', () => {
    const windows: StopServiceWindow[] = [
      ['gtfs-route-835', HEADSIGN_10A, 0, 360, 420, 20, 4],
      ['gtfs-route-835', HEADSIGN_10A, 1, 360, 420, 20, 4],
    ];
    const snapshot = getNextStopServices({
      stopId: 'gtfs-stop-1',
      routes: [ROUTE],
      windows,
      now: new Date('2026-05-18T23:50:00-04:00'),
    });
    expect(snapshot.services).toHaveLength(1);
    expect(snapshot.services[0]).toMatchObject({ scheduledMin: 1800, windowEdge: 'first' });
    expect(formatServiceClock(snapshot.services[0].scheduledMin)).toBe('06:00');
  });

  it('marca la última pasada del día como hora del programa', () => {
    const snapshot = getNextStopServices({
      stopId: 'gtfs-stop-1',
      routes: [ROUTE],
      windows: [['gtfs-route-835', HEADSIGN_10A, 0, 360, 1320, 20, 49]],
      now: new Date('2026-05-18T21:50:00-04:00'),
    });
    expect(snapshot.services[0]).toMatchObject({ scheduledMin: 1320, windowEdge: 'last' });
  });

  it('si la proyección cae después de la última pasada, ofrece la última', () => {
    // 06:00–22:11 cada 5: a las 22:10:30 la proyección daría 22:15.
    const snapshot = getNextStopServices({
      stopId: 'gtfs-stop-1',
      routes: [ROUTE],
      windows: [['gtfs-route-835', HEADSIGN_10A, 0, 360, 1331, 5, 195]],
      now: new Date('2026-05-18T22:10:30-04:00'),
    });
    expect(snapshot.services[0]).toMatchObject({ scheduledMin: 1331, windowEdge: 'last' });
  });

  it('de madrugada sigue la ventana de ayer que pasa de las 24:00', () => {
    // Lunes 06:00–24:30 cada 15; martes 00:10 → próxima 00:15 (del lunes).
    const windows: StopServiceWindow[] = [['gtfs-route-835', HEADSIGN_10A, 0, 360, 1470, 15, 75]];
    const snapshot = getNextStopServices({
      stopId: 'gtfs-stop-1',
      routes: [ROUTE],
      windows,
      now: new Date('2026-05-19T00:10:00-04:00'),
    });
    expect(snapshot.services[0]).toMatchObject({ scheduledMin: 15, minutesUntil: 5 });
  });

  it('sin el sentido en el modelo muestra el letrero oficial tal cual', () => {
    const bare: Route = { ...ROUTE, directions: undefined };
    const snapshot = getNextStopServices({
      stopId: 'gtfs-stop-1',
      routes: [bare],
      windows: [['gtfs-route-835', HEADSIGN_10A, 0, 360, 600, 15, 17]],
      now: new Date('2026-05-18T08:07:00-04:00'),
    });
    expect(snapshot.services[0]).toMatchObject({ variant: undefined, destination: HEADSIGN_10A });
  });

  it('no ofrece el sentido que termina en el paradero', () => {
    const stop = (id: string): Stop => ({ id, name: id, lat: 0, lng: 0 });
    const terminal: Route = {
      ...ROUTE,
      directions: [
        { ...ROUTE.directions![0], stops: [stop('a'), stop('terminal')] },
        { ...ROUTE.directions![1], stops: [stop('terminal'), stop('a')] },
      ],
    };
    const snapshot = getNextStopServices({
      stopId: 'terminal',
      routes: [terminal],
      windows: [
        ['gtfs-route-835', HEADSIGN_10A, 0, 400, 1300, 10, 91],
        ['gtfs-route-835', HEADSIGN_10N, 0, 360, 1260, 10, 91],
      ],
      now: new Date('2026-05-18T08:00:00-04:00'),
    });
    expect(snapshot.services.map((s) => s.variant)).toEqual(['10N']);
  });

  it('ignora ventanas de recorridos que no son del paradero', () => {
    const snapshot = getNextStopServices({
      stopId: 'gtfs-stop-1',
      routes: [busRoute('gtfs-route-2')],
      windows: [['gtfs-route-835', HEADSIGN_10A, 0, 360, 600, 15, 17]],
      now: new Date('2026-05-18T08:00:00-04:00'),
    });
    expect(snapshot.services).toEqual([]);
  });

  describe('en festivo (Transapp los corre como domingo)', () => {
    // Martes 06:00–10:00 cada 15; domingo 08:00–10:00 cada 30. El 8-12-2026 es
    // martes festivo; el 15-12, un martes cualquiera (diciembre, CLST -03).
    const windowsOf = (routeId: string): StopServiceWindow[] => [
      [routeId, HEADSIGN_10A, 1, 360, 600, 15, 17],
      [routeId, HEADSIGN_10A, 6, 480, 600, 30, 5],
    ];
    const next = (route: Route, iso: string) =>
      getNextStopServices({ stopId: 'gtfs-stop-1', routes: [route], windows: windowsOf(route.id), now: new Date(iso) })
        .services[0];
    // La 302 (Lota) sale de la DTPR, cuyo calendario no trae festivos.
    const LOTA: Route = { ...busRoute('gtfs-route-1044'), code: '302' };

    it('una línea de Transapp sale con la ventana del domingo; la 302, con la de su día', () => {
      expect(next(ROUTE, '2026-12-15T07:00:00-03:00')).toMatchObject({ scheduledMin: 420, headwayMin: 15 });
      expect(next(ROUTE, '2026-12-08T07:00:00-03:00')).toMatchObject({ scheduledMin: 480, headwayMin: 30, windowEdge: 'first' });
      expect(next(LOTA, '2026-12-08T07:00:00-03:00')).toMatchObject({ scheduledMin: 420, headwayMin: 15 });
    });

    it('«Últimas de hoy» y la tira por hora del festivo también son las del domingo', () => {
      const input = { stopId: 'gtfs-stop-1', routes: [ROUTE], windows: windowsOf(ROUTE.id) };
      const lasts = getLastStopServices({ ...input, now: new Date('2026-12-08T09:50:00-03:00') });
      expect(lasts.pending[0]).toMatchObject({ scheduledMin: 600, headwayMin: 30 });
      const on = (hourly: number[]) => hourly.flatMap((v, hour) => (v ? [hour] : []));
      expect(on(serviceHoursOfDay(input, 1, true))).toEqual(on(serviceHoursOfDay(input, 6)));
      expect(on(serviceHoursOfDay(input, 1, true))).toEqual([8, 9, 10]);
      expect(on(serviceHoursOfDay({ ...input, routes: [LOTA], windows: windowsOf(LOTA.id) }, 1, true))).toEqual([6, 7, 8, 9, 10]);
    });

    it('un lunes festivo después del domingo vuelve a usar la ventana del domingo', () => {
      // Domingo 20-06-2027 a las 21:00 (CLT -04): mañana es Pueblos Indígenas.
      const windows: StopServiceWindow[] = [
        ['gtfs-route-835', HEADSIGN_10A, 0, 360, 600, 15, 17],
        ['gtfs-route-835', HEADSIGN_10A, 6, 480, 600, 30, 5],
      ];
      const snapshot = getNextStopServices({
        stopId: 'gtfs-stop-1',
        routes: [ROUTE],
        windows,
        now: new Date('2027-06-20T21:00:00-04:00'),
      });
      expect(snapshot.services[0]).toMatchObject({ scheduledMin: 1440 + 480, headwayMin: 30 });
    });
  });
});

describe('próximas pasadas de Biotrén (itinerario EFE)', () => {
  // Estaciones reales de L2 en orden Coronel → Concepción (forward).
  const L2_STOPS: Stop[] = [
    { id: 'coronel', name: 'Coronel', lat: -37.0246351, lng: -73.1508068 },
    { id: 'lomas', name: 'Lomas Coloradas', lat: -36.8825028, lng: -73.1395361 },
    { id: 'concepcion', name: 'Concepción', lat: -36.8301581, lng: -73.0610353 },
  ];
  const L2: Route = {
    ...busRoute('bt-l2'),
    code: 'L2',
    type: 'biotren',
    stops: L2_STOPS,
    directions: undefined,
  };
  // Lunes 05:50: el primer tren sale de Coronel 05:55 (45 min) y el primero
  // desde Concepción a las 06:45.
  const MONDAY_0550 = new Date('2026-05-18T05:50:00-04:00');

  it('en la cabecera da la salida publicada, sin cabecera de origen aparte', () => {
    const snapshot = getNextStopServices({
      stopId: 'coronel',
      routes: [L2],
      windows: undefined,
      now: MONDAY_0550,
    });
    // En Coronel solo sale hacia Concepción: el otro sentido termina ahí.
    expect(snapshot.services).toEqual([
      {
        routeId: 'bt-l2',
        destination: 'Concepción',
        scheduledMin: 355,
        minutesUntil: 5,
        source: 'static-trips',
        origin: undefined,
        following: expect.any(Array),
      },
    ]);
  });

  it('con la próxima, las dos salidas que le siguen en el itinerario EFE del día', () => {
    const weekday = STATIC_SERVICE_PATTERNS.find((p) => p.routeId === 'bt-l2' && p.direction === 'forward' && p.days.includes('weekday'))!;
    const departures = (weekday.trips ?? []).map(([start]) => start).filter((start) => start >= 355).sort((a, b) => a - b);
    const [service] = getNextStopServices({ stopId: 'coronel', routes: [L2], windows: undefined, now: MONDAY_0550 }).services;
    expect(service.scheduledMin).toBe(departures[0]);
    expect(service.following).toEqual(departures.slice(1, 3));
    // Fuera de la cabecera, las mismas salidas interpoladas hasta la estación, como la próxima.
    const position = stopPositionAlong(L2_STOPS, 'lomas')!;
    const [atLomas] = getNextStopServices({ stopId: 'lomas', routes: [L2], windows: undefined, now: MONDAY_0550 }).services.filter(
      (s) => s.destination === 'Concepción',
    );
    const passAt = (start: number) => start + Math.round(position * weekday.trips!.find(([s]) => s === start)![1]);
    expect(atLomas.following).toEqual(departures.slice(1, 3).map(passAt));
  });

  it('las que siguen son del mismo día de servicio: tras el último tren, la primera de mañana va sola', () => {
    const weekday = STATIC_SERVICE_PATTERNS.find((p) => p.routeId === 'bt-l2' && p.direction === 'forward' && p.days.includes('weekday'))!;
    const lastStart = Math.max(...(weekday.trips ?? []).map(([start]) => start));
    const last = new Date(new Date('2026-05-18T00:00:00-04:00').getTime() + (lastStart - 5) * 60_000);
    const [atLast] = getNextStopServices({ stopId: 'coronel', routes: [L2], windows: undefined, now: last }).services;
    expect(atLast.scheduledMin).toBe(lastStart);
    expect(atLast.following).toBeUndefined();
  });

  // 2026-12-08 es martes festivo y el 15-12 un martes cualquiera (CLST -03).
  describe('en festivo (EFE Sur: la L2 no corre y la L1 solo con el Tren Laja–Talcahuano)', () => {
    const L1: Route = {
      ...busRoute('bt-l1'),
      code: 'L1',
      type: 'biotren',
      directions: undefined,
      stops: [
        { id: 'hualqui', name: 'Hualqui', lat: -36.9805523, lng: -72.9411329 },
        { id: 'mercado', name: 'Mercado de Talcahuano', lat: -36.7119613, lng: -73.1155382 },
      ],
    };
    const next = (route: Route, stopId: string, now: string) =>
      getNextStopServices({ stopId, routes: [route], windows: undefined, now: new Date(now) }).services;

    it('la L2 no da trenes el festivo: el próximo es el de mañana', () => {
      expect(next(L2, 'coronel', '2026-12-15T10:00:00-03:00')[0].scheduledMin).toBeLessThan(1440);
      const [holiday] = next(L2, 'coronel', '2026-12-08T10:00:00-03:00');
      expect(holiday.scheduledMin).toBe(1440 + 355);
    });

    it('la L1 sale con las filas del domingo (Sáb/Dom): 12:17 desde Hualqui, no las 10:00 de un martes', () => {
      expect(next(L1, 'hualqui', '2026-12-15T09:58:00-03:00')[0].scheduledMin).toBe(600);
      expect(next(L1, 'hualqui', '2026-12-08T09:58:00-03:00')[0].scheduledMin).toBe(737);
    });

    it('«Últimas de hoy» de la L1 en el festivo es la del domingo', () => {
      const last = getLastStopServices({ stopId: 'hualqui', routes: [L1], windows: undefined, now: new Date('2026-12-08T20:10:00-03:00') });
      expect(last.pending.map((s) => s.scheduledMin)).toEqual([20 * 60 + 30]);
    });
  });

  it('en una estación intermedia interpola la pasada y conserva la salida desde la cabecera', () => {
    const position = stopPositionAlong(L2_STOPS, 'lomas')!;
    const snapshot = getNextStopServices({
      stopId: 'lomas',
      routes: [L2],
      windows: undefined,
      now: MONDAY_0550,
    });
    const toConcepcion = snapshot.services.find((s) => s.destination === 'Concepción')!;
    expect(toConcepcion.origin).toEqual({ name: 'Coronel', departureMin: 355 });
    expect(toConcepcion.scheduledMin).toBe(355 + Math.round(position * 45));
    const toCoronel = snapshot.services.find((s) => s.destination === 'Coronel')!;
    expect(toCoronel.origin).toEqual({ name: 'Concepción', departureMin: 405 });
    expect(toCoronel.scheduledMin).toBe(405 + Math.round((1 - position) * 42));
  });

  it('cuenta los trenes que ya salieron de la cabecera pero aún no pasan por la estación', () => {
    // 06:10: el de 05:55 desde Coronel todavía no llega a Concepción (06:40).
    const snapshot = getNextStopServices({
      stopId: 'lomas',
      routes: [L2],
      windows: undefined,
      now: new Date('2026-05-18T06:10:00-04:00'),
    });
    const toConcepcion = snapshot.services.find((s) => s.destination === 'Concepción')!;
    expect(toConcepcion.origin?.departureMin).toBe(355);
  });

  it('nextPassOf da la del sentido pedido: «forward» sigue route.stops y «reverse» va al revés', () => {
    const input = { stopId: 'lomas', routes: [L2], windows: undefined, now: MONDAY_0550 };
    expect(nextPassOf(input, L2, 'forward')).toMatchObject({ destination: 'Concepción', origin: { name: 'Coronel' } });
    expect(nextPassOf(input, L2, 'reverse')).toMatchObject({ destination: 'Coronel', origin: { name: 'Concepción' } });
    // Hacia Coronel termina en Coronel: ahí no hay próxima en ese sentido.
    expect(nextPassOf({ ...input, stopId: 'coronel' }, L2, 'reverse')).toBeNull();
  });

  it('después del último tren pasa al primero del día siguiente', () => {
    // Domingo 23:00 → lunes: primer tren desde Coronel 05:55.
    const snapshot = getNextStopServices({
      stopId: 'coronel',
      routes: [L2],
      windows: undefined,
      now: new Date('2026-05-17T23:00:00-04:00'),
    });
    expect(snapshot.services).toHaveLength(1);
    expect(snapshot.services[0]).toMatchObject({ scheduledMin: 1440 + 355, minutesUntil: 415 });
  });
});

describe('próximas pasadas de la 201 (lista del operador, todos los días)', () => {
  // Plaza de Armas de Santa Juana: 4.º paradero hacia Concepción y último hacia Santa Juana.
  const STOP = 'gtfs-stop-20101';
  let routes201: Route[];
  let windows: readonly StopServiceWindow[];

  beforeAll(async () => {
    await vi.waitFor(() => expect(routesModule.microRoutesReady).toBe(true), { timeout: 10_000 });
    routes201 = ['gtfs-route-949'].map((id) => routesModule.ROUTES_BY_ID.get(id)!);
    windows = STOP_SERVICE_WINDOWS[STOP];
  });

  it('todos los días la 201 va por la lista', () => {
    const ids = (day: number) => operatorListRoutesAt(routes201, STOP, day).map((route) => route.id);
    for (const day of [0, 4, 5, 6]) expect(ids(day)).toEqual(['gtfs-route-949']);
    // En festivo también: con la lista de los festivos (la del domingo).
    for (const day of [1, 5]) expect(operatorListRoutesAt(routes201, STOP, day, true)).toEqual(routes201);
  });

  // 2026-11-25 es miércoles; en noviembre Chile está en CLST (-03).
  it('un día hábil usa las salidas de la lista, no la ventana del programa cada 5 min', () => {
    const snapshot = getNextStopServices({
      stopId: STOP,
      routes: routes201,
      windows,
      now: new Date('2026-11-25T10:30:00-03:00'),
    });
    const toConcepcion = snapshot.services.filter((s) => s.routeId === 'gtfs-route-949');
    // Hacia Santa Juana termina aquí: no se lista.
    expect(toConcepcion).toHaveLength(1);
    const [service] = toConcepcion;
    const position = stopPositionAlong(routes201[0].directions![0].stops, STOP)!;
    expect(position).toBeGreaterThan(0);
    // De la lista: 10:20 ya pasó por aquí; la próxima sale de Santa Juana a las 10:40.
    expect(service).toEqual({
      routeId: 'gtfs-route-949',
      variant: '201',
      destination: 'Concepción',
      scheduledMin: 640 + Math.round(position * 114),
      minutesUntil: 10 + Math.round(position * 114),
      source: 'static-trips',
      origin: { name: 'Santa Juana', departureMin: 640 },
      following: expect.any(Array),
    });
    // Y las dos que siguen en la lista del operador, interpoladas igual.
    const list = OPERATOR_TIMETABLES.find((t) => t.scheduleKey === 'gtfs-route-949#0' && t.days.includes('weekday'))!;
    const after = list.trips.filter(([start]) => start > 640).sort((a, b) => a[0] - b[0]).slice(0, 2);
    expect(service.following).toEqual(after.map(([start, duration]) => start + Math.round(position * duration)));
  });

  it('nextPassOf da la del sentido del GTFS pedido, con la misma fuente que «Próximas pasadas»', () => {
    const input = { stopId: STOP, routes: routes201, windows, now: new Date('2026-11-24T08:00:00-03:00') };
    const listed = getNextStopServices(input).services.find((s) => s.routeId === 'gtfs-route-949');
    expect(nextPassOf(input, routes201[0], { directionId: 0 })).toEqual(listed);
    expect(listed).toMatchObject({ source: 'static-trips', destination: 'Concepción' });
    // Hacia Santa Juana termina aquí.
    expect(nextPassOf(input, routes201[0], { directionId: 1 })).toBeNull();
  });

  it('el sábado y el domingo van por su propia lista', () => {
    const at = (iso: string) =>
      getNextStopServices({ stopId: STOP, routes: routes201, windows, now: new Date(iso) }).services.find(
        (s) => s.routeId === 'gtfs-route-949',
      );
    // Sábado 28-11: las de 10:01 y 10:20 ya pasaron por aquí; la próxima sale de Santa Juana a las 10:40.
    expect(at('2026-11-28T10:30:00-03:00')).toMatchObject({
      source: 'static-trips',
      origin: { name: 'Santa Juana', departureMin: 640 },
    });
    // Domingo 29-11: la de 10:30 todavía no pasa por aquí (el sábado, la de 10:40).
    expect(at('2026-11-29T10:30:00-03:00')).toMatchObject({
      source: 'static-trips',
      origin: { name: 'Santa Juana', departureMin: 630 },
    });
  });

  // 2026-12-08 (martes) es festivo: kupos.cl vendió ese día las salidas del domingo.
  it('un festivo de semana va con la lista del domingo, y el día hábil siguiente vuelve a la suya', () => {
    const at = (iso: string) =>
      getNextStopServices({ stopId: STOP, routes: routes201, windows, now: new Date(iso) }).services.find(
        (s) => s.routeId === 'gtfs-route-949',
      );
    // Como el domingo: la de 10:30 todavía no pasa por aquí (un martes cualquiera, la de 10:40).
    expect(at('2026-12-08T10:30:00-03:00')).toMatchObject({
      source: 'static-trips',
      origin: { name: 'Santa Juana', departureMin: 630 },
    });
    expect(at('2026-12-09T10:30:00-03:00')).toMatchObject({
      source: 'static-trips',
      origin: { name: 'Santa Juana', departureMin: 640 },
    });
    // «Últimas de hoy» del festivo: la última del domingo, 20:45 (un martes cualquiera, 22:01).
    const lasts = getLastStopServices({
      stopId: STOP,
      routes: routes201,
      windows,
      now: new Date('2026-12-08T20:00:00-03:00'),
    });
    expect(lasts.pending.find((s) => s.routeId === 'gtfs-route-949')).toMatchObject({
      source: 'static-trips',
      origin: { name: 'Santa Juana', departureMin: 1245 },
    });
  });

  it('después de la última salida pasa a la primera de la lista del día siguiente', () => {
    const at = (iso: string) =>
      getNextStopServices({ stopId: STOP, routes: routes201, windows, now: new Date(iso) }).services.find(
        (s) => s.routeId === 'gtfs-route-949',
      );
    // La última del viernes sale a las 22:01; la primera del sábado, a las 06:30.
    expect(at('2026-11-27T22:30:00-03:00')).toMatchObject({
      source: 'static-trips',
      origin: { name: 'Santa Juana', departureMin: 1440 + 390 },
    });
    // La última del sábado sale a las 21:02; la primera del domingo, a las 06:30.
    expect(at('2026-11-28T22:30:00-03:00')).toMatchObject({
      source: 'static-trips',
      origin: { name: 'Santa Juana', departureMin: 1440 + 390 },
    });
  });
});

describe('últimas de hoy', () => {
  it('en un paradero urbano es el «last» de la ventana del programa, y desde las 20:00 se muestra', () => {
    const lasts = getLastStopServices({
      stopId: 'gtfs-stop-1',
      routes: [ROUTE],
      windows: [
        ['gtfs-route-835', HEADSIGN_10A, 0, 360, 1320, 20, 49],
        ['gtfs-route-835', HEADSIGN_10N, 0, 380, 1250, 20, 44],
        // Otro día: no cuenta.
        ['gtfs-route-835', HEADSIGN_10A, 1, 360, 1400, 20, 53],
      ],
      now: new Date('2026-05-18T21:30:00-04:00'),
    });
    expect(lasts.pending).toEqual([
      {
        routeId: 'gtfs-route-835',
        variant: '10A',
        destination: 'Centinela',
        scheduledMin: 1320,
        minutesUntil: 30,
        source: 'gtfs-window',
        headwayMin: 20,
        passesInDay: 49,
        windowEdge: 'last',
      },
    ]);
    // La 10N terminó a las 20:50: ya pasó y no se lista.
    expect(lasts.passed).toBe(1);
    expect(lasts.show).toBe(true);
  });

  it('antes de las 20:00 solo se muestra si alguna última pasa dentro de 90 min', () => {
    const at10 = (last: number) =>
      getLastStopServices({
        stopId: 'gtfs-stop-1',
        routes: [ROUTE],
        windows: [['gtfs-route-835', HEADSIGN_10A, 0, 360, last, 15, 9]],
        now: new Date('2026-05-18T10:00:00-04:00'),
      });
    expect(at10(690)).toMatchObject({ pending: [{ scheduledMin: 690 }], show: true }); // 11:30
    expect(at10(691)).toEqual({ pending: [], passed: 0, show: false, measured: false });
  });

  it('antes de las 20:00 lista solo las que pasan dentro de 90 min, no las de la noche', () => {
    const lasts = getLastStopServices({
      stopId: 'gtfs-stop-1',
      routes: [ROUTE],
      windows: [
        ['gtfs-route-835', HEADSIGN_10A, 0, 360, 690, 15, 23], // termina 11:30
        ['gtfs-route-835', HEADSIGN_10N, 0, 380, 1320, 20, 48], // termina 22:00
      ],
      now: new Date('2026-05-18T10:00:00-04:00'),
    });
    expect(lasts.pending.map((s) => s.scheduledMin)).toEqual([690]);
    expect(lasts.show).toBe(true);
  });

  it('de madrugada «hoy» sigue siendo el día anterior hasta las 04:00', () => {
    // Lunes 06:00–24:30; martes 06:10–22:00.
    const windows: StopServiceWindow[] = [
      ['gtfs-route-835', HEADSIGN_10A, 0, 360, 1470, 15, 75],
      ['gtfs-route-835', HEADSIGN_10A, 1, 370, 1320, 15, 64],
    ];
    const at = (iso: string) => getLastStopServices({ stopId: 'gtfs-stop-1', routes: [ROUTE], windows, now: new Date(iso) });
    // Martes 00:10: la última del lunes (00:30) todavía no pasa.
    expect(at('2026-05-19T00:10:00-04:00')).toMatchObject({
      pending: [{ scheduledMin: 30, minutesUntil: 20, windowEdge: 'last' }],
      passed: 0,
      show: true,
    });
    // Martes 03:00: ya pasó; sigue la sección para decirlo.
    expect(at('2026-05-19T03:00:00-04:00')).toEqual({ pending: [], passed: 1, show: true, measured: false });
    // Martes 05:00: ya es el martes, cuya última (22:00) queda lejos.
    expect(at('2026-05-19T05:00:00-04:00')).toEqual({ pending: [], passed: 0, show: false, measured: false });
    // Martes 20:10: desde las 20:00 se lista aunque falte más de 90 min.
    expect(at('2026-05-19T20:10:00-04:00')).toMatchObject({ pending: [{ scheduledMin: 1320, minutesUntil: 110 }], show: true });
  });

  it('una ventana de una sola pasada es la última del día, no la primera', () => {
    const lasts = getLastStopServices({
      stopId: 'gtfs-stop-1',
      routes: [ROUTE],
      windows: [['gtfs-route-835', HEADSIGN_10A, 0, 1290, 1290, 0, 1]],
      now: new Date('2026-05-18T21:00:00-04:00'),
    });
    expect(lasts.pending).toMatchObject([{ scheduledMin: 1290, windowEdge: 'last' }]);
  });

  it('una ventana de un solo viaje después de las 04:00 del día siguiente no es una última de hoy', () => {
    const lasts = getLastStopServices({
      stopId: 'gtfs-stop-1',
      routes: [ROUTE],
      windows: [['gtfs-route-835', HEADSIGN_10A, 5, 2033, 2033, 0, 1]],
      now: new Date('2026-05-23T21:00:00-04:00'),
    });
    expect(lasts).toEqual({ pending: [], passed: 0, show: true, measured: false });
  });

  it('el día de servicio calza con los datos: nada empieza antes de las 04:00 ni cruza las 04:00 del día siguiente', () => {
    for (const windows of Object.values(STOP_SERVICE_WINDOWS)) {
      for (const [, , , first, last] of windows) {
        expect(first).toBeGreaterThanOrEqual(SERVICE_DAY_START_MIN);
        expect(first < 1440 + SERVICE_DAY_START_MIN && last >= 1440 + SERVICE_DAY_START_MIN).toBe(false);
      }
    }
  });

  it('en el Biotrén es el último tren del itinerario EFE; fuera de la cabecera, interpolado desde ella', () => {
    const L2_STOPS: Stop[] = [
      { id: 'coronel', name: 'Coronel', lat: -37.0246351, lng: -73.1508068 },
      { id: 'lomas', name: 'Lomas Coloradas', lat: -36.8825028, lng: -73.1395361 },
      { id: 'concepcion', name: 'Concepción', lat: -36.8301581, lng: -73.0610353 },
    ];
    const L2: Route = { ...busRoute('bt-l2'), code: 'L2', type: 'biotren', stops: L2_STOPS, directions: undefined };
    const monday21 = new Date('2026-05-18T21:00:00-04:00');
    // En Coronel, el último hacia Concepción sale 21:55 (hacia Coronel termina ahí).
    expect(getLastStopServices({ stopId: 'coronel', routes: [L2], windows: undefined, now: monday21 }).pending).toEqual([
      { routeId: 'bt-l2', destination: 'Concepción', scheduledMin: 1315, minutesUntil: 55, source: 'static-trips', origin: undefined },
    ]);
    const position = stopPositionAlong(L2_STOPS, 'lomas')!;
    const atLomas = getLastStopServices({ stopId: 'lomas', routes: [L2], windows: undefined, now: monday21 }).pending;
    expect(atLomas.find((s) => s.destination === 'Concepción')).toMatchObject({
      scheduledMin: 1315 + Math.round(position * 42),
      origin: { name: 'Coronel', departureMin: 1315 },
    });
    expect(atLomas.find((s) => s.destination === 'Coronel')).toMatchObject({
      scheduledMin: 1370 + Math.round((1 - position) * 42),
      origin: { name: 'Concepción', departureMin: 1370 },
    });
  });

  describe('la 201 un día hábil', () => {
    const STOP = 'gtfs-stop-20101';
    let routes201: Route[];

    beforeAll(async () => {
      await vi.waitFor(() => expect(routesModule.microRoutesReady).toBe(true), { timeout: 10_000 });
      routes201 = ['gtfs-route-949'].map((id) => routesModule.ROUTES_BY_ID.get(id)!);
    });

    // 2026-11-24 es martes; en noviembre Chile está en CLST (-03).
    it('el martes a las 21:30 la última es el último viaje de la lista del operador, no el del programa', () => {
      const lasts = getLastStopServices({
        stopId: STOP,
        routes: routes201,
        windows: STOP_SERVICE_WINDOWS[STOP],
        now: new Date('2026-11-24T21:30:00-03:00'),
      });
      const position = stopPositionAlong(routes201[0].directions![0].stops, STOP)!;
      expect(position).toBeGreaterThan(0);
      // La última de la lista hacia Concepción sale de Santa Juana a las 22:01 (114 min).
      expect(lasts.pending.find((s) => s.routeId === 'gtfs-route-949')).toEqual({
        routeId: 'gtfs-route-949',
        variant: '201',
        destination: 'Concepción',
        scheduledMin: 1321 + Math.round(position * 114),
        minutesUntil: 31 + Math.round(position * 114),
        source: 'static-trips',
        origin: { name: 'Santa Juana', departureMin: 1321 },
      });
      // El programa de la 201 hacia Concepción llega hasta las 23:58: no se usa en día hábil.
      expect(lasts.pending.some((s) => s.source === 'gtfs-window' && s.routeId === 'gtfs-route-949')).toBe(false);
    });

    // 2026-11-28 es sábado: la última es la de la lista del sábado (21:02); el
    // domingo, la de la lista del domingo (20:45). En festivo, la del programa.
    it('el sábado y el domingo la última es la de su lista', () => {
      const lastAt = (iso: string) =>
        getLastStopServices({
          stopId: STOP,
          routes: routes201,
          windows: STOP_SERVICE_WINDOWS[STOP],
          now: new Date(iso),
        }).pending.find((s) => s.routeId === 'gtfs-route-949');
      expect(lastAt('2026-11-28T21:00:00-03:00')).toMatchObject({
        source: 'static-trips',
        origin: { name: 'Santa Juana', departureMin: 1262 },
      });
      expect(lastAt('2026-11-29T20:00:00-03:00')).toMatchObject({
        source: 'static-trips',
        origin: { name: 'Santa Juana', departureMin: 1245 },
      });
    });
  });
});

describe('primera y última pasada medidas por el GPS', () => {
  // Lunes a domingo, 06:00–22:00 cada 15 min en el sentido 10A.
  const windows: StopServiceWindow[] = [0, 1, 2, 3, 4, 5, 6].map((day) => ['gtfs-route-835', HEADSIGN_10A, day, 360, 1320, 15, 65]);
  const edges = (first: number | null, last: number | null, dayType: 0 | 1 | 2 = 0): MeasuredEdges => ({
    dayType,
    at: (routeId, directionId) => (routeId === 'gtfs-route-835' && directionId === 0 ? { first, last } : null),
  });
  const next = (iso: string, measuredEdges: MeasuredEdges | null) =>
    getNextStopServices({ stopId: 'gtfs-stop-1', routes: [ROUTE], windows, measuredEdges, now: new Date(iso) }).services[0];
  const lasts = (iso: string, measuredEdges: MeasuredEdges | null) =>
    getLastStopServices({ stopId: 'gtfs-stop-1', routes: [ROUTE], windows, measuredEdges, now: new Date(iso) });

  it('en los días de su tipo reemplazan las puntas de la ventana y van marcadas', () => {
    // Lunes 05:00: la primera medida es 06:35, no la de las 06:00 del programa.
    expect(next('2026-05-18T05:00:00-04:00', edges(395, 1290))).toMatchObject({ scheduledMin: 395, windowEdge: 'first', measured: true });
    expect(next('2026-05-18T05:00:00-04:00', null)).toMatchObject({ scheduledMin: 360, windowEdge: 'first' });
    expect(next('2026-05-18T05:00:00-04:00', null).measured).toBeUndefined();
    // Lunes 21:40: la última medida (21:30) ya pasó; la próxima es la primera medida del martes.
    expect(next('2026-05-18T21:40:00-04:00', edges(395, 1290))).toMatchObject({ scheduledMin: 1440 + 395, windowEdge: 'first', measured: true });
    // En servicio, la proyección parte de la primera medida.
    expect(next('2026-05-18T08:00:00-04:00', edges(395, 1290))).toMatchObject({ scheduledMin: 485, windowEdge: undefined });
    expect(next('2026-05-18T08:00:00-04:00', edges(395, 1290)).measured).toBeUndefined();
  });

  it('no valen en otro tipo de día: el sábado y el festivo siguen con el programa', () => {
    expect(next('2026-05-23T05:00:00-04:00', edges(395, 1290))).toMatchObject({ scheduledMin: 360 });
    expect(next('2026-05-23T05:00:00-04:00', edges(395, 1290, 1))).toMatchObject({ scheduledMin: 395, measured: true });
    // Martes 8 de diciembre de 2026, festivo: va como domingo.
    expect(next('2026-12-08T05:00:00-03:00', edges(395, 1290))).toMatchObject({ scheduledMin: 360 });
    expect(next('2026-12-08T05:00:00-03:00', edges(395, 1290, 2))).toMatchObject({ scheduledMin: 395, measured: true });
  });

  it('una punta sin medir queda del programa, y unas puntas que se cruzan no se usan', () => {
    expect(next('2026-05-18T05:00:00-04:00', edges(null, 1290))).toMatchObject({ scheduledMin: 360, windowEdge: 'first' });
    expect(next('2026-05-18T05:00:00-04:00', edges(null, 1290)).measured).toBeUndefined();
    expect(next('2026-05-18T05:00:00-04:00', edges(1300, 1200))).toMatchObject({ scheduledMin: 360 });
    expect(next('2026-05-18T05:00:00-04:00', edges(1300, 1200)).measured).toBeUndefined();
  });

  it('«Últimas de hoy» con la última medida', () => {
    expect(lasts('2026-05-18T21:00:00-04:00', edges(395, 1290))).toMatchObject({
      pending: [{ scheduledMin: 1290, windowEdge: 'last', measured: true }],
      passed: 0,
      measured: true,
    });
    // 21:40: según el GPS ya pasó, aunque el programa diga 22:00.
    expect(lasts('2026-05-18T21:40:00-04:00', edges(395, 1290))).toEqual({ pending: [], passed: 1, show: true, measured: true });
    expect(lasts('2026-05-18T21:40:00-04:00', null)).toMatchObject({ pending: [{ scheduledMin: 1320 }], measured: false });
    // Solo la primera medida: la última sigue siendo la del programa.
    expect(lasts('2026-05-18T21:00:00-04:00', edges(395, null))).toMatchObject({ pending: [{ scheduledMin: 1320 }], measured: false });
  });

  it('una última medida pasada la medianoche cuenta como de hoy', () => {
    expect(lasts('2026-05-18T23:50:00-04:00', edges(395, 1455))).toMatchObject({
      pending: [{ scheduledMin: 1455, minutesUntil: 25, measured: true }],
    });
    expect(lasts('2026-05-19T00:10:00-04:00', edges(395, 1455))).toMatchObject({ pending: [{ scheduledMin: 15, minutesUntil: 5 }] });
  });
});

describe('horas con servicio del día de servicio (tira de «Programa por hora»)', () => {
  const on = (hourly: number[]) => hourly.flatMap((n, hour) => (n > 0 ? [hour] : []));

  it('de la primera a la última de cada ventana, con las de después de medianoche en las horas 0…3', () => {
    const hourly = serviceHoursOfDay(
      {
        stopId: 'gtfs-stop-1',
        routes: [ROUTE],
        windows: [
          ['gtfs-route-835', HEADSIGN_10A, 0, 400, 1330, 20, 47], // 06:40–22:10
          ['gtfs-route-835', HEADSIGN_10N, 0, 1400, 1480, 40, 3], // 23:20–24:40
          ['gtfs-route-835', HEADSIGN_10A, 1, 300, 1320, 20, 52], // otro día
        ],
      },
      0,
    );
    expect(on(hourly)).toEqual([0, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23]);
    expect(hourly.every((n) => n === 0 || n === 1)).toBe(true);
  });

  it('sin el sentido que termina en el paradero, como «Próximas pasadas»', () => {
    const stops: Stop[] = [
      { id: 'gtfs-stop-a', name: 'A', lat: -36.8, lng: -73.0 },
      { id: 'gtfs-stop-1', name: 'B', lat: -36.81, lng: -73.01 },
    ];
    const route = busRoute('gtfs-route-835');
    route.directions![0].stops = stops;
    const hourly = serviceHoursOfDay(
      { stopId: 'gtfs-stop-1', routes: [route], windows: [['gtfs-route-835', HEADSIGN_10A, 0, 400, 1330, 20, 47]] },
      0,
    );
    expect(on(hourly)).toEqual([]);
  });

  describe('la 201', () => {
    // Hacia Concepción, después de Santa Juana.
    const STOP = 'gtfs-stop-20150';
    let routes201: Route[];

    beforeAll(async () => {
      await vi.waitFor(() => expect(routesModule.microRoutesReady).toBe(true), { timeout: 10_000 });
      routes201 = ['gtfs-route-949'].map((id) => routesModule.ROUTES_BY_ID.get(id)!);
    });

    it('un día hábil, por la lista del operador (06:30–22:01 desde Santa Juana), sin la ventana del programa', () => {
      const input = { stopId: STOP, routes: routes201, windows: STOP_SERVICE_WINDOWS[STOP] };
      const hourly = on(serviceHoursOfDay(input, 0));
      // El programa trae la 201 de 05 a 21 h; la lista, de 06 a 22 h.
      expect(hourly[0]).toBe(6);
      expect(hourly.at(-1)).toBe(22);
      // La última de la 201 en «Últimas de hoy» cae en la última hora de la tira.
      const lasts = getLastStopServices({ ...input, now: new Date('2026-05-18T21:30:00-04:00') });
      const last201 = lasts.pending.find((s) => s.routeId === 'gtfs-route-949')!;
      expect(last201.source).toBe('static-trips');
      expect(Math.floor(last201.scheduledMin / 60)).toBe(22);
    });

    it('un festivo, por la lista de los festivos (la del domingo: 06:30–20:45 desde Santa Juana)', () => {
      const input = { stopId: STOP, routes: routes201, windows: STOP_SERVICE_WINDOWS[STOP] };
      const holiday = on(serviceHoursOfDay(input, 1, true));
      expect(holiday).toEqual(on(serviceHoursOfDay(input, 6)));
      expect(holiday.at(-1)).toBeLessThan(22);
      expect(on(serviceHoursOfDay(input, 1)).at(-1)).toBe(22);
    });

    it('el sábado, por la lista del sábado (06:30–21:02 desde Santa Juana), sin la ventana del programa', () => {
      const hourly = on(serviceHoursOfDay({ stopId: STOP, routes: routes201, windows: STOP_SERVICE_WINDOWS[STOP] }, 5));
      // El programa trae la 201 desde las 05 h; la lista, desde las 06:30.
      expect(STOP_FREQUENCY[STOP][5 * 24 + 5]).toBeGreaterThan(0);
      expect(hourly[0]).toBe(6);
      expect(hourly.at(-1)).toBe(21);
    });
  });
});
