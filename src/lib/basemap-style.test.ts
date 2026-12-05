import { describe, expect, it } from 'vitest';
import { BASEMAP_FONTS, BASEMAP_HOST, BASEMAP_PALETTE, basemapStyle, TRAFFIC_SOURCE } from '@/lib/basemap-style';
import { MAP_THEME } from '@/lib/map-theme';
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
});
