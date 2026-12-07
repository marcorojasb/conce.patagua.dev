import { describe, expect, it } from 'vitest';
import {
  searchStops,
  searchStopsByCode,
  searchWords,
  stopCodeQuery,
  stopLineCodes,
  stopLineRefs,
} from './stop-search';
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

describe('stopLineCodes', () => {
  const direction = (directionId: 0 | 1, variant: string, stopIds: string[]) =>
    ({ directionId, variant, stops: stopIds.map((id) => ({ id })) }) as unknown as NonNullable<Route['directions']>[number];
  const route10 = { code: '10AN', directions: [direction(0, '10A', ['norte', 'cabecera']), direction(1, '10N', ['sur', 'cabecera'])] };
  const route30 = { code: '30QE', directions: [direction(0, '30Q', ['norte']), direction(1, '30E', ['sur'])] };

  it('da el letrero del sentido que se detiene: distingue las dos veredas', () => {
    expect(stopLineCodes('norte', [route10, route30])).toEqual(['10A', '30Q']);
    expect(stopLineCodes('sur', [route10, route30])).toEqual(['10N', '30E']);
  });

  it('da el de la línea si se detienen los dos sentidos o no cargaron', () => {
    expect(stopLineCodes('cabecera', [route10])).toEqual(['10A/N']);
    expect(stopLineCodes('norte', [{ code: '201', directions: undefined }])).toEqual(['201']);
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

  it('sin destino si se detienen los dos sentidos o el paradero es el final', () => {
    expect(stopLineRefs('cabecera', [route10])).toEqual([{ routeId: 'r10', code: '10A/N', color: '#b10086' }]);
    expect(stopLineRefs('final-a', [route10])).toEqual([{ routeId: 'r10', code: '10A', color: '#b10086' }]);
  });

  it('cada letrero una vez y con los mismos códigos que stopLineCodes', () => {
    const twice = [route10, { ...route10, id: 'r10-copia' }];
    expect(stopLineRefs('norte', twice).map((r) => r.code)).toEqual(stopLineCodes('norte', twice));
  });
});
