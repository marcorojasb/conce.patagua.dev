import { describe, expect, it } from 'vitest';
import { pointToSegmentMeters } from './geo.ts';
import { simplifyMeters, type Point } from './simplify.ts';

// ~1 m en Concepción.
const M_LAT = 1 / 111_320;
const M_LNG = 1 / (111_320 * Math.cos((36.82 * Math.PI) / 180));
const at = (northM: number, eastM: number): Point => [-36.82 + northM * M_LAT, -73.05 + eastM * M_LNG];

function maxDeviation(raw: Point[], simplified: Point[]): number {
  let max = 0;
  for (const p of raw) {
    let best = Infinity;
    for (let i = 1; i < simplified.length; i++) best = Math.min(best, pointToSegmentMeters(p, simplified[i - 1], simplified[i]));
    max = Math.max(max, best);
  }
  return max;
}

describe('simplifyMeters', () => {
  it('quita los puntos de una recta y deja las esquinas', () => {
    const raw = [at(0, 0), at(0, 50), at(0, 100), at(50, 100), at(100, 100)];
    expect(simplifyMeters(raw, 3)).toEqual([at(0, 0), at(0, 100), at(100, 100)]);
  });

  it('no pierde la punta de un retorno que la recta extendida daría por cercana', () => {
    // Ida y vuelta por la misma calle hasta 25 m más allá del último punto: la
    // punta queda sobre la recta inicio-fin, pero lejos del segmento.
    const raw = [at(0, 0), at(0, 40), at(0, 80), at(0, 105), at(0, 80), at(0, 60)];
    const simplified = simplifyMeters(raw, 3);
    expect(simplified).toContainEqual(at(0, 105));
    expect(maxDeviation(raw, simplified)).toBeLessThanOrEqual(3);
  });

  it('respeta la tolerancia en metros en ambos ejes', () => {
    const raw = Array.from({ length: 200 }, (_, i) => at(Math.sin(i / 8) * 20, Math.cos(i / 11) * 30 + i * 2));
    const simplified = simplifyMeters(raw, 3);
    expect(simplified.length).toBeLessThan(raw.length);
    expect(maxDeviation(raw, simplified)).toBeLessThanOrEqual(3.01);
  });
});
