import { describe, expect, it } from 'vitest';
import { corridorEdges, edgeKey, networkDiagramParts, placeSequence, type DiagramPlace } from './network-diagram-edges';

// Tres lugares en línea de oeste a este, a ~1,8 km uno de otro, y uno al norte.
const PLACES: DiagramPlace[] = [
  { id: 'a', at: [-36.8, -73.1], radius: 300 },
  { id: 'b', at: [-36.8, -73.08], radius: 300 },
  { id: 'c', at: [-36.8, -73.06], radius: 300 },
  { id: 'n', at: [-36.77, -73.08], radius: 300 },
];

const straight = (from: number, to: number) => ({ path: [[-36.8, from], [-36.8, to]] as const });

describe('placeSequence', () => {
  it('anota los lugares en el orden en que el trazado entra a su radio', () => {
    expect(placeSequence(straight(-73.1, -73.06).path, PLACES).map((v) => v.id)).toEqual(['a', 'b', 'c']);
    expect(placeSequence(straight(-73.06, -73.1).path, PLACES).map((v) => v.id)).toEqual(['c', 'b', 'a']);
  });

  it('no anota un lugar que el trazado deja lejos', () => {
    expect(placeSequence(straight(-73.1, -73.06).path, PLACES).some((v) => v.id === 'n')).toBe(false);
  });
});

describe('corridorEdges', () => {
  it('junta los dos sentidos de un tramo en una sola clave', () => {
    const edges = corridorEdges(
      [
        { code: '10AN', directions: [straight(-73.1, -73.06)] },
        { code: '20JL', directions: [straight(-73.06, -73.08)] },
      ],
      PLACES,
    );
    expect(edgeKey('c', 'b')).toBe('b|c');
    expect([...edges.get('b|c')!].sort()).toEqual(['10AN', '20JL']);
    expect([...edges.get('a|b')!]).toEqual(['10AN']);
  });

  it('no cuenta como tramo una vuelta larga entre dos lugares', () => {
    // De a sube al norte 5 km, vuelve y recién llega a b: se mete a un barrio, no hace el corredor a–b.
    const detour = { path: [[-36.8, -73.1], [-36.755, -73.1], [-36.755, -73.08], [-36.79, -73.08], [-36.8, -73.08]] as const };
    const edges = corridorEdges([{ code: '30Z', directions: [detour] }], PLACES.filter((p) => p.id !== 'n'));
    expect(edges.has('a|b')).toBe(false);
  });
});

describe('networkDiagramParts', () => {
  const routes = [
    ...['01', '02', '03', '04'].map((code) => ({ code, network: 'GTFS Gran Concepción', directions: [straight(-73.1, -73.06)] })),
    { code: '05', network: 'GTFS Gran Concepción', directions: [straight(-73.08, -73.06)] },
    { code: '401', network: 'Interurbano Tomé', directions: [straight(-73.1, -73.06), straight(-73.06, -73.1)] },
    { code: '401Y', network: 'Interurbano Tomé', directions: [straight(-73.1, -73.08)] },
  ];

  it('dibuja solo los tramos con el mínimo de recorridos urbanos, y los interurbanos aparte', () => {
    const parts = networkDiagramParts(routes, PLACES, { minRoutes: 5, extraEdges: [] });
    expect(parts.urbanRoutes).toBe(5);
    expect(parts.corridors).toEqual([{ edge: 'b|c', codes: ['01', '02', '03', '04', '05'] }]);
    expect(parts.interurban).toHaveLength(1);
    expect(parts.interurban[0].codes).toEqual(['401', '401Y']);
    // El trazado de la 401Y cabe en el de la 401: no se repite.
    expect(parts.interurban[0].paths).toEqual([['a', 'b', 'c']]);
  });

  it('suma los tramos pedidos aunque tengan pocos recorridos, y falla si no tienen ninguno', () => {
    expect(networkDiagramParts(routes, PLACES, { minRoutes: 5, extraEdges: ['a|b'] }).corridors.map((c) => c.edge)).toEqual(['b|c', 'a|b']);
    expect(() => networkDiagramParts(routes, PLACES, { minRoutes: 5, extraEdges: ['b|n'] })).toThrow(/b\|n/);
  });
});
