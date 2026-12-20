import { describe, expect, it } from 'vitest';
import {
  drawingObstacles,
  fitShareMap,
  keepWholeLabels,
  labelAnchor,
  labelAnchors,
  shareMapBounds,
  shareMapProjector,
  shareMapUnprojector,
  type LabelAnchorOptions,
  type ShareMapView,
} from './share-map';
import type { SharePoint } from './share-card';

// Plaza de la Independencia y alrededores, [lat, lng].
const PLAZA: SharePoint = [-36.8269, -73.0503];
const POINTS: SharePoint[] = [
  [-36.8241, -73.0532],
  [-36.8269, -73.0503],
  [-36.8297, -73.0461],
];

describe('cámara del mapa de calles', () => {
  const view: ShareMapView = { center: [PLAZA[1], PLAZA[0]], zoom: 15, width: 288, height: 150, pixelRatio: 3.25 };

  it('el centro cae al medio de la imagen; el este a la derecha y el norte arriba', () => {
    const project = shareMapProjector(view);
    const [x, y] = project(PLAZA);
    expect(x).toBeCloseTo((288 * 3.25) / 2, 6);
    expect(y).toBeCloseTo((150 * 3.25) / 2, 6);
    expect(project([PLAZA[0], PLAZA[1] + 0.001])[0]).toBeGreaterThan(x);
    expect(project([PLAZA[0] + 0.001, PLAZA[1]])[1]).toBeLessThan(y);
  });

  it('a zoom 15, 512 px CSS por tesela: un grado de longitud mide lo que dice Web Mercator', () => {
    const project = shareMapProjector(view);
    const dx = project([PLAZA[0], PLAZA[1] + 1])[0] - project(PLAZA)[0];
    expect(dx).toBeCloseTo((512 * 2 ** 15 * 3.25) / 360, 3);
  });

  it('de px de la imagen a [lat, lng] y de vuelta', () => {
    const project = shareMapProjector(view);
    const unproject = shareMapUnprojector(view);
    for (const p of POINTS) {
      const [lat, lng] = unproject(project(p));
      expect(lat).toBeCloseTo(p[0], 9);
      expect(lng).toBeCloseTo(p[1], 9);
    }
    const [x, y] = project(unproject([12.5, 400]));
    expect(x).toBeCloseTo(12.5, 6);
    expect(y).toBeCloseTo(400, 6);
  });

  it('lo que cubre la imagen vuelve a sus esquinas', () => {
    const [south, west, north, east] = shareMapBounds(view);
    const project = shareMapProjector(view);
    const [x0, y0] = project([north, west]);
    const [x1, y1] = project([south, east]);
    expect(x0).toBeCloseTo(0, 6);
    expect(y0).toBeCloseTo(0, 6);
    expect(x1).toBeCloseTo(288 * 3.25, 6);
    expect(y1).toBeCloseTo(150 * 3.25, 6);
  });
});

