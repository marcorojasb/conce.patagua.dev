import { describe, expect, it } from 'vitest';
import { placeEndNames, type EndPoint } from '@/lib/end-names';

const MAP = { left: 0, top: 0, right: 390, bottom: 300 };

/** Una cabecera en `at` cuya línea sigue por esos puntos. */
const end = (at: [number, number], line: Array<[number, number]>, width = 80): EndPoint => ({
  at: { x: at[0], y: at[1] },
  line: [at, ...line].map(([x, y]) => ({ x, y })),
  width,
});

describe('placeEndNames', () => {
  it('pone cada nombre del lado contrario a la línea', () => {
    expect(placeEndNames([end([150, 150], [[230, 152]]), end([250, 150], [[170, 152]])], MAP)).toEqual(['left', 'right']);
    expect(placeEndNames([end([200, 200], [[190, 60]])], MAP)).toEqual(['bottom']);
  });

  it('busca otro lado si ahí queda cortado por el borde, la ficha o los botones', () => {
    // La punta oeste pegada al borde: no cabe a la izquierda.
    expect(placeEndNames([end([20, 150], [[160, 110]], 100)], MAP)).not.toEqual(['left']);
    // Con la hoja tapando desde 160 no cabe abajo.
    expect(placeEndNames([end([200, 150], [[195, 20]])], { ...MAP, bottom: 160 })).not.toEqual(['bottom']);
  });

  it('dos cabeceras juntas no se pisan el nombre', () => {
    const sides = placeEndNames([end([200, 150], [[60, 150]], 90), end([206, 156], [[60, 156]], 90)], MAP);
    expect(sides[0]).toBe('right');
    expect(sides[1]).not.toBe('right');
  });

  it('no tapa su propia línea: antes se arrima a la ficha', () => {
    // Santa Juana con la hoja justo debajo: a la derecha se pasa 2 px del aire
    // que deja la ficha, y arriba quedaría sobre el recorrido.
    const santaJuana = end([183, 118], [[178, 60], [170, -40]]);
    expect(placeEndNames([santaJuana], { ...MAP, bottom: 128 })).toEqual(['right']);
  });

  it('mira por dónde va la línea en la pantalla, aunque parta para otro lado', () => {
    // Sale 10 px al sur, da la vuelta en la plaza y sigue al norte: arriba está el recorrido.
    const loop = end([180, 150], [[182, 160], [190, 160], [188, 130], [182, 20]]);
    expect(placeEndNames([loop], { ...MAP, bottom: 165 })).not.toEqual(['top']);
  });

  it('si no cabe en ninguno, queda del lado contrario a la línea', () => {
    expect(placeEndNames([end([20, 20], [[80, 20]], 400)], { left: 0, top: 0, right: 40, bottom: 40 })).toEqual(['left']);
  });
});
