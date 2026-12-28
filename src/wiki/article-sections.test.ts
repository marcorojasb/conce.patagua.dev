// Los artículos se leen parejos: las secciones del final llevan los mismos
// nombres y van en el mismo orden en todos, los vínculos a otros artículos
// van en «Véase también» (related.ts) y no en una lista propia, y los
// enlaces entre artículos llevan a uno que existe. La regla está en el
// manual de estilo de /wiki/sobre-este-wiki.

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { findArticle } from './articles';

const DIR = join(__dirname, 'articles');
const FILES = readdirSync(DIR).filter((f) => f.endsWith('.tsx') && !f.startsWith('_'));

function sectionTitles(source: string): string[] {
  return [...source.matchAll(/<(?:Section|CollapsibleSection)\b[^>]*?\btitle=(?:"([^"]+)"|'([^']+)')/g)].map(
    (m) => m[1] ?? m[2],
  );
}

/** Las secciones del final, en su orden. «Historia» y «Cronología» van en el mismo lugar. */
const TAIL = ['En el visor', 'Historia|Cronología', 'Datos pendientes', 'Bibliografía', 'Para programadores'];
const tailRank = (title: string) => TAIL.findIndex((t) => t.split('|').includes(title));

/** Nombres que ya tienen su forma pareja, con la que va. */
const RETIRED: Array<[RegExp, string]> = [
  [/^Vínculos/, '«Véase también» (src/wiki/related.ts)'],
  [/^Issues|^Problemas operacionales/, '«Problemas conocidos»'],
  [/^Línea (de tiempo|temporal)|^Cronología \w/, '«Cronología»'],
  [/^(Cobertura|Qué ve|Cómo se ven|Cómo lo muestra|Cómo lo usa)\b.*visor$/, '«En el visor»'],
  [/pendientes ./, '«Datos pendientes»'],
  [/^Datos \w+ pendientes/, '«Datos pendientes»'],
  [/^Fuentes|^Bibliografía ./, '«Bibliografía»'],
  [/^Limitaciones ./, '«Limitaciones»'],
  [/^Pipeline/, '«Para programadores»'],
];

describe('secciones de los artículos', () => {
  for (const file of FILES) {
    const titles = sectionTitles(readFileSync(join(DIR, file), 'utf8'));

    it(`${file}: nombres parejos`, () => {
      const wrong = titles.flatMap((title) => {
        const hit = RETIRED.find(([re]) => re.test(title));
        return hit ? [`${title} → ${hit[1]}`] : [];
      });
      expect(wrong).toEqual([]);
    });

    it(`${file}: el final en su orden`, () => {
      const first = titles.findIndex((t) => tailRank(t) >= 0);
      if (first < 0) return;
      const tail = titles.slice(first);
      // Después de la primera sección del final, solo secciones del final, en orden.
      expect(tail.filter((t) => tailRank(t) < 0)).toEqual([]);
      const ranks = tail.map(tailRank);
      expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
    });
  }
});

describe('enlaces entre artículos', () => {
  it('llevan a un artículo que existe', () => {
    const broken = FILES.flatMap((file) =>
      [...readFileSync(join(DIR, file), 'utf8').matchAll(/(?<!`)<a href="\/wiki\/([a-z0-9-]+)/g)]
        .map((m) => m[1])
        .filter((slug) => !findArticle(slug))
        .map((slug) => `${file} → ${slug}`),
    );
    expect(broken).toEqual([]);
  });

  it('una nota al inicio lleva al artículo con que se confunde', () => {
    for (const file of FILES) {
      const source = readFileSync(join(DIR, file), 'utf8');
      for (const note of source.matchAll(/<Hatnote>([\s\S]*?)<\/Hatnote>/g)) {
        expect(note[1], file).toMatch(/href="\/wiki\/[a-z0-9-]+"/);
      }
    }
  });
});
