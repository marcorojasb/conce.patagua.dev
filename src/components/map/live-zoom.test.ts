// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import L from 'leaflet';
import { centerAlong, FramePace, installLiveZoom, LiveCanvas } from '@/components/map/live-zoom';
import { asCtx, RecordingContext } from '@/components/map/recording-context.fixtures';

/** Dónde cae en la pantalla un punto fijo del suelo (px del zoom 0), con el centro del mapa en (0, 0). */
const onScreen = (ground: L.Point, center: L.Point, zoomScale: number) => ground.subtract(center).multiplyBy(zoomScale);

describe('centerAlong', () => {
  const from = L.point(100, 60);
  const startScale = 2 ** 14;

  it('el punto bajo los dedos no se mueve en todo el camino', () => {
    for (const endScale of [2, 0.5, 2 ** 0.25]) {
      const fingers = L.point(100.004, 60.002);
      const start = onScreen(fingers, from, startScale);
      // El centro de llegada que deja a `fingers` en el mismo lugar de la pantalla.
      const to = fingers.subtract(start.divideBy(startScale * endScale));
      for (const progress of [0, 0.2, 0.5, 0.9, 1]) {
        const scale = endScale ** progress;
        const at = onScreen(fingers, centerAlong(from, to, scale, endScale, progress), startScale * scale);
        expect(at.x).toBeCloseTo(start.x, 3);
        expect(at.y).toBeCloseTo(start.y, 3);
      }
    }
  });

  it('parte en el centro de antes y termina en el pedido', () => {
    const to = L.point(100.01, 59.99);
    expect(centerAlong(from, to, 1, 4, 0)).toMatchObject({ x: from.x, y: from.y });
    const end = centerAlong(from, to, 4, 4, 1);
    expect(end.x).toBeCloseTo(to.x, 9);
    expect(end.y).toBeCloseTo(to.y, 9);
  });

  it('sin cambio de zoom va derecho de uno a otro', () => {
    const half = centerAlong(from, L.point(102, 60), 1, 1, 0.5);
    expect(half.x).toBeCloseTo(101, 9);
    expect(half.y).toBe(60);
  });
});

