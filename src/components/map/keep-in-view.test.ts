// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from 'vitest';
import L from 'leaflet';
import { attachKeepInView, freeArea, KEEP_IN_VIEW_ATTR, revealShift, type Box } from '@/components/map/keep-in-view';
import { initMapTooltip } from '@/components/map/map-tooltip';

const MAP: Box = { left: 0, top: 0, right: 390, bottom: 796 };

describe('freeArea', () => {
  it('recorta la hoja por abajo, la columna de arriba y los botones de la derecha', () => {
    const sheet = { left: 8, top: 300, right: 382, bottom: 790 };
    const overlay = { left: 8, top: 10, right: 325, bottom: 60 };
    const rail = { left: 340, top: 10, right: 382, bottom: 270 };
    expect(freeArea(MAP, [sheet, overlay, rail], 12)).toEqual({ left: 0, top: 72, right: 328, bottom: 288 });
  });

  it('recorta el panel de escritorio por la derecha', () => {
    const desktop: Box = { left: 0, top: 0, right: 1280, bottom: 752 };
    const panel = { left: 816, top: 16, right: 1216, bottom: 740 };
    expect(freeArea(desktop, [panel], 12)).toEqual({ left: 0, top: 0, right: 804, bottom: 752 });
  });

  it('ignora lo que no se cruza con el mapa', () => {
    expect(freeArea(MAP, [{ left: 400, top: 0, right: 500, bottom: 50 }])).toEqual(MAP);
  });
});

describe('revealShift', () => {
  const free: Box = { left: 0, top: 72, right: 328, bottom: 288 };

  it('no mueve lo que ya está a la vista', () => {
    expect(revealShift(free, { left: 40, top: 150, right: 300, bottom: 250 }, 12)).toEqual({ x: 0, y: 0 });
  });

  it('sube lo que quedó bajo la hoja lo justo para que quede sobre ella', () => {
    expect(revealShift(free, { left: 40, top: 560, right: 300, bottom: 650 }, 12)).toEqual({ x: 0, y: -374 });
  });

  it('trae de vuelta un globo que se sale por un lado', () => {
    expect(revealShift(free, { left: -20, top: 150, right: 250, bottom: 220 }, 12)).toEqual({ x: 32, y: 0 });
  });

  it('centra lo que no cabe', () => {
    expect(revealShift(free, { left: 0, top: 100, right: 400, bottom: 200 }, 12)).toEqual({ x: -36, y: 0 });
  });
});

