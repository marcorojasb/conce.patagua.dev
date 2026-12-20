import { describe, expect, it } from 'vitest';
import { kindergartenName, locateKindergartens, parseEnrollment, programOf, type LocatedPoint } from './kindergartens.ts';

const BBOX = { south: -37.1, north: -36.65, west: -73.25, east: -72.8 };

const CSV = [
  '"AGNO","ID_ESTAB","ORIGEN","NOM_ESTAB","COD_REG_ESTAB","COD_PRO_ESTAB","COD_COM_ESTAB","NOM_COM_ESTAB","COD_DEPROV_ESTAB","NOM_DEPROV_ESTAB","DEPENDENCIA","RURAL_ESTAB","ESTADO_ESTAB_M","N_TOTAL"',
  '2025,4531,1,"COLEGIO MARINA DE CHILE",8,81,8101,"CONCEPCIÓN",83,"CONCEPCIÓN",6,0,1,86',
  '2025,8101001,2,"PEQUEÑA PEWEN",8,81,8101,"CONCEPCIÓN",83,"CONCEPCIÓN",4,0,,163',
  '2025,83301,3,"INÉS DE SUÁREZ",8,81,8103,"CHIGUAYANTE",83,"CONCEPCIÓN",5,0,,53',
  '2025,85108,3,"S.C. AITUÉ",8,81,8108,"SAN PEDRO DE LA PAZ",83,"CONCEPCIÓN",5,0,,20',
  '2025,8101099,2,"SIN NIÑOS",8,81,8101,"CONCEPCIÓN",83,"CONCEPCIÓN",4,0,,0',
].join('\n');

describe('jardines de la JUNJI y de Integra', () => {
  it('lee del resumen solo los de la JUNJI e Integra con párvulos', () => {
    expect(parseEnrollment(CSV)).toEqual([
      { operator: 'junji', code: 8101001, name: 'Pequeña Pewen', commune: 'Concepción', enrollment: 163 },
      { operator: 'integra', code: 83301, name: 'Inés de Suárez', commune: 'Chiguayante', enrollment: 53 },
      { operator: 'integra', code: 85108, name: 'Sala Cuna Aitué', commune: 'San Pedro de la Paz', enrollment: 20 },
    ]);
  });

  it('escribe los nombres como se leen', () => {
    expect(kindergartenName('PASO A PASITO')).toBe('Paso a Pasito');
    expect(kindergartenName('A MI MANERA')).toBe('A Mi Manera');
    expect(kindergartenName('S.C. ESCUELA MICHAIHUE')).toBe('Sala Cuna Escuela Michaihue');
  });

  it('el programa de la JUNJI sale de su capa', () => {
    expect(programOf('JARDÍN INFANTIL CLÁSICO DE ADM. DIRECTA')).toBe('direct');
    expect(programOf('JARDÍN INFANTIL CLÁSICO ADM. POR TERCEROS (VTF)')).toBe('vtf');
    expect(programOf('JARDÍN INFANTIL ALTERNATIVO')).toBe('alternative');
    expect(programOf('')).toBeNull();
  });

  it('ubica primero con la capa de la JUNJI, después con la de parvularia, y nunca adivina', () => {
    const rows = parseEnrollment(CSV);
    const junji = new Map<number, LocatedPoint>([[8101001, { lat: -36.805049, lng: -73.0401, program: 'direct' }]]);
    const parvularia = new Map<string, LocatedPoint>([
      ['junji-8101001', { lat: -36.9, lng: -73.1 }],
      ['integra-83301', { lat: -36.9227, lng: -73.0241 }],
    ]);
    const { kindergartens, unlocated } = locateKindergartens(rows, junji, parvularia, BBOX);
    expect(kindergartens.map((k) => [k.id, k.lat, k.program])).toEqual([
      ['integra-83301', -36.9227, null],
      ['junji-8101001', -36.805049, 'direct'],
    ]);
    // La sala cuna de San Pedro no está en ninguna capa.
    expect(unlocated).toBe(1);
  });

  it('un punto con jardines de varias comunas es una oficina: quedan sin ubicar', () => {
    const rows = [
      { operator: 'junji' as const, code: 1, name: 'Chacay', commune: 'Santa Juana', enrollment: 4 },
      { operator: 'junji' as const, code: 2, name: 'Quilacoya', commune: 'Hualqui', enrollment: 7 },
      { operator: 'junji' as const, code: 3, name: 'Fuera', commune: 'Cañete', enrollment: 7 },
    ];
    const office = { lat: -36.83169, lng: -73.059212 };
    const parvularia = new Map<string, LocatedPoint>([
      ['junji-1', office],
      ['junji-2', office],
      ['junji-3', office],
    ]);
    expect(locateKindergartens(rows, new Map(), parvularia, BBOX)).toEqual({ kindergartens: [], unlocated: 2 });
  });
});