describe('FramePace', () => {
  let frames: FrameRequestCallback[] = [];
  beforeEach(() => {
    frames = [];
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  /** El cuadro siguiente llega a esa hora. */
  const nextFrame = (now: number) => {
    for (const cb of frames.splice(0)) cb(now);
  };

  it('si dibujar es barato, en todos los cuadros', () => {
    const pace = new FramePace();
    pace.begin(0);
    for (let t = 0; t < 160; t += 16) {
      expect(pace.ready(t)).toBe(true);
      pace.drew(t, t + 4);
      nextFrame(t + 16);
    }
  });

  it('un dibujo caro espera más de lo que costó y dice cuánto falta', () => {
    const pace = new FramePace();
    pace.drew(0, 20);
    expect(pace.ready(40)).toBe(false);
    expect(pace.wait(40)).toBe(10);
    expect(pace.ready(50)).toBe(true);
    expect(pace.wait(60)).toBe(0);
    // Un gesto nuevo parte estirando.
    pace.begin(1_000);
    expect(pace.ready(1_016)).toBe(false);
    expect(pace.ready(1_030)).toBe(true);
  });

  it('uno que traba el mapa no se repite en un zoom con botón; con los dedos puestos, cuatro veces por segundo', () => {
    for (const cost of [30, 64, 90, 400]) {
      const pace = new FramePace();
      pace.drew(0, cost);
      pace.begin(1_000);
      expect(pace.ready(1_249)).toBe(false);
      expect(pace.ready(1_250)).toBe(true);
    }
  });

  it('cuenta también el cuadro que llega tarde: el dibujo era barato, pintarlo no', () => {
    const pace = new FramePace();
    pace.drew(0, 3);
    nextFrame(63);
    expect(pace.ready(64)).toBe(false);
  });

  it('si recién dibujó el mapa base, el atraso es suyo', () => {
    const basemap = new FramePace();
    const lines = new FramePace({ suspect: basemap });
    basemap.drew(0, 2);
    lines.drew(2, 5);
    nextFrame(65);
    expect(basemap.ready(66)).toBe(false);
    expect(lines.ready(66)).toBe(true);
  });

  it('con lateFrames: false solo cuenta el dibujo', () => {
    const vehicles = new FramePace({ lateFrames: false });
    vehicles.drew(0, 3);
    expect(frames).toHaveLength(0);
    expect(vehicles.ready(16)).toBe(true);
  });
});

describe('installLiveZoom', () => {
  let frames: FrameRequestCallback[] = [];
  beforeEach(() => {
    frames = [];
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb));
    vi.stubGlobal('cancelAnimationFrame', () => {});
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.replaceChildren();
  });

  it('con teselas (el mapa base sin WebGL) llega al zoom pedido y pide las de llegada', () => {
    const box = document.body.appendChild(document.createElement('div'));
    Object.defineProperties(box, { clientWidth: { value: 390 }, clientHeight: { value: 700 } });
    const map = L.map(box, { center: [-36.82, -73.05], zoom: 13, fadeAnimation: false });
    const asked: number[] = [];
    const Tiles = L.GridLayer.extend({
      createTile(at: L.Coords) {
        asked.push(at.z);
        return document.createElement('div');
      },
    }) as unknown as new () => L.GridLayer;
    new Tiles().addTo(map);
    const remove = installLiveZoom(map, () => false);
    asked.length = 0;
    const zooms: number[] = [];
    map.on('zoom', () => zooms.push(map.getZoom()));
    (map as unknown as { _animateZoom(center: L.LatLng, zoom: number, start: boolean): void })._animateZoom(L.latLng(-36.83, -73.04), 15, true);
    for (let now = 1_000; frames.length > 0; now += 50) for (const cb of frames.splice(0)) cb(now);
    // Cuadro a cuadro y siempre hacia adentro, hasta el nivel pedido.
    expect(zooms.length).toBeGreaterThan(3);
    expect(zooms).toEqual([...zooms].sort((a, b) => a - b));
    expect(map.getZoom()).toBe(15);
    expect(asked).toContain(15);
    remove();
    map.remove();
  });
});

describe('LiveCanvas: un punto con su forma', () => {
  const updateCircle = (LiveCanvas.prototype as unknown as { _updateCircle(this: unknown, layer: unknown): void })._updateCircle;

  it('a mitad del gesto lo traza donde va en ese cuadro y de su tamaño, con la forma de `_traceShape`', () => {
    const traced: Array<{ x: number; y: number; radius: number }> = [];
    const fillStroke = vi.fn();
    const point = L.point(100, 50);
    const layer = {
      options: {},
      _point: point,
      _radius: 4,
      _empty: () => false,
      _traceShape: (_ctx: CanvasRenderingContext2D, p: L.Point, radius: number) => traced.push({ x: p.x, y: p.y, radius }),
    };
    const renderer = {
      _map: { getZoom: () => 15.5 },
      _live: { scale: 2, x: 10, y: 5 },
      _drawing: true,
      _ctx: asCtx(new RecordingContext()),
      _fillStroke: fillStroke,
    };
    updateCircle.call(renderer, layer);
    expect(traced).toEqual([{ x: 210, y: 105, radius: 4 }]);
    expect(fillStroke).toHaveBeenCalledOnce();
    // Lo proyectado queda como estaba para el próximo cuadro.
    expect(layer._point).toBe(point);
    expect(layer._radius).toBe(4);

    // Fuera de un gesto, donde se proyectó.
    renderer._live = null as unknown as typeof renderer._live;
    updateCircle.call(renderer, layer);
    expect(traced[1]).toEqual({ x: 100, y: 50, radius: 4 });
  });
});
