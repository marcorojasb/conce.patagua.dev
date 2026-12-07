import { describe, expect, it } from 'vitest';
import { foldText, searchArticles } from './search';

describe('searchArticles', () => {
  it('ignora tildes y mayúsculas', () => {
    expect(foldText('Biotrén, LIRQUÉN')).toBe('biotren lirquen');
    expect(searchArticles('biotren').map((a) => a.slug)).toContain('biotren');
    expect(searchArticles('BIOTRÉN').map((a) => a.slug)).toContain('biotren');
  });

  it('pide todas las palabras, como comienzo de palabra', () => {
    const slugs = searchArticles('santa juana').map((a) => a.slug);
    expect(slugs[0]).toBe('ruta-201-santa-juana');
    expect(searchArticles('201 tome')).toEqual([]);
    // «pago» no encuentra «Pimentón» por tener «p», ni «ago» dentro de «pago».
    expect(searchArticles('ago')).toEqual([]);
  });

  it('pone primero lo que está en el título', () => {
    const slugs = searchArticles('tomé').map((a) => a.slug);
    expect(slugs.slice(0, 2).sort()).toEqual(['concepcion-tome', 'perimetro-exclusion-tome']);
  });

  it('un campo vacío no busca', () => {
    expect(searchArticles('   ')).toEqual([]);
  });
});