describe('attachKeepInView', () => {
  let cleanup: Array<() => void> = [];
  afterEach(() => {
    for (const run of cleanup) run();
    cleanup = [];
    vi.unstubAllGlobals();
  });

  const rect = (left: number, top: number, width: number, height: number) =>
    ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) }) as DOMRect;

  /** Un mapa de teléfono (390 × 796) con la hoja abierta desde y = 300. */
  function setup({ reduceMotion = true } = {}) {
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => setTimeout(() => cb(performance.now()), 16));
    vi.stubGlobal('cancelAnimationFrame', (id: number) => clearTimeout(id));
    const container = document.createElement('div');
    Object.defineProperty(container, 'clientWidth', { value: 390 });
    Object.defineProperty(container, 'clientHeight', { value: 796 });
    Object.defineProperty(container, 'offsetWidth', { value: 390 });
    Object.defineProperty(container, 'offsetHeight', { value: 796 });
    container.getBoundingClientRect = () => rect(0, 0, 390, 796);
    document.body.append(container);
    const map = L.map(container).setView([-36.82, -73.05], 15);
    initMapTooltip(map);
    const sheet = document.createElement('div');
    sheet.setAttribute('data-surface', 'Ficha');
    sheet.getBoundingClientRect = () => rect(8, 300, 374, 490);
    document.body.append(sheet);
    const panBy = vi.spyOn(map, 'panBy');
    const keeper = attachKeepInView(map, () => reduceMotion);
    cleanup.push(() => {
      keeper.detach();
      map.remove();
      container.remove();
      sheet.remove();
    });
    const down = (x: number, y: number, pointerType: 'touch' | 'mouse' = 'touch') => {
      const e = new MouseEvent('pointerdown', { bubbles: true, clientX: x, clientY: y });
      Object.defineProperty(e, 'pointerType', { value: pointerType });
      container.dispatchEvent(e);
    };
    const mark = () => container.getAttribute(KEEP_IN_VIEW_ATTR);
    return { keeper, panBy, down, sheet, map, mark };
  }

  const settle = () => new Promise((r) => setTimeout(r, 400));

  it('lo elegido con un toque bajo la hoja sube hasta quedar sobre ella', async () => {
    const { keeper, panBy, down } = setup();
    down(200, 600);
    keeper.selected();
    await settle();
    // El toque en y = 600 (con 20 px abajo) queda 24 px sobre la hoja (y = 300).
    expect(panBy).toHaveBeenCalledTimes(1);
    expect(panBy.mock.calls[0][0]).toEqual([-0, 344]);
  });

  it('espera la ficha que tarda en cargarse', async () => {
    const { keeper, panBy, down, sheet } = setup();
    sheet.remove();
    down(200, 600);
    keeper.selected();
    await new Promise((r) => setTimeout(r, 900));
    expect(panBy).not.toHaveBeenCalled();
    document.body.append(sheet);
    await settle();
    expect(panBy.mock.calls[0][0]).toEqual([-0, 344]);
  });

  it('no mueve el mapa si lo elegido ya está a la vista', async () => {
    const { keeper, panBy, down } = setup();
    down(200, 200);
    keeper.selected();
    await settle();
    expect(panBy).not.toHaveBeenCalled();
  });

  it('con el mouse se corre solo si la ficha tapa el punto del clic', async () => {
    const { keeper, panBy, down } = setup();
    down(200, 280, 'mouse');
    keeper.selected();
    await settle();
    // Cerca del borde pero a la vista: el mapa no se mueve bajo el puntero.
    expect(panBy).not.toHaveBeenCalled();
    down(200, 600, 'mouse');
    keeper.selected();
    await settle();
    expect(panBy.mock.calls[0][0]).toEqual([-0, 340]);
  });

  it('sin un toque reciente en el mapa (una lista, un enlace) no hace nada', async () => {
    const { keeper, panBy } = setup();
    keeper.selected();
    await settle();
    expect(panBy).not.toHaveBeenCalled();
  });

  it('un toque nuevo mientras la ficha se acomoda gana', async () => {
    const { keeper, panBy, down, mark } = setup();
    down(200, 600);
    keeper.selected();
    down(100, 100);
    expect(mark()).toBeNull();
    await settle();
    expect(panBy).not.toHaveBeenCalled();
  });

  it('marca el mapa mientras espera la ficha y hasta que termina de correrse', async () => {
    const { keeper, panBy, down, map, mark } = setup({ reduceMotion: false });
    down(200, 600);
    keeper.selected();
    expect(mark()).toBe('pending');
    const moved = new Promise((r) => map.once('moveend', r));
    await vi.waitFor(() => expect(panBy).toHaveBeenCalledTimes(1));
    expect(mark()).toBe('panning');
    await moved;
    expect(mark()).toBeNull();
  });

  it('sin correr el mapa (o sin animación) la marca se va al terminar', async () => {
    const { keeper, panBy, down, mark } = setup();
    down(200, 200);
    keeper.selected();
    expect(mark()).toBe('pending');
    await settle();
    expect(panBy).not.toHaveBeenCalled();
    expect(mark()).toBeNull();
    down(200, 600);
    keeper.selected();
    await settle();
    expect(panBy).toHaveBeenCalledTimes(1);
    expect(mark()).toBeNull();
  });
});
