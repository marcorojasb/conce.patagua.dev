import { beforeAll, describe, expect, it } from 'vitest';
import { vehicleDotStyle } from '@/components/map/map-paint';
import { MAP_THEME } from '@/lib/map-theme';
import {
  blendViews,
  DAY_VIDEO_CAMERA,
  DAY_VIDEO_COLORS,
  DAY_VIDEO_HEIGHT,
  DAY_VIDEO_RAIL,
  DAY_VIDEO_WIDTH,
  dayVideoCameras,
  dayVideoCloseness,
  dayVideoLayout,
  MAP_LABEL_MAX_HIDDEN,
  paintDayVideoFrame,
  placeDayVideoLabels,
  placeMapLabels,
  type DayVideoFrame,
  type DayVideoLabel,
} from './day-video';
import { SHARE_BASEMAP_CREDIT, SHARE_FORMATS, SHARE_MIN_TEXT, SHARE_TAGLINE, shareFooterHeight } from './share-card';
import { shareMapProjector, shareMapUnprojector } from './share-map';

beforeAll(() => {
  // El lienzo de verdad no existe en node: Path2D solo tiene que poder crearse.
  (globalThis as { Path2D?: unknown }).Path2D ??= class {};
});

interface DrawnText {
  text: string;
  size: number;
  x: number;
  y: number;
}

/** Contexto 2D de mentira: anota cada texto con su cuerpo y mide a 0,55 em por letra. */
function fakeCtx(): { ctx: CanvasRenderingContext2D; texts: DrawnText[] } {
  const texts: DrawnText[] = [];
  const state: Record<string, unknown> = { font: '10px sans-serif' };
  const size = () => Number(/(\d+(?:\.\d+)?)px/.exec(String(state.font))?.[1] ?? 0);
  const ctx = new Proxy(state, {
    get(target, prop: string) {
      if (prop === 'fillText') return (text: string, x: number, y: number) => texts.push({ text, size: size(), x, y });
      if (prop === 'measureText') return (text: string) => ({ width: text.length * size() * 0.55 });
      if (prop === 'createLinearGradient') return () => ({ addColorStop() {} });
      if (prop in target) return target[prop];
      return () => {};
    },
    set(target, prop: string, value) {
      target[prop] = value;
      return true;
    },
  });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, texts };
}

const SAFE_TOP = SHARE_FORMATS.historia.top;
const SAFE_BOTTOM = DAY_VIDEO_HEIGHT - SHARE_FORMATS.historia.bottom;

const FRAME: DayVideoFrame = {
  title: 'Un sábado por la mañana',
  day: 'Sábado 12 dic 2026',
  clock: '05:30',
  micros: 1042,
  phrase: 'De 06:00 a 08:00 se sumaron 378 micros, una cada 19 segundos.',
  series: [
    { t: 0, micros: 3 },
    { t: 3600, micros: 200 },
    { t: 7200, micros: 1042 },
  ],
  now: 3600,
  dots: [{ x: 500, y: 900, trail: [[480, 900], [500, 900]] }],
  source: 'GPS de las micros',
  link: 'conce.patagua.dev',
};

const BACKDROP = { base: {} as CanvasImageSource };

describe('colores', () => {
  it('son los del mapa del visor en tema claro: la micro con GPS sobre la tierra', () => {
    const gps = vehicleDotStyle({ kind: 'gps', stale: false, ink: '#000000', theme: 'light' });
    expect(gps.shape).toBe('square');
    expect(DAY_VIDEO_COLORS.live).toBe(gps.fill);
    expect(DAY_VIDEO_COLORS.border).toBe(gps.stroke);
    expect(DAY_VIDEO_COLORS.live).toBe(MAP_THEME.light.live);
    expect(DAY_VIDEO_COLORS.land).toBe(MAP_THEME.light.land);
  });
});

