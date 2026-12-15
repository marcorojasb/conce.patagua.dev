import { describe, expect, it } from 'vitest';

import { CORNER_COMMUNE_OF, CORNER_COMMUNES, CORNER_POINTS, CORNER_STREETS, STREET_CORNERS_META } from '@/data/street-corners.generated';
import { CORNER_ALPHABET, CORNER_LAT0, CORNER_LNG0, CORNER_SCALE } from '@/lib/street-corners-codec';
import { CORNERS_JSON_PATH, cornersJson } from './corners-json.ts';

describe('cornersJson', () => {
  it('lleva la fuente, cómo se lee y cada esquina con sus dos calles, su punto con cuatro decimales y su comuna', () => {
    // Dos esquinas a mano en el formato del generado: diferencias con la anterior, en diezmilésimas de grado.
    const y = Math.round((-36.7904 - CORNER_LAT0) * CORNER_SCALE);
    const x = Math.round((-73.0453 - CORNER_LNG0) * CORNER_SCALE);
    const data = cornersJson({
      streets: ['Abdón Cifuentes', 'Gerónimo de Quiroga', 'Sady Zañartu'],
      points: [0, 2, y, x, 0, 1, -5, 5],
      communes: ['Concepción'],
      communeOf: `0${CORNER_ALPHABET[CORNER_ALPHABET.length - 1]}`,
      fetchedAt: '2026-12-09T06:47:19.542Z',
    });
    expect(data.version).toBe(1);
    expect(data.source).toEqual({ name: 'OpenStreetMap', license: '© OpenStreetMap contributors (ODbL)', fetchedAt: '2026-12-09T06:47:19.542Z' });
    expect(data.about).toContain('[calle a, calle b, lat, lng, comuna]');
    expect(data.corners).toEqual([
      [0, 2, -36.7904, -73.0453, 0],
      [0, 1, -36.7909, -73.0448, -1],
    ]);
    // Es JSON de verdad: vuelve igual.
    expect(JSON.parse(JSON.stringify(data))).toEqual(data);
  });

  it('con los datos del visor: todas las esquinas, con calles y comunas que existen, en el Gran Concepción', () => {
    const data = cornersJson({
      streets: CORNER_STREETS,
      points: CORNER_POINTS,
      communes: CORNER_COMMUNES,
      communeOf: CORNER_COMMUNE_OF,
      fetchedAt: STREET_CORNERS_META.fetchedAt,
    });
    expect(CORNERS_JSON_PATH).toBe('/data/street-corners.json');
    expect(data.corners).toHaveLength(STREET_CORNERS_META.corners);
    expect(data.streets).toHaveLength(STREET_CORNERS_META.streets);
    for (const [a, b, lat, lng, commune] of data.corners) {
      expect(a).toBeLessThan(b);
      expect(b).toBeLessThan(data.streets.length);
      expect(commune).toBeLessThan(data.communes.length);
      expect(lat).toBeGreaterThan(-37.5);
      expect(lat).toBeLessThan(-36.4);
      expect(lng).toBeGreaterThan(-73.4);
      expect(lng).toBeLessThan(-72.4);
    }
    // La esquina de la poda del sábado 12-12-2026: Abdón Cifuentes con Gerónimo de Quiroga, en Concepción.
    const street = (name: string) => data.streets.indexOf(name);
    const corner = data.corners.find(([a, b]) => a === street('Abdón Cifuentes') && b === street('Gerónimo de Quiroga'));
    expect(corner && data.communes[corner[4]]).toBe('Concepción');
  });
});
