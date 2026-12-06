// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import L from 'leaflet';
import { attachMapInteraction, type MapInteraction } from '@/components/map/map-interaction';
import type { MapVehicle } from '@/types/ui-contracts';

// Una micro a 15 px del dedo: dentro del radio holgado del dedo (20 px), fuera
// del de la insignia (13 px). El doble de hitVehicle la devuelve solo con el
// radio del dedo, como vehicle-hit-grid.ts.
const NEARBY = { id: 'micro-cercana' } as unknown as MapVehicle;

let cleanup: Array<() => void> = [];
afterEach(() => {
  for (const run of cleanup) run();
  cleanup = [];
});

function setup() {
  const container = document.createElement('div');
  document.body.append(container);
  const map = L.map(container).setView([-36.82, -73.05], 13);
  // Hace las veces del canvas compartido de vectores (líneas, tramos, paraderos).
  const canvas = document.createElement('canvas');
  container.append(canvas);
  const radii: boolean[] = [];
  const selected: MapVehicle[] = [];
  const interaction: MapInteraction = attachMapInteraction(map, {
    onPick: () => {},
    hitVehicle: (_point, touch) => {
      radii.push(touch);
      return touch ? NEARBY : null;
    },
    onSelectVehicle: (vehicle) => selected.push(vehicle),
  });
  cleanup.push(() => {
    interaction.detach();
    map.remove();
    container.remove();
  });
  return { canvas, radii, selected };
}

function tap(target: Element, pointerType: 'touch' | 'mouse') {
  const down = new Event('pointerdown', { bubbles: true });
  Object.defineProperties(down, {
    pointerType: { value: pointerType },
    clientX: { value: 40 },
    clientY: { value: 40 },
  });
  target.dispatchEvent(down);
  target.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 40, clientY: 40 }));
}

describe('map-interaction: micro cercana contra lo que está bajo el dedo', () => {
  it('con un tramo, línea o paradero bajo el dedo, la micro de al lado no le gana', () => {
    const { canvas, radii, selected } = setup();
    // El canvas de Leaflet lleva leaflet-interactive mientras hay una capa interactiva bajo el puntero.
    canvas.classList.add('leaflet-interactive');
    tap(canvas, 'touch');
    expect(radii).toEqual([false]);
    expect(selected).toEqual([]);
  });

  it('sin nada bajo el dedo, el radio holgado elige la micro cercana', () => {
    const { canvas, radii, selected } = setup();
    tap(canvas, 'touch');
    expect(radii).toEqual([true]);
    expect(selected).toEqual([NEARBY]);
  });

  it('con el mouse el radio es siempre el de la insignia', () => {
    const { canvas, radii, selected } = setup();
    tap(canvas, 'mouse');
    canvas.classList.add('leaflet-interactive');
    tap(canvas, 'mouse');
    expect(radii).toEqual([false, false]);
    expect(selected).toEqual([]);
  });
});
