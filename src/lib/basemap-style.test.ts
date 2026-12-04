import { describe, expect, it } from 'vitest';
import { BASEMAP_FONTS, BASEMAP_HOST, BASEMAP_PALETTE, basemapStyle } from '@/lib/basemap-style';
import { MAP_THEME } from '@/lib/map-theme';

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
});
