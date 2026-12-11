import { describe, expect, it } from 'vitest';
import { CORNER_COMMUNE_OF, CORNER_COMMUNES, CORNER_POINTS, CORNER_STREETS, STREET_CORNERS_META } from '@/data/street-corners.generated';
import { CORNER_LAT0, CORNER_LNG0, CORNER_SCALE, decodeCorners } from './street-corners-codec';
import { buildCornerIndex, searchCorners } from './street-corners';

/** Empaca como scripts/extract-street-corners.ts. */
function pack(corners: Array<[number, number, number, number]>): number[] {
  const out: number[] = [];
  let a0 = 0;
  let y0 = 0;
  let x0 = 0;
  for (const [a, b, lat, lng] of corners) {
    const y = Math.round((lat - CORNER_LAT0) * CORNER_SCALE);
    const x = Math.round((lng - CORNER_LNG0) * CORNER_SCALE);
    out.push(a - a0, b - a, y - y0, x - x0);
    a0 = a;
    y0 = y;
    x0 = x;
  }
  return out;
}

const STREETS = ['Av. Paicaví', 'Caupolicán', 'Chacabuco', "O'Higgins", 'Pasaje Caupolicán Norte'];
const index = buildCornerIndex(
  STREETS,
  pack([
    [0, 2, -36.8231, -73.0451],
    [1, 2, -36.8262, -73.0478],
    [1, 3, -36.8282, -73.0507],
    [3, 4, -36.85, -73.07],
  ]),
);

describe('decodeCorners', () => {
  it('devuelve las calles y la posición a ~11 m', () => {
    const corners = decodeCorners(pack([[1, 3, -36.8282, -73.0507]]));
    expect(corners).toHaveLength(1);
    expect(corners[0]).toMatchObject({ a: 1, b: 3 });
    expect(corners[0].lat).toBeCloseTo(-36.8282, 4);
    expect(corners[0].lng).toBeCloseTo(-73.0507, 4);
  });
});

describe('searchCorners', () => {
  it('con «con» entre las dos calles, cada lado en una', () => {
    const hits = searchCorners(index, "O'Higgins con Caupolicán");
    expect(hits[0].name).toBe("O'Higgins esq. Caupolicán");
    expect(hits[0].lat).toBeCloseTo(-36.8282, 4);
  });
  it('sin tildes, signos ni orden', () => {
    expect(searchCorners(index, 'caupolican ohiggins')[0].name).toBe("Caupolicán esq. O'Higgins");
    expect(searchCorners(index, 'paicabi y chacabuco')[0].name).toBe('Av. Paicaví esq. Chacabuco');
  });
  it('la calle de nombre corto antes que la que solo la contiene', () => {
    const hits = searchCorners(index, 'ohiggins caupol');
    expect(hits.map((hit) => hit.name)).toEqual(["O'Higgins esq. Caupolicán", "O'Higgins esq. Pasaje Caupolicán Norte"]);
  });
  it('una calle sola trae sus esquinas; muy poco escrito, nada', () => {
    expect(searchCorners(index, 'chacabuco')).toHaveLength(2);
    expect(searchCorners(index, 'ca')).toEqual([]);
  });
  it('con separador, un lado sin calle no calza', () => {
    expect(searchCorners(index, 'chacabuco con norte')).toEqual([]);
  });
});

describe('el índice generado', () => {
  const real = buildCornerIndex(CORNER_STREETS, CORNER_POINTS, CORNER_COMMUNES, CORNER_COMMUNE_OF);
  it('tiene las esquinas que dice y caen en el Gran Concepción', () => {
    expect(real.corners).toHaveLength(STREET_CORNERS_META.corners);
    expect(real.corners.length).toBeGreaterThan(10_000);
    for (const corner of real.corners) {
      expect(corner.lat).toBeGreaterThan(-37.25);
      expect(corner.lat).toBeLessThan(-36.45);
      expect(corner.b).toBeGreaterThan(corner.a);
      expect(corner.b).toBeLessThan(CORNER_STREETS.length);
    }
    expect(CORNER_COMMUNE_OF).toHaveLength(real.corners.length);
  });
  it('encuentra O’Higgins con Caupolicán en el centro de Concepción', () => {
    const hits = searchCorners(real, "o'higgins con caupolican");
    const hit = hits[0];
    expect(hit.name).toBe("O'Higgins esq. Caupolicán");
    expect(hit.commune).toBe('Concepción');
    // La de Chiguayante también sale, con su comuna.
    expect(hits.some((other) => other.commune === 'Chiguayante')).toBe(true);
    expect(hit.lat).toBeCloseTo(-36.827, 2);
    expect(hit.lng).toBeCloseTo(-73.05, 2);
  });
  it('la comuna al final acota', () => {
    const hits = searchCorners(real, "o'higgins caupolican chiguayante");
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.every((hit) => hit.commune === 'Chiguayante')).toBe(true);
  });
});