describe('paintDayVideoFrame', () => {
  it('lleva la marca, el reloj, la cuenta, la frase, el enlace y la fuente con el mapa, sin texto bajo 34 px', () => {
    const { ctx, texts } = fakeCtx();
    const layout = dayVideoLayout();
    paintDayVideoFrame(ctx, FRAME, BACKDROP, layout);
    expect(texts.every((t) => t.size >= SHARE_MIN_TEXT)).toBe(true);
    const all = texts.map((t) => t.text).join(' ');
    expect(all).toContain(SHARE_TAGLINE);
    expect(all).toContain(FRAME.title);
    expect(all).toContain(FRAME.day);
    expect(all).toContain('micros en la calle');
    expect(all).toContain(FRAME.link);
    expect(all).toContain(`Fuente: ${FRAME.source}; ${SHARE_BASEMAP_CREDIT.split(' ')[0]}`);
    expect(all).toContain('OpenStreetMap.');
    // Las cifras grandes van de a una, en celdas del mismo ancho.
    const big = texts.filter((t) => t.y === layout.big.y);
    expect(big.map((t) => t.text).join('')).toBe('05:301.042');
  });

  it('sin el mapa base, la fuente no lo cita', () => {
    const { ctx, texts } = fakeCtx();
    paintDayVideoFrame(ctx, FRAME, null);
    expect(texts.some((t) => t.text.includes('OpenFreeMap'))).toBe(false);
  });

  it('deja los textos dentro de los márgenes seguros de una historia y abajo libre el lado de los botones de un reel', () => {
    const { ctx, texts } = fakeCtx();
    const layout = dayVideoLayout();
    paintDayVideoFrame(ctx, FRAME, BACKDROP, layout);
    for (const t of texts) {
      expect(t.y).toBeGreaterThanOrEqual(SAFE_TOP);
      expect(t.y + t.size).toBeLessThanOrEqual(SAFE_BOTTOM);
    }
    const below = texts.filter((t) => t.y > layout.bottomPanel);
    expect(below.length).toBeGreaterThan(3);
    for (const t of below) expect(t.x + t.text.length * t.size * 0.55).toBeLessThanOrEqual(DAY_VIDEO_WIDTH - DAY_VIDEO_RAIL + 0.5);
  });

  it('no dibuja sin fuente ni con una frase que no cabe entera en dos renglones', () => {
    const { ctx } = fakeCtx();
    expect(() => paintDayVideoFrame(ctx, { ...FRAME, source: ' ' }, BACKDROP)).toThrow(/fuente/);
    expect(() => paintDayVideoFrame(ctx, { ...FRAME, phrase: FRAME.phrase.repeat(3) }, BACKDROP)).toThrow(/no cabe/);
  });
});

describe('dayVideoLayout', () => {
  it('deja el mapa entre el panel de arriba y el de abajo, y la curva sobre el pie', () => {
    const layout = dayVideoLayout();
    expect(layout.stage.bottom - layout.stage.top).toBeGreaterThan(400);
    expect(layout.topPanel).toBeLessThan(layout.stage.top);
    expect(layout.bottomPanel).toBeGreaterThan(layout.stage.bottom);
    expect(layout.chart.y + layout.chart.h).toBeLessThan(SAFE_BOTTOM - shareFooterHeight(true));
    expect(layout.chart.x + layout.chart.w).toBe(DAY_VIDEO_WIDTH - DAY_VIDEO_RAIL);
    // Sin enlace, el pie es más bajo y el mapa más alto.
    expect(dayVideoLayout(false).bottomPanel).toBeGreaterThan(layout.bottomPanel);
  });
});

