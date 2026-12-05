// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import L from 'leaflet';
import { shiftedLatLngs, speedLineOffset, speedLineWeight, toShiftablePath } from '@/components/speeds-layer';

describe('speeds-layer: un sentido por lado', () => {
  it('corre cada tramo a la derecha de su sentido, los píxeles pedidos en pantalla', () => {
    const map = L.map(document.createElement('div'));
    const zoom = 15;
    const offset = speedLineOffset(zoom);
    const east: Array<[number, number]> = [
      [-36.827, -73.06],
      [-36.827, -73.05],
    ];
    const shifted = shiftedLatLngs(toShiftablePath(east), zoom, offset);
    const [from, to] = east.map((p) => map.project(p, zoom));
    const [a, b] = shifted.map((p) => map.project(p, zoom));
    // Hacia el este la derecha es el sur: y crece en pantalla, x no cambia.
    expect(a.y - from.y).toBeCloseTo(offset, 3);
    expect(b.y - to.y).toBeCloseTo(offset, 3);
    expect(a.x - from.x).toBeCloseTo(0, 3);
    // El sentido contrario queda al norte: los dos no se tapan.
    const west = shiftedLatLngs(toShiftablePath([...east].reverse()), zoom, offset);
    expect(map.project(west[0], zoom).y - to.y).toBeCloseTo(-offset, 3);
    // A otro zoom se corre lo mismo en píxeles de ese zoom.
    const z12 = shiftedLatLngs(toShiftablePath(east), 12, speedLineOffset(12));
    expect(map.project(z12[0], 12).y - map.project(east[0], 12).y).toBeCloseTo(speedLineOffset(12), 3);
    map.remove();
  });

  it('las líneas se ensanchan con el zoom y no se tocan entre sentidos', () => {
    expect([12, 13, 14, 15, 17].map(speedLineWeight)).toEqual([3, 4, 5, 6, 6]);
    for (const zoom of [11, 13, 16]) expect(speedLineOffset(zoom) - speedLineWeight(zoom) / 2).toBeGreaterThanOrEqual(1);
  });
});
