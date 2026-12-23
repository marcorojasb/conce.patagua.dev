import { describe, expect, it } from 'vitest';
import { findStops, rankStops, searchStops, searchStopsByCode, searchWords, stopCodeQuery, stopLineRefs } from './stop-search';
import type { Route } from '@/types/transport';

const STOPS = [
  { name: 'Freire esq Anibal Pinto' },
  { name: "O'Higgins esq. Salas" },
  { name: 'Av. Collao esq Chiloe' },
  { name: 'Bdo O Higgins esq La Plaza' },
  { name: 'Plaza de Armas (Entre San Martín y Barros Arana)' },
  { name: 'Mall Plaza Trebol hacia el Norte (Paradero Sur)' },
];

const names = (query: string) => searchStops(STOPS, query).map((s) => s.name);

describe('searchWords', () => {
  it('quita tildes, signos y mayúsculas y junta el apóstrofo', () => {
    expect(searchWords("O'Higgins esq. Salas")).toEqual(['ohiggins', 'esq', 'salas']);
    expect(searchWords('Martín')).toEqual(['martin']);
  });

  it('lleva las palabras largas a la abreviatura del GTFS', () => {
    expect(searchWords('Avenida Collao esquina Chiloé')).toEqual(['av', 'collao', 'esq', 'chiloe']);
  });
});

describe('searchStops', () => {
  it('encuentra O’Higgins escrito sin apóstrofo', () => {
    expect(names('ohiggins')).toEqual(["O'Higgins esq. Salas"]);
  });

  it('acepta las palabras en cualquier orden', () => {
    expect(names("salas o'higgins")).toEqual(["O'Higgins esq. Salas"]);
    expect(names('chiloe collao')).toEqual(['Av. Collao esq Chiloe']);
  });

  it('acepta «esquina» y «avenida» completas', () => {
    expect(names('avenida collao esquina chiloe')).toEqual(['Av. Collao esq Chiloe']);
  });

  it('pone primero lo buscado seguido y al comienzo de una palabra', () => {
    expect(names('plaza')).toEqual([
      'Plaza de Armas (Entre San Martín y Barros Arana)',
      'Bdo O Higgins esq La Plaza',
      'Mall Plaza Trebol hacia el Norte (Paradero Sur)',
    ]);
  });

  it('pide todas las palabras', () => {
    expect(names('plaza armas')).toEqual(['Plaza de Armas (Entre San Martín y Barros Arana)']);
    expect(names('plaza zzz')).toEqual([]);
  });

  it('no devuelve nada sin palabras', () => {
    expect(names('  ·  ')).toEqual([]);
  });

  it('la b y la v valen lo mismo', () => {
    const stops = [{ name: 'Paicavi esq Martinez De Rosas' }, { name: 'Barros Arana esq Castellon' }];
    expect(searchStops(stops, 'paicabi').map((s) => s.name)).toEqual(['Paicavi esq Martinez De Rosas']);
    expect(searchStops(stops, 'varros arana').map((s) => s.name)).toEqual(['Barros Arana esq Castellon']);
  });

  it('entiende las siglas de las universidades y la Plaza de la Independencia', () => {
    const places = [
      { name: 'Universidad del Bío-Bío' },
      { name: 'Universidad de Concepción' },
      { name: 'Universidad Católica de la Santísima Concepción Campus San Andrés' },
      { name: 'Plaza de Armas (Entre San Martín y Barros Arana)' },
    ];
    const found = (query: string) => searchStops(places, query).map((s) => s.name);
    expect(found('UBB')).toEqual(['Universidad del Bío-Bío']);
    // La UCSC también dice «Universidad … Concepción»: va después.
    expect(found('udec')[0]).toBe('Universidad de Concepción');
    expect(found('U. de C.')[0]).toBe('Universidad de Concepción');
    expect(found('ucsc')).toEqual(['Universidad Católica de la Santísima Concepción Campus San Andrés']);
    expect(found('plaza independencia')).toEqual(['Plaza de Armas (Entre San Martín y Barros Arana)']);
    expect(found('Plaza de la Independencia')).toEqual(['Plaza de Armas (Entre San Martín y Barros Arana)']);
  });
});

describe('rankStops', () => {
  const names = (list: readonly string[], query: string) => rankStops(list.map((name) => ({ name })), query).map(({ item, score }) => [item.name, score]);

  it('cada palabra buscada va con una distinta del nombre', () => {
    expect(names(['CESFAM Loma Colorada', "Colo Colo esq. O'Higgins", 'Barros Arana esq. Colo Colo'], 'colo colo')).toEqual([
      ["Colo Colo esq. O'Higgins", 0],
      ['Barros Arana esq. Colo Colo', 1],
    ]);
  });

  it('encuentra junto lo que se escribió separado', () => {
    expect(names(['Hospital Biobío', 'Bilbao'], 'bio bio')).toEqual([['Hospital Biobío', 1]]);
  });

  it('dice qué tan bien calza, para ordenar paraderos y lugares', () => {
    expect(names(['Salas esq. Maipú', 'Las Salinas'], 'sal')).toEqual([
      ['Salas esq. Maipú', 0],
      ['Las Salinas', 1],
    ]);
    const stops = [{ id: 'gtfs-stop-38520', name: 'Maipú esq. Salas' }];
    expect(findStops(stops, '38520').best).toBe(0);
    expect(findStops(stops, 'salas').best).toBe(1);
    expect(findStops(stops, 'zzz')).toEqual({ items: [], best: null });
  });
});

