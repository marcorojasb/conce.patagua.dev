import { describe, expect, it } from 'vitest';
import { placeEndNames } from '@/lib/end-names';

const MAP = { left: 0, top: 0, right: 390, bottom: 300 };

describe('placeEndNames', () => {
  it('pone cada nombre del lado contrario a la línea', () => {
    const [west, east] = placeEndNames(
      [
        { at: { x: 150, y: 150 }, inward: { x: 180, y: 152 }, width: 80 },
        { at: { x: 250, y: 150 }, inward: { x: 220, y: 152 }, width: 80 },
      ],
      MAP,
    );
    expect([west, east]).toEqual(['left', 'right']);
    expect(placeEndNames([{ at: { x: 200, y: 200 }, inward: { x: 190, y: 120 }, width: 80 }], MAP)).toEqual(['bottom']);
  });

  it('busca otro lado si ahí queda cortado por el borde, la ficha o los botones', () => {
    // La punta oeste pegada al borde: no cabe a la izquierda.
    const [side] = placeEndNames([{ at: { x: 20, y: 150 }, inward: { x: 60, y: 140 }, width: 100 }], MAP);
    expect(side).not.toBe('left');
    // Con la hoja tapando desde 160 no cabe abajo.
    const [down] = placeEndNames([{ at: { x: 200, y: 150 }, inward: { x: 195, y: 100 }, width: 80 }], { ...MAP, bottom: 160 });
    expect(down).not.toBe('bottom');
  });

  it('dos cabeceras juntas no se pisan el nombre', () => {
    const sides = placeEndNames(
      [
        { at: { x: 200, y: 150 }, inward: { x: 160, y: 150 }, width: 90 },
        { at: { x: 206, y: 156 }, inward: { x: 160, y: 156 }, width: 90 },
      ],
      MAP,
    );
    expect(sides[0]).toBe('right');
    expect(sides[1]).not.toBe('right');
  });

  it('si no cabe en ninguno, queda del lado contrario a la línea', () => {
    expect(placeEndNames([{ at: { x: 20, y: 20 }, inward: { x: 60, y: 20 }, width: 400 }], { left: 0, top: 0, right: 40, bottom: 40 })).toEqual(['left']);
  });
});
