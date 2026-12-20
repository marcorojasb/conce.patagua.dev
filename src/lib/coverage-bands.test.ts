import { describe, expect, it } from 'vitest';
import { COVERAGE_CELLS } from '@/data/coverage.generated';
import { coverageBands, coverageBandSteps, type BandPosition, type CoverageBand } from '@/lib/coverage-bands';
import { COVERAGE_BINS, COVERAGE_STEP_DEG, coverageBin } from '@/lib/map-theme';
import type { CoverageCell } from '@/types/transport';

const STEP = COVERAGE_STEP_DEG;
const CUTS = COVERAGE_BINS.slice(0, -1).map((bin) => bin.max);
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

function inRing(ring: BandPosition[], lng: number, lat: number): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Dentro de la zona: dentro del borde de uno de sus polígonos y fuera de sus huecos. */
function inBand(band: CoverageBand, lat: number, lng: number): boolean {
  return band.polygons.some(([outer, ...holes]) => inRing(outer, lng, lat) && !holes.some((hole) => inRing(hole, lng, lat)));
}

/** El paso de la escala con que queda pintado el punto: la zona más alta que lo cubre; −1 si ninguna. */
function levelAt(bands: CoverageBand[], lat: number, lng: number): number {
  let level = -1;
  for (const band of bands) if (inBand(band, lat, lng)) level = band.level;
  return level;
}

const at = (r: number, c: number): [number, number] => [LAT0 + r * STEP, LNG0 + c * STEP];
const vertices = (band: CoverageBand) => band.polygons.flatMap((polygon) => polygon.flat());
const keyOf = ([lng, lat]: BandPosition) => `${lng},${lat}`;

