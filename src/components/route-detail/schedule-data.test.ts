import { beforeAll, describe, expect, it, vi } from 'vitest';
import * as routes from '@/data/routes';
import {
  fleetClause,
  fleetDetail,
  formatHeadway,
  formatProgramHeadway,
  formatRange,
  nowStatus,
  routeDirections,
  scheduleForRoute,
  type RouteScheduleData,
} from '@/components/route-detail/schedule-data';
import { knownFleetOfRoute, type KnownFleet } from '@/data/fleets';
import { routePillCode } from '@/lib/route-labels';
import { summarizeDay, summarizeProgramDay } from '@/lib/route-schedule-summary';
import { loadScheduleIndex } from '@/realtime/schedule-index';
import type { Route, RouteSchedule } from '@/types/transport';

const MONDAY = 0;
const SATURDAY = 5;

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
    expect(data.operatorTimetables.map((t) => t.days)).toEqual([['weekday'], ['weekday']]);
    expect(summarizeProgramDay([...data.byDirection.values()], MONDAY)).toBeNull();
    expect(departuresByDirection(route, MONDAY)).toEqual([
      ['Concepción', 53],
      ['Santa Juana', 60],
    ]);
    expect(summarizeDay(data.all, MONDAY).departures).toBe(113);
  });

  it('la 201 en sábado vuelve al programa del GTFS, cada 10 min', () => {
    const data = dataOf(routeOf('201'));
    const program = summarizeProgramDay([...data.byDirection.values()], SATURDAY);
    expect(program).not.toBeNull();
    expect(formatProgramHeadway(program!)).toBe('cada 10 min');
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
    expect(nowStatus({ ...base, operatingNow: true, last: null, next: at(515) }).detail).toBe('según el programa');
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

  it('la 201 la comparte con la 201-AU', () => {
    expect(fleetDetail(fleetOf('201'), routeOf('201').id, codeOf)).toBe('compartida con 201-AU');
  });

  it('dice si la cifra es la total con reserva o la mínima, y lo que comparte fuera del GTFS', () => {
    expect(fleetDetail(fleetOf('11C'), routeOf('11C').id, codeOf)).toMatch(/^con reserva · compartida con \S+, \S+ y \S+$/);
    // Siete recorridos y la 80BV no caben en una línea: el tile los cuenta.
    expect(fleetDetail(fleetOf('80H'), routeOf('80H').id, codeOf)).toBe('mínima · compartida con 6 recorridos y la 80BV');
  });

  it('las notas dicen la cifra entera y, si el tile solo los cuenta, quiénes la comparten', () => {
    expect(fleetClause(fleetOf('201'), codeOf)).toBe('Flota real de la 201 y la 201-AU: 23 buses');
    expect(fleetClause(fleetOf('11C'), codeOf)).toBe('Flota real de la línea 11 (Vía Futuro): 68 buses (total, con reserva)');
    expect(fleetClause(fleetOf('80H'), codeOf)).toBe(
      'Flota real de la línea 80 (Las Galaxias): 97 buses (mínima, sin reserva), compartida por 80H, 80J, 80J-Y, 80K, 80L, 80Q, 80Z y la 80BV (fuera del GTFS)',
    );
  });
});