describe('fitShareMap', () => {
  const fit = { pixelRatio: 3.25, padding: { top: 72, right: 72, bottom: 160, left: 72 }, minZoom: 12, maxZoom: 16.5 };

  it('tamaño CSS entero y la densidad justa para el ancho pedido', () => {
    const view = fitShareMap(POINTS, 936, 480, fit);
    expect(Number.isInteger(view.width)).toBe(true);
    expect(Number.isInteger(view.height)).toBe(true);
    expect(view.width * view.pixelRatio).toBeCloseTo(936, 6);
    expect(Math.abs(view.height * view.pixelRatio - 480)).toBeLessThan(view.pixelRatio);
  });

  it('todos los puntos quedan dentro de los márgenes, centrados en lo que queda', () => {
    const view = fitShareMap(POINTS, 936, 480, fit);
    const project = shareMapProjector(view);
    const xs = POINTS.map((p) => project(p)[0]);
    const ys = POINTS.map((p) => project(p)[1]);
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(72 - 1e-6);
    expect(Math.max(...xs)).toBeLessThanOrEqual(936 - 72 + 1e-6);
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(72 - 1e-6);
    expect(Math.max(...ys)).toBeLessThanOrEqual(view.height * view.pixelRatio - 160 + 1e-6);
    // Lo que no limita queda al medio de su lado.
    const midX = (Math.min(...xs) + Math.max(...xs)) / 2;
    const midY = (Math.min(...ys) + Math.max(...ys)) / 2;
    expect(midX).toBeCloseTo(72 + (936 - 144) / 2, 3);
    expect(midY).toBeCloseTo(72 + (view.height * view.pixelRatio - 72 - 160) / 2, 3);
  });

  it('un punto solo o puntos muy juntos se miran a lo más cerca; muy lejos, a lo más lejos', () => {
    expect(fitShareMap([PLAZA], 936, 480, fit).zoom).toBe(16.5);
    expect(fitShareMap([PLAZA, [-36.6, -72.8]], 936, 480, fit).zoom).toBe(12);
  });

  it('sin puntos no hay encuadre', () => {
    expect(() => fitShareMap([], 936, 480, fit)).toThrow();
  });

  describe('con algo encima del mapa (la leyenda)', () => {
    const plain = { pixelRatio: 3.25, padding: 56, minZoom: 12, maxZoom: 16.5 };
    // La leyenda abajo a la izquierda: 560 × 70 px, a 24 del borde.
    const legend = { x: 24, y: 480 - 24 - 70, w: 560, h: 70 };
    const inside = (view: ShareMapView, points: readonly SharePoint[], margin: number) =>
      points.filter((p) => {
        const [x, y] = shareMapProjector(view)(p);
        return x > legend.x - margin && x < legend.x + legend.w + margin && y > legend.y - margin && y < legend.y + legend.h + margin;
      });
    // Un trecho de norte a sur, como el de Paicaví: cabe al lado de la leyenda.
    const vertical: SharePoint[] = [
      [-36.809, -73.0513],
      [-36.8111, -73.05],
      [-36.8133, -73.0486],
      [-36.8156, -73.0471],
    ];

    it('ningún punto queda bajo ella, con su margen', () => {
      for (const points of [POINTS, vertical]) {
        const view = fitShareMap(points, 936, 480, { ...plain, avoid: legend, avoidMargin: 40 });
        expect(inside(view, points, 40)).toEqual([]);
      }
    });

    it('si el dibujo cabe al lado, se mira tan cerca como sin ella, corrido', () => {
      const free = fitShareMap(vertical, 936, 480, plain);
      const view = fitShareMap(vertical, 936, 480, { ...plain, avoid: legend, avoidMargin: 40 });
      expect(view.zoom).toBeCloseTo(free.zoom, 6);
      // Y más cerca que dejándole todo el alto de la leyenda abajo.
      const below = fitShareMap(vertical, 936, 480, { ...plain, padding: { top: 56, right: 56, bottom: 480 - legend.y + 40, left: 56 } });
      expect(view.zoom).toBeGreaterThan(below.zoom);
    });

    it('si no cabe al lado, se corre hacia arriba o se aleja lo justo', () => {
      const wide: SharePoint[] = [
        [-36.8269, -73.06],
        [-36.8269, -73.04],
      ];
      const view = fitShareMap(wide, 936, 480, { ...plain, avoid: legend, avoidMargin: 40 });
      expect(inside(view, wide, 40)).toEqual([]);
      for (const p of wide) {
        const [x, y] = shareMapProjector(view)(p);
        expect(x).toBeGreaterThanOrEqual(56 - 1e-6);
        expect(x).toBeLessThanOrEqual(936 - 56 + 1e-6);
        expect(y).toBeGreaterThanOrEqual(56 - 1e-6);
      }
    });
  });
});

describe('lo que dibuja la pieza, para que los rótulos del mapa base no lo pisen', () => {
  const view: ShareMapView = { center: [PLAZA[1], PLAZA[0]], zoom: 15, width: 288, height: 150, pixelRatio: 3.25 };
  const project = shareMapProjector(view);
  const W = 288 * 3.25;
  const H = 150 * 3.25;
  /** Si el punto (px de la imagen) cae en algún cuadrado. */
  const inside = (obstacles: ReturnType<typeof drawingObstacles>, x: number, y: number) =>
    obstacles.some((o) => {
      const [cx, cy] = project(o.at);
      const half = (o.size * view.pixelRatio) / 2;
      return Math.abs(x - cx) <= half + 1e-6 && Math.abs(y - cy) <= half + 1e-6;
    });

  it('a lo largo de cada línea, cuadrados de su ancho: la cubren de punta a punta y de borde a borde, también en diagonal', () => {
    const line: SharePoint[] = [POINTS[0], POINTS[2]];
    const obstacles = drawingObstacles(view, { lines: [line], lineWidth: 34, dots: [], dotRadius: 0 });
    expect(obstacles.length).toBeGreaterThan(2);
    for (const o of obstacles) expect(o.size).toBeCloseTo(34 / 3.25, 9);
    const [a, b] = line.map(project);
    for (let t = 0; t <= 1; t += 0.01) {
      const x = a[0] + (b[0] - a[0]) * t;
      const y = a[1] + (b[1] - a[1]) * t;
      if (x < 0 || y < 0 || x > W || y > H) continue;
      // La línea y su ancho: el centro y los dos bordes.
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const [nx, ny] = [-(b[1] - a[1]) / len, (b[0] - a[0]) / len];
      for (const side of [-1, 0, 1]) expect(inside(obstacles, x + nx * 16 * side, y + ny * 16 * side), `${t} ${side}`).toBe(true);
    }
  });

  it('un cuadrado por punto, del ancho del punto; y los que llenan la leyenda', () => {
    const legend = { x: 40, y: 300, w: 400, h: 120 };
    const obstacles = drawingObstacles(view, { lines: [], lineWidth: 34, dots: [PLAZA], dotRadius: 20 }, [legend]);
    const dot = obstacles.find((o) => Math.abs(o.size - 40 / 3.25) < 1e-9)!;
    expect(project(dot.at)[0]).toBeCloseTo(W / 2, 6);
    expect(project(dot.at)[1]).toBeCloseTo(H / 2, 6);
    for (let x = legend.x; x <= legend.x + legend.w; x += 10) {
      for (let y = legend.y; y <= legend.y + legend.h; y += 10) expect(inside(obstacles, x, y), `${x} ${y}`).toBe(true);
    }
    // Nada fuera de la leyenda y el punto.
    expect(inside(obstacles, legend.x + legend.w + 10, legend.y + 10)).toBe(false);
  });

  it('solo los que caen en la imagen', () => {
    const far: SharePoint = [PLAZA[0] - 0.05, PLAZA[1]];
    const obstacles = drawingObstacles(view, { lines: [[far, [far[0] - 0.01, far[1]]]], lineWidth: 34, dots: [far], dotRadius: 20 });
    expect(obstacles).toEqual([]);
    expect(drawingObstacles(view)).toEqual([]);
  });
});

