import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseColor } from '@/lib/utils';
import type { Theme } from '@/types/transport';

// Contrastes de los tokens de index.css, con el mismo método de map-theme.test.ts.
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

const linear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

function luminance(channels: number[]): number {
  const [r, g, b] = channels.map((c) => linear(c / 255));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(theme: Theme, a: string, b: string): number {
  const [hi, lo] = [luminance(cssChannels(theme, a)), luminance(cssChannels(theme, b))].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe('opción elegida (SegmentedControl y pestañas)', () => {
  it('en claro sigue siendo blanca sobre el riel gris', () => {
    expect(cssChannels('light', '--control-selected')).toEqual([255, 255, 255]);
  });

  it('en oscuro se despega del riel (≥ 1,8:1)', () => {
    expect(contrast('dark', '--control-selected', '--muted')).toBeGreaterThanOrEqual(1.8);
  });

  it.each(['light', 'dark'] as const)('en %s el texto se lee encima (≥ 7:1) y el secundario también (≥ 4,5:1)', (theme) => {
    expect(contrast(theme, '--foreground', '--control-selected')).toBeGreaterThanOrEqual(7);
    expect(contrast(theme, '--control-selected-muted', '--control-selected')).toBeGreaterThanOrEqual(4.5);
  });
});

describe('texto destructivo', () => {
  it.each(['light', 'dark'] as const)('en %s se lee sobre el fondo (≥ 4,5:1)', (theme) => {
    expect(contrast(theme, '--destructive-text', '--background')).toBeGreaterThanOrEqual(4.5);
  });
});
