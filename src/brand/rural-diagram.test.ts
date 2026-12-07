import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BOTTOM, DIAGRAM_SIZE, DIAGRAM_UNIT, TOP } from '@/data/network-diagram-layout';
import { RURAL_BADGES, RURAL_DIAGRAM_NODES } from '@/data/rural-diagram-layout';
import { RURAL_SERVICES } from '@/data/rural-services';
import { BRAND_COLORS } from './isotipo';
import { colorDistance } from '@/lib/color-vision';
import { DIAGRAM_PALETTES, type DiagramBox } from './diagram-kit';
import { POSTER_THEMES, diagramFiles } from './network-diagram-files';
import { RURAL_DIAGRAM_COLORS, RURAL_DIAGRAM_COLORS_DARK, ruralDiagramScene, ruralDiagramSvg, ruralServiceEdges } from './rural-diagram';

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

describe('plano de los buses rurales: datos', () => {
  const routePlaces = new Set(RURAL_SERVICES.flatMap((s) => s.routes.flatMap((r) => r.places)));

  it('cada localidad de las bases tiene lugar en el plano, y el plano no tiene de más', () => {
    const drawn = new Set(RURAL_DIAGRAM_NODES.map((n) => n.id));
    expect([...routePlaces].filter((id) => !drawn.has(id))).toEqual([]);
    expect([...drawn].filter((id) => !routePlaces.has(id))).toEqual([]);
    expect(drawn.size).toBe(RURAL_DIAGRAM_NODES.length);
  });

  it.each([
    ['papel', RURAL_DIAGRAM_COLORS, DIAGRAM_PALETTES.light.paper],
    ['oscuro', RURAL_DIAGRAM_COLORS_DARK, DIAGRAM_PALETTES.dark.paper],
  ] as const)('cada contrato tiene color propio e insignia, que se ve sobre el fondo; ninguno es el turquesa de la marca (%s)', (_, palette, paper) => {
    const colors = RURAL_SERVICES.map((s) => palette[s.code]);
    for (const [i, s] of RURAL_SERVICES.entries()) {
      expect(colors[i], s.code).toBeDefined();
      expect(RURAL_BADGES[s.code], s.code).toBeDefined();
      expect(contrast(colors[i], paper), s.code).toBeGreaterThanOrEqual(4.5);
    }
    for (const [i, a] of colors.entries()) {
      for (const b of colors.slice(i + 1)) expect(colorDistance(a, b), `${a} / ${b}`).toBeGreaterThanOrEqual(0.06);
    }
    for (const c of colors) expect([BRAND_COLORS.turquesa, BRAND_COLORS.turquesaPapel]).not.toContain(c.toLowerCase());
  });

  it.each(POSTER_THEMES)('public/plano tiene el SVG de los datos de hoy, %s (si no: npm run diagram:build)', (theme) => {
    const file = readFileSync(join(process.cwd(), 'public', diagramFiles('rurales', theme).svg), 'utf8');
    expect(file).toBe(ruralDiagramSvg(theme) + '\n');
  });

  it('el oscuro es el mismo dibujo que el de papel, con otros colores', () => {
    const shape = (svg: string) => svg.replace(/#[0-9a-f]{3,8}\b/gi, '#');
    expect(shape(ruralDiagramSvg('dark'))).toBe(shape(ruralDiagramSvg()));
  });

  it('la leyenda nombra los siete contratos y el que no tiene operador confirmado', () => {
    const svg = ruralDiagramSvg();
    for (const s of RURAL_SERVICES) expect(svg, s.code).toContain(`>${s.code}<`);
    expect(svg).toContain('sin operador confirmado');
  });
});

describe('plano de los buses rurales: dibujo', () => {
  const scene = ruralDiagramScene();
  const servedBy = new Map(RURAL_SERVICES.map((s) => [s.code, new Set(s.routes.flatMap((r) => r.places))]));

  it('dibuja cada tramo de cada contrato', () => {
    const drawn = new Set(scene.strokes.map((s) => s.what));
    for (const s of RURAL_SERVICES) for (const edge of ruralServiceEdges(s)) expect(drawn.has(`${s.code} ${edge}`), `${s.code} ${edge}`).toBe(true);
  });

  it('todos los trazos van a 0, 45 o 90 grados', () => {
    for (const stroke of scene.strokes) {
      for (let i = 1; i < stroke.points.length; i++) {
        const [dx, dy] = [stroke.points[i][0] - stroke.points[i - 1][0], stroke.points[i][1] - stroke.points[i - 1][1]];
        const octilinear = Math.abs(dx) < 0.01 || Math.abs(dy) < 0.01 || Math.abs(Math.abs(dx) - Math.abs(dy)) < 0.01;
        expect(octilinear, `${stroke.what}, segmento ${i}: ${dx.toFixed(2)}, ${dy.toFixed(2)}`).toBe(true);
      }
    }
  });

  it('el plano queda entre el título y el pie, y dentro del ancho', () => {
    const [top, bottom] = [TOP * DIAGRAM_UNIT, BOTTOM * DIAGRAM_UNIT];
    for (const stroke of scene.strokes) for (const [, y] of stroke.points) expect(y, stroke.what).toBeGreaterThan(top);
    for (const stroke of scene.strokes) for (const [, y] of stroke.points) expect(y, stroke.what).toBeLessThan(bottom);
    for (const label of scene.labels) {
      expect(label.y1, label.text).toBeLessThan(bottom);
      expect(label.x0, label.text).toBeGreaterThan(0);
      expect(label.x1, label.text).toBeLessThan(DIAGRAM_SIZE.width);
    }
    expect(scene.legendBottom).toBeLessThan(bottom);
  });

  const PAD = 2;
  const overlaps = (a: DiagramBox, b: DiagramBox) => a.x0 < b.x1 + PAD && b.x0 < a.x1 + PAD && a.y0 < b.y1 + PAD && b.y0 < a.y1 + PAD;

  it('ningún rótulo pisa a otro', () => {
    const hits: string[] = [];
    scene.labels.forEach((a, i) => {
      for (const b of scene.labels.slice(i + 1)) if (a.text !== b.text && overlaps(a, b)) hits.push(`${a.text} / ${b.text}`);
    });
    expect(hits).toEqual([]);
  });

  it('ningún rótulo pisa una línea ni un disco', () => {
    const hits: string[] = [];
    for (const label of scene.labels) {
      for (const stroke of scene.strokes) {
        const r = stroke.width / 2;
        const box = { x0: label.x0 - r, y0: label.y0 - r, x1: label.x1 + r, y1: label.y1 + r };
        for (let i = 1; i < stroke.points.length; i++) {
          const [p, q] = [stroke.points[i - 1], stroke.points[i]];
          const steps = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 2);
          const touches = Array.from({ length: steps + 1 }, (_, k) => [p[0] + ((q[0] - p[0]) * k) / steps, p[1] + ((q[1] - p[1]) * k) / steps]).some(
            ([x, y]) => x > box.x0 && x < box.x1 && y > box.y0 && y < box.y1,
          );
          if (touches) {
            hits.push(`${label.text} / ${stroke.what}`);
            break;
          }
        }
      }
      for (const disc of scene.discs) {
        const [x, y] = disc.at;
        if (x + disc.r > label.x0 && x - disc.r < label.x1 && y + disc.r > label.y0 && y - disc.r < label.y1) hits.push(`${label.text} / ${disc.what}`);
      }
    }
    expect(hits).toEqual([]);
  });

  it('una línea solo pasa por localidades de su contrato', () => {
    // Si pasara por otra, el plano diría que ese servicio para ahí.
    const hits: string[] = [];
    for (const stroke of scene.strokes) {
      const served = servedBy.get(stroke.what.split(' ')[0]) ?? new Set<string>();
      for (const disc of scene.discs) {
        if (served.has(disc.what)) continue;
        const near = stroke.points.slice(1).some((b, i) => {
          const a = stroke.points[i];
          const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
          const len = dx * dx + dy * dy;
          const t = len ? Math.max(0, Math.min(1, ((disc.at[0] - a[0]) * dx + (disc.at[1] - a[1]) * dy) / len)) : 0;
          return Math.hypot(disc.at[0] - a[0] - t * dx, disc.at[1] - a[1] - t * dy) < disc.r + stroke.width / 2;
        });
        if (near) hits.push(`${stroke.what} / ${disc.what}`);
      }
    }
    expect(hits).toEqual([]);
  });
});
