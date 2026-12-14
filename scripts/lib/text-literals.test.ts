import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { textExcess } from './text-budget.ts';
import { literalKey, textLiterals } from './text-literals.ts';

// «Mostrar antes que escribir» (AGENTS.md): ningún texto que el código escribe para la pantalla pasa del tope de
// su zona. Los que ya estaban quedan en scripts/text-literals.baseline.json con su largo, y esa lista solo baja.

const ROOT = join(import.meta.dirname, '..', '..');
const BASELINE: Record<string, number> = JSON.parse(readFileSync(join(ROOT, 'scripts/text-literals.baseline.json'), 'utf8'));

describe('textos del código de la pantalla', () => {
  const literals = textLiterals(ROOT);
  const over = literals.flatMap((literal) => {
    const excess = textExcess(literal);
    return excess ? [{ key: literalKey(literal), where: `${literal.file}:${literal.line}`, words: excess.words, sentences: excess.sentences, literal }] : [];
  });

  it('lee los textos del visor', () => {
    expect(literals.length).toBeGreaterThan(1000);
    expect(literals.some((l) => l.text === 'Sobre estos datos')).toBe(true);
  });

  it('ningún texto nuevo pasa del tope: se muestra con una insignia, un chip, un pictograma o una gráfica, o se explica en «Sobre estos datos»', () => {
    const fresh = over.filter((o) => !(o.key in BASELINE)).map((o) => `${o.where} [${o.literal.zone}] ${o.words} palabras, ${o.sentences} oraciones: ${o.literal.text}`);
    expect(fresh).toEqual([]);
  });

  it('los que ya estaban no crecen', () => {
    const grown = over.filter((o) => o.key in BASELINE && o.words > BASELINE[o.key]).map((o) => `${o.where}: ${BASELINE[o.key]} → ${o.words} palabras`);
    expect(grown).toEqual([]);
  });

  it('la lista de los que ya estaban solo baja: un texto arreglado sale de scripts/text-literals.baseline.json', () => {
    const current = new Set(over.map((o) => o.key));
    expect(Object.keys(BASELINE).filter((key) => !current.has(key))).toEqual([]);
  });
});
