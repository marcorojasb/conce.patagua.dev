import { beforeAll, describe, expect, it, vi } from 'vitest';
import * as routes from '@/data/routes';
import { noFrequencyFacts, routeNowStatus, todayFacts } from '@/components/route-detail/info-tab';
import { routeDirections, scheduleForRoute } from '@/components/route-detail/schedule-data';
import type { ScheduleState } from '@/components/route-detail/use-route-schedule';
import { loadScheduleIndex } from '@/realtime/schedule-index';
import type { Route, RouteSchedule } from '@/types/transport';

// Miércoles 23 dic 2026 (verano, UTC−3): 10:00 y 03:00 de Chile.
const WEDNESDAY_10 = new Date('2026-12-23T13:00:00Z');
const WEDNESDAY_03 = new Date('2026-12-23T06:00:00Z');
const NO_DEPARTURES = new Map();

let index: Record<string, RouteSchedule>;

beforeAll(async () => {
  await vi.waitFor(() => expect(routes.microRoutesReady).toBe(true), { timeout: 10_000 });
  index = await loadScheduleIndex();
});

function routeOf(code: string): Route {
  const match = routes.findRoute(code);
  if (!match) throw new Error(`no existe ${code}`);
  return match.route;
}

function ready(route: Route): ScheduleState {
  const data = scheduleForRoute(route, index);
  return { status: 'ready', data, today: data, holidayToday: false };
}

function statusOf(code: string, now: Date) {
  const route = routeOf(code);
  return routeNowStatus({ route, directions: routeDirections(route), schedule: ready(route), now, departures: NO_DEPARTURES });
}

describe('routeNowStatus (la ficha asomada dice lo de «Ahora» en Info)', () => {
  it('sin horario todavía no dice nada', () => {
    const route = routeOf('201');
    const base = { route, directions: routeDirections(route), now: WEDNESDAY_10, departures: NO_DEPARTURES };
    expect(routeNowStatus({ ...base, schedule: { status: 'loading' } })).toBeNull();
    expect(routeNowStatus({ ...base, schedule: { status: 'error', retry: () => {} } })).toBeNull();
  });

  it('con lista del operador nombra la próxima salida (la 201)', () => {
    const status = statusOf('201', WEDNESDAY_10);
    expect(status?.value).toBe('En servicio');
    expect(status?.detail).toMatch(/^próxima salida \d{2}:\d{2}$/);
  });

  it('con el programa dice hasta qué hora sale, nunca una salida proyectada (la 30Q/E)', () => {
    const status = statusOf('30QE', WEDNESDAY_10);
    expect(status?.value).toBe('En servicio');
    expect(status?.detail).toMatch(/^última salida \d{2}:\d{2}$/);
    expect(statusOf('30QE', WEDNESDAY_03)?.value).toBe('Sin servicio');
  });

  it('es el mismo dato del tile «Ahora» de Info', () => {
    for (const code of ['201', '30QE', 'L2']) {
      const route = routeOf(code);
      const schedule = ready(route);
      if (schedule.status !== 'ready' || !schedule.today) throw new Error(`${code} sin horario`);
      const tile = todayFacts({ route, data: schedule.today, holidayToday: false, now: WEDNESDAY_10, departures: NO_DEPARTURES }).status;
      expect(statusOf(code, WEDNESDAY_10)).toEqual(tile);
    }
  });

  it('una línea sin frecuencia dice lo de sus ventanas de salida', () => {
    const route = routes.ROUTES.find((r) => !scheduleForRoute(r, index) && routeDirections(r).some((d) => d.serviceWindows));
    if (!route) throw new Error('no hay líneas sin frecuencia');
    const directions = routeDirections(route);
    const status = routeNowStatus({ route, directions, schedule: ready(route), now: WEDNESDAY_10, departures: NO_DEPARTURES });
    const tile = noFrequencyFacts({ route, directions, holidayToday: false, now: WEDNESDAY_10, departures: NO_DEPARTURES }).status;
    expect(status).toEqual(tile);
    expect(['En servicio', 'Últimos viajes', 'Sin servicio']).toContain(status?.value);
  });
});
