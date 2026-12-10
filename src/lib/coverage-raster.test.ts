import { describe, expect, it } from 'vitest';
import { coveragePainter, type CoveragePainter, type Rgb } from '@/lib/coverage-raster';
import { COVERAGE_BINS, COVERAGE_STEP_DEG, coverageBin } from '@/lib/map-theme';
import type { CoverageCell } from '@/types/transport';

const STEP = COVERAGE_STEP_DEG;
const PX = 8;
const CUTS = COVERAGE_BINS.slice(0, -1).map((bin) => bin.max);
/** Un color por paso, reconocible por su rojo: 10, 20, 30, 40 y 50. */
const COLORS: Rgb[] = COVERAGE_BINS.map((bin) => [(bin.level + 1) * 10, 100, 200]);
const LAT0 = -36.83;
const LNG0 = -73.05;

/** Una grilla de filas (de sur a norte) y columnas (de oeste a este); null: celda sin dato. */
function grid(rows: Array<Array<number | null>>): CoverageCell[] {
  const cells: CoverageCell[] = [];
  rows.forEach((row, r) =>
    row.forEach((meters, c) => {
      if (meters != null) cells.push([LAT0 + r * STEP, LNG0 + c * STEP, meters]);
    }),
  );
  return cells;
}

/** La imagen entera, pintada de una vez. */
function painted(cells: CoverageCell[], px = PX, fromLevel = 0): CoveragePainter {
  const painter = coveragePainter(cells, STEP, px, CUTS, COLORS, fromLevel);
  painter.paint(0, painter.height);
  return painter;
}

const mercatorY = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));

/** El píxel donde cae ese punto: su rojo (el paso × 10, o una mezcla de dos) y su opacidad de 0 a 255. */
function pixelAt(image: CoveragePainter, lat: number, lng: number, px = PX): { red: number; alpha: number } {
  const scale = px / ((STEP * Math.PI) / 180);
  const x = Math.floor(((lng - image.west) / STEP) * px);
  const y = Math.floor((mercatorY(image.north) - mercatorY(lat)) * scale);
  const i = (y * image.width + x) * 4;
  return { red: image.data[i], alpha: image.data[i + 3] };
}

const redOf = (meters: number) => COLORS[coverageBin(meters).level][0];

