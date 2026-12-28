import { beforeAll, describe, expect, it, vi } from 'vitest';
import * as routesModule from '@/data/routes';
import { estimatesText, simulationCount, simulationCounts } from '@/lib/micros-meta';
import type { SimulatedVehicle } from '@/types/transport';

describe('simulationCount', () => {
  let trip = 0;
  const vehicle = (
    routeId: string,
    sourceKind: SimulatedVehicle['sourceKind'] = 'gtfs',
    scheduleId = `${routeId}#0`,
  ): SimulatedVehicle => ({
    id: `${routeId}|${(trip += 1)}`,
    scheduleId,
    routeId,
    progress: 0.5,
    lat: -36.82,
    lng: -73.05,
    bearing: 0,
    elapsedMin: 10,
    durationMin: 60,
    startMin: 500,
    sourceKind,
    confidence: 'official',
  });
  const idOf = (code: string) => {
    const route = routesModule.findRoute(code)?.route;
    if (!route) throw new Error(`No route ${code}`);
    return route.id;
  };

  beforeAll(async () => {
    await vi.waitFor(() => expect(routesModule.microRoutesReady).toBe(true), { timeout: 10_000 });
  });

  const all = { routeIds: null, hiddenScheduleId: null };

  it('en «Mis líneas» deja fuera las micros de recorridos que no son mis líneas ni el foco (las de Cerca de ti)', () => {
    const own = idOf('30QE');
    const nearbyOnly = idOf('10AN');
    const biotren = idOf('L1');
    const vehicles = [vehicle(own), vehicle(own), vehicle(nearbyOnly), vehicle(nearbyOnly), vehicle(nearbyOnly), vehicle(biotren, 'official', 'bt-l1-ida')];
    const mine = { routeIds: new Set([own, biotren]), hiddenScheduleId: null };
    expect(simulationCount(vehicles, mine)).toBe(3);
    expect(simulationCount(vehicles, { routeIds: new Set([biotren]), hiddenScheduleId: null })).toBe(1);
    expect(simulationCount(vehicles, { routeIds: new Set(), hiddenScheduleId: null })).toBe(0);
    expect(simulationCount([], mine)).toBe(0);
  });

  it('en «Toda la red» cuenta todas, también por recorrido', () => {
    const vehicles = [vehicle(idOf('30QE')), vehicle(idOf('30QE')), vehicle(idOf('L1'), 'official', 'bt-l1-ida')];
    expect(simulationCount(vehicles, all)).toBe(3);
    expect(simulationCounts(vehicles, all).byRoute).toEqual(new Map([[idOf('30QE'), 2], [idOf('L1'), 1]]));
  });

  it('cuenta aparte las que no salen con lo medido en su sentido, solo entre las que el mapa dibuja', () => {
    const measured = idOf('30QE');
    const corrected = idOf('302');
    const biotren = idOf('L1');
    const vehicles = [
      { ...vehicle(measured), estimate: 'measured' as const },
      { ...vehicle(measured), estimate: 'measured' as const },
      { ...vehicle(measured, 'gtfs', `${measured}#1`), estimate: 'measured' as const },
      { ...vehicle(corrected), estimate: 'corrected' as const },
      { ...vehicle(corrected), estimate: 'corrected' as const },
      vehicle(biotren, 'official', 'bt-l1-ida'),
    ];
    const tally = simulationCounts(vehicles, all);
    expect(tally.count).toBe(6);
    expect(tally.unmeasured).toBe(3);
    expect(tally.unmeasuredByRoute).toEqual(new Map([[corrected, 2], [biotren, 1]]));
    const mine = simulationCounts(vehicles, { routeIds: new Set([measured, corrected]), hiddenScheduleId: `${corrected}#0` });
    expect(mine.count).toBe(3);
    expect(mine.unmeasured).toBe(0);
    expect(mine.unmeasuredByRoute.size).toBe(0);
  });

  it('con un sentido elegido deja fuera las del otro sentido, que el mapa no dibuja', () => {
    const route = idOf('30QE');
    const other = idOf('10AN');
    const vehicles = [vehicle(route), vehicle(route), vehicle(route, 'gtfs', `${route}#1`), vehicle(other, 'gtfs', `${other}#1`)];
    expect(simulationCount(vehicles, { routeIds: new Set([route, other]), hiddenScheduleId: `${route}#1` })).toBe(3);
    expect(simulationCount(vehicles, { routeIds: null, hiddenScheduleId: `${route}#1` })).toBe(3);
    expect(simulationCount(vehicles, { routeIds: null, hiddenScheduleId: `${route}#0` })).toBe(2);
  });
});

describe('estimatesText', () => {
  it('dice cuántas no tienen medición propia, o que ninguna la tiene', () => {
    expect(estimatesText(1)).toBe('1 estimada');
    expect(estimatesText(20)).toBe('20 estimadas');
    expect(estimatesText(20, 0)).toBe('20 estimadas');
    expect(estimatesText(20, 16)).toBe('20 estimadas · 16 sin medición');
    expect(estimatesText(16, 16)).toBe('16 estimadas sin medición');
    expect(estimatesText(1, 1)).toBe('1 estimada sin medición');
    expect(estimatesText(1_200, 1_000)).toBe('1.200 estimadas · 1.000 sin medición');
  });
});
