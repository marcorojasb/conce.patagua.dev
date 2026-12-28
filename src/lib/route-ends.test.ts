import { beforeAll, describe, expect, it, vi } from 'vitest';
import * as routes from '@/data/routes';
import { routeEnds } from '@/lib/route-ends';
import type { Route } from '@/types/transport';

beforeAll(async () => {
  await vi.waitFor(() => expect(routes.microRoutesReady).toBe(true), { timeout: 10_000 });
});

const byCode = (code: string): Route => [...routes.ROUTES_BY_ID.values()].find((route) => route.code === code)!;
const names = (code: string, directionId: 0 | 1 | null = null) => routeEnds(byCode(code), directionId).map((end) => end.name);

describe('routeEnds', () => {
  it('parte en el destino del otro sentido y termina en el propio', () => {
    expect(names('201')).toEqual(['Santa Juana', 'Concepción']);
    expect(names('201', 1)).toEqual(['Concepción', 'Santa Juana']);
  });

  it('cada nombre va en la punta de su trazado', () => {
    const route = byCode('201');
    const [from, to] = routeEnds(route, 0);
    const path = route.directions!.find((d) => d.directionId === 0)!.path;
    expect(from.at).toEqual(path[0]);
    expect(to.at).toEqual(path[path.length - 1]);
    // El trazado desde cada punta hacia adentro.
    expect(from.path).toEqual(path);
    expect(to.path).toEqual([...path].reverse());
  });

  it('sin sentidos salen del nombre, sin el paréntesis', () => {
    expect(names('L1')).toEqual(['Hualqui', 'Mercado Talcahuano']);
    expect(names('L2')).toEqual(['Coronel', 'Concepción']);
  });

  it('una línea de un solo sentido solo dice adónde llega, y un circuito tiene una cabecera', () => {
    expect(names('401Y')).toEqual(['Concepción']);
    const loop: Route = {
      ...byCode('201'),
      directions: [
        { directionId: 0, headsign: 'Centro', destination: 'Centro', path: [[-36.82, -73.05], [-36.8, -73.02], [-36.8201, -73.0501]], stops: [] },
        { directionId: 1, headsign: 'Barrio', destination: 'Barrio', path: [[-36.82, -73.05], [-36.8, -73.02]], stops: [] },
      ],
    };
    expect(routeEnds(loop, 0).map((end) => end.name)).toEqual(['Centro']);
  });

  it('toda línea de la red tiene al menos una cabecera con nombre', () => {
    const missing = [...routes.ROUTES_BY_ID.values()].filter((route) => routeEnds(route, null).length === 0).map((route) => route.code);
    expect(missing).toEqual([]);
  });
});