describe('coveragePainter', () => {
  it('la imagen cubre la grilla con medio paso de margen, en Mercator', () => {
    const image = painted(grid([[100, 100, 100], [100, 100, 100]]));
    expect(image.west).toBeCloseTo(LNG0 - STEP / 2, 9);
    expect(image.east).toBeCloseTo(LNG0 + 2.5 * STEP, 9);
    expect(image.south).toBeCloseTo(LAT0 - STEP / 2, 9);
    expect(image.north).toBeCloseTo(LAT0 + 1.5 * STEP, 9);
    expect(image.width).toBe(3 * PX);
    // A esta latitud un grado de latitud mide 1/cos(lat) de uno de longitud.
    expect(image.height).toBe(Math.round((2 * PX) / Math.cos((LAT0 * Math.PI) / 180)));
    expect(image.data).toHaveLength(image.width * image.height * 4);
  });

  it('en el centro de cada celda vale el dato de la grilla, sin suavizarlo', () => {
    const rows = [
      [100, 300, 500],
      [800, 1500, 100],
      [300, 100, 800],
    ];
    // Muestreado fino, el píxel del centro cae a menos de 1/100 de celda del centro mismo.
    const fine = 64;
    const image = painted(grid(rows), fine);
    rows.forEach((row, r) =>
      row.forEach((meters, c) => {
        expect(pixelAt(image, LAT0 + r * STEP, LNG0 + c * STEP, fine)).toEqual({ red: redOf(meters), alpha: 255 });
      }),
    );
  });

  it('entre una celda cercana y una lejana pasa por todos los pasos, en orden', () => {
    // Con 32 píxeles por celda cada paso mide varios píxeles: alguno queda con su color sin mezcla.
    const fine = 32;
    const image = painted(grid([[100, 1500]]), fine);
    const reds: number[] = [];
    for (let i = 0; i <= 160; i++) reds.push(pixelAt(image, LAT0, LNG0 + (i / 160) * STEP, fine).red);
    expect(reds[0]).toBe(10);
    expect(reds.at(-1)).toBe(50);
    for (const red of [10, 20, 30, 40, 50]) expect(reds).toContain(red);
    reds.forEach((red, i) => {
      if (i > 0) expect(red).toBeGreaterThanOrEqual(reds[i - 1]);
    });
  });

  it('el píxel que el borde de dos pasos cruza lleva la mezcla de los dos colores', () => {
    // De 110 a 310 m en una celda: el corte de 200 m cae al 45 % del camino, dentro de un píxel.
    const image = painted(grid([[110, 310]]));
    const crossed = pixelAt(image, LAT0, LNG0 + 0.45 * STEP).red;
    expect(crossed).toBeGreaterThan(10);
    expect(crossed).toBeLessThan(20);
    // A cada lado, el color del paso sin mezcla.
    expect(pixelAt(image, LAT0, LNG0 + 0.2 * STEP).red).toBe(10);
    expect(pixelAt(image, LAT0, LNG0 + 0.8 * STEP).red).toBe(20);
  });

  it('un borde que cae justo entre dos píxeles no mezcla ninguno', () => {
    // De 100 a 300 m: el corte de 200 m queda a medio camino, en el límite de dos píxeles.
    const image = painted(grid([[100, 300]]));
    expect(pixelAt(image, LAT0, LNG0 + 0.49 * STEP).red).toBe(10);
    expect(pixelAt(image, LAT0, LNG0 + 0.51 * STEP).red).toBe(20);
  });

  it('donde la grilla no trae celda no se pinta: el borde queda a medio camino', () => {
    // Tres filas iguales, y se mira la del medio: así el único borde cerca es el del hueco.
    const row = [300, null, 300];
    const image = painted(grid([row, row, row]));
    const lat = LAT0 + STEP;
    expect(pixelAt(image, lat, LNG0 + 0.3 * STEP).alpha).toBe(255);
    expect(pixelAt(image, lat, LNG0 + 0.49 * STEP).alpha).toBe(255);
    expect(pixelAt(image, lat, LNG0 + 0.51 * STEP).alpha).toBe(0);
    expect(pixelAt(image, lat, LNG0 + STEP).alpha).toBe(0);
    expect(pixelAt(image, lat, LNG0 + 1.49 * STEP).alpha).toBe(0);
    expect(pixelAt(image, lat, LNG0 + 1.51 * STEP).alpha).toBe(255);
  });

  it('una celda lejana al otro lado de un hueco no tiñe a la de este lado', () => {
    const image = painted(grid([[100, null, 1500]]));
    for (const along of [0, 0.2, 0.4, 0.49]) expect(pixelAt(image, LAT0, LNG0 + along * STEP).red).toBe(10);
    for (const along of [1.51, 1.6, 1.8, 2]) expect(pixelAt(image, LAT0, LNG0 + along * STEP).red).toBe(50);
  });

  it('una celda sola se pinta alrededor de su centro y no llega a las esquinas de su cuadro', () => {
    const image = painted(grid([[null, null], [null, 700]]));
    // La imagen de una sola celda mide una celda.
    expect(image.width).toBe(PX);
    const alphas = [...image.data].filter((_, i) => i % 4 === 3);
    expect(alphas.some((alpha) => alpha === 255)).toBe(true);
    expect(alphas.some((alpha) => alpha === 0)).toBe(true);
    // El contorno es curvo: cruza píxeles, que quedan a medio pintar.
    expect(alphas.some((alpha) => alpha > 0 && alpha < 255)).toBe(true);
    expect(alphas[0]).toBe(0);
    expect(alphas.at(-1)).toBe(0);
    expect(pixelAt(image, LAT0 + STEP, LNG0 + STEP)).toEqual({ red: redOf(700), alpha: 255 });
  });

  it('con «mal servidas» solo se pintan los pasos desde el umbral', () => {
    const image = painted(grid([[100, 500, 700, 1500]]), PX, 3);
    expect(pixelAt(image, LAT0, LNG0).alpha).toBe(0);
    expect(pixelAt(image, LAT0, LNG0 + STEP).alpha).toBe(0);
    expect(pixelAt(image, LAT0, LNG0 + 2 * STEP)).toEqual({ red: 40, alpha: 255 });
    expect(pixelAt(image, LAT0, LNG0 + 3 * STEP)).toEqual({ red: 50, alpha: 255 });
    // Ningún píxel lleva el color de un paso que no se pinta: el borde del umbral se desvanece, no se mezcla.
    for (let i = 0; i < image.data.length; i += 4) {
      if (image.data[i + 3] > 0) expect(image.data[i]).toBeGreaterThanOrEqual(40);
    }
  });

  it('pintada por tandas queda igual que de una vez', () => {
    const cells = grid([
      [100, 300, null, 500],
      [800, 1500, 100, 300],
      [null, 100, 800, 1200],
    ]);
    const whole = painted(cells);
    const sliced = coveragePainter(cells, STEP, PX, CUTS, COLORS);
    for (let y = 0; y < sliced.height; y += 5) sliced.paint(y, y + 5);
    expect(sliced.data).toEqual(whole.data);
  });

  it('sin celdas, una imagen vacía', () => {
    expect(coveragePainter([], STEP, PX, CUTS, COLORS)).toMatchObject({ width: 0, height: 0 });
  });
});
