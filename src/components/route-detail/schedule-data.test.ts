import { beforeAll, describe, expect, it, vi } from 'vitest';
import * as routes from '@/data/routes';
import {
  formatHeadway,
  formatProgramHeadway,
  formatRange,
  routeDirections,
  scheduleForRoute,
  type RouteScheduleData,
} from '@/components/route-detail/schedule-data';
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
