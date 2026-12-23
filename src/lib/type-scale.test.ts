import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { TYPE_SCALE } from './type-scale';

// La escala de letras se vigila aquí: un tamaño o un grosor fuera de ella
// falla, para que no vuelvan los siete tamaños sueltos de antes (plan de
// unificación, G5). El wiki queda fuera: tiene su escala de lectura.

const ROOT = join(__dirname, '..', '..');
const SRC = join(ROOT, 'src');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return path === join(SRC, 'wiki') ? [] : sourceFiles(path);
    return /\.(ts|tsx)$/.test(name) && !/\.test\./.test(name) ? [path] : [];
  });
}

/** Cada texto entre comillas que parece una lista de clases. */
function classStrings(file: string): string[] {
  const text = readFileSync(file, 'utf8');
  return [...text.matchAll(/(["'`])((?:(?!\1)[^\n])*)\1/g)].map((m) => m[2]);
}

const NAMED = new Set(TYPE_SCALE.map((step) => step.role));
// Tamaños de Tailwind sin nombre de la escala: text-xs, text-[13px], md:text-sm…
const SIZE_UTILITY = /(?<![\w-])((?:[a-z0-9-]+:)*)text-(\[\d+(?:\.\d+)?(?:px|rem|em)\]|xs|sm|base|lg|xl|[2-9]xl|nota|detalle|cuerpo|destacado|titulo|insignia)(?![\w[-])/g;
const WEIGHT_UTILITY = /(?<![\w-])font-(thin|extralight|light|normal|medium|semibold|bold|extrabold|black|\[\d+\])(?![\w-])/g;

// Excepciones con su porqué (ver type-scale.ts).
const INPUT_FILES = new Set(['src/components/ui/input-variants.ts', 'src/components/ui/command.tsx', 'src/components/ui/select-chip.tsx']);

describe('escala de letras', () => {
  it('tailwind.config.js tiene los mismos tamaños con nombre', () => {
    const config = readFileSync(join(ROOT, 'tailwind.config.js'), 'utf8');
    const block = /fontSize:\s*\{([^}]*)\}/.exec(config)?.[1] ?? '';
    const sizes = Object.fromEntries([...block.matchAll(/(\w+):\s*'(\d+px)'/g)].map((m) => [m[1], m[2]]));
    expect(sizes).toEqual(Object.fromEntries(TYPE_SCALE.map((step) => [step.role, `${step.px}px`])));
  });

  it('el visor solo usa los tamaños con nombre', () => {
    const offenders: string[] = [];
    for (const file of sourceFiles(SRC)) {
      const rel = relative(ROOT, file);
      for (const cls of classStrings(file)) {
        for (const m of cls.matchAll(SIZE_UTILITY)) {
          const [token, variant, size] = m;
          if (NAMED.has(size as never)) continue;
          // Campos de texto en pantallas táctiles: 16 px para que el iPhone no agrande la página.
          if (size === 'base' && variant === 'coarse:' && INPUT_FILES.has(rel)) continue;
          offenders.push(`${rel}: ${token}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it('el visor usa tres grosores; el 700 solo en la letra de la insignia y de los títulos', () => {
    const offenders: string[] = [];
    for (const file of sourceFiles(SRC)) {
      const rel = relative(ROOT, file);
      for (const cls of classStrings(file)) {
        for (const m of cls.matchAll(WEIGHT_UTILITY)) {
          const weight = m[1];
          if (weight === 'normal' || weight === 'medium' || weight === 'semibold') continue;
          if (weight === 'bold' && /(?<![\w-])font-(condensed|display)(?![\w-])/.test(cls)) continue;
          offenders.push(`${rel}: ${m[0]}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it('la hoja de estilos usa la escala salvo las marcas y los créditos del mapa', () => {
    const css = readFileSync(join(SRC, 'index.css'), 'utf8');
    const allowed = new Set(TYPE_SCALE.map((step) => step.px));
    // Créditos del mapa (10 px), la cifra de la calidad del aire en su círculo de 20 px (9 px)
    // y el texto del wiki (16 y 15 px, su escala de lectura, con el título del artículo y los de
    // sus secciones en la letra angosta de los títulos).
    const exceptions = new Map([
      ['.leaflet-control-attribution', [10]],
      ['.aq-marker', [9]],
      ['.wiki-body > div', [16, 15]],
      ['.wiki-title', [30, 36]],
      ['.wiki-h2', [22, 24]],
    ]);
    const offenders: string[] = [];
    for (const rule of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const selector = rule[1].trim().split('\n').pop()!.trim();
      for (const size of rule[2].matchAll(/font-size:\s*(\d+(?:\.\d+)?)px/g)) {
        const px = Number(size[1]);
        if (allowed.has(px)) continue;
        if ([...exceptions].some(([sel, sizes]) => selector.startsWith(sel) && sizes.includes(px))) continue;
        offenders.push(`${selector}: ${px}px`);
      }
    }
    expect(offenders).toEqual([]);
  });
});