describe('stopCodeQuery', () => {
  it('lee el código como lo muestra la ficha o el letrero', () => {
    expect(stopCodeQuery('38520')).toBe('38520');
    expect(stopCodeQuery('P38520')).toBe('38520');
    expect(stopCodeQuery('Código 38520')).toBe('38520');
    expect(stopCodeQuery('cod. 38520')).toBe('38520');
    expect(stopCodeQuery('paradero 38520')).toBe('38520');
  });

  it('no confunde un nombre o un número corto con un código', () => {
    expect(stopCodeQuery('Freire 1200 esquina')).toBeNull();
    expect(stopCodeQuery('12')).toBeNull();
    expect(stopCodeQuery('collao')).toBeNull();
  });
});

describe('searchStopsByCode', () => {
  const CODED = [
    { id: 'gtfs-stop-38520' },
    { id: 'gtfs-stop-385201' },
    { id: 'gtfs-stop-1385' },
    { id: 'terminal-38520' },
  ];
  const ids = (query: string) => searchStopsByCode(CODED, query).map((s) => s.id);

  it('pone primero el código exacto y luego los que empiezan igual', () => {
    expect(ids('38520')).toEqual(['gtfs-stop-38520', 'gtfs-stop-385201']);
    expect(ids('3852')).toEqual(['gtfs-stop-38520', 'gtfs-stop-385201']);
  });

  it('con tres cifras solo el exacto, y nada si no parece código', () => {
    expect(ids('385')).toEqual([]);
    expect(ids('Código 1385')).toEqual(['gtfs-stop-1385']);
    expect(ids('freire')).toEqual([]);
  });
});

describe('findStops', () => {
  const MIXED = [
    { id: 'gtfs-stop-50048', name: 'Maipú esq. Serrano' },
    { id: 'gtfs-stop-38520', name: 'Paradero 50048 Norte' },
    { id: 'gtfs-stop-39631', name: 'Freire esq. Serrano' },
  ];
  const ids = (query: string) => findStops(MIXED, query).items.map((s) => s.id);

  it('pone primero el código de la ficha y después los nombres, sin repetir', () => {
    expect(ids('50048')).toEqual(['gtfs-stop-50048', 'gtfs-stop-38520']);
    expect(ids('serrano')).toEqual(['gtfs-stop-50048', 'gtfs-stop-39631']);
  });
});

describe('stopLineRefs', () => {
  const direction = (directionId: 0 | 1, variant: string, destination: string, stopIds: string[]) =>
    ({ directionId, variant, destination, headsign: destination, stops: stopIds.map((id) => ({ id })) }) as unknown as NonNullable<
      Route['directions']
    >[number];
  const route10 = {
    id: 'r10',
    code: '10AN',
    color: '#b10086',
    directions: [direction(0, '10A', 'Centinela', ['norte', 'cabecera', 'final-a']), direction(1, '10N', 'Vía Láctea', ['sur', 'cabecera'])],
  };

  it('da el letrero, el color y el destino del sentido que se detiene', () => {
    expect(stopLineRefs('norte', [route10])).toEqual([{ routeId: 'r10', code: '10A', color: '#b10086', destination: 'Centinela' }]);
    expect(stopLineRefs('sur', [route10])).toEqual([{ routeId: 'r10', code: '10N', color: '#b10086', destination: 'Vía Láctea' }]);
  });

  it('sin destino si se detienen los dos sentidos; en el final, «termina aquí»', () => {
    expect(stopLineRefs('cabecera', [route10])).toEqual([{ routeId: 'r10', code: '10A/N', color: '#b10086' }]);
    expect(stopLineRefs('final-a', [route10])).toEqual([{ routeId: 'r10', code: '10A', color: '#b10086', ends: true }]);
  });

  it('cada letrero una vez; el de la línea si los sentidos no cargaron', () => {
    const twice = [route10, { ...route10, id: 'r10-copia' }];
    expect(stopLineRefs('norte', twice).map((r) => r.code)).toEqual(['10A']);
    expect(stopLineRefs('norte', [{ id: 'r201', code: '201', color: '#0f766e', directions: undefined }])).toEqual([
      { routeId: 'r201', code: '201', color: '#0f766e' },
    ]);
  });
});
