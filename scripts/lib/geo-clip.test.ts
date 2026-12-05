import { describe, expect, it } from 'vitest';
import { clipPolyline, clipRing, joinWays, ringAreaKm2, seaPolygons, type LatLng, type Rect } from './geo-clip.ts';

const R: Rect = { south: 0, west: 0, north: 10, east: 10 };

describe('joinWays', () => {
  it('empalma fin con inicio y respeta el sentido si se pide', () => {
    const a: LatLng[] = [[0, 0], [0, 1]];
    const b: LatLng[] = [[0, 1], [0, 2]];
    const c: LatLng[] = [[0, 3], [0, 2]];
    expect(joinWays([a, b], true)).toEqual([[[0, 0], [0, 1], [0, 2]]]);
    expect(joinWays([a, b, c], true)).toHaveLength(2);
    const [joined, ...rest] = joinWays([a, b, c], false);
    expect(rest).toHaveLength(0);
    expect([...joined].sort((p, q) => p[1] - q[1])).toEqual([[0, 0], [0, 1], [0, 2], [0, 3]]);
  });
});

describe('clipPolyline', () => {
  it('corta en el borde y separa los pedazos', () => {
    const line: LatLng[] = [[5, -5], [5, 5], [15, 5], [5, 8], [5, 20]];
    const pieces = clipPolyline(line, R);
    expect(pieces).toHaveLength(2);
    expect(pieces[0][0]).toEqual([5, 0]);
    expect(pieces[0][pieces[0].length - 1]).toEqual([10, 5]);
    expect(pieces[1][pieces[1].length - 1]).toEqual([5, 10]);
  });
});

describe('clipRing', () => {
  it('deja dentro solo la parte del polígono que cae en el rectángulo', () => {
    const ring: LatLng[] = [[-5, -5], [-5, 5], [5, 5], [5, -5]];
    expect(ringAreaKm2(clipRing(ring, R))).toBeCloseTo(ringAreaKm2([[0, 0], [0, 5], [5, 5], [5, 0]]));
  });
});

describe('seaPolygons', () => {
  it('cierra el mar por el borde, del lado derecho de la costa', () => {
    // Costa de sur a norte por el medio: la tierra queda a la izquierda (oeste).
    const coast: LatLng[] = [[-1, 5], [11, 5]];
    const { sea, islands, dropped } = seaPolygons([coast], R);
    expect(dropped).toBe(0);
    expect(islands).toHaveLength(0);
    expect(sea).toHaveLength(1);
    expect(sea[0].every(([, lng]) => lng >= 5)).toBe(true);
    expect(ringAreaKm2(sea[0])).toBeCloseTo(ringAreaKm2([[0, 5], [10, 5], [10, 10], [0, 10]]));
  });

  it('una bahía: el mar rodea una entrada y vuelve por dos esquinas', () => {
    // La costa entra por el norte, baja y vuelve a salir por el norte: el agua queda adentro.
    const coast: LatLng[] = [[11, 7], [3, 7], [3, 3], [11, 3]];
    const { sea } = seaPolygons([coast], R);
    expect(sea).toHaveLength(1);
    expect(ringAreaKm2(sea[0])).toBeCloseTo(ringAreaKm2([[10, 7], [3, 7], [3, 3], [10, 3]]));
  });

  it('una costa cerrada es una isla', () => {
    const island: LatLng[] = [[2, 2], [4, 2], [4, 4], [2, 4], [2, 2]];
    const { sea, islands } = seaPolygons([island], R);
    expect(sea).toHaveLength(0);
    expect(islands).toHaveLength(1);
  });
});
