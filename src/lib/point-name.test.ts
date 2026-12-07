import { describe, expect, it } from 'vitest';
import { describePoint } from './point-name.ts';

// Un grado de latitud son ~111 km: 0,001° ≈ 111 m.
const stops = [
  { name: 'Correos de Chile', lat: -36.8259, lng: -73.05 },
  { name: 'Santiago Watt', lat: -36.7745, lng: -73.11 },
  { lat: -36.827, lng: -73.06 },
];
const places = [
  { name: 'Clínica Biobío', lat: -36.79, lng: -73.0637 },
  { name: 'Universidad', lat: -36.8261, lng: -73.05 },
];

describe('describePoint', () => {
  it('nombra el paradero más cercano a 300 m o menos, con la distancia', () => {
    expect(describePoint({ lat: -36.827, lng: -73.05 }, stops, [])).toEqual({
      label: 'Cerca de Correos de Chile · 122 m',
      detail: '-36.82700, -73.05000',
    });
  });

  it('sobre el mismo paradero no dice la distancia', () => {
    expect(describePoint({ lat: -36.8259, lng: -73.05 }, stops, []).label).toBe('Cerca de Correos de Chile');
  });

  it('un lugar gana solo si está claramente más cerca que el paradero', () => {
    // Universidad a 100 m y el paradero a 122 m: gana el paradero.
    expect(describePoint({ lat: -36.827, lng: -73.05 }, stops, places).label).toMatch(/^Cerca de Correos de Chile/);
    expect(describePoint({ lat: -36.79, lng: -73.0637 }, stops, places).label).toBe('Cerca de Clínica Biobío');
  });

  it('sin nada a 300 m, la distancia al paradero más cercano', () => {
    expect(describePoint({ lat: -36.77, lng: -73.11 }, stops, places)).toEqual({
      label: 'A 500 m de Santiago Watt',
      detail: '-36.77000, -73.11000',
    });
    expect(describePoint({ lat: -36.7615, lng: -73.11 }, stops, places).label).toBe('A 1,4 km de Santiago Watt');
  });

  it('lejos de todo paradero quedan las coordenadas, y los sin nombre no cuentan', () => {
    expect(describePoint({ lat: -36.7, lng: -73.3 }, stops, places)).toEqual({ label: '-36.70000, -73.30000', detail: null });
    expect(describePoint({ lat: -36.827, lng: -73.06 }, stops, []).label).not.toMatch(/undefined/);
  });
});
