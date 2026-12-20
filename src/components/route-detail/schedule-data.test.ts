import { beforeAll, describe, expect, it, vi } from 'vitest';
import * as routes from '@/data/routes';
import {
  departuresForDay,
  fleetClause,
  fleetDetail,
  formatHeadway,
  formatProgramHeadway,
  formatRange,
  formatWindows,
  measuredDeparturesOf,
  measuredRouteDepartures,
  nowStatus,
  routeDirections,
  scheduleForRoute,
  windowsOfDay,
  type RouteScheduleData,
} from '@/components/route-detail/schedule-data';
import { knownFleetOfRoute, type KnownFleet } from '@/data/fleets';
import { routePillCode } from '@/lib/route-labels';
import { directionProgram, summarizeDay, summarizeProgramDay } from '@/lib/route-schedule-summary';
import { loadScheduleIndex } from '@/realtime/schedule-index';
import type { MeasuredFrequency } from '@/realtime/frequency';
import type { Route, RouteSchedule } from '@/types/transport';

const MONDAY = 0;
const WEDNESDAY = 2;
const SATURDAY = 5;
const SUNDAY = 6;
const WEEK = [0, 1, 2, 3, 4, 5, 6];

let index: Record<string, RouteSchedule>;

// Los recorridos GTFS llegan con el chunk diferido que routes.ts pide al cargar.
beforeAll(async () => {
  await vi.waitFor(() => expect(routes.microRoutesReady).toBe(true), { timeout: 10_000 });
  index = await loadScheduleIndex();
});

function routeOf(code: string): Route {
  const match = routes.findRoute(code);
  if (!match) throw new Error(`no existe ${code}`);
  return match.route;
}

function dataOf(route: Route): RouteScheduleData {
  const data = scheduleForRoute(route, index);
  if (!data) throw new Error(`${route.code} sin horario`);
  return data;
}

/** Salidas del día por sentido, en el orden de la ficha, con su destino. */
function departuresByDirection(route: Route, day: number): Array<[string, number]> {
  const data = dataOf(route);
  return routeDirections(route).map((direction) => [
    direction.destination,
    summarizeDay(data.byDirection.get(direction.key) ?? [], day).departures,
  ]);
}

describe('scheduleForRoute', () => {
  it('la 201 de lunes a viernes cuenta las salidas que vende el operador, no el programa', () => {
    const route = routeOf('201');
    const data = dataOf(route);
    expect(data.operatorTimetables.map((t) => t.days)).toEqual([
      ['weekday'],
      ['weekday'],
      ['saturday'],
      ['saturday'],
      ['sunday'],
      ['sunday'],
    ]);
    expect(summarizeProgramDay([...data.byDirection.values()], MONDAY)).toBeNull();
    expect(departuresByDirection(route, MONDAY)).toEqual([
      ['Concepción', 53],
      ['Santa Juana', 60],
    ]);
    expect(summarizeDay(data.all, MONDAY).departures).toBe(113);
  });

  it('la 201 el sábado cuenta las salidas que vende el operador: 33 + 34', () => {
    const route = routeOf('201');
    const data = dataOf(route);
    expect(summarizeProgramDay([...data.byDirection.values()], SATURDAY)).toBeNull();
    expect(departuresByDirection(route, SATURDAY)).toEqual([
      ['Concepción', 33],
      ['Santa Juana', 34],
    ]);
  });

  it('la 201 el domingo cuenta las salidas que vende el operador: 20 + 21', () => {
    const route = routeOf('201');
    const data = dataOf(route);
    expect(summarizeProgramDay([...data.byDirection.values()], SUNDAY)).toBeNull();
    expect(departuresByDirection(route, SUNDAY)).toEqual([
      ['Concepción', 20],
      ['Santa Juana', 21],
    ]);
  });

  it('la 30QE es un programa a intervalo fijo en sus dos sentidos', () => {
    const route = routeOf('30QE');
    const data = dataOf(route);
    expect(routeDirections(route).map((d) => d.code)).toEqual(['30Q', '30E']);
    expect(data.byDirection.size).toBe(2);
    expect(data.operatorTimetables).toEqual([]);
    const program = summarizeProgramDay([...data.byDirection.values()], MONDAY);
    expect(program).not.toBeNull();
    expect(formatProgramHeadway(program!)).toBe('cada 5 min');
  });

  it('Biotrén L2 en día hábil: 52 salidas por sentido, del itinerario EFE', () => {
    const route = routeOf('L2');
    const data = dataOf(route);
    expect(data.estimated).toBe(false);
    expect(routeDirections(route).map((d) => d.directionId)).toEqual([null, null]);
    expect(departuresByDirection(route, MONDAY).map(([, n]) => n)).toEqual([52, 52]);
    expect(summarizeDay(data.all, MONDAY).departures).toBe(104);
    expect(summarizeProgramDay([...data.byDirection.values()], MONDAY)).toBeNull();
  });

  it('Biotrén L1 en día hábil: 19 + 18 salidas', () => {
    const route = routeOf('L1');
    expect(departuresByDirection(route, MONDAY).map(([, n]) => n)).toEqual([19, 18]);
    expect(summarizeDay(dataOf(route).all, MONDAY).departures).toBe(37);
  });
});

