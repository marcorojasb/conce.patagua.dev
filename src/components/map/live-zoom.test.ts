// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import L from 'leaflet';
import { centerAlong, FramePace } from '@/components/map/live-zoom';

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
    pace.drew(0, 40);
    expect(pace.ready(56)).toBe(false);
    expect(pace.wait(56)).toBe(44);
    expect(pace.ready(100)).toBe(true);
    expect(pace.wait(120)).toBe(0);
    // Un gesto nuevo parte estirando: un botón de zoom entero cabe en esa espera.
    pace.begin(1_000);
    expect(pace.ready(1_016)).toBe(false);
    expect(pace.ready(1_060)).toBe(true);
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
