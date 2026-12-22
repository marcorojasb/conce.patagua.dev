import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  bearingBucket,
  cullVehicles,
  drawVehicleItems,
  FAR_FULL_MAX,
  fitsWhole,
  focusIndex,
  lodForZoom,
  MAX_SPRITES,
  sortForDraw,
  vehicleEmphasis,
  vehicleSpriteKey,
  type DrawItem,
} from '@/components/map/vehicle-draw';
import { HIT_RADIUS_MOUSE_PX, VehicleHitGrid } from '@/components/map/vehicle-hit-grid';
import { MINI_DIAMETER, vehicleDiameterForZoom, vehicleSpriteHalf } from '@/components/map/vehicle-symbol';
import type { MapVehicle } from '@/types/ui-contracts';

function vehicle(over: Partial<MapVehicle> = {}): MapVehicle {
  return {
    id: 'v',
    kind: 'estimate',
    routeId: 'r1',
    directionId: 0,
    lat: -36.82,
    lng: -73.05,
    bearing: 90,
    color: '#ff0000',
    code: '10A',
    stale: false,
    tooltip: { destination: 'Centro', status: 'Estimada según el programa' },
    ...over,
  };
}

function item(id: string, emphasis: DrawItem['emphasis'], over: Partial<MapVehicle> = {}): DrawItem {
  return { vehicle: vehicle({ id, ...over }), emphasis, x: 0, y: 0 };
}

describe('lodForZoom', () => {
  it('de su tamaño, salvo lejos y con muchas micros o con toda la red (también a 13)', () => {
    expect(lodForZoom(12, false, FAR_FULL_MAX)).toBe('full');
    expect(lodForZoom(12, false, FAR_FULL_MAX + 1)).toBe('mini');
    expect(lodForZoom(10, false, 2000)).toBe('mini');
    expect(lodForZoom(13, false, 2000)).toBe('full');
    expect(lodForZoom(13, true)).toBe('mini');
    expect(lodForZoom(14, true)).toBe('full');
    expect(lodForZoom(15)).toBe('full');
  });
});

describe('fitsWhole: ninguna tapa el código de otra', () => {
  const D = 28;
  const row = (...xs: number[]) => xs.map((x, i) => ({ ...item(`m${i}`, 'normal'), x, y: 0 }));
  const ids = (items: Iterable<DrawItem>) => [...items].map((i) => i.vehicle.id).sort();

  it('de las que se montan queda una de su tamaño y las que tienen lugar, todas', () => {
    const items = row(0, 10, 200, 260);
    const whole = fitsWhole(items, D, new Set());
    expect(ids(whole)).toEqual(['m1', 'm2', 'm3']);
    const kept = [...whole];
    for (const a of kept) for (const b of kept) if (a !== b) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(D * 0.9);
  });

  it('sigue de su tamaño la que ya lo estaba: dos vecinas no se turnan', () => {
    const items = row(0, 10);
    expect(ids(fitsWhole(items, D, new Set(['m0'])))).toEqual(['m0']);
    expect(ids(fitsWhole(items, D, new Set(['m1'])))).toEqual(['m1']);
  });

  it('la del recorrido abierto gana siempre a una atenuada, aunque esta ya estuviera', () => {
    const items = sortForDraw([
      { ...item('tenue', 'dimmed'), x: 0, y: 0 },
      { ...item('foco', 'focus'), x: 8, y: 0 },
    ]);
    expect(ids(fitsWhole(items, D, new Set(['tenue'])))).toEqual(['foco']);
  });

  it('también compara con las de las celdas vecinas y con coordenadas negativas', () => {
    const near = [
      { ...item('a', 'normal'), x: -1, y: -1 },
      { ...item('b', 'normal'), x: 1, y: 1 },
    ];
    expect(fitsWhole(near, D, new Set()).size).toBe(1);
  });
});

describe('cullVehicles', () => {
  it('deja solo lo que cae en el recuadro, bordes incluidos', () => {
    const box = { south: -37, west: -73.2, north: -36.7, east: -72.9 };
    const inside = vehicle({ id: 'in' });
    const edge = vehicle({ id: 'edge', lat: -37, lng: -72.9 });
    const north = vehicle({ id: 'north', lat: -36.6 });
    const east = vehicle({ id: 'east', lng: -72.8 });
    expect(cullVehicles([inside, edge, north, east], box).map((v) => v.id)).toEqual(['in', 'edge']);
  });
});

