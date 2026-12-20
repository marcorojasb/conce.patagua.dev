import { describe, expect, it } from 'vitest';
import {
  WALK_FACTOR_ALPHABET,
  WALK_FACTOR_MIN,
  WALK_FACTOR_STEP,
  WALK_LINK_ALPHABET,
  WALK_RINGS_M,
  WALK_SECTORS,
  decodeWalkTables,
  walkFactor,
} from '@/lib/walk-codec';

const SLOTS = WALK_SECTORS * WALK_RINGS_M.length;
const NO_DATA = WALK_FACTOR_ALPHABET[WALK_FACTOR_ALPHABET.length - 1];
const code = (factor: number) => WALK_FACTOR_ALPHABET[Math.round((factor - WALK_FACTOR_MIN) / WALK_FACTOR_STEP)];
const index = (i: number) => WALK_LINK_ALPHABET[Math.floor(i / 64)] + WALK_LINK_ALPHABET[i % 64];

/** Un paradero con el mismo factor en todo, menos en el sector 4 (al este) del primer anillo. */
function row(base: number, east: number | null): string {
  return Array.from({ length: SLOTS }, (_, k) => (k === 4 ? (east == null ? NO_DATA : code(east)) : code(base))).join('');
}

describe('decodeWalkTables', () => {
  const ids = ['p0', 'p1', 'p2', 'p3'];
  // p0 ↔ p1 a 120 m y p0 ↔ p2 a 600 m; p3 fuera de la red (sin datos ni vecinos).
  const factors = row(1.3, 3) + row(1.2, null) + row(1.5, 1.5) + NO_DATA.repeat(SLOTS);
  const links = `${index(1)}${WALK_LINK_ALPHABET[12]}${index(2)}${WALK_LINK_ALPHABET[60]},,,`;
  const tables = decodeWalkTables(ids, factors, links);

  it('lee los cambios en los dos sentidos, en metros', () => {
    expect(tables.links[0].get(1)).toBe(120);
    expect(tables.links[1].get(0)).toBe(120);
    expect(tables.links[2].get(0)).toBe(600);
    expect(tables.links[1].has(2)).toBe(false);
    expect([...tables.onNetwork]).toEqual([1, 1, 1, 0]);
  });

  it('interpola el factor entre los dos sectores más cercanos y usa el de respaldo donde no hay dato', () => {
    const sector = (2 * Math.PI) / WALK_SECTORS;
    // En el centro del sector 4 (90°, al este) y a 200 m: el factor de ese sector.
    expect(walkFactor(tables, 0, 4.5 * sector, 200, 1.3)).toBeCloseTo(3, 5);
    // En el borde entre el 4 y el 5: mitad y mitad.
    expect(walkFactor(tables, 0, 5 * sector, 200, 1.3)).toBeCloseTo((3 + 1.3) / 2, 5);
    // A 400 m ya es el segundo anillo, que no tiene la excepción.
    expect(walkFactor(tables, 0, 4.5 * sector, 400, 1.3)).toBeCloseTo(1.3, 5);
    // Más allá del último anillo se queda con el último.
    expect(walkFactor(tables, 0, 4.5 * sector, 5000, 1.3)).toBeCloseTo(1.3, 5);
    // Sin dato en el sector: el de respaldo.
    expect(walkFactor(tables, 1, 4.5 * sector, 200, 1.7)).toBeCloseTo(1.7, 5);
    // El rumbo da la vuelta: −90° es lo mismo que 270°.
    expect(walkFactor(tables, 0, -Math.PI / 2, 200, 1.3)).toBeCloseTo(walkFactor(tables, 0, 1.5 * Math.PI, 200, 1.3), 5);
    // Fuera de la red: NaN (quien llama usa la estimación).
    expect(walkFactor(tables, 3, 0, 200, 1.3)).toBeNaN();
  });
});
