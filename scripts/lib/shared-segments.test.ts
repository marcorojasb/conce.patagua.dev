import { describe, expect, it } from 'vitest';
import type { LatLng } from './geo.ts';
import { sharedSegments } from './shared-segments.ts';

const P: Record<string, LatLng> = {
  a: [-37, -73],
  b: [-37, -72.9],
  c: [-37, -72.8],
  d: [-37, -72.7],
  e: [-36.9, -72.8],
};
const line = (...ids: string[]) => ids.map((id) => P[id]);
const named = (segments: ReturnType<typeof sharedSegments>) =>
  segments
    .map((s) => {
      const ids = s.line.map((p) => Object.keys(P).find((k) => P[k] === p || (P[k][0] === p[0] && P[k][1] === p[1]))!);
      const forward = ids.join('');
      const backward = [...ids].reverse().join('');
      return `${s.routes.join('+')}:${forward < backward ? forward : backward}`;
    })
    .sort();

describe('sharedSegments', () => {
  it('draws a stretch two routes share only once, with both routes', () => {
    const segments = sharedSegments(
      new Map([
        ['r1', [line('a', 'b', 'c', 'd')]],
        ['r2', [line('a', 'b', 'c', 'e')]],
      ]),
    );
    expect(named(segments)).toEqual(['r1+r2:abc', 'r1:cd', 'r2:ce']);
  });

  it('keeps one segment for a route that goes back and forth on the same road', () => {
    const segments = sharedSegments(new Map([['r1', [line('a', 'b', 'c', 'b', 'a')]]]));
    expect(named(segments)).toEqual(['r1:abc']);
  });

  it('cuts where another route joins in the middle, so each route is whole segments', () => {
    const segments = sharedSegments(
      new Map([
        ['r1', [line('a', 'b', 'c', 'd')]],
        ['r2', [line('b', 'c')]],
      ]),
    );
    expect(named(segments)).toEqual(['r1+r2:bc', 'r1:ab', 'r1:cd']);
  });

  it('keeps a ring with no crossings', () => {
    const segments = sharedSegments(new Map([['r1', [line('a', 'b', 'e', 'a')]]]));
    expect(segments).toHaveLength(1);
    expect(segments[0].line).toHaveLength(4);
  });
});