describe('vehicleEmphasis', () => {
  it('sin foco todo es normal', () => {
    expect(vehicleEmphasis(vehicle(), focusIndex(null))).toBe('normal');
    expect(focusIndex({ routeIds: [], directionId: 1 })).toBeNull();
  });

  it('con foco atenúa las demás líneas', () => {
    const focus = focusIndex({ routeIds: ['r1'], directionId: null });
    expect(vehicleEmphasis(vehicle(), focus)).toBe('focus');
    expect(vehicleEmphasis(vehicle({ routeId: 'r2' }), focus)).toBe('dimmed');
  });

  it('con un sentido elegido oculta el otro sentido, no las sin sentido', () => {
    const focus = focusIndex({ routeIds: ['r1'], directionId: 1 });
    expect(vehicleEmphasis(vehicle({ directionId: 0 }), focus)).toBe('hidden');
    expect(vehicleEmphasis(vehicle({ directionId: 1 }), focus)).toBe('focus');
    expect(vehicleEmphasis(vehicle({ directionId: null }), focus)).toBe('focus');
  });

  it('el sentido no aplica con varios recorridos en foco (paradero)', () => {
    const focus = focusIndex({ routeIds: ['r1', 'r2'], directionId: 1 });
    expect(vehicleEmphasis(vehicle({ directionId: 0 }), focus)).toBe('focus');
  });
});

describe('sortForDraw', () => {
  it('atenuadas, luego viejas, normales y el foco arriba', () => {
    const items = [
      item('focus', 'focus', { kind: 'gps' }),
      item('normal', 'normal', { kind: 'gps' }),
      item('stale', 'normal', { kind: 'gps', stale: true }),
      item('dimmed', 'dimmed', { kind: 'gps' }),
    ];
    expect(sortForDraw(items).map((i) => i.vehicle.id)).toEqual(['dimmed', 'stale', 'normal', 'focus']);
  });

  it('dentro de un grupo agrupa por color y respeta el orden de llegada', () => {
    const items = [
      item('b1', 'normal', { color: '#bbbbbb' }),
      item('a1', 'normal', { color: '#aaaaaa' }),
      item('b2', 'normal', { color: '#bbbbbb' }),
      item('a2', 'normal', { color: '#aaaaaa' }),
    ];
    expect(sortForDraw(items).map((i) => i.vehicle.id)).toEqual(['a1', 'a2', 'b1', 'b2']);
  });

  it('no modifica el arreglo recibido', () => {
    const items = [item('x', 'focus'), item('y', 'dimmed')];
    sortForDraw(items);
    expect(items.map((i) => i.vehicle.id)).toEqual(['x', 'y']);
  });
});

describe('bearingBucket', () => {
  it('redondea el rumbo a 16 direcciones y respeta la falta de rumbo', () => {
    expect(bearingBucket(0)).toBe(0);
    expect(bearingBucket(11)).toBe(0);
    expect(bearingBucket(12)).toBe(1);
    expect(bearingBucket(90)).toBe(4);
    expect(bearingBucket(359)).toBe(0);
    expect(bearingBucket(-90)).toBe(12);
    expect(bearingBucket(null)).toBeNull();
    expect(bearingBucket(Number.NaN)).toBeNull();
  });
});

describe('claves de sprite', () => {
  const key = (over: Partial<MapVehicle>, diameter: number, theme: 'light' | 'dark' = 'light') =>
    vehicleSpriteKey(vehicle(over), '#0860ab', 3, diameter, theme);

  it('cambia con el estado y el tema; el código solo cuenta si se escribe', () => {
    const states = [key({ kind: 'gps' }, 18), key({ kind: 'gps', stale: true }, 18), key({ kind: 'estimate' }, 18), key({ kind: 'gps' }, 18, 'dark')];
    expect(new Set(states).size).toBe(4);
    expect(key({ code: '10A' }, 28)).not.toBe(key({ code: '10N' }, 28));
    expect(key({ code: '10A' }, 22)).toBe(key({ code: '10N' }, 22));
    expect(key({ mode: 'micro' }, 22)).not.toBe(key({ mode: 'biotren' }, 22));
    expect(key({ mode: 'micro' }, 18)).toBe(key({ mode: 'biotren' }, 18));
  });

  it('todos los códigos de la red a la vista de cerca caben en el caché', () => {
    // 196 sentidos, 17 rumbos: más que las micros que hay en la calle a la vez.
    expect(196 * 17).toBeLessThan(MAX_SPRITES);
  });
});

