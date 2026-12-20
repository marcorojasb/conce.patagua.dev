import { describe, expect, it } from 'vitest';
import type { FeatureCollection } from 'geojson';
import {
  BASEMAP_FONTS,
  BASEMAP_HOST,
  BASEMAP_PALETTE,
  basemapStyle,
  COVERAGE_SOURCE,
  GREENSPACE_SOURCE,
  TRAFFIC_SOURCE,
} from '@/lib/basemap-style';
import { blendOver } from '@/lib/color-vision';
import { COVERAGE_BINS, COVERAGE_OPACITY, MAP_THEME, SEVERITY_COLOR, UNDERSERVED_MIN_M, coverageBin } from '@/lib/map-theme';
import { TRAFFIC_TILE_PATH, TRAFFIC_ZOOM, trafficTilesUrl } from '@/lib/traffic-tiles';

const THEMES = ['light', 'dark'] as const;

describe('basemapStyle', () => {
  it('trae las mismas capas en ambos temas: cambiar de tema solo cambia colores', () => {
    const ids = (theme: (typeof THEMES)[number]) => basemapStyle(theme).layers.map((layer) => layer.id);
    expect(ids('dark')).toEqual(ids('light'));
    expect(new Set(ids('light')).size).toBe(ids('light').length);
  });

  it('pinta la tierra del mismo color con que se midieron líneas y micros', () => {
    for (const theme of THEMES) {
      const land = basemapStyle(theme).layers.find((layer) => layer.id === 'land');
      expect(land?.type).toBe('background');
      expect(land?.paint).toEqual({ 'background-color': MAP_THEME[theme].land });
      expect(BASEMAP_PALETTE[theme].land).toBe(MAP_THEME[theme].land);
    }
  });

  it('solo pide teselas y tipografías a OpenFreeMap, y solo las tipografías que sirve', () => {
    const served = new Set(Object.values(BASEMAP_FONTS).flat());
    for (const theme of THEMES) {
      const style = basemapStyle(theme);
      expect(new URL(style.glyphs!.replace('{fontstack}/{range}', 'x/y')).host).toBe(BASEMAP_HOST);
      for (const source of Object.values(style.sources)) {
        expect(source.type).toBe('vector');
        expect('url' in source && new URL(source.url!).host).toBe(BASEMAP_HOST);
      }
      for (const layer of style.layers) {
        if (layer.type !== 'symbol') continue;
        const fonts = layer.layout?.['text-font'];
        expect(Array.isArray(fonts), layer.id).toBe(true);
        for (const font of fonts as string[]) expect(served.has(font), `${layer.id}: ${font}`).toBe(true);
      }
    }
  });

  it('sin la capa Tráfico no pide nada a TomTom ni al Worker', () => {
    for (const theme of THEMES) {
      const style = basemapStyle(theme);
      expect(Object.keys(style.sources)).toEqual(['openmaptiles']);
      expect(style.layers.some((layer) => 'source' in layer && layer.source === TRAFFIC_SOURCE)).toBe(false);
    }
  });

  it('con Tráfico, las teselas van por el Worker del mismo sitio, bajo los rótulos y sobre las calles', () => {
    const tiles = trafficTilesUrl('https://conce.patagua.dev', 0);
    expect(tiles).toBe(`https://conce.patagua.dev${TRAFFIC_TILE_PATH}?z={z}&x={x}&y={y}&v=0`);
    const ids = (theme: (typeof THEMES)[number]) => basemapStyle(theme, tiles).layers.map((layer) => layer.id);
    expect(ids('dark')).toEqual(ids('light'));
    for (const theme of THEMES) {
      const style = basemapStyle(theme, tiles);
      expect(style.sources[TRAFFIC_SOURCE]).toMatchObject({
        type: 'vector',
        tiles: [tiles],
        minzoom: TRAFFIC_ZOOM.min,
        maxzoom: TRAFFIC_ZOOM.max,
      });
      const layers = style.layers.map((layer) => layer.id);
      const traffic = layers.flatMap((id, i) => (id.startsWith('traffic-') ? [i] : []));
      expect(traffic.length).toBe(2);
      expect(Math.min(...traffic)).toBeGreaterThan(layers.lastIndexOf('road-bridge-motorway'));
      const firstSymbol = style.layers.findIndex((layer) => layer.type === 'symbol');
      expect(Math.max(...traffic)).toBeLessThan(firstSymbol);
    }
  });

  describe('con Distancia al paradero', () => {
    const zones: FeatureCollection = {
      type: 'FeatureCollection',
      features: COVERAGE_BINS.map((bin) => ({
        type: 'Feature',
        properties: { level: bin.level },
        geometry: { type: 'MultiPolygon', coordinates: [] },
      })),
    };

    it('sin la capa no hay fuente ni capas de distancia, y los edificios van con su color', () => {
      const style = basemapStyle('light');
      expect(style.sources[COVERAGE_SOURCE]).toBeUndefined();
      expect(style.layers.some((layer) => layer.id.startsWith('coverage-'))).toBe(false);
      const building = style.layers.find((layer) => layer.id === 'building');
      expect(building?.paint).toMatchObject({ 'fill-color': BASEMAP_PALETTE.light.building });
    });

    it('las zonas van sobre la tierra y los parques, bajo el agua, las calles y los rótulos', () => {
      const ids = (theme: (typeof THEMES)[number]) =>
        basemapStyle(theme, null, { zones, fromLevel: 0 }).layers.map((layer) => layer.id);
      expect(ids('dark')).toEqual(ids('light'));
      const layers = ids('light');
      const coverage = layers.flatMap((id, i) => (id.startsWith('coverage-') ? [i] : []));
      expect(coverage.map((i) => layers[i])).toEqual(COVERAGE_BINS.map((bin) => `coverage-${bin.level}`));
      expect(Math.min(...coverage)).toBeGreaterThan(layers.indexOf('land'));
      expect(Math.min(...coverage)).toBeGreaterThan(Math.max(...layers.flatMap((id, i) => (id.startsWith('landuse') ? [i] : []))));
      expect(Math.max(...coverage)).toBeLessThan(layers.indexOf('water'));
      expect(Math.max(...coverage)).toBeLessThan(layers.findIndex((id) => id.startsWith('road')));
    });

    it('la fuente es el trazado que se le pasa, sin simplificar y sin pedir nada a la red', () => {
      const style = basemapStyle('light', null, { zones, fromLevel: 0 });
      expect(style.sources[COVERAGE_SOURCE]).toEqual({ type: 'geojson', data: zones, tolerance: 0 });
    });

    it('cada zona va opaca, con el color de su paso mezclado con la tierra como en la leyenda', () => {
      for (const theme of THEMES) {
        const style = basemapStyle(theme, null, { zones, fromLevel: 0 });
        for (const bin of COVERAGE_BINS) {
          const layer = style.layers.find((candidate) => candidate.id === `coverage-${bin.level}`);
          expect(layer).toMatchObject({
            type: 'fill',
            source: COVERAGE_SOURCE,
            filter: ['==', ['get', 'level'], bin.level],
            paint: { 'fill-color': blendOver(SEVERITY_COLOR[theme][bin.level], MAP_THEME[theme].land, COVERAGE_OPACITY) },
          });
        }
      }
    });

    it('con solo las zonas mal servidas quedan las capas desde ese paso', () => {
      const fromLevel = coverageBin(UNDERSERVED_MIN_M + 1).level;
      const ids = basemapStyle('light', null, { zones, fromLevel })
        .layers.map((layer) => layer.id)
        .filter((id) => id.startsWith('coverage-'));
      expect(ids).toEqual(COVERAGE_BINS.filter((bin) => bin.level >= fromLevel).map((bin) => `coverage-${bin.level}`));
      expect(ids.length).toBeGreaterThan(0);
      expect(ids.length).toBeLessThan(COVERAGE_BINS.length);
    });

    it('los edificios pasan a ser un velo: oscurecen o aclaran la zona sin tapar su color', () => {
      const veil = /^rgba\((0, 0, 0|255, 255, 255), 0\.\d+\)$/;
      for (const theme of THEMES) {
        const building = basemapStyle(theme, null, { zones, fromLevel: 0 }).layers.find((layer) => layer.id === 'building');
        const paint = building?.paint as Record<string, unknown>;
        expect(paint['fill-color'], theme).toMatch(veil);
        expect(paint['fill-outline-color'], theme).toMatch(veil);
      }
    });
  });

  describe('con Áreas verdes', () => {
    const areas: FeatureCollection = {
      type: 'FeatureCollection',
      features: [{ type: 'Feature', properties: { woodland: true }, geometry: { type: 'Polygon', coordinates: [] } }],
    };

    it('sin la capa no hay fuente ni capa de áreas verdes', () => {
      const style = basemapStyle('light');
      expect(style.sources[GREENSPACE_SOURCE]).toBeUndefined();
      expect(style.layers.some((layer) => layer.id === 'greenspace')).toBe(false);
    });

    it('van sobre la tierra y la distancia al paradero, bajo el agua, las calles y los rótulos', () => {
      for (const theme of THEMES) {
        const style = basemapStyle(theme, null, { zones: areas, fromLevel: 0 }, areas);
        expect(style.sources[GREENSPACE_SOURCE]).toEqual({ type: 'geojson', data: areas });
        const layers = style.layers.map((layer) => layer.id);
        const at = layers.indexOf('greenspace');
        expect(at).toBeGreaterThan(Math.max(...layers.flatMap((id, i) => (id.startsWith('coverage-') ? [i] : []))));
        expect(at).toBeLessThan(layers.indexOf('water'));
        expect(at).toBeLessThan(layers.findIndex((id) => id.startsWith('road')));
      }
    });

    it('dos tonos del tema, sin borde: los bosques y reservas más suaves', () => {
      for (const theme of THEMES) {
        const layer = basemapStyle(theme, null, null, areas).layers.find((candidate) => candidate.id === 'greenspace');
        expect(layer).toMatchObject({
          type: 'fill',
          paint: {
            'fill-color': ['case', ['boolean', ['get', 'woodland'], false], MAP_THEME[theme].woodland, MAP_THEME[theme].park],
          },
        });
      }
    });
  });
});
