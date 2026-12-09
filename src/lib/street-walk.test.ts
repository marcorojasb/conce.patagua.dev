import { describe, expect, it } from 'vitest';
import { distanceMeters } from '@/lib/geo';
import { DEFAULT_WALK_FACTOR, ESTIMATED_WALK, streetWalkFrom } from '@/lib/street-walk';
import { WALK_FACTOR_ALPHABET, WALK_FACTOR_MIN, WALK_FACTOR_STEP, WALK_LINK_ALPHABET, WALK_RINGS_M, WALK_SECTORS, decodeWalkTables } from '@/lib/walk-codec';

const SLOTS = WALK_SECTORS * WALK_RINGS_M.length;
const NO_DATA = WALK_FACTOR_ALPHABET[WALK_FACTOR_ALPHABET.length - 1];
const code = (factor: number) => WALK_FACTOR_ALPHABET[Math.round((factor - WALK_FACTOR_MIN) / WALK_FACTOR_STEP)];

const LAT = -36.82;
const stop = (id: string, dLng: number) => ({ id, lat: LAT, lng: -73.05 + dLng });
// a y b a ~89 m, con un camino de 140 m; c a ~89 m de b, sin camino corto; d fuera de la red.
const a = stop('a', 0);
const b = stop('b', 0.001);
const c = stop('c', 0.002);
const d = stop('d', 0.003);
// a con factor 1,5 en todo, salvo 0,9 al norte en el primer anillo (borde de grilla).
const rowA = Array.from({ length: SLOTS }, (_, k) => (k === 0 || k === WALK_SECTORS - 1 ? code(0.9) : code(1.5))).join('');
const tables = decodeWalkTables(
  ['a', 'b', 'c', 'd'],
  rowA + code(1.2).repeat(SLOTS) + code(1.2).repeat(SLOTS) + NO_DATA.repeat(SLOTS),
  `${WALK_LINK_ALPHABET[0]}${WALK_LINK_ALPHABET[1]}${WALK_LINK_ALPHABET[14]},,,`,
);
const walk = streetWalkFrom(tables, 1.3);

describe('streetWalkFrom', () => {
  it('de un punto al paradero: la línea recta por el factor del lado donde queda el punto', () => {
    const south: [number, number] = [LAT - 0.0018, a.lng];
    const straight = distanceMeters(south, [a.lat, a.lng]);
    expect(walk.toStop(south, a)).toBeCloseTo(straight * 1.5, 0);
  });

  it('nunca menos que la línea recta, aunque el factor diga menos de 1', () => {
    const north: [number, number] = [LAT + 0.0018, a.lng];
    expect(walk.toStop(north, a)).toBeCloseTo(distanceMeters(north, [a.lat, a.lng]), 5);
  });

  it('un paradero sin datos usa el factor típico', () => {
    const point: [number, number] = [LAT, d.lng + 0.002];
    expect(walk.toStop(point, d)).toBeCloseTo(distanceMeters(point, [d.lat, d.lng]) * 1.3, 5);
    expect(walk.toStop(point, { id: 'otro', lat: d.lat, lng: d.lng })).toBeCloseTo(distanceMeters(point, [d.lat, d.lng]) * 1.3, 5);
  });

  it('entre paraderos: los metros por calles; sin camino corto, Infinity; fuera de la red, la estimación', () => {
    expect(walk.between(a, b)).toBe(140);
    expect(walk.between(b, a)).toBe(140);
    expect(walk.between(a, a)).toBe(0);
    // b y c quedan a ~89 m en línea recta, pero por calles no hay un camino de 600 m o menos.
    expect(walk.between(b, c)).toBe(Infinity);
    expect(walk.between(c, d)).toBeCloseTo(distanceMeters([c.lat, c.lng], [d.lat, d.lng]) * 1.3, 5);
    expect(walk.streets).toBe(true);
  });
});

describe('ESTIMATED_WALK', () => {
  it('es la línea recta por el factor típico y no dice «por calles»', () => {
    expect(ESTIMATED_WALK.streets).toBe(false);
    expect(ESTIMATED_WALK.toStop([b.lat, b.lng], a)).toBeCloseTo(distanceMeters([b.lat, b.lng], [a.lat, a.lng]) * DEFAULT_WALK_FACTOR, 5);
    expect(ESTIMATED_WALK.between(b, c)).toBeCloseTo(distanceMeters([b.lat, b.lng], [c.lat, c.lng]) * DEFAULT_WALK_FACTOR, 5);
    expect(ESTIMATED_WALK.between(c, c)).toBe(0);
  });
});