interface Copy {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Contexto 2D de mentira (las pruebas corren en Node, sin canvas): cada método
 * es un no-op, measureText da 6,6 px por carácter (un ancho fijo, para medir) y
 * drawImage anota dónde se copió cada sprite.
 */
function fakeContext(copies: Copy[] = []): CanvasRenderingContext2D {
  const props: Record<PropertyKey, unknown> = {
    measureText: (text: string) => ({ width: 6.6 * text.length }),
    getTransform: () => ({ a: 1, b: 0 }),
    drawImage: (_image: unknown, x: number, y: number, w: number, h: number) => copies.push({ x, y, w, h }),
  };
  return new Proxy(props, {
    get: (target, prop) => (prop in target ? target[prop] : () => {}),
    set: (target, prop, value) => {
      target[prop] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
}

describe('drawVehicleItems deja en la grilla de toque lo que dibuja', () => {
  beforeAll(() => {
    vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => fakeContext() }) });
  });
  afterAll(() => {
    vi.unstubAllGlobals();
  });

  const at = (id: string, emphasis: DrawItem['emphasis'], x: number, over: Partial<MapVehicle> = {}): DrawItem => ({
    ...item(id, emphasis, over),
    x,
    y: 200,
  });

  function draw(items: DrawItem[], zoom: number, o: { copies?: Copy[]; dense?: boolean; project?: (lat: number, lng: number) => { x: number; y: number } } = {}) {
    const grid = new VehicleHitGrid<MapVehicle>();
    const drawn = drawVehicleItems(
      fakeContext(o.copies),
      sortForDraw(items),
      { lod: lodForZoom(zoom, o.dense), diameter: vehicleDiameterForZoom(zoom), theme: 'light', project: o.project },
      grid,
    );
    return { grid, ...drawn };
  }

  it('la que no cabe se copia chica y se elige igual', () => {
    const copies: Copy[] = [];
    const [a, b] = [at('a', 'normal', 200), at('b', 'normal', 212)];
    const { grid, whole } = draw([a, b], 15, { copies });
    expect(whole.size).toBe(1);
    const widths = copies.map((c) => c.w / 2);
    // La chica primero: así nunca tapa el código de la otra.
    expect(widths).toEqual([vehicleSpriteHalf(MINI_DIAMETER), vehicleSpriteHalf(28)]);
    expect(grid.size).toBe(2);
    const small = whole.has('a') ? b : a;
    expect(grid.nearest(small.x + (small === a ? -4 : 4), 200, HIT_RADIUS_MOUSE_PX)).toBeTruthy();
  });

  it('las atenuadas van bajo todas, también bajo las chicas', () => {
    const copies: Copy[] = [];
    draw([at('tenue', 'dimmed', 400), at('foco', 'focus', 200), at('foco2', 'focus', 208)], 15, { copies });
    expect(copies.map((c) => Math.round(c.x + c.w / 2))).toEqual([400, expect.any(Number), expect.any(Number)]);
    expect(copies[1].w).toBeLessThan(copies[2].w);
  });

  it('con toda la red van chicas, salvo las del recorrido abierto y las con acceso universal, que llevan su símbolo', () => {
    const copies: Copy[] = [];
    const { whole } = draw([at('punto', 'normal', 400), at('foco', 'focus', 200), at('au', 'normal', 300, { kind: 'gps', universalAccess: true })], 12, { copies, dense: true });
    expect([...whole].sort()).toEqual(['au', 'foco']);
    // Tres gotas y el símbolo de la que tiene acceso universal.
    expect(copies).toHaveLength(4);
  });

  it('la estela, solo de cerca y en las de su tamaño', () => {
    const project = (lat: number, lng: number) => ({ x: lng, y: lat });
    const moving = at('mov', 'normal', 200, { kind: 'gps', trail: [[200, 160], [200, 200]] });
    expect(draw([moving], 14, { project }).trails).toBe(1);
    expect(draw([moving], 13, { project }).trails).toBe(0);
    expect(draw([moving, at('encima', 'focus', 206, { kind: 'gps' })], 14, { project }).trails).toBe(0);
  });
});
