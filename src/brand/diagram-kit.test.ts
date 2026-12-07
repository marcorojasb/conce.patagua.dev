import { describe, expect, it } from 'vitest';
import { BIOTREN_IDENTITY, INTERURBAN_IDENTITY } from '@/data/route-identity';
import { BASEMAP_PALETTE } from '@/lib/basemap-style';
import { DIAGRAM_PALETTES, INK, PAPER, diagramTheme, lineColor, withDiagramTheme, type DiagramTheme } from './diagram-kit';

/** Contraste WCAG entre dos colores hex de 6 dígitos. */
function contrast(a: string, b: string): number {
  const lum = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const THEMES: DiagramTheme[] = ['light', 'dark'];

describe('afiches: colores de cada tema', () => {
  it.each(THEMES)('el agua es la del mapa base del mismo tema (%s)', (theme) => {
    expect(DIAGRAM_PALETTES[theme].water).toBe(BASEMAP_PALETTE[theme].water);
    expect(DIAGRAM_PALETTES[theme].waterLabel).toBe(BASEMAP_PALETTE[theme].waterLabel);
  });

  it.each(THEMES)('texto, bordes y rótulos del agua se leen sobre su fondo (%s)', (theme) => {
    const p = DIAGRAM_PALETTES[theme];
    expect(contrast(p.ink, p.paper)).toBeGreaterThanOrEqual(7);
    expect(contrast(p.muted, p.paper)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(p.waterLabel, p.water)).toBeGreaterThanOrEqual(3);
    expect(contrast(p.pipeEdge, p.paper)).toBeGreaterThanOrEqual(3);
  });

  it.each(THEMES)('las líneas del Biotrén y los interurbanos se ven sobre el fondo (%s)', (theme) => {
    withDiagramTheme(theme, () => {
      for (const [code, color] of Object.entries({ ...BIOTREN_IDENTITY, ...INTERURBAN_IDENTITY })) {
        expect(contrast(lineColor(color), DIAGRAM_PALETTES[theme].paper), code).toBeGreaterThanOrEqual(3);
      }
    });
  });

  it('withDiagramTheme cambia los colores solo mientras dibuja', () => {
    const seen = withDiagramTheme('dark', () => ({ theme: diagramTheme(), ink: INK, paper: PAPER, l1: lineColor(BIOTREN_IDENTITY.L1) }));
    expect(seen).toEqual({ theme: 'dark', ink: DIAGRAM_PALETTES.dark.ink, paper: DIAGRAM_PALETTES.dark.paper, l1: '#38bdf8' });
    expect([diagramTheme(), INK, PAPER, lineColor(BIOTREN_IDENTITY.L1)]).toEqual(['light', DIAGRAM_PALETTES.light.ink, DIAGRAM_PALETTES.light.paper, BIOTREN_IDENTITY.L1]);
    expect(() => withDiagramTheme('dark', () => { throw new Error('x'); })).toThrow('x');
    expect(diagramTheme()).toBe('light');
  });
});
