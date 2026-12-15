import { describe, expect, it } from 'vitest';

import type { Feria } from '@/data/ferias.generated';
import { FERIAS, FERIAS_SOURCE } from '@/data/ferias.generated';
import { GTFS_STOPS } from '@/data/gtfs-stops';
import { feriaMeters } from '@/lib/ferias';
import { FERIAS_JSON_PATH, FERIAS_JSON_STOPS_M, feriasJson, feriaStops } from './ferias-json.ts';

// La Feria Libre Hualpén 2 como la trae ODEPA (los viernes de 09:30 a 15:30, en
// La Reconquista de Bremen a Curanilahue) con su tramo de calle de OSM.
const HUALPEN_2: Feria = {
  id: 984,
  name: 'Feria Libre Hualpén 2',
  commune: 'Hualpén',
  street: 'Reconquista',
  from: 'Bremen',
  to: 'Curanilahue',
  days: [4],
  daysText: 'Viernes',
  monthWeek: null,
  opens: 570,
  closes: 930,
  lat: -36.793888,
  lng: -73.0963,
  onStreet: true,
  path: [
    [-36.79566, -73.09902],
    [-36.79283, -73.09487],
    [-36.7927, -73.09441],
    [-36.79108, -73.09439],
  ],
};

const SOURCE = { page: 'https://example.org/ferias', updated: 'agosto 2025', fetchedAt: '2026-12-14T20:05:39.667Z' };

describe('feriaStops', () => {
  const stops = [
    { id: 'gtfs-stop-1', lat: -36.79283, lng: -73.09487 }, // sobre el tramo
    { id: 'gtfs-stop-2', lat: -36.7915, lng: -73.0975 }, // a 265 m del tramo
    { id: 'gtfs-stop-3', lat: -36.7985, lng: -73.1035 }, // a 509 m
    { id: 'osm-station-4', lat: -36.79283, lng: -73.09487 }, // no es del GTFS
  ];

  it('da los paraderos del GTFS a 450 m o menos de su tramo, del más cercano, con su stop_id', () => {
    const near = feriaStops(HUALPEN_2, stops);
    expect(near.map(([id]) => id)).toEqual(['1', '2']);
    expect(near[0][1]).toBe(0);
    expect(near[1][1]).toBe(Math.round(feriaMeters([stops[1].lat, stops[1].lng], HUALPEN_2)));
    expect(near.every(([, m]) => Number.isInteger(m) && m <= FERIAS_JSON_STOPS_M)).toBe(true);
  });

  it('sin tramo mide al punto de ODEPA', () => {
    const point = { ...HUALPEN_2, path: null };
    const [first] = feriaStops(point, [{ id: 'gtfs-stop-9', lat: HUALPEN_2.lat, lng: HUALPEN_2.lng }]);
    expect(first).toEqual(['9', 0]);
    expect(feriaStops(point, [{ id: 'gtfs-stop-1', lat: -36.79566, lng: -73.09902 }], 100)).toEqual([]);
  });
});

describe('feriasJson', () => {
  it('lleva la fuente, cómo se lee y cada feria tal cual con sus paraderos', () => {
    const data = feriasJson([HUALPEN_2], SOURCE, [{ id: 'gtfs-stop-1', lat: -36.79283, lng: -73.09487 }]);
    expect(data.version).toBe(1);
    expect(data.source).toMatchObject({ page: SOURCE.page, updated: 'agosto 2025', fetchedAt: SOURCE.fetchedAt });
    expect(data.source.streets).toContain('OpenStreetMap');
    expect(data.about).toContain('0 = lunes');
    expect(data.stopsWithinM).toBe(FERIAS_JSON_STOPS_M);
    expect(data.ferias).toEqual([{ ...HUALPEN_2, stops: [['1', 0]] }]);
    // Es JSON de verdad: vuelve igual.
    expect(JSON.parse(JSON.stringify(data))).toEqual(data);
  });

  it('con los datos del visor: todas las ferias, y paraderos cerca de casi todas las de la calle', () => {
    const data = feriasJson(FERIAS, FERIAS_SOURCE, GTFS_STOPS);
    expect(FERIAS_JSON_PATH).toBe('/data/ferias.json');
    expect(data.ferias.map((f) => f.id)).toEqual(FERIAS.map((f) => f.id));
    const ids = new Set(GTFS_STOPS.map((s) => s.id));
    for (const feria of data.ferias) {
      for (const [stopId] of feria.stops) expect(ids.has(`gtfs-stop-${stopId}`)).toBe(true);
    }
    const onStreet = data.ferias.filter((f) => f.onStreet);
    expect(onStreet.filter((f) => f.stops.length > 0).length).toBeGreaterThan(onStreet.length * 0.8);
  });
});
