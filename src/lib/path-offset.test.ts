import { describe, expect, it } from 'vitest';
import { offsetPath } from '@/lib/path-offset';

const close = (a: { x: number; y: number }, b: { x: number; y: number }) => {
  expect(a.x).toBeCloseTo(b.x, 6);
  expect(a.y).toBeCloseTo(b.y, 6);
};

describe('offsetPath', () => {
  it('corre la línea a la derecha del sentido de avance (y hacia abajo, como la pantalla)', () => {
    // Hacia el este, la derecha es el sur (y crece hacia abajo).
    const east = offsetPath([{ x: 0, y: 0 }, { x: 10, y: 0 }], 3);
    close(east[0], { x: 0, y: 3 });
    close(east[1], { x: 10, y: 3 });
    // El sentido contrario queda al otro lado: los dos sentidos no se tapan.
    const west = offsetPath([{ x: 10, y: 0 }, { x: 0, y: 0 }], 3);
    close(west[0], { x: 10, y: -3 });
  });

  it('mantiene la distancia en una esquina y limita los giros cerrados', () => {
    // Este y luego sur: la esquina queda a 3 px de los dos tramos.
    const corner = offsetPath([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }], 3);
    close(corner[1], { x: 7, y: 3 });
    close(corner[2], { x: 7, y: 10 });
    // Casi media vuelta: el vértice no se va más lejos que miterLimit × distancia.
    const hairpin = offsetPath([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 0, y: 0.1 }], 3, 2);
    expect(Math.hypot(hairpin[1].x - 10, hairpin[1].y)).toBeLessThanOrEqual(6 + 1e-9);
  });

  it('tolera puntos repetidos y líneas sin largo', () => {
    const repeated = offsetPath([{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 10, y: 0 }], 2);
    close(repeated[0], { x: 0, y: 2 });
    close(repeated[1], { x: 0, y: 2 });
    expect(offsetPath([{ x: 1, y: 1 }, { x: 1, y: 1 }], 2)).toEqual([{ x: 1, y: 1 }, { x: 1, y: 1 }]);
    expect(offsetPath([{ x: 1, y: 1 }], 2)).toEqual([{ x: 1, y: 1 }]);
  });
});