describe('keepWholeLabels', () => {
  const W = 200;
  const H = 120;
  /** Una imagen transparente con manchas pintadas: [x, y, ancho, alto]. */
  function image(blobs: Array<[number, number, number, number]>): Uint8ClampedArray {
    const rgba = new Uint8ClampedArray(W * H * 4);
    for (const [bx, by, bw, bh] of blobs) {
      for (let y = by; y < by + bh; y++) for (let x = bx; x < bx + bw; x++) rgba.set([60, 60, 60, 255], (y * W + x) * 4);
    }
    return rgba;
  }
  const painted = (rgba: Uint8ClampedArray, x: number, y: number) => rgba[(y * W + x) * 4 + 3] > 0;

  it('deja los rótulos enteros y borra el que toca el borde', () => {
    const rgba = image([
      [80, 50, 30, 10],
      [0, 20, 25, 10],
    ]);
    expect(keepWholeLabels(rgba, W, H)).toBe(1);
    expect(painted(rgba, 90, 55)).toBe(true);
    expect(painted(rgba, 10, 25)).toBe(false);
  });

  it('las palabras de un mismo nombre van juntas: si una toca el borde, sale el nombre entero', () => {
    // «Camino» lejos del borde y «a Penco» tocándolo, a 8 px: un rótulo.
    const rgba = image([
      [140, 60, 40, 10],
      [188, 60, 12, 10],
    ]);
    expect(keepWholeLabels(rgba, W, H, { gap: 12 })).toBe(1);
    expect(painted(rgba, 150, 65)).toBe(false);
    // A 30 px son dos rótulos: sale solo el del borde.
    const apart = image([
      [130, 60, 28, 10],
      [188, 60, 12, 10],
    ]);
    expect(keepWholeLabels(apart, W, H, { gap: 12 })).toBe(1);
    expect(painted(apart, 140, 65)).toBe(true);
  });

  it('borra lo que queda debajo de la leyenda, aunque sea en parte', () => {
    const rgba = image([
      [20, 90, 40, 10],
      [100, 20, 30, 10],
    ]);
    expect(keepWholeLabels(rgba, W, H, { covered: [{ x: 0, y: 95, w: 80, h: 25 }] })).toBe(1);
    expect(painted(rgba, 30, 92)).toBe(false);
    expect(painted(rgba, 110, 25)).toBe(true);
  });

  it('borra lo que sale de una esquina redondeada', () => {
    const rgba = image([[4, 4, 10, 8]]);
    expect(keepWholeLabels(rgba, W, H, { radius: 24 })).toBe(1);
    const inside = image([[30, 30, 10, 8]]);
    expect(keepWholeLabels(inside, W, H, { radius: 24 })).toBe(0);
    expect(painted(inside, 32, 32)).toBe(true);
  });

  it('una imagen vacía queda igual', () => {
    const rgba = image([]);
    expect(keepWholeLabels(rgba, W, H)).toBe(0);
    expect(rgba.every((v) => v === 0)).toBe(true);
  });
});