describe('departuresForDay: salidas que se listan hora por hora', () => {
  const countsOf = (route: Route, day: number) =>
    routeDirections(route).map((direction) => departuresForDay(route, direction, day)?.minutes.length ?? null);

  it('la 201 de lunes a viernes lista lo que vende el operador: 53 desde Santa Juana y 60 desde Concepción', () => {
    const route = routeOf('201');
    const [toConcepcion, toSantaJuana] = routeDirections(route).map((d) => departuresForDay(route, d, WEDNESDAY));
    expect(toConcepcion).toMatchObject({ source: 'operator', origin: 'Santa Juana' });
    expect(toSantaJuana).toMatchObject({ source: 'operator', origin: 'Concepción' });
    expect(toConcepcion?.minutes).toHaveLength(53);
    expect(toSantaJuana?.minutes).toHaveLength(60);
    expect(toConcepcion?.minutes.slice(0, 3)).toEqual([390, 400, 410]);
    expect(toConcepcion?.citation).toEqual({
      label: 'Transportes Santa Juana · kupos.cl',
      date: '25 nov 2026',
      href: 'https://kupos.cl/en/bus/tickets/santa-juana/concepcion',
    });
    // Desde Santa Juana pueden faltar las primeras (la página se leyó con algunas ya vendidas); desde Concepción, no.
    expect([toConcepcion?.firstMayBeMissing, toSantaJuana?.firstMayBeMissing]).toEqual([true, undefined]);
    // Las mismas salidas que cuentan el gráfico por hora y «Por sentido».
    const data = dataOf(route);
    for (const direction of routeDirections(route)) {
      expect(departuresForDay(route, direction, WEDNESDAY)?.minutes.length).toBe(
        summarizeDay(data.byDirection.get(direction.key) ?? [], WEDNESDAY).departures,
      );
    }
  });

  it('la 201 en un feriado de lunes a viernes lista la del domingo', () => {
    const route = routeOf('201');
    const holiday = routeDirections(route).map((d) => departuresForDay(route, d, WEDNESDAY, true));
    expect(holiday).toEqual(routeDirections(route).map((d) => departuresForDay(route, d, SUNDAY)));
    expect(countsOf(route, SUNDAY)).toEqual([20, 21]);
    expect(holiday[0]?.citation.date).toBe('6 dic 2026');
  });

  it('la 201 lista la del sábado y la del domingo; en festivo, la del domingo', () => {
    const route = routeOf('201');
    const [toConcepcion, toSantaJuana] = routeDirections(route).map((d) => departuresForDay(route, d, SATURDAY));
    expect(toConcepcion).toMatchObject({ source: 'operator', origin: 'Santa Juana' });
    expect(toSantaJuana).toMatchObject({ source: 'operator', origin: 'Concepción' });
    expect(toConcepcion?.minutes.slice(0, 3)).toEqual([390, 421, 450]);
    expect(toSantaJuana?.minutes.slice(0, 3)).toEqual([450, 481, 510]);
    expect(toConcepcion?.citation.date).toBe('5 dic 2026');
    expect(countsOf(route, SATURDAY)).toEqual([33, 34]);
    const sunday = routeDirections(route).map((d) => departuresForDay(route, d, SUNDAY));
    expect(sunday[0]?.citation.date).toBe('6 dic 2026');
    expect(countsOf(route, SUNDAY)).toEqual([20, 21]);
    // Un sábado festivo (Sábado Santo, 1 de mayo de 2027) va con la del domingo.
    expect(routeDirections(route).map((d) => departuresForDay(route, d, SATURDAY, true))).toEqual(sunday);
    expect(routeDirections(route).map((d) => departuresForDay(route, d, SUNDAY, true))).toEqual(sunday);
  });

  it('la 30QE y la 401 no listan salidas ningún día', () => {
    for (const code of ['30QE', '401']) {
      const route = routeOf(code);
      for (const day of WEEK) expect(countsOf(route, day).every((count) => count === null)).toBe(true);
    }
  });

  it('un sentido del GTFS que no sale a intervalo fijo sigue siendo un programa: no se lista', () => {
    // La 11C (sentido 0) en día hábil no es de intervalo fijo, y aun así es el programa del GTFS.
    const route = routeOf('11C');
    const [outbound] = routeDirections(route);
    expect(outbound.key).toBe(`${route.id}#0`);
    expect(directionProgram(dataOf(route).byDirection.get(outbound.key) ?? [], MONDAY)).toBeNull();
    expect(departuresForDay(route, outbound, MONDAY)).toBeNull();
    // Y ningún otro sentido del GTFS, salvo la 201 (todos los días).
    for (const match of routes.ROUTES_BY_ID.values()) {
      if (match.type === 'biotren') continue;
      for (const direction of routeDirections(match)) {
        for (const day of WEEK) {
          const listed = departuresForDay(match, direction, day) !== null;
          expect(listed, `${match.code} ${direction.code} día ${day}`).toBe(match.code === '201');
        }
      }
    }
  });

  it('Biotrén: el itinerario de EFE en sus dos sentidos', () => {
    const l2 = routeOf('L2');
    expect(countsOf(l2, WEDNESDAY)).toEqual([52, 52]);
    const [fromCoronel] = routeDirections(l2).map((d) => departuresForDay(l2, d, WEDNESDAY));
    expect(fromCoronel).toMatchObject({
      source: 'efe',
      origin: 'Coronel',
      citation: { label: 'EFE · itinerario', date: 'desde 15 jul 2026' },
      caveat: 'solo cabecera a cabecera',
    });
    const l1 = routeOf('L1');
    expect(countsOf(l1, WEDNESDAY)).toEqual([19, 18]);
    expect(countsOf(l1, SUNDAY)).toEqual([4, 4]);
    // La estación de salida es la del sentido (routeDirections) también sábado y domingo.
    for (const day of [WEDNESDAY, SATURDAY, SUNDAY]) {
      expect(routeDirections(l1).map((d) => departuresForDay(l1, d, day)?.origin)).toEqual(['Hualqui', 'Mercado Talcahuano']);
      expect(routeDirections(l2).map((d) => departuresForDay(l2, d, day)?.origin)).toEqual(['Coronel', 'Concepción']);
    }
  });
});

