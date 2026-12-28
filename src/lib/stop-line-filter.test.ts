import { describe, expect, it } from 'vitest';
import { anyLineMatches, directionMatches } from './stop-line-filter';
import type { Route } from '@/types/transport';

const stop = (id: string) => ({ id, name: id, lat: 0, lng: 0 });
const route = {
  id: 'r',
  code: '30Q',
  name: '30Q Penco - Higueras',
  operator: 'Ruta del Mar',
  directions: [
    { directionId: 0, headsign: '30Q - Higueras', destination: 'Higueras', path: [], stops: [stop('a')] },
    { directionId: 1, headsign: '30Q - Penco', destination: 'Penco', path: [], stops: [stop('b')] },
  ],
} as unknown as Route;

describe('buscar una línea en un paradero', () => {
  it('sin texto pasa todo', () => {
    expect(directionMatches(route, 0, '  ')).toBe(true);
    expect(anyLineMatches([route], 'a', '')).toBe(true);
  });

  it('calza por código y por el destino con que para ahí, no por el otro', () => {
    expect(directionMatches(route, 0, '30')).toBe(true);
    expect(directionMatches(route, 0, 'higueras')).toBe(true);
    expect(directionMatches(route, 0, 'penco')).toBe(false);
    expect(anyLineMatches([route], 'a', 'penco')).toBe(false);
    expect(anyLineMatches([route], 'b', 'penco')).toBe(true);
  });

  it('sin sentido conocido, busca en la línea entera', () => {
    expect(directionMatches(route, null, 'penco')).toBe(true);
  });
});
