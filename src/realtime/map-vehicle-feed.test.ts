import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import * as routesModule from '@/data/routes';
import { directionKey, type GpsCoverage } from '@/realtime/gps-coverage';
import { publishGpsVehicles } from '@/realtime/gps-vehicle-feed';
import { mapVehicleFeed, publishGpsCoverage, simulates } from '@/realtime/map-vehicle-feed';
import { buildSimulationRoutes } from '@/realtime/simulated-vehicles';
import type { MapVehicle } from '@/types/ui-contracts';

const routeOf = (code: string) => {
  const route = routesModule.findRoute(code)?.route;
  if (!route) throw new Error(`sin ${code}`);
  return route;
};

beforeAll(async () => {
  await vi.waitFor(() => expect(routesModule.microRoutesReady).toBe(true), { timeout: 10_000 });
});

afterEach(() => {
  publishGpsCoverage(null);
  publishGpsVehicles([]);
});

describe('simulates', () => {
  it('calcula solo los sentidos sin GPS y los que la fuente no sigue', () => {
    const r30 = routeOf('30QE');
    const r302 = routeOf('302');
    const inputs = buildSimulationRoutes([r30, r302, routeOf('L1')]);
    const byId = new Map(inputs.map((input) => [input.id, input]));
    const coverage: GpsCoverage = {
      sourceDown: false,
      byDirection: new Map([
        [directionKey(r30.id, 0), 'gps'],
        [directionKey(r30.id, 1), 'no-gps'],
      ]),
    };

    // Antes de la primera respuesta del GPS: solo lo que la fuente no sigue (302, Biotrén).
    expect(inputs.filter(simulates).map((i) => i.routeId)).not.toContain(r30.id);
    expect(simulates(byId.get(directionKey(r302.id, 0))!)).toBe(true);
    expect(inputs.filter((i) => i.routeId === routeOf('L1').id).every(simulates)).toBe(true);

    publishGpsCoverage(coverage);
    expect(simulates(byId.get(directionKey(r30.id, 0))!)).toBe(false);
    expect(simulates(byId.get(directionKey(r30.id, 1))!)).toBe(true);

    // Una pausa normal no se estima; con la fuente caída, un sentido aún sin estado sí.
    publishGpsCoverage({ ...coverage, byDirection: new Map([[directionKey(r30.id, 1), 'pause']]) });
    expect(simulates(byId.get(directionKey(r30.id, 1))!)).toBe(false);
    publishGpsCoverage({ sourceDown: true, byDirection: new Map() });
    expect(simulates(byId.get(directionKey(r30.id, 0))!)).toBe(true);
  });
});

describe('mapVehicleFeed', () => {
  it('entrega las del GPS al suscribirse y en cada publicación, y suelta las fuentes al quedar sin suscriptores', () => {
    const vehicle = { id: '30Q:I#AB1234', kind: 'gps', routeId: 'r', directionId: 0, lat: -36.8, lng: -73, bearing: null, color: '#000', code: '30Q', stale: false, tooltip: { destination: null, status: '' } } satisfies MapVehicle;
    const seen: number[] = [];
    const unsubscribe = mapVehicleFeed.subscribe((vehicles) => seen.push(vehicles.length));
    publishGpsVehicles([vehicle]);
    const late: number[] = [];
    const unsubscribeLate = mapVehicleFeed.subscribe((vehicles) => late.push(vehicles.length));
    unsubscribe();
    unsubscribeLate();
    publishGpsVehicles([]);
    expect(seen).toEqual([0, 1]);
    expect(late).toEqual([1]);
  });
});