describe('formateadores de la ficha', () => {
  it('escribe intervalos y ventanas como los lee la ficha', () => {
    expect(formatHeadway(12)).toBe('12 min');
    expect(formatHeadway(120)).toBe('2 h');
    expect(formatHeadway(90)).toBe('1 h 30 min');
    expect(formatProgramHeadway({ headwayMin: 15, headwayMax: 30, first: 0, last: 0 })).toBe('cada 15–30 min');
    expect(formatRange(390, 1385)).toBe('06:30–23:05');
    expect(formatRange(null, 1385)).toBeNull();
  });
});

describe('tile «Ahora»', () => {
  const at = (minutes: number, dayOffset = 0) => ({ minutes, dayOffset });

  it('con el programa del GTFS dice hasta qué hora sale, nunca una «próxima»', () => {
    const base = { listed: false, last: 1308, today: MONDAY };
    expect(nowStatus({ ...base, operatingNow: true, next: at(515) })).toEqual({
      value: 'En servicio',
      detail: 'última salida 21:48',
    });
    expect(nowStatus({ ...base, operatingNow: true, next: at(348, 1) })).toEqual({
      value: 'Últimos viajes',
      detail: 'última salida 21:48',
    });
    expect(nowStatus({ ...base, operatingNow: true, last: null, next: at(515) }).detail).toBe('programado');
    for (const next of [at(515), at(348, 1), null]) {
      for (const operatingNow of [true, false]) {
        expect(nowStatus({ ...base, operatingNow, next }).detail).not.toMatch(/próxima/);
      }
    }
  });

  it('con la lista del operador o el itinerario de EFE nombra la próxima', () => {
    const base = { listed: true, last: 1385, today: MONDAY };
    expect(nowStatus({ ...base, operatingNow: true, next: at(515) })).toEqual({
      value: 'En servicio',
      detail: 'próxima salida 08:35',
    });
    expect(nowStatus({ ...base, operatingNow: true, next: at(375, 1) })).toEqual({
      value: 'Últimos viajes',
      detail: 'sin más salidas hoy',
    });
  });

  it('fuera de horario dice cuándo vuelve', () => {
    expect(nowStatus({ operatingNow: false, listed: false, last: 1308, next: at(348), today: MONDAY })).toEqual({
      value: 'Sin servicio',
      detail: 'vuelve 05:48',
    });
    expect(nowStatus({ operatingNow: false, listed: true, last: null, next: at(375, 1), today: MONDAY }).detail).toBe(
      'vuelve mañana 06:15',
    );
    expect(nowStatus({ operatingNow: false, listed: false, last: null, next: null, today: MONDAY }).detail).toBe(
      'sin salidas programadas',
    );
  });
});

