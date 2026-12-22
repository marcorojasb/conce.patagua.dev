import { describe, expect, it } from 'vitest';
import {
  HIT_RADIUS_MINI_MOUSE_PX,
  HIT_RADIUS_MINI_TOUCH_PX,
  HIT_RADIUS_MOUSE_PX,
  HIT_RADIUS_TOUCH_PX,
  hitRadiusPx,
  VehicleHitGrid,
} from '@/components/map/vehicle-hit-grid';
import { vehicleDiameterForZoom, vehicleSymbolRadius } from '@/components/map/vehicle-symbol';

const RADIUS = vehicleSymbolRadius(vehicleDiameterForZoom(15));

describe('VehicleHitGrid', () => {
  it('devuelve lo más cercano dentro del radio', () => {
    const grid = new VehicleHitGrid<string>();
    grid.insert(100, 100, 'lejos');
    grid.insert(108, 104, 'cerca');
    grid.insert(140, 100, 'fuera');
    expect(grid.nearest(110, 105, 10)).toBe('cerca');
    expect(grid.size).toBe(3);
  });

  it('busca en celdas vecinas cuando el punto está en un borde', () => {
    const grid = new VehicleHitGrid<string>(32);
    grid.insert(33, 33, 'otra-celda');
    expect(grid.nearest(30, 30, 10)).toBe('otra-celda');
  });

  it('sin nada en el radio o en una celda vacía devuelve null', () => {
    const grid = new VehicleHitGrid<string>();
    grid.insert(0, 0, 'a');
    expect(grid.nearest(500, 500, 16)).toBeNull();
    expect(grid.nearest(11, 0, 10)).toBeNull();
    expect(grid.nearest(10, 0, 10)).toBe('a');
  });

  it('ante un empate gana lo último insertado (lo que queda encima)', () => {
    const grid = new VehicleHitGrid<string>();
    grid.insert(64, 10, 'abajo');
    grid.insert(64, 10, 'encima');
    expect(grid.nearest(64, 10, 10)).toBe('encima');
    // Mismo empate repartido en dos celdas: decide el orden de inserción, no la celda.
    const split = new VehicleHitGrid<string>(32);
    split.insert(36, 0, 'derecha-primero');
    split.insert(28, 0, 'izquierda-despues');
    expect(split.nearest(32, 0, 10)).toBe('izquierda-despues');
  });

  it('coordenadas negativas y limpiar', () => {
    const grid = new VehicleHitGrid<string>();
    grid.insert(-40, -70, 'neg');
    expect(grid.nearest(-38, -66, 10)).toBe('neg');
    grid.clear();
    expect(grid.nearest(-38, -66, 10)).toBeNull();
    expect(grid.size).toBe(0);
  });

  it('con el radio táctil busca en las celdas vecinas en diagonal', () => {
    const grid = new VehicleHitGrid<string>(32);
    grid.insert(50, 50, 'diagonal');
    grid.insert(80, 20, 'lejos');
    // (64, 64) es la esquina de cuatro celdas; (50, 50) está a 19,8 px.
    expect(grid.nearest(64, 64, HIT_RADIUS_TOUCH_PX)).toBe('diagonal');
    expect(grid.nearest(64, 64, HIT_RADIUS_MOUSE_PX)).toBeNull();
  });
});

describe('VehicleHitGrid con lo dibujado', () => {
  it('toda la gota elige su micro, también desde la celda vecina; fuera de ella, no', () => {
    const grid = new VehicleHitGrid<string>(32);
    grid.insert(127.5, 100, 'micro', RADIUS);
    expect(grid.nearest(127.5 + RADIUS - 0.5, 100, 0)).toBe('micro');
    expect(grid.nearest(127.5, 100 - RADIUS + 0.5, 0)).toBe('micro');
    expect(grid.nearest(127.5 + RADIUS + 1, 100, HIT_RADIUS_MOUSE_PX)).toBeNull();
  });

  it('sobre lo dibujado gana lo último dibujado (lo que queda encima), no el centro más cercano', () => {
    const grid = new VehicleHitGrid<string>(32);
    grid.insert(0, 0, 'abajo', RADIUS);
    grid.insert(20, 0, 'encima', RADIUS);
    expect(grid.nearest(8, 0, HIT_RADIUS_MOUSE_PX)).toBe('encima');
    // Fuera de lo dibujado sigue mandando el más cercano dentro del radio.
    const minis = new VehicleHitGrid<string>(32);
    minis.insert(0, 0, 'chica', 5.75);
    minis.insert(24, 0, 'grande', RADIUS);
    expect(minis.nearest(-8, 0, HIT_RADIUS_MINI_MOUSE_PX)).toBe('chica');
    expect(minis.nearest(11, 0, HIT_RADIUS_MINI_MOUSE_PX)).toBe('grande');
  });

  it('limpiar borra las entradas y olvida el radio más grande', () => {
    const grid = new VehicleHitGrid<string>(32);
    grid.insert(0, 0, 'a', 70);
    grid.clear();
    grid.insert(0, 0, 'b');
    expect(grid.nearest(50, 0, HIT_RADIUS_MOUSE_PX)).toBeNull();
    expect(grid.nearest(5, 0, HIT_RADIUS_MOUSE_PX)).toBe('b');
  });
});

describe('radios de toque', () => {
  it('con el dedo, 40 px de diámetro y más que la gota más grande', () => {
    expect(2 * HIT_RADIUS_TOUCH_PX).toBeGreaterThanOrEqual(40);
    expect(HIT_RADIUS_TOUCH_PX).toBeGreaterThanOrEqual(vehicleSymbolRadius(vehicleDiameterForZoom(18)));
  });

  it('lejos (gotas chicas) el radio es menor: tocar un paradero o una línea no abre una micro', () => {
    expect(hitRadiusPx(true, false)).toBe(HIT_RADIUS_MINI_MOUSE_PX);
    expect(hitRadiusPx(true, true)).toBe(HIT_RADIUS_MINI_TOUCH_PX);
    expect(hitRadiusPx(false, true)).toBe(HIT_RADIUS_TOUCH_PX);
    expect(hitRadiusPx(false, false)).toBe(HIT_RADIUS_MOUSE_PX);
    expect(HIT_RADIUS_MINI_TOUCH_PX).toBeLessThan(HIT_RADIUS_TOUCH_PX);
    expect(HIT_RADIUS_MINI_MOUSE_PX).toBeLessThan(HIT_RADIUS_MOUSE_PX);
  });
});
