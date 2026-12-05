import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FUTURE_PROJECT_COLOR, MAP_THEME, POI_COLOR, RECHARGE_COLOR, SCHOOL_COLOR, SPEED_COLOR, TRAFFIC_COLOR } from '@/lib/map-theme';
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
    };
    for (const [key, color] of [...Object.entries(POI_COLOR), ...Object.entries(SCHOOL_COLOR), ['recharge', RECHARGE_COLOR]]) {
      expect(color, key).toBe(displayRouteColor(origin[key], 'light'));
      expect(readableTextOn(color), key).toBe('#fff');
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

  it.each(['light', 'dark'] as const)('los niveles de Tráfico se leen sobre la tierra del tema %s (≥ 3:1) y son distintos', (theme) => {
    const colors = Object.values(TRAFFIC_COLOR[theme]);
    expect(new Set(colors).size).toBe(colors.length);
    for (const color of colors) expect(contrast(color, MAP_THEME[theme].land), color).toBeGreaterThanOrEqual(3);
  });

  it.each(['light', 'dark'] as const)('la velocidad de las micros se lee sobre la tierra del tema %s y va de apagada a saturada', (theme) => {
    const colors = SPEED_COLOR[theme];
    expect(new Set(colors).size).toBe(colors.length);
    for (const color of colors) expect(contrast(color, MAP_THEME[theme].land), color).toBeGreaterThanOrEqual(2);
    // El rápido pasa a segundo plano: es el menos saturado (croma OKLCH).
    const chromas = colors.map((color) => oklch(color).c);
    for (let i = 1; i < chromas.length; i++) expect(chromas[i], colors[i]).toBeGreaterThan(chromas[0] + 0.05);
    if (theme === 'light') {
      // En el claro cada paso más lento es más oscuro, con saltos que se ven.
      const lightness = colors.map((color) => oklch(color).l);
      for (let i = 1; i < lightness.length; i++) expect(lightness[i - 1] - lightness[i], colors[i]).toBeGreaterThanOrEqual(0.06);
    } else {
      // En el oscuro el orden lo lleva la saturación, como en Tráfico.
      for (let i = 1; i < chromas.length; i++) expect(chromas[i], colors[i]).toBeGreaterThan(chromas[i - 1]);
    }
  });
});
