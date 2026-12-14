import { describe, expect, it } from 'vitest';
import { DEFAULT_LAYERS, LOADABLE_LAYERS, MAP_LAYER_GROUPS, MAP_LAYERS, enabledLayerCount } from '@/lib/map-layers';

describe('registro de capas del mapa', () => {
  it('cada capa del estado está en un solo grupo', () => {
    const keys = Object.keys(DEFAULT_LAYERS).filter((key) => key !== 'coverageThreshold').sort();
    const grouped = MAP_LAYER_GROUPS.flatMap((group) => group.layers);
    expect([...grouped].sort()).toEqual(keys);
    expect(new Set(grouped).size).toBe(grouped.length);
  });

  it('conserva los parámetros de la URL de los enlaces ya compartidos', () => {
    expect(Object.fromEntries(MAP_LAYERS.map((layer) => [layer.key, layer.param]))).toEqual({
      paraderos: 'paraderos',
      terminals: 'terminales',
      pois: 'pois',
      airQuality: 'aire',
      coverage: 'cobertura',
      cycleways: 'ciclovias',
      greenspace: 'verdes',
      schools: 'educacion',
      health: 'salud',
      corridors: 'corredores',
      recharge: 'recarga',
      future: 'futuros',
      traffic: 'trafico',
      speeds: 'velocidad',
      rural: 'rurales',
      ferias: 'ferias',
    });
  });

  it('nombres únicos y cada capa dice qué muestra en un renglón corto, sin la fuente ni aclaraciones', () => {
    expect(new Set(MAP_LAYERS.map((layer) => layer.label)).size).toBe(MAP_LAYERS.length);
    for (const layer of MAP_LAYERS) {
      expect(layer.detail.length, layer.key).toBeGreaterThan(0);
      // Cabe en un renglón del panel a 360 px, sin paréntesis, «·», «;» ni punto final.
      expect(layer.detail.length, layer.key).toBeLessThanOrEqual(40);
      expect(layer.detail, layer.key).not.toMatch(/[()·;:]|\.$/);
    }
    expect(MAP_LAYERS[0].detail).toBe('Se ven al acercar el mapa');
  });

  it('toda capa que se descarga dice qué está cargando', () => {
    for (const layer of MAP_LAYERS.filter((l) => l.load)) expect(layer.loadingText, layer.key).toBeTruthy();
    expect([...LOADABLE_LAYERS].sort()).toEqual(['corridors', 'coverage', 'cycleways', 'ferias', 'future', 'greenspace', 'health', 'recharge', 'rural', 'schools', 'speeds']);
  });

  it('cuenta las capas prendidas sin contar el umbral', () => {
    // Paraderos viene encendida.
    expect(enabledLayerCount(DEFAULT_LAYERS)).toBe(1);
    expect(MAP_LAYERS.filter((layer) => layer.onByDefault).map((layer) => layer.key)).toEqual(['paraderos']);
    expect(enabledLayerCount({ ...DEFAULT_LAYERS, coverage: true, coverageThreshold: 'underserved', traffic: true })).toBe(3);
  });
});
