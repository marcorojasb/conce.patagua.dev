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

function contrastOf(a: number[], b: number[]): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

function contrast(theme: Theme, a: string, b: string): number {
  return contrastOf(cssChannels(theme, a), cssChannels(theme, b));
}

/** `fg` con opacidad `alpha` pintado sobre `bg` (text-foreground/70 sobre el riel). */
function over(theme: Theme, fg: string, alpha: number, bg: string): number[] {
  const [top, below] = [cssChannels(theme, fg), cssChannels(theme, bg)];
  return top.map((c, i) => Math.round(alpha * c + (1 - alpha) * below[i]));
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

describe('opción no elegida y pestaña inactiva', () => {
  it.each(['light', 'dark'] as const)('en %s, foreground/70 se lee sobre el riel (≥ 4,5:1)', (theme) => {
    expect(contrastOf(over(theme, '--foreground', 0.7, '--muted'), cssChannels(theme, '--muted'))).toBeGreaterThanOrEqual(4.5);
  });
});

describe('texto destructivo', () => {
  it.each(['light', 'dark'] as const)('en %s se lee sobre el fondo (≥ 4,5:1)', (theme) => {
    expect(contrast(theme, '--destructive-text', '--background')).toBeGreaterThanOrEqual(4.5);
  });
});

// El campo de Tarjeta BusApp va sobre el fondo del panel (bg-transparent): su
// borde rojo de error tiene que distinguirse de él, no solo el texto de ayuda.
describe('borde del campo inválido (Tarjeta BusApp)', () => {
  const tool = readFileSync(new URL('../components/busapp-card-tool.tsx', import.meta.url), 'utf8');
  const token = /invalid && 'border-\[color:hsl\(var\((--[a-z-]+)\)\)\]'/.exec(tool)?.[1];

  it.each(['light', 'dark'] as const)('en %s se distingue del fondo (≥ 3:1, WCAG 1.4.11)', (theme) => {
    expect(token, 'clase del borde inválido en busapp-card-tool.tsx').toBeDefined();
    expect(contrast(theme, token!, '--background')).toBeGreaterThanOrEqual(3);
  });
});
