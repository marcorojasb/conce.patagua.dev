import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatDistanceMeters, formatDurationSeconds, routeBetween, walkPaths } from '@/lib/routing';

describe('routing helpers', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('formats distance and duration labels', () => {
    expect(formatDistanceMeters(850)).toBe('850 m');
    expect(formatDistanceMeters(1250)).toBe('1,3 km');
    expect(formatDistanceMeters(14_200)).toBe('14,2 km');
    expect(formatDurationSeconds(45)).toBe('45 s');
    expect(formatDurationSeconds(3700)).toBe('1 h 02 min');
  });

  it('uses OSRM coordinate order and returns a route midpoint', async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        code: 'Ok',
        routes: [
          {
            geometry: {
              type: 'LineString',
              coordinates: [
                [0, 0],
                [1, 0],
                [2, 0],
              ],
            },
            distance: 222_390,
            duration: 3600,
          },
        ],
      }),
    }));
    vi.stubGlobal('fetch', fetchMock);

    const result = await routeBetween([10, 20], [11, 21]);

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/foot/20,10;21,11?'),
      expect.any(Object),
    );
    expect(result.midpoint[0]).toBeCloseTo(0, 5);
    expect(result.midpoint[1]).toBeCloseTo(1, 2);
    expect(result.durationSeconds).toBe(3600);
  });

  it('traza cada trecho a pie por calles, pegado a sus puntas y en su orden', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      // La calle va un poco al lado de cada punta: el router la deja en la calle más cercana.
      const [from, to] = /\/foot\/([^?]+)\?/.exec(url)![1].split(';').map((pair) => pair.split(',').map(Number));
      return {
        ok: true,
        json: async () => ({
          code: 'Ok',
          routes: [
            {
              geometry: { type: 'LineString', coordinates: [[from[0] + 1e-4, from[1]], [to[0] + 1e-4, to[1]]] },
              distance: 300,
              duration: 240,
            },
          ],
        }),
      };
    });
    vi.stubGlobal('fetch', fetchMock);

    const walks = [
      { from: [-36.82, -73.05] as [number, number], to: [-36.821, -73.051] as [number, number] },
      { from: [-36.83, -73.04] as [number, number], to: [-36.831, -73.041] as [number, number] },
    ];
    const paths = await walkPaths(walks);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(paths).toHaveLength(2);
    paths.forEach((path, i) => {
      expect(path[0]).toEqual(walks[i].from);
      expect(path.at(-1)).toEqual(walks[i].to);
      expect(path).toHaveLength(4);
      expect(path[1][1]).toBeCloseTo(walks[i].from[1] + 1e-4, 6);
    });
  });

  it('si un trecho falla, falla todo (la caminata queda en recta)', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 503 })));
    await expect(walkPaths([{ from: [0, 0], to: [0, 0.001] }])).rejects.toThrow('OSRM HTTP 503');
  });
});
