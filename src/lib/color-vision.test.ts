import { describe, expect, it } from 'vitest';
import { blendOver, colorDistance, minStepDistance, oklab, simulateColorVision } from '@/lib/color-vision';

describe('color-vision', () => {
  it('la visión típica no cambia el color', () => {
    expect(simulateColorVision('#C45B00', 'normal')).toBe('#c45b00');
  });

  it('el blanco, el negro y los grises quedan iguales en toda visión simulada', () => {
    for (const vision of ['protan', 'deutan', 'tritan'] as const) {
      for (const hex of ['#ffffff', '#000000']) expect(simulateColorVision(hex, vision)).toBe(hex);
      // Las matrices de Machado suman 1 por fila: un gris sigue gris (±1 por redondeo).
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(simulateColorVision('#808080', vision).slice(i, i + 2), 16));
      for (const c of [r, g, b]) expect(Math.abs(c - 128)).toBeLessThanOrEqual(1);
    }
  });

  it('con deuteranopía el rojo y el verde se acercan mucho más que con visión típica', () => {
    const red = '#dc2626';
    const green = '#16a34a';
    const typical = colorDistance(red, green);
    const deutan = colorDistance(simulateColorVision(red, 'deutan'), simulateColorVision(green, 'deutan'));
    expect(deutan).toBeLessThan(typical / 2);
  });

  it('OKLab del blanco es L 1 sin tono', () => {
    const [l, a, b] = oklab('#ffffff');
    expect(l).toBeCloseTo(1, 3);
    expect(Math.abs(a)).toBeLessThan(1e-3);
    expect(Math.abs(b)).toBeLessThan(1e-3);
  });

  it('mezcla como el navegador y rechaza colores que no son #rrggbb', () => {
    expect(blendOver('#ff0000', '#0000ff', 0.5)).toBe('#800080');
    expect(blendOver('#123456', '#abcdef', 1)).toBe('#123456');
    expect(() => blendOver('red', '#ffffff', 0.5)).toThrow();
  });

  it('minStepDistance compara todos los pasos, no solo los vecinos', () => {
    // Negro, gris, negro: los vecinos difieren, pero el primero y el último son el mismo color.
    expect(minStepDistance(['#000000', '#777777', '#000000'], 'normal')).toBe(0);
    const ramp = ['#000000', '#777777', '#ffffff'];
    expect(minStepDistance(ramp, 'normal')).toBeCloseTo(Math.min(colorDistance('#000000', '#777777'), colorDistance('#777777', '#ffffff')), 6);
  });

  it('la cobertura de antes, de verde a rojo al 40 % sobre la tierra clara, confundía sus extremos con deuteranopía', () => {
    const old = ['#15803d', '#65a30d', '#facc15', '#f97316', '#dc2626'].map((c) => blendOver(c, '#efefef', 0.4));
    expect(minStepDistance(old, 'deutan')).toBeLessThan(0.02);
  });
});