describe('la cámara', () => {
  it('empieza con la red entera, se acerca mientras se llena y vuelve a alejarse al final', () => {
    expect(dayVideoCloseness(0)).toBe(0);
    expect(dayVideoCloseness(DAY_VIDEO_CAMERA.in[0])).toBe(0);
    expect(dayVideoCloseness(DAY_VIDEO_CAMERA.in[1])).toBe(1);
    expect(dayVideoCloseness(0.6)).toBe(1);
    expect(dayVideoCloseness(DAY_VIDEO_CAMERA.out[1])).toBe(0);
    expect(dayVideoCloseness(1)).toBe(0);
    const ks = Array.from({ length: 101 }, (_, i) => i / 100);
    for (let i = 1; i < ks.length; i++) {
      const step = dayVideoCloseness(ks[i]) - dayVideoCloseness(ks[i - 1]);
      if (ks[i] <= DAY_VIDEO_CAMERA.out[0]) expect(step).toBeGreaterThanOrEqual(0);
      else expect(step).toBeLessThanOrEqual(0);
    }
  });

  const far = { center: [-73.06, -36.85] as const, zoom: 8.8, width: 324, height: 576, pixelRatio: 10 / 3 };
  const near = { ...far, center: [-73.05, -36.83] as const, zoom: 10.3 };

  it('va de la cámara de lejos a la de cerca con el zoom parejo', () => {
    expect(blendViews(far, near, 0).zoom).toBeCloseTo(far.zoom, 9);
    expect(blendViews(far, near, 0.5).zoom).toBeCloseTo((far.zoom + near.zoom) / 2, 9);
    const end = blendViews(far, near, 1);
    expect(end.zoom).toBeCloseTo(near.zoom, 9);
    expect(end.center[0]).toBeCloseTo(near.center[0], 9);
    expect(end.center[1]).toBeCloseTo(near.center[1], 9);
  });

  it('se acerca a un punto que no se mueve en la pantalla, así nada resbala de lado', () => {
    // El punto que queda en el mismo lugar con las dos cámaras.
    const toNear = (p: readonly [number, number]) => shareMapUnprojector(near)(shareMapProjector(far)(p));
    let fixed: readonly [number, number] = [far.center[1], far.center[0]];
    for (let i = 0; i < 60; i++) fixed = toNear(fixed);
    const [x0, y0] = shareMapProjector(far)(fixed);
    for (const t of [0.25, 0.5, 0.75]) {
      const [x, y] = shareMapProjector(blendViews(far, near, t))(fixed);
      expect(x).toBeCloseTo(x0, 6);
      expect(y).toBeCloseTo(y0, 6);
    }
  });

  /** Posiciones de prueba: muchas juntas en el centro de Concepción y otras repartidas de Tomé a Lota. */
  function positions(): Array<[number, number]> {
    let seed = 7;
    const random = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    const out: Array<[number, number]> = [];
    for (let i = 0; i < 600; i++) out.push([-36.827 + (random() - 0.5) * 0.004, -73.05 + (random() - 0.5) * 0.004]);
    for (let i = 0; i < 400; i++) out.push([-37.09 + random() * 0.47, -73.16 + random() * 0.21]);
    return out;
  }

  it('encuadra de lejos casi toda la red y de cerca donde más se juntan las micros, entre los dos paneles', () => {
    const layout = dayVideoLayout();
    const { far: wide, near: close, focus } = dayVideoCameras(positions(), layout);
    expect(close.zoom).toBeGreaterThan(wide.zoom);
    expect(Math.hypot((focus[0] + 36.827) * 111_320, (focus[1] + 73.05) * 89_000)).toBeLessThan(300);
    const [, y] = shareMapProjector(close)([-36.827, -73.05]);
    expect(y).toBeGreaterThan(layout.topPanel);
    expect(y).toBeLessThan(layout.bottomPanel);
    const [, top] = shareMapProjector(wide)([-36.7, -73.05]);
    const [, bottom] = shareMapProjector(wide)([-37.01, -73.05]);
    expect(top).toBeGreaterThanOrEqual(layout.topPanel - 1);
    expect(bottom).toBeLessThanOrEqual(layout.bottomPanel + 1);
    expect(() => dayVideoCameras([], layout)).toThrow();
  });
});

describe('placeDayVideoLabels', () => {
  it('pone las ciudades primero, sin tocarse ni salir del mapa entre los paneles', () => {
    const { ctx } = fakeCtx();
    const layout = dayVideoLayout();
    const mid = (layout.stage.top + layout.stage.bottom) / 2;
    // De [lat, lng] a px: lat como la fila y lng como la columna, ya en px.
    const project = ([lat, lng]: readonly [number, number]) => [lng, lat] as const;
    const labels = placeDayVideoLabels(
      ctx,
      [
        { name: 'Penco', kind: 'town', at: [mid, 560] },
        { name: 'Concepción', kind: 'city', at: [mid, 540] },
        { name: 'Lota', kind: 'town', at: [layout.stage.bottom + 10, 540] },
        { name: 'Lomas Coloradas', kind: 'neighbourhood', at: [mid - 200, 300] },
        { name: 'Tomé', kind: 'town', at: [mid - 150, 900] },
      ],
      project,
      layout,
    );
    expect(labels.map((l) => l.text)).toEqual(['Concepción', 'Tomé']);
    expect(labels.every((l) => l.size >= SHARE_MIN_TEXT)).toBe(true);
  });
});

