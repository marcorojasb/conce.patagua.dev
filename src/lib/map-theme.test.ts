import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  COVERAGE_BINS,
  COVERAGE_OPACITY,
  coverageBin,
  FERIA_COLOR,
  FUTURE_PROJECT_COLOR,
  MAP_THEME,
  HEALTH_COLOR,
  OFFICIAL_COLOR,
  POI_COLOR,
  RECHARGE_COLOR,
  RURAL_COLOR,
  SCHOOL_COLOR,
  SEVERITY_COLOR,
  SPEED_COLOR,
  TRAFFIC_COLOR,
  TRAFFIC_SEVERITY,
} from '@/lib/map-theme';
import { blendOver, COLOR_VISIONS, minStepDistance } from '@/lib/color-vision';
import { categorize } from '@/hooks/use-air-quality';
import { displayRouteColor } from '@/lib/route-colors';
import { parseColor, readableTextOn } from '@/lib/utils';
import type { Theme } from '@/types/transport';

// El canvas no lee variables CSS: sus constantes repiten las de index.css.
const css = readFileSync(new URL('../index.css', import.meta.url), 'utf8');

/** Canales 0..255 de una variable HSL (`--x: H S% L%;`) del bloque del tema. */
function cssChannels(theme: Theme, name: string): number[] {
  const block = (theme === 'light' ? /:root\s*\{([^}]*)\}/ : /\.dark\s*\{([^}]*)\}/).exec(css)?.[1] ?? '';
  const value = new RegExp(`${name}:\\s*([^;]+);`).exec(block)?.[1];
  expect(value, `${name} en ${theme}`).toBeDefined();
  const rgb = parseColor(`hsl(${value})`);
  expect(rgb, `${name}: ${value}`).not.toBeNull();
  return rgb!.map((c) => Math.round(c * 255));
}

const hexChannels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

describe('MAP_THEME', () => {
  it.each([
    ['light', 'live', '--live'],
    ['light', 'stale', '--stale'],
    ['light', 'land', '--map-land'],
    ['dark', 'live', '--live'],
    ['dark', 'stale', '--stale'],
    ['dark', 'land', '--map-land'],
  ] as const)('%s.%s es %s de index.css', (theme, key, variable) => {
    const expected = cssChannels(theme, variable);
    const actual = hexChannels(MAP_THEME[theme][key]);
    actual.forEach((channel, i) => expect(Math.abs(channel - expected[i]), `${MAP_THEME[theme][key]} canal ${i}`).toBeLessThanOrEqual(1));
  });

  it.each(['light', 'dark'] as const)('FERIA_COLOR de %s es --feria de index.css (la ficha y el mapa, el mismo verde)', (theme) => {
    const expected = cssChannels(theme, '--feria');
    hexChannels(FERIA_COLOR[theme]).forEach((channel, i) => expect(Math.abs(channel - expected[i]), `canal ${i}`).toBeLessThanOrEqual(1));
  });

  it.each(['light', 'dark'] as const)('OFFICIAL_COLOR de %s es --official de index.css (la ficha y el mapa, el mismo índigo)', (theme) => {
    const expected = cssChannels(theme, '--official');
    hexChannels(OFFICIAL_COLOR[theme]).forEach((channel, i) => expect(Math.abs(channel - expected[i]), `canal ${i}`).toBeLessThanOrEqual(1));
  });
});

describe('colores de lugares y educación', () => {
  it('son los Tailwind 600 de antes con el tono conservado y el croma acotado, y el blanco se lee encima', () => {
    const origin: Record<string, string> = {
      hospital: '#dc2626',
      university: '#2563eb',
      college: '#7c3aed',
      mall: '#ea580c',
      kindergarten: '#f59e0b',
      school: '#dc2626',
      recharge: '#059669',
      health: '#db2777',
    };
    for (const [key, color] of [...Object.entries(POI_COLOR), ...Object.entries(SCHOOL_COLOR), ['recharge', RECHARGE_COLOR], ['health', HEALTH_COLOR]]) {
      expect(color, key).toBe(displayRouteColor(origin[key], 'light'));
      expect(readableTextOn(color), key).toBe('#fff');
    }
  });
});

describe('color de las ferias libres', () => {
  it('es el lime 600 de Tailwind pasado por displayRouteColor en cada tema, y el blanco se lee sobre el de claro', () => {
    for (const theme of ['light', 'dark'] as const) expect(FERIA_COLOR[theme], theme).toBe(displayRouteColor('#65a30d', theme));
    expect(readableTextOn(FERIA_COLOR.light)).toBe('#fff');
  });
});

describe('color de los avisos oficiales', () => {
  it('es el indigo 600 de Tailwind pasado por displayRouteColor en cada tema, y el blanco se lee sobre el de claro', () => {
    for (const theme of ['light', 'dark'] as const) expect(OFFICIAL_COLOR[theme], theme).toBe(displayRouteColor('#4f46e5', theme));
    expect(readableTextOn(OFFICIAL_COLOR.light)).toBe('#fff');
  });

  it.each(['light', 'dark'] as const)('se distingue del ámbar del desvío y del verde de la feria, con que se dibuja, también con daltonismo rojo-verde (tema %s)', (theme) => {
    for (const vision of ['normal', 'protan', 'deutan'] as const) {
      for (const other of [MAP_THEME[theme].stale, FERIA_COLOR[theme]]) {
        expect(minStepDistance([OFFICIAL_COLOR[theme], other], vision), `${vision} contra ${other}`).toBeGreaterThanOrEqual(0.2);
      }
    }
  });
});

