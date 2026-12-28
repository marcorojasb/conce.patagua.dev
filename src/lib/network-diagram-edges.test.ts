import { describe, expect, it } from 'vitest';
import {
  corridorCount,
  corridorEdges,
  diagramInterchanges,
  edgeKey,
  networkDiagramParts,
  placeSequence,
  routeSequence,
  type DiagramLatLng,
  type DiagramPlace,
} from './network-diagram-edges';

// Tres lugares en línea de oeste a este, a ~1,8 km uno de otro, y uno al norte.
const PLACES: DiagramPlace[] = [
  { id: 'a', at: [-36.8, -73.1], radius: 300 },
  { id: 'b', at: [-36.8, -73.08], radius: 300 },
  { id: 'c', at: [-36.8, -73.06], radius: 300 },
  { id: 'n', at: [-36.77, -73.08], radius: 300 },
];

const straight = (from: number, to: number) => ({ path: [[-36.8, from], [-36.8, to]] as DiagramLatLng[] });
const ids = (visits: Array<{ id: string }>) => visits.map((v) => v.id);

describe('placeSequence', () => {
  it('anota los lugares en el orden en que el trazado entra a su radio', () => {
    expect(ids(placeSequence(straight(-73.1, -73.06).path, PLACES))).toEqual(['a', 'b', 'c']);
    expect(ids(placeSequence(straight(-73.06, -73.1).path, PLACES))).toEqual(['c', 'b', 'a']);
  });

  it('no anota un lugar que el trazado deja lejos', () => {
    expect(placeSequence(straight(-73.1, -73.06).path, PLACES).some((v) => v.id === 'n')).toBe(false);
  });

  it('un área se toca al entrar a ella, aunque su punto quede lejos', () => {
    // Un rectángulo de 1,8 km de ancho al sur de la línea, con su punto en el medio.
    const area: DiagramPlace = {
      id: 'centro',
      at: [-36.81, -73.07],
      radius: 50,
      outline: [[-36.802, -73.08], [-36.802, -73.06], [-36.818, -73.06], [-36.818, -73.08]],
    };
    // Pasa por la orilla oeste del área, a 1 km de su punto.
    const path: DiagramLatLng[] = [[-36.8, -73.1], [-36.805, -73.1], [-36.805, -73.078], [-36.79, -73.078]];
    expect(ids(placeSequence(path, [PLACES[0], area]))).toEqual(['a', 'centro']);
  });

  it('un puente se toca solo si el trazado va por su tablero', () => {
    const bridge: DiagramPlace = { id: 'puente', at: [-36.8, -73.09], radius: 0, deck: [[-36.8, -73.093], [-36.8, -73.087]] };
    expect(ids(placeSequence(straight(-73.1, -73.08).path, [...PLACES, bridge]))).toEqual(['a', 'puente', 'b']);
    // Pasa por debajo, de norte a sur: cruza la línea del puente pero no va por él.
    const under: DiagramLatLng[] = [[-36.79, -73.09], [-36.81, -73.09]];
    expect(ids(placeSequence(under, [...PLACES, bridge]))).toEqual([]);
  });
});

describe('routeSequence', () => {
  it('estira la punta hasta el lugar donde el recorrido termina de verdad', () => {
    // Termina a ~360 m de c, fuera de su radio, y a ~1,4 km de b.
    expect(ids(routeSequence(straight(-73.1, -73.064).path, PLACES))).toEqual(['a', 'b', 'c']);
  });

  it('no la estira si termina a mitad de camino entre dos lugares', () => {
    // A ~710 m de c y ~1,1 km de b: no termina claramente en c.
    expect(ids(routeSequence(straight(-73.1, -73.068).path, PLACES))).toEqual(['a', 'b']);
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
    expect([...edges.get('b|c')!.codes].sort()).toEqual(['10AN', '20JL']);
    expect([...edges.get('a|b')!.codes]).toEqual(['10AN']);
  });

  it('cuenta por sentido: la ida y la vuelta de un recorrido son uno, aunque vengan con dos códigos', () => {
    const edges = corridorEdges(
      [
        { code: '10', directions: [straight(-73.1, -73.08), straight(-73.08, -73.1)] },
        { code: '70A', directions: [straight(-73.1, -73.08)] },
        { code: '70A-Y', directions: [straight(-73.08, -73.1)] },
      ],
      PLACES,
    );
    expect(edges.get('a|b')!.codes.size).toBe(3);
    expect(corridorCount(edges.get('a|b')!)).toBe(2);
  });

  it('no cuenta como tramo una vuelta larga entre dos lugares', () => {
    // De a sube al norte 5 km, vuelve y recién llega a b: se mete a un barrio, no hace el corredor a–b.
    const detour = { path: [[-36.8, -73.1], [-36.755, -73.1], [-36.755, -73.08], [-36.79, -73.08], [-36.8, -73.08]] as DiagramLatLng[] };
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

  it('dibuja todo tramo urbano con al menos un recorrido, y los interurbanos aparte', () => {
    const parts = networkDiagramParts(routes, PLACES, { center: 'a' });
    expect(parts.urbanRoutes).toBe(5);
    expect(parts.corridors).toEqual([
      { edge: 'b|c', routes: 5, codes: ['01', '02', '03', '04', '05'] },
      { edge: 'a|b', routes: 4, codes: ['01', '02', '03', '04'] },
    ]);
    expect(parts.interurban).toHaveLength(1);
    expect(parts.interurban[0].codes).toEqual(['401', '401Y']);
    // El trazado de la 401Y cabe en el de la 401: no se repite.
    expect(parts.interurban[0].paths).toEqual([['a', 'b', 'c']]);
    // Cada código termina en su punta lejos del centro.
    expect(parts.interurban[0].termini).toEqual([
      { node: 'c', codes: ['401'] },
      { node: 'b', codes: ['401Y'] },
    ]);
  });
});

describe('diagramInterchanges', () => {
  const routes = [{ code: '01', directions: [straight(-73.1, -73.06)] }];

  it('combina un lugar con la estación más cerca si un recorrido del lugar pasa junto a ella', () => {
    const stations = [
      { name: 'Estación B', at: [-36.801, -73.083] as const },
      { name: 'Estación lejos', at: [-36.83, -73.08] as const },
    ];
    expect(diagramInterchanges(routes, PLACES, stations)).toEqual([{ node: 'b', station: 'Estación B' }]);
  });

  it('no combina si la estación queda lejos de lo que pasa por el lugar', () => {
    // A 900 m al sur de b: cerca del lugar, pero ningún recorrido pasa a menos de 300 m.
    expect(diagramInterchanges(routes, PLACES, [{ name: 'Estación sur', at: [-36.8081, -73.08] }])).toEqual([]);
  });
});