describe('placeMapLabels', () => {
  const bounds = { left: 0, top: 0, right: 1000, bottom: 800 };
  // De [lat, lng] a px: lat como la fila y lng como la columna, ya en px.
  const project = ([lat, lng]: readonly [number, number]) => [lng, lat] as const;
  /** Un montón de micros alrededor de un punto, en un cuadrado de `half` px por lado desde el centro. */
  const crowd = (x: number, y: number, half: number) => {
    const out: Array<[number, number]> = [];
    for (let dx = -half; dx <= half; dx += 6) for (let dy = -half; dy <= half; dy += 6) out.push([x + dx, y + dy]);
    return out;
  };
  const hidden = (label: DayVideoLabel, points: ReadonlyArray<readonly [number, number]>) => {
    const w = label.text.length * label.size * 0.55;
    return points.filter(([x, y]) => Math.abs(x - label.x) < w / 2 && Math.abs(y - label.y) < label.size / 2).length;
  };

  it('centra el nombre en su lugar si no tapa micros y, si tapa, lo corre a un lado con un punto en el lugar', () => {
    const { ctx } = fakeCtx();
    const places = [{ name: 'Concepción', kind: 'city' as const, at: [400, 500] as [number, number] }];
    expect(placeMapLabels(ctx, places, project, bounds, { avoid: [] })[0]).toMatchObject({ x: 500, y: 400, spot: { side: 'center' } });
    const dots = crowd(500, 400, 8);
    const [label] = placeMapLabels(ctx, places, project, bounds, { avoid: dots });
    expect(label.spot).toEqual({ side: 'right', gap: 10 });
    expect(label.mark).toEqual([500, 400]);
    expect(label.leader).toBeUndefined();
    expect(hidden(label, dots)).toBeLessThanOrEqual(Math.floor(dots.length * MAP_LABEL_MAX_HIDDEN));
  });

  it('si al lado también tapa, lo aleja con una raya hasta el punto, y si no hay dónde, no lo pone', () => {
    const { ctx } = fakeCtx();
    const places = [{ name: 'Concepción', kind: 'city' as const, at: [400, 500] as [number, number] }];
    const dots = crowd(500, 400, 90);
    const [label] = placeMapLabels(ctx, places, project, bounds, { avoid: dots });
    expect(label.spot.gap).toBeGreaterThan(10);
    // La raya sale del borde del punto y llega al nombre.
    const [start, end] = label.leader!;
    expect(Math.hypot(start[0] - 500, start[1] - 400)).toBeCloseTo(9, 9);
    expect(Math.hypot(end[0] - label.x, end[1] - label.y)).toBeLessThan(Math.hypot(start[0] - label.x, start[1] - label.y));
    expect(hidden(label, dots)).toBeLessThanOrEqual(Math.floor(dots.length * MAP_LABEL_MAX_HIDDEN));
    expect(placeMapLabels(ctx, places, project, bounds, { avoid: crowd(500, 400, 400) })).toEqual([]);
  });

  it('no deja un nombre más cerca del punto de otro lugar que del suyo', () => {
    const { ctx } = fakeCtx();
    // A la derecha de Hualpén, donde iría su nombre, está el punto de Talcahuano (sin nombre: lo tapan las micros).
    const places = [
      { name: 'Talcahuano', kind: 'city' as const, at: [400, 640] as [number, number] },
      { name: 'Hualpén', kind: 'town' as const, at: [400, 500] as [number, number] },
    ];
    const dots = [...crowd(500, 400, 20), ...crowd(640, 400, 60)];
    const labels = placeMapLabels(ctx, places, project, bounds, { avoid: dots });
    const hualpen = labels.find((l) => l.text === 'Hualpén')!;
    expect(hualpen.spot.side).not.toBe('right');
  });

  it('pone las bahías solo centradas en su punto, en cursiva del agua', () => {
    const { ctx } = fakeCtx();
    const bay = { name: 'Bahía de Concepción', kind: 'bay' as const, at: [200, 500] as [number, number] };
    expect(placeMapLabels(ctx, [bay], project, bounds, { avoid: [] })[0]).toMatchObject({ x: 500, y: 200, water: true, spot: { side: 'center' } });
    expect(placeMapLabels(ctx, [bay], project, bounds, { avoid: crowd(500, 200, 30) })).toEqual([]);
  });

  it('con los lugares ya elegidos, pone solo esos y donde se eligieron, aunque tapen', () => {
    const { ctx } = fakeCtx();
    const places = [
      { name: 'Concepción', kind: 'city' as const, at: [400, 500] as [number, number] },
      { name: 'Penco', kind: 'town' as const, at: [200, 700] as [number, number] },
    ];
    const spots = new Map([['Concepción', { side: 'left', gap: 48 }] as const]);
    const labels = placeMapLabels(ctx, places, project, bounds, { spots, avoid: crowd(300, 400, 100) });
    expect(labels.map((l) => [l.text, l.spot.side, l.spot.gap])).toEqual([['Concepción', 'left', 48]]);
    expect(labels[0].x).toBeLessThan(500);
    expect(labels[0].leader).toBeDefined();
  });
});