describe('tile Flota', () => {
  const codeOf = (id: string) => {
    const route = routes.ROUTES_BY_ID.get(id);
    return route ? routePillCode(route) : undefined;
  };
  const fleetOf = (code: string): KnownFleet => {
    const fleet = knownFleetOfRoute(routeOf(code).id);
    if (!fleet) throw new Error(`${code} sin flota conocida`);
    return fleet;
  };

  it('la 401 comparte sus 65 buses con las otras tres de Tomé', () => {
    const fleet = fleetOf('401');
    expect(fleet.buses).toBe(65);
    expect(fleetDetail(fleet, routeOf('401').id, codeOf)).toBe('compartida con 401Y, 411 y 421');
  });

  it('la 201 no la comparte: sus buses con acceso universal son parte de ella', () => {
    expect(fleetDetail(fleetOf('201'), routeOf('201').id, codeOf)).toBe('');
  });

  it('dice si la cifra es la total con reserva o la mínima, y lo que comparte fuera del GTFS', () => {
    expect(fleetDetail(fleetOf('11C'), routeOf('11C').id, codeOf)).toMatch(/^con reserva · compartida con \S+, \S+ y \S+$/);
    // Cinco recorridos no caben en una línea: el tile los cuenta.
    expect(fleetDetail(fleetOf('80KH'), routeOf('80KH').id, codeOf)).toBe('mínima · compartida con 5 recorridos');
    // Un servicio que comparte la flota y no está en el GTFS se nombra aparte.
    const outside: KnownFleet = { ...fleetOf('401'), routeIds: ['401', '411'].map((code) => routeOf(code).id), sharedOutsideGtfs: ['99X'] };
    expect(fleetDetail(outside, routeOf('401').id, codeOf)).toBe('compartida con 411 y la 99X');
    expect(fleetClause(outside, codeOf)).toMatch(/compartida por 401, 411 y la 99X \(fuera del GTFS\)$/);
  });

  it('con más de tres recorridos el tile los cuenta y las notas los nombran', () => {
    const five: KnownFleet = { ...fleetOf('401'), routeIds: ['10AN', '11EQ', '13GS', '14HT', '16HK'].map((code) => routeOf(code).id) };
    expect(fleetDetail(five, routeOf('10AN').id, codeOf)).toBe('compartida con 4 recorridos');
    expect(fleetClause(five, codeOf)).toMatch(/compartida por 10A\/N, 11E\/Q, 13G\/S, 14H\/T y 16H\/K$/);
  });

  it('las notas dicen la cifra entera y, si el tile solo los cuenta, quiénes la comparten', () => {
    expect(fleetClause(fleetOf('201'), codeOf)).toBe('Flota real de la 201: 23 buses');
    expect(fleetClause(fleetOf('11C'), codeOf)).toBe('Flota real de la línea 11 (Vía Futuro): 68 buses (total, con reserva)');
    expect(fleetClause(fleetOf('80KH'), codeOf)).toBe(
      'Flota real de la línea 80 (Las Galaxias): 106 buses (mínima, sin reserva), compartida por 80J/Q, 80J-Y, 80K/H, 80L/Z, 80B/V y 80T/C',
    );
  });
});

