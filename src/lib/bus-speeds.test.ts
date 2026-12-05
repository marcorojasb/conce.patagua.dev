import { describe, expect, it } from 'vitest';
import { decodePolyline, parseSpeedSegments, parseSpeeds, speedDetail, speedLevel } from '@/lib/bus-speeds';

const NETWORK = '3e1a4837d13c';

describe('bus-speeds', () => {
  it('reparte los km/h en los cinco tramos de la leyenda', () => {
    expect([45, 30, 29.9, 20, 17, 15, 12, 10, 9.9, 3].map(speedLevel)).toEqual([0, 0, 1, 1, 2, 2, 3, 3, 4, 4]);
  });

  it('lee las velocidades y descarta lo que no es un tramo con km/h y micros', () => {
    const speeds = parseSpeeds({
      network: NETWORK,
      generatedAt: '2026-12-05T19:18:00.000Z',
      windowMinutes: 60,
      cycles: 3,
      segments: {
        '10217>20118': [18.4, 6],
        '20118>20120': [9.1, 1],
        'sin-flecha': [12, 2],
        'a>b': [0, 2],
        'c>d': [200, 2],
        'e>f': [12, 0],
        'g>h': ['12', 2],
        'i>j': [12, 2, 'extra'],
      },
    });
    expect(speeds).toEqual({
      network: NETWORK,
      generatedAt: Date.parse('2026-12-05T19:18:00.000Z'),
      windowMinutes: 60,
      segments: new Map([
        ['10217>20118', [18.4, 6]],
        ['20118>20120', [9.1, 1]],
      ]),
    });
    expect(parseSpeeds({ network: NETWORK, generatedAt: null, segments: {} })).toMatchObject({ generatedAt: null, windowMinutes: 60 });
    expect(parseSpeeds({ network: 'otra', segments: {} })).toBeNull();
    expect(parseSpeeds({ error: 'upstream' })).toBeNull();
  });

  it('lee los trazados y decodifica la polilínea', () => {
    // Ejemplo del algoritmo de Google: (38.5, -120.2) → (40.7, -120.95) → (43.252, -126.453).
    expect(decodePolyline('_p~iF~ps|U_ulLnnqC_mqNvxq`@')).toEqual([
      [38.5, -120.2],
      [40.7, -120.95],
      [43.252, -126.453],
    ]);
    expect(decodePolyline('_p~iF~ps|U')).toBeNull(); // un punto no es un tramo
    expect(decodePolyline('_p~iF~ps|U_ulL')).toBeNull(); // cortada
    expect(decodePolyline('_p~iF~ps|U \u0000')).toBeNull();
    const segments = parseSpeedSegments({ version: NETWORK, segments: { 'a>b': 'xyz', 'c>d': 5, 'mal': 'xyz' } });
    expect(segments).toEqual({ version: NETWORK, encoded: new Map([['a>b', 'xyz']]) });
    expect(parseSpeedSegments({ version: NETWORK })).toBeNull();
  });

  it('dice la velocidad y cuántas micros la midieron', () => {
    expect(speedDetail(18.4, 6, 60)).toBe('18 km/h · 6 micros en la última hora');
    expect(speedDetail(9.6, 1, 60)).toBe('10 km/h · 1 micro en la última hora');
    expect(speedDetail(22, 2, 30)).toBe('22 km/h · 2 micros en los últimos 30 min');
  });
});
