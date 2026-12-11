// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { CYCLEWAY_KIND_STYLE, cyclewayWeight } from '@/components/cycleways-layer';

describe('cyclewayWeight', () => {
  it('a zoom 14 es el ancho de la leyenda y de lejos va más fina', () => {
    for (const kind of ['segregated', 'lane', 'shared'] as const) {
      expect(cyclewayWeight(kind, 14)).toBe(CYCLEWAY_KIND_STYLE[kind].weight);
      const widths = [11, 12, 13, 14, 15, 17].map((zoom) => cyclewayWeight(kind, zoom));
      expect(widths).toEqual([...widths].sort((a, b) => a - b));
      expect(widths[0]).toBeGreaterThanOrEqual(0.75);
    }
  });

  it('los tipos no se confunden a ningún zoom: segregada, compartida, ciclobanda', () => {
    for (const zoom of [10, 12, 13, 14, 16, 19]) {
      expect(cyclewayWeight('segregated', zoom)).toBeGreaterThan(cyclewayWeight('shared', zoom));
      expect(cyclewayWeight('shared', zoom)).toBeGreaterThan(cyclewayWeight('lane', zoom));
    }
  });
});
