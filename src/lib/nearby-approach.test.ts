import { describe, expect, it } from 'vitest';
import { APPROACH_M, approachEmphasis, buildApproach, vehicleApproaches } from './nearby-approach';
import type { Route, RouteDirection, Stop } from '@/types/transport';
import type { MapVehicle } from '@/types/ui-contracts';

// Un recorrido recto hacia el norte por el meridiano -73.05: 1e-3° de latitud
// son ~111 m, así que el trazado mide ~11 km.
const LNG = -73.05;
const DEG_PER_M = 1 / 111_320;
const at = (meters: number): [number, number] => [-36.9 + meters * DEG_PER_M, LNG];
const stop = (id: string, meters: number): Stop => ({ id, name: id, lat: at(meters)[0], lng: LNG });

function direction(directionId: 0 | 1, stops: Stop[], reverse = false): RouteDirection {
  const path = [0, 2_500, 5_000, 7_500, 10_000].map(at);
  return { directionId, headsign: `Sentido ${directionId}`, path: reverse ? path.reverse() : path, stops };
}

const NEAR = stop('cerca', 6_000);
const ROUTE = {
  id: 'r1',
  directions: [direction(0, [stop('inicio', 0), NEAR]), direction(1, [NEAR, stop('fin', 10_000)], true)],
} as unknown as Route;
const OTHER = { id: 'r2', directions: [direction(0, [stop('otro', 1_000)])] } as unknown as Route;

function estimate(directionId: 0 | 1, meters: number, routeId = 'r1'): MapVehicle {
  return {
    id: `${routeId}#${directionId}|${meters}`,
    kind: 'estimate',
    routeId,
    directionId,
    lat: 0,
    lng: 0,
    bearing: null,
    color: '#000',
    code: 'X',
    stale: false,
    tooltip: { destination: null, status: '' },
    progress: meters / 10_000,
  };
}

function gps(directionId: 0 | 1 | null, meters: number, offsetLngDeg = 0): MapVehicle {
  const [lat, lng] = at(meters);
  return { ...estimate(0, 0), id: `gps|${meters}`, kind: 'gps', directionId, lat, lng: lng + offsetLngDeg, progress: undefined };
}

describe('buildApproach', () => {
  it('toma los sentidos que pasan por los paraderos y deja fuera lo que no', () => {
    const approach = buildApproach(['cerca'], [ROUTE, OTHER], ['r1']);
    expect(approach?.directions.size).toBe(2);
    expect([...(approach?.routeIds ?? [])]).toEqual(['r1']);
    expect(approach?.onlyNearby.size).toBe(0);
    expect(buildApproach(['nada'], [ROUTE], [])).toBeNull();
  });

  it('marca como "solo por cercanía" los recorridos que no están en el mapa', () => {
    expect([...(buildApproach(['cerca'], [ROUTE], [])?.onlyNearby ?? [])]).toEqual(['r1']);
  });
});

describe('vehicleApproaches', () => {
  const approach = buildApproach(['cerca'], [ROUTE, OTHER], ['r1'])!;

  it('estimada: viene si todavía no llega y está a 3 km o menos por el recorrido', () => {
    expect(vehicleApproaches(estimate(0, 4_000), approach)).toBe(true);
    expect(vehicleApproaches(estimate(0, 6_000 - APPROACH_M - 200), approach)).toBe(false);
    // Ya pasó el paradero.
    expect(vehicleApproaches(estimate(0, 6_300), approach)).toBe(false);
  });

  it('en el otro sentido el recorrido va al revés', () => {
    // Sentido 1 sale de 10 km hacia 0: a 2 km de su inicio está en el metro 8.000, antes del paradero.
    expect(vehicleApproaches(estimate(1, 2_000), approach)).toBe(true);
    expect(vehicleApproaches(estimate(1, 6_000), approach)).toBe(false);
  });

  it('GPS: se proyecta sobre el trazado; sin sentido se prueban los dos', () => {
    expect(vehicleApproaches(gps(0, 5_000), approach)).toBe(true);
    expect(vehicleApproaches(gps(0, 7_000), approach)).toBe(false);
    expect(vehicleApproaches(gps(null, 7_000), approach)).toBe(true);
  });

  it('GPS lejos del trazado no cuenta', () => {
    expect(vehicleApproaches(gps(0, 5_000, 0.01), approach)).toBe(false);
  });

  it('otros recorridos no vienen', () => {
    expect(vehicleApproaches(estimate(0, 900, 'r2'), approach)).toBe(false);
  });
});

describe('approachEmphasis', () => {
  it('destaca las que vienen, atenúa las de mis líneas y oculta las que solo están por cercanía', () => {
    const inNetwork = buildApproach(['cerca'], [ROUTE], ['r1'])!;
    const nearbyOnly = buildApproach(['cerca'], [ROUTE], [])!;
    expect(approachEmphasis(estimate(0, 5_000), nearbyOnly)).toBe('focus');
    expect(approachEmphasis(estimate(0, 7_000), inNetwork)).toBe('dimmed');
    expect(approachEmphasis(estimate(0, 7_000), nearbyOnly)).toBe('hidden');
    expect(approachEmphasis(estimate(0, 900, 'r2'), nearbyOnly)).toBe('dimmed');
  });
});
