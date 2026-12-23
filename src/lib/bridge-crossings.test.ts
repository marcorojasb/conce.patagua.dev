import { describe, expect, it } from 'vitest';
import { BIOBIO_BRIDGES } from '@/data/biobio-bridges';
import { WATER } from '@/data/network-diagram-layout';
import { NETWORK_DIAGRAM } from '@/data/network-diagram.generated';
import { MAP_BRIDGES } from '@/data/network-map-layout';
import { NETWORK_MAP } from '@/data/network-map.generated';
import { BRIDGE_LIST_MAX, bridgeCrossingText, bridgeRouteCodes, pathCrossesBridge, type BridgeAxis } from './bridge-crossings';

// Un puente de juguete de norte a sur, de ~1,1 km.
const axis: BridgeAxis = [
  [-36.83, -73.08],
  [-36.84, -73.08],
];

describe('quién cruza un puente', () => {
  it('cuenta el trazado que va por el tablero, en cualquier sentido', () => {
    const across = [
      [-36.825, -73.0801],
      [-36.845, -73.0799],
    ] as const;
    expect(pathCrossesBridge(across, axis)).toBe(true);
    expect(pathCrossesBridge([...across].reverse(), axis)).toBe(true);
  });

  it('no cuenta el que pasa por debajo, corre por la orilla o va por el puente de al lado', () => {
    const under = [
      [-36.835, -73.09],
      [-36.835, -73.07],
    ] as const;
    const shore = [
      [-36.829, -73.09],
      [-36.829, -73.07],
    ] as const;
    const nextBridge = [
      [-36.825, -73.0795],
      [-36.845, -73.0795],
    ] as const;
    expect(pathCrossesBridge(under, axis)).toBe(false);
    expect(pathCrossesBridge(shore, axis)).toBe(false);
    expect(pathCrossesBridge(nextBridge, axis)).toBe(false);
  });

  it('ordena primero los interurbanos y después las urbanas, con los números en orden', () => {
    const path = [
      [-36.825, -73.08],
      [-36.845, -73.08],
    ] as const;
    const routes = ['24TR', '201', '4', '23CH', '302'].map((code) => ({
      code,
      network: /^\d{3}$/.test(code) ? 'Interurbano' : 'Urbano',
      directions: [{ path }],
    }));
    expect(bridgeRouteCodes(routes, axis)).toEqual(['201', '302', '4', '23CH', '24TR']);
  });

  it('la clave nombra hasta cuatro y después cuenta', () => {
    expect(bridgeCrossingText([], 'sin micros')).toBe('sin micros');
    expect(bridgeCrossingText(['201'], '')).toBe('201');
    expect(bridgeCrossingText(['23CH', '24TR'], '')).toBe('23CH y 24TR');
    expect(bridgeCrossingText(['201', '302', '304', '23AQ'], '')).toBe('201, 302, 304 y 23AQ');
    const many = Array.from({ length: BRIDGE_LIST_MAX + 1 }, (_, i) => String(i + 1));
    expect(bridgeCrossingText(many, '')).toBe(`${many.length} recorridos`);
  });
});

describe('los puentes en los dos planos', () => {
  const ids = BIOBIO_BRIDGES.map((b) => b.id);

  it('van en el mismo orden (de la desembocadura hacia arriba) en el esquemático y sobre la ciudad', () => {
    expect(WATER.bridges.map((b) => b.id)).toEqual(ids);
    expect(MAP_BRIDGES.map((b) => b.id)).toEqual(ids);
  });

  it('los dos dicen lo mismo de quién cruza cada uno (si no: npm run diagram:build y npm run map:build)', () => {
    expect(NETWORK_DIAGRAM.bridges.map((b) => b.id)).toEqual(ids);
    expect(NETWORK_MAP.bridges).toEqual(NETWORK_DIAGRAM.bridges);
  });

  it('un puente sin eje no cuenta micros y lo dice', () => {
    for (const b of BIOBIO_BRIDGES.filter((x) => !x.axis)) {
      expect(NETWORK_DIAGRAM.bridges.find((x) => x.id === b.id)?.codes, b.id).toEqual([]);
      expect(b.otherwise, b.id).not.toBe('');
    }
  });
});