describe('coverageBands', () => {
  it('sin celdas entrega una zona vacía por paso', () => {
    expect(coverageBands([], STEP, CUTS)).toEqual(COVERAGE_BINS.map((bin) => ({ level: bin.level, polygons: [] })));
  });

  it('en el centro de cada celda vale el dato de la grilla', () => {
    const rows = [
      [100, 300, 500, 100],
      [700, 1500, 300, 100],
      [100, 500, 900, 250],
      [450, 100, 100, 1200],
    ];
    const bands = coverageBands(grid(rows), STEP, CUTS);
    rows.forEach((row, r) =>
      row.forEach((meters, c) => {
        expect(levelAt(bands, ...at(r, c)), `fila ${r}, columna ${c}`).toBe(coverageBin(meters).level);
      }),
    );
  });

  it('cada anillo cierra y cada zona queda dentro de la anterior', () => {
    const rows = [
      [100, 300, 500, 100, null],
      [700, 1500, 300, null, 100],
      [100, 500, 900, 250, 1100],
      [null, 100, 100, 1200, 1300],
    ];
    const bands = coverageBands(grid(rows), STEP, CUTS);
    expect(bands.map((band) => band.level)).toEqual(COVERAGE_BINS.map((bin) => bin.level));
    for (const band of bands) {
      for (const ring of band.polygons.flat()) {
        expect(ring.length).toBeGreaterThanOrEqual(4);
        expect(ring[ring.length - 1]).toEqual(ring[0]);
      }
    }
    // Una malla fina de puntos: el que está en una zona está en todas las de pasos menores.
    for (let r = -1; r <= 4; r += 0.07) {
      for (let c = -1; c <= 5; c += 0.07) {
        const inside = bands.map((band) => inBand(band, ...at(r, c)));
        for (let k = 1; k < inside.length; k++) {
          if (inside[k]) expect(inside[k - 1], `paso ${k} en ${r.toFixed(2)}, ${c.toFixed(2)}`).toBe(true);
        }
      }
    }
  });

  it('una celda suelta es una mancha de su tamaño, sin puntas', () => {
    const [base] = coverageBands(grid([[300]]), STEP, CUTS);
    expect(base.polygons).toHaveLength(1);
    expect(base.polygons[0]).toHaveLength(1);
    const [lat, lng] = at(0, 0);
    expect(inBand(base, lat, lng)).toBe(true);
    // Llega a cerca de media celda hacia los lados y no alcanza a la celda vecina.
    expect(inBand(base, lat, lng + STEP * 0.38)).toBe(true);
    expect(inBand(base, lat + STEP * 0.38, lng)).toBe(true);
    expect(inBand(base, lat, lng + STEP * 0.6)).toBe(false);
    expect(inBand(base, lat + STEP * 0.6, lng)).toBe(false);
    // Las cuatro esquinas del rombo van redondeadas: ningún giro del borde pasa de 45°.
    const ring = base.polygons[0][0].slice(0, -1);
    ring.forEach((point, i) => {
      const before = ring[(i + ring.length - 1) % ring.length];
      const next = ring[(i + 1) % ring.length];
      const a = Math.atan2(point[1] - before[1], point[0] - before[0]);
      const b = Math.atan2(next[1] - point[1], next[0] - point[0]);
      const turn = Math.abs(((b - a + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);
      expect(turn, `giro en el punto ${i}`).toBeLessThan(Math.PI / 4);
    });
  });

  it('una celda sin dato queda como un hueco, y lo que hay al otro lado no tiñe este', () => {
    const bands = coverageBands(
      grid([
        [100, 100, 100, 1500],
        [100, null, null, 1500],
        [100, 100, 100, 1500],
      ]),
      STEP,
      CUTS,
    );
    expect(levelAt(bands, ...at(1, 1))).toBe(-1);
    expect(levelAt(bands, ...at(1, 2))).toBe(-1);
    expect(bands[0].polygons[0].length).toBe(2);
    // Hacia el hueco, la celda de 100 m sigue en el primer paso hasta su borde.
    expect(levelAt(bands, ...at(1, 0.4))).toBe(0);
    expect(levelAt(bands, ...at(1, 2.6))).toBe(4);
  });

  it('donde una zona llega al contorno de lo medido lo sigue por los mismos puntos que la zona base', () => {
    const bands = coverageBands(
      grid([
        [100, 100, 900, 1500],
        [100, 300, 700, null],
        [100, null, 500, 1500],
      ]),
      STEP,
      CUTS,
    );
    const outline = new Set(vertices(bands[0]).map(keyOf));
    for (const band of bands.slice(1)) {
      const points = vertices(band);
      expect(points.some((point) => outline.has(keyOf(point))), `paso ${band.level}`).toBe(true);
      // Los que no son del contorno quedan dentro de la zona base, nunca afuera.
      for (const point of points) {
        if (!outline.has(keyOf(point))) expect(inBand(bands[0], point[1], point[0]), keyOf(point)).toBe(true);
      }
    }
  });

  it('por tandas sale lo mismo que de una vez', () => {
    const cells = grid([
      [100, 300, 500],
      [700, null, 300],
      [100, 500, 1100],
    ]);
    const steps = coverageBandSteps(cells, STEP, CUTS);
    let result = steps.next();
    let slices = 0;
    while (!result.done) {
      slices++;
      result = steps.next();
    }
    expect(slices).toBeGreaterThan(0);
    expect(result.value).toEqual(coverageBands(cells, STEP, CUTS));
  });

  // Traza la grilla entera: ~5 s en una máquina lenta, justo el tope por omisión.
  it('con la grilla del visor: cada celda en su paso y un trazado liviano', { timeout: 30_000 }, () => {
    const bands = coverageBands(COVERAGE_CELLS, STEP, CUTS);
    let wrong = 0;
    for (let i = 0; i < COVERAGE_CELLS.length; i += 7) {
      const [lat, lng, meters] = COVERAGE_CELLS[i];
      // Una celda que vale justo un corte tiene su centro sobre el borde entre dos zonas.
      if (CUTS.includes(meters)) continue;
      if (levelAt(bands, lat, lng) !== coverageBin(meters).level) wrong++;
    }
    expect(wrong).toBe(0);
    const total = bands.reduce((sum, band) => sum + vertices(band).length, 0);
    // El trazado va entero al estilo del mapa base, que lo compara en cada cambio: que no engorde sin querer.
    expect(total).toBeLessThan(140_000);
  });
});