describe('dónde va el nombre de una calle', () => {
  // Una imagen de 936 × 487,5 px alrededor de la plaza.
  const view: ShareMapView = { center: [PLAZA[1], PLAZA[0]], zoom: 15, width: 288, height: 150, pixelRatio: 3.25 };
  const W = 288 * 3.25;
  const H = 150 * 3.25;
  /** De px de la imagen a [lat, lng], con Web Mercator. */
  const unproject = (x: number, y: number): SharePoint => {
    const [south, west, north, east] = shareMapBounds(view);
    const merc = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
    const m = merc(north) + ((merc(south) - merc(north)) * y) / H;
    return [((2 * Math.atan(Math.exp(m)) - Math.PI / 2) * 180) / Math.PI, west + ((east - west) * x) / W];
  };
  const line = (...xy: Array<[number, number]>) => xy.map(([x, y]) => unproject(x, y));
  const options: LabelAnchorOptions = { textLength: 300, textHeight: 40, offset: 45, margin: 16 };
  const toPx = (p: SharePoint) => shareMapProjector(view)(p);

  it('en una calle recta: girado como ella, arriba de la línea, al medio y con la caja dentro de la imagen', () => {
    const anchor = labelAnchor(line([100, 300], [836, 300]), view, options)!;
    expect(anchor.angle).toBeCloseTo(0, 3);
    expect(anchor.side).toBe(1);
    const [x, y] = toPx(anchor.at);
    expect(x).toBeCloseTo(468, -1);
    expect(y).toBeCloseTo(300, 3);
    for (const [bx, by] of anchor.box) {
      expect(bx).toBeGreaterThanOrEqual(16);
      expect(bx).toBeLessThanOrEqual(W - 16);
      expect(by).toBeLessThan(300);
    }
  });

  it('siempre legible: la misma calle en el otro sentido da el mismo giro; subiendo a la derecha, giro negativo', () => {
    const up = labelAnchor(line([150, 450], [750, 50]), view, options)!;
    const down = labelAnchor(line([750, 50], [150, 450]), view, options)!;
    expect(up.angle).toBeLessThan(0);
    expect(up.angle).toBeGreaterThan(-90);
    expect(down.angle).toBeCloseTo(up.angle, 3);
  });

  it('si arriba está cubierto, va abajo de la línea', () => {
    const anchor = labelAnchor(line([100, 300], [836, 300]), view, { ...options, covered: [{ x: 0, y: 200, w: W, h: 90 }] })!;
    expect(anchor.side).toBe(-1);
    for (const [, by] of anchor.box) expect(by).toBeGreaterThan(300);
  });

  it('no tapa un punto dibujado ni se monta en otro nombre', () => {
    const path = line([100, 300], [836, 300]);
    const dot = unproject(468, 255);
    const anchor = labelAnchor(path, view, { ...options, drawn: { lines: [], lineWidth: 0, dots: [dot], dotRadius: 20 } })!;
    const [x] = toPx(anchor.at);
    expect(anchor.side === -1 || Math.abs(x - 468) > 150 + 20).toBe(true);
    const other = labelAnchor(path, view, { ...options, avoid: [anchor.box] })!;
    expect(other.side !== anchor.side || Math.abs(toPx(other.at)[0] - x) >= 300).toBe(true);
  });

  it('cruza las menos líneas dibujadas que se pueda', () => {
    // Una línea dibujada atraviesa el medio de la calle: el nombre se corre a un lado.
    const cross = line([468, 0], [468, 487]);
    const anchor = labelAnchor(line([60, 300], [876, 300]), view, { ...options, drawn: { lines: [cross], lineWidth: 30, dots: [], dotRadius: 0 } })!;
    expect(anchor.crossings).toBe(0);
    const [x] = toPx(anchor.at);
    expect(Math.abs(x - 468)).toBeGreaterThan(150 + 15);
  });

  it('en una calle más corta que tres cuartos del nombre, o muy curva, no va', () => {
    expect(labelAnchor(line([400, 300], [600, 300]), view, options)).toBeNull();
    expect(labelAnchor(line([300, 300], [400, 300], [400, 150]), view, { ...options, textLength: 260 })).toBeNull();
  });

  it('varios a la vez: prueba los órdenes y pone todos si se puede', () => {
    // Una calle larga y, más arriba, una corta que solo tiene lugar debajo de ella (arriba está cubierto):
    // la larga, puesta primero, le quitaba ese lugar.
    const long = line([100, 300], [836, 300]);
    const short = line([380, 206], [556, 206]);
    const covered = [{ x: 0, y: 100, w: W, h: 70 }];
    const greedyLong = labelAnchor(long, view, { ...options, covered })!;
    expect(labelAnchor(short, view, { ...options, textLength: 150, covered, avoid: [greedyLong.box] })).toBeNull();
    const both = labelAnchors(
      [
        { path: long, textLength: 300 },
        { path: short, textLength: 150 },
      ],
      view,
      { textHeight: 40, offset: 45, margin: 16, covered },
    );
    expect(both.every(Boolean)).toBe(true);
  });
});
