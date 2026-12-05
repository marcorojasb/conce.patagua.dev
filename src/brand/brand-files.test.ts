import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { brandSvgFiles } from './files';
import { ISOTIPO_BOUNDS, ISOTIPO_GEOMETRY } from './isotipo';
import { PICTOGRAM_GRID, PICTOGRAM_IDS, PICTOGRAMS } from './pictograms';

describe('archivos de la marca', () => {
  it('public/ tiene los SVG que salen de la geometría (si no: npm run brand:build)', () => {
    for (const [name, content] of Object.entries(brandSvgFiles())) {
      expect(readFileSync(join(process.cwd(), 'public', name), 'utf8'), name).toBe(content);
    }
  });

  it('cada descarga del manual (/wiki/sistema-grafico) existe en public/', () => {
    const manual = readFileSync(join(process.cwd(), 'src/wiki/articles/sistema-grafico.tsx'), 'utf8');
    const hrefs = [...manual.matchAll(/href: '(\/[^']+)'/g)].map((m) => m[1]);
    expect(hrefs.length).toBeGreaterThan(5);
    for (const href of [...hrefs, ...PICTOGRAM_IDS.map((id) => `/brand/pictogramas/${id}.svg`)]) {
      expect(existsSync(join(process.cwd(), 'public', href)), href).toBe(true);
    }
  });
});

describe('pictogramas', () => {
  it('cada uno tiene dibujo, nombre y referencia, y su id es su clave', () => {
    for (const id of PICTOGRAM_IDS) {
      const p = PICTOGRAMS[id];
      expect(p.id).toBe(id);
      expect(p.fill ?? p.stroke, id).toBeTruthy();
      expect(p.label.length, id).toBeGreaterThan(0);
      expect(p.reference.length, id).toBeGreaterThan(0);
    }
  });

  it('las coordenadas caen dentro de la grilla, con al menos 1 unidad de margen', () => {
    for (const id of PICTOGRAM_IDS) {
      const { fill = '', stroke = '' } = PICTOGRAMS[id];
      // Solo coordenadas de punto: en los arcos, los radios y banderas también son números pero valen menos de 24.
      for (const n of `${fill} ${stroke}`.match(/-?\d*\.?\d+/g) ?? []) {
        const v = Number(n);
        expect(v, `${id}: ${n}`).toBeGreaterThanOrEqual(0);
        expect(v, `${id}: ${n}`).toBeLessThanOrEqual(PICTOGRAM_GRID - 1);
      }
    }
  });
});

describe('isotipo', () => {
  it('deja alrededor del dibujo un resguardo de al menos el radio del paradero menos una unidad', () => {
    const { grid, stopRadius } = ISOTIPO_GEOMETRY;
    const b = ISOTIPO_BOUNDS;
    for (const margin of [b.x0, b.y0, grid - b.x1, grid - b.y1]) expect(margin).toBeGreaterThanOrEqual(stopRadius - 1);
  });
});
