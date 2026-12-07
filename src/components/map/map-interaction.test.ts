// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import L from 'leaflet';
import { attachMapInteraction, VEHICLE_GONE_GRACE_MS, type MapInteraction } from '@/components/map/map-interaction';
import type { MapVehicle } from '@/types/ui-contracts';

// Una micro a 15 px del dedo: dentro del radio holgado del dedo (20 px), fuera
// del de la insignia (13 px). El doble de hitVehicle la devuelve solo con el
// radio del dedo, como vehicle-hit-grid.ts.
const NEARBY = {
  id: 'micro-cercana',
  lat: -36.82,
  lng: -73.05,
  kind: 'gps',
  tooltip: '30 hacia Centro',
} as unknown as MapVehicle;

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
  // Si la micro está dibujada en el último cuadro (followVehicleTooltip).
  const drawn = { now: true };
  const interaction: MapInteraction = attachMapInteraction(map, {
    onPick: () => {},
    hitVehicle: (_point, touch) => {
      radii.push(touch);
      return touch ? NEARBY : null;
    },
    drawnVehicle: (id) => (drawn.now && id === NEARBY.id ? { vehicle: NEARBY, lat: NEARBY.lat, lng: NEARBY.lng } : null),
    onSelectVehicle: (vehicle) => selected.push(vehicle),
  });
  cleanup.push(() => {
    interaction.detach();
    map.remove();
    container.remove();
  });
  return { map, container, canvas, radii, selected, interaction, drawn };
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

describe('map-interaction: salir del mapa desde el canvas compartido', () => {
  it('avisa el mouseout del mapa (Leaflet no lo hace desde el canvas) y no dentro del mapa', () => {
    const { map, container, canvas } = setup();
    const outs: unknown[] = [];
    map.on('mouseout', (e) => outs.push(e));
    // Como L.Canvas: el mapa no atiende sus eventos.
    Object.assign(canvas, { _leaflet_disable_events: true });
    const marker = document.createElement('div');
    container.append(marker);
    canvas.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: marker }));
    expect(outs).toHaveLength(0);
    canvas.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: document.body }));
    expect(outs).toHaveLength(1);
  });
});

describe('map-interaction: el globo de una micro elegida', () => {
  afterEach(() => vi.useRealTimers());
  const globe = (container: HTMLElement) => container.querySelector('.map-tooltip-wrap')?.textContent ?? null;

  it('no se cierra si la micro deja de dibujarse un momento (cambia la fuente al elegirla)', () => {
    vi.useFakeTimers();
    const { container, canvas, interaction, drawn } = setup();
    tap(canvas, 'touch');
    expect(globe(container)).toContain('30 hacia Centro');
    drawn.now = false;
    interaction.followVehicleTooltip();
    vi.advanceTimersByTime(VEHICLE_GONE_GRACE_MS - 500);
    drawn.now = true;
    interaction.followVehicleTooltip();
    vi.advanceTimersByTime(VEHICLE_GONE_GRACE_MS);
    expect(globe(container)).toContain('30 hacia Centro');
  });

  it('se cierra si la micro no vuelve', () => {
    vi.useFakeTimers();
    const { container, canvas, interaction, drawn } = setup();
    tap(canvas, 'touch');
    drawn.now = false;
    interaction.followVehicleTooltip();
    vi.advanceTimersByTime(VEHICLE_GONE_GRACE_MS);
    expect(globe(container)).toBeNull();
  });

  it('se cierra al quitar la capa de micros', () => {
    const { container, canvas, interaction } = setup();
    tap(canvas, 'touch');
    interaction.detach();
    expect(globe(container)).toBeNull();
  });
});