describe('líneas nuevas sin frecuencia: a qué horas salen, sin salidas inventadas', () => {
  it('formatWindows junta las ventanas que se tocan y nombra las demás', () => {
    expect(formatWindows([[360, 540]])).toBe('06:00–09:00');
    expect(
      formatWindows([
        [960, 1110],
        [360, 540],
        [480, 600],
      ]),
    ).toBe('06:00–10:00 y 16:00–18:30');
    expect(
      formatWindows([
        [360, 420],
        [600, 660],
        [960, 1020],
      ]),
    ).toBe('06:00–07:00, 10:00–11:00 y 16:00–17:00');
    expect(formatWindows([])).toBeNull();
  });

  it('la 20NF trae su horario de servicio de Transapp y ningún viaje del programa', () => {
    const route = routeOf('20NF');
    expect(scheduleForRoute(route, index)).toBeNull();
    const directions = routeDirections(route);
    expect(directions.map((d) => d.code)).toEqual(['20N', '20F']);
    for (const direction of directions) {
      expect(direction.serviceWindows, direction.code).toHaveLength(7);
      expect(direction.serviceWindows![WEDNESDAY].length, direction.code).toBeGreaterThan(0);
    }
    // Solo días hábiles, en horas punta.
    expect(windowsOfDay(directions, SATURDAY)).toEqual([]);
    expect(windowsOfDay(directions, SUNDAY)).toEqual([]);
    expect(formatWindows(windowsOfDay(directions, WEDNESDAY))).toMatch(/^06:00–\d{2}:\d{2} y 16:00–\d{2}:\d{2}$/);
  });

  it('en la 02LH solo el sentido sin programa (02L) trae ventanas; el 02H sale con el programa de la 02L-Y', () => {
    const route = routeOf('02LH');
    const [toBiobio, toMirador] = routeDirections(route);
    expect([toBiobio.code, toMirador.code]).toEqual(['02L', '02H']);
    expect(toBiobio.serviceWindows).toBeDefined();
    expect(toMirador.serviceWindows).toBeUndefined();
    const data = dataOf(route);
    expect(data.byDirection.has(toBiobio.key)).toBe(false);
    expect(summarizeDay(data.byDirection.get(toMirador.key)!, MONDAY).departures).toBeGreaterThan(0);
  });

  it('las líneas con programa no traen ventanas', () => {
    for (const code of ['30QE', '201', '302']) {
      for (const direction of routeDirections(routeOf(code))) expect(direction.serviceWindows, code).toBeUndefined();
    }
  });
});

describe('measuredDeparturesOf', () => {
  const ids = ['A', 'B', 'C', 'D', 'E', 'F'];
  const h = Array.from({ length: 24 }, () => 600);
  const stops = (first: number, last: number) => ({
    ids,
    first: ids.map((_, i) => first + i * 2),
    last: ids.map((_, i) => last + i * 2),
    days: ids.map(() => 3),
  });
  const frequency: MeasuredFrequency = {
    generatedAt: '2026-12-14T04:00:00Z',
    dayType: 0,
    window: 28,
    days: 3,
    source: 'service',
    directions: new Map([
      ['99X#0', { h, w: h, m: null, stops: stops(330, 1300) }],
      ['99X#1', { h, w: h, m: null, stops: stops(400, 1320) }],
    ]),
  };
  const direction = (directionId: 0 | 1) => ({ key: `gtfs-route-99#${directionId}`, directionId, code: '99X', destination: 'X', stops: [], km: 1 });

  it('la primera y la última salida de cada cabecera, y las de la línea si las tiene cada sentido', () => {
    const departures = measuredDeparturesOf({ id: 'gtfs-route-99', code: '99X' }, [direction(0), direction(1)], frequency);
    expect(departures.get('gtfs-route-99#0')).toEqual({ first: 330, last: 1300 });
    expect(measuredRouteDepartures(['gtfs-route-99#0', 'gtfs-route-99#1'], departures)).toEqual({ first: 330, last: 1320 });
    expect(measuredRouteDepartures(['gtfs-route-99#0', 'gtfs-route-99#2'], departures)).toBeNull();
    expect(measuredRouteDepartures([], departures)).toBeNull();
  });

  it('una lista de salidas publicada manda: la 201 no toma las del GPS', () => {
    const departures = measuredDeparturesOf({ id: 'gtfs-route-949', code: '99X' }, [direction(0), direction(1)], frequency);
    expect(departures.size).toBe(0);
    expect(measuredDeparturesOf({ id: 'gtfs-route-99', code: '99X' }, [direction(0)], null).size).toBe(0);
  });
});