describe('colores de los tramos futuros, de Tráfico y de la velocidad de las micros', () => {
  const linear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const luminance = (hex: string) => {
    const [r, g, b] = hexChannels(hex).map((c) => linear(c / 255));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a: string, b: string) => {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };
  /** Claridad y croma OKLCH (Björn Ottosson). */
  const oklch = (hex: string) => {
    const [r, g, b] = hexChannels(hex).map((c) => linear(c / 255));
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
    const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
    const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
    return { l: L, c: Math.hypot(A, B) };
  };

  it.each(['light', 'dark'] as const)('se leen sobre la tierra del tema %s (≥ 4,5:1) y son distintos entre modos', (theme) => {
    const colors = Object.values(FUTURE_PROJECT_COLOR[theme]);
    expect(new Set(colors).size).toBe(colors.length);
    for (const color of colors) expect(contrast(color, MAP_THEME[theme].land), color).toBeGreaterThanOrEqual(4.5);
  });

  it.each(['light', 'dark'] as const)('los buses rurales se leen sobre la tierra del tema %s (≥ 4,5:1)', (theme) => {
    expect(contrast(RURAL_COLOR[theme], MAP_THEME[theme].land)).toBeGreaterThanOrEqual(4.5);
  });

  it.each(['light', 'dark'] as const)('las ferias libres se leen sobre la tierra del tema %s (≥ 4,5:1)', (theme) => {
    expect(contrast(FERIA_COLOR[theme], MAP_THEME[theme].land)).toBeGreaterThanOrEqual(4.5);
  });

  it.each(['light', 'dark'] as const)('los avisos oficiales se ven sobre la tierra (≥ 3:1) y se leen sobre las fichas (≥ 4,5:1) del tema %s', (theme) => {
    expect(contrast(OFFICIAL_COLOR[theme], MAP_THEME[theme].land)).toBeGreaterThanOrEqual(3);
    expect(contrast(OFFICIAL_COLOR[theme], MAP_THEME[theme].surface)).toBeGreaterThanOrEqual(4.5);
  });

  it.each(['light', 'dark'] as const)('Tráfico toma pasos de la escala de severidad y la calle cortada se lee sobre la tierra del tema %s', (theme) => {
    const c = TRAFFIC_COLOR[theme];
    expect(new Set(Object.values(c)).size).toBe(4);
    for (const [level, step] of Object.entries(TRAFFIC_SEVERITY)) expect(c[level as keyof typeof TRAFFIC_SEVERITY]).toBe(SEVERITY_COLOR[theme][step]);
    // Más lento, más arriba en la escala.
    expect(TRAFFIC_SEVERITY.slower).toBeLessThan(TRAFFIC_SEVERITY.slow);
    expect(TRAFFIC_SEVERITY.slow).toBeLessThan(TRAFFIC_SEVERITY.jammed);
    expect(contrast(c.closed, MAP_THEME[theme].land)).toBeGreaterThanOrEqual(3);
  });

  it('la velocidad de las micros usa la escala de severidad', () => {
    expect(SPEED_COLOR).toBe(SEVERITY_COLOR);
  });

  describe.each(['light', 'dark'] as const)('escala de severidad, tema %s', (theme) => {
    const colors = SEVERITY_COLOR[theme];
    const land = MAP_THEME[theme].land;

    it('se lee sobre la tierra (≥ 2:1) y sus pasos son distintos', () => {
      expect(new Set(colors).size).toBe(colors.length);
      for (const color of colors) expect(contrast(color, land), color).toBeGreaterThanOrEqual(2);
    });

    it('cada paso peor es más oscuro (≥ 0,06 de claridad) y el mejor es el menos saturado', () => {
      const lch = colors.map(oklch);
      for (let i = 1; i < lch.length; i++) {
        expect(lch[i - 1].l - lch[i].l, colors[i]).toBeGreaterThanOrEqual(0.06);
        expect(lch[i].c, colors[i]).toBeGreaterThan(lch[0].c + 0.05);
      }
    });

    it.each(COLOR_VISIONS)('todos los pasos se distinguen entre sí con visión %s (≥ 0,05 OKLab)', (vision) => {
      expect(minStepDistance(colors, vision)).toBeGreaterThanOrEqual(0.05);
    });

    it.each(COLOR_VISIONS)('la cobertura, mezclada con la tierra, sigue distinguible con visión %s (≥ 0,04)', (vision) => {
      const blended = colors.map((color) => blendOver(color, land, COVERAGE_OPACITY));
      expect(minStepDistance(blended, vision)).toBeGreaterThanOrEqual(0.04);
    });
  });

  it('los tramos de cobertura cubren todas las distancias, en orden, uno por paso de la escala', () => {
    COVERAGE_BINS.forEach((bin, i) => {
      expect(bin.level).toBe(i);
      if (i > 0) expect(bin.min).toBe(COVERAGE_BINS[i - 1].max);
    });
    expect(COVERAGE_BINS[0].min).toBe(0);
    expect(COVERAGE_BINS.at(-1)!.max).toBe(Infinity);
    expect(coverageBin(0).bucket).toBe('excelente');
    expect(coverageBin(200).bucket).toBe('excelente');
    expect(coverageBin(201).bucket).toBe('buena');
    expect(coverageBin(1000).bucket).toBe('pobre');
    expect(coverageBin(5000).bucket).toBe('muy-pobre');
  });

  // La excepción: colores de semáforo, que con daltonismo se acercan más que la escala de severidad (por eso
  // la leyenda y la ficha nombran la categoría). Que no bajen de esto.
  it.each(COLOR_VISIONS)('las categorías de calidad del aire se distinguen con visión %s (≥ 0,04)', (vision) => {
    const colors = [10, 60, 90, 130, 200].map((pm) => categorize(pm).color);
    expect(minStepDistance(colors, vision)).toBeGreaterThanOrEqual(0.04);
  });
});
