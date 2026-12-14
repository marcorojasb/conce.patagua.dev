import { describe, expect, it } from 'vitest';
import { foldText, matchRanges, searchArticles } from './search';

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

  it('encuentra por las palabras clave del artículo', () => {
    expect(searchArticles('tne').map((a) => a.slug)).toContain('buspay');
    expect(searchArticles('silla de ruedas').map((a) => a.slug)).toEqual(['micros-alto-estandar']);
  });

  it('marca dónde calza cada palabra, con la misma regla', () => {
    const marked = (text: string, query: string) => matchRanges(text, query).map(([from, to]) => text.slice(from, to));
    expect(matchRanges('BusPay · pago electrónico', 'pago')).toEqual([[9, 13]]);
    // Sin tildes ni mayúsculas, y el tramo es el del texto con su tilde.
    expect(marked('Biotrén · extensiones y proyectos', 'BIOTREN ext')).toEqual(['Biotrén', 'ext']);
    expect(marked('Concepción ↔ Tomé', 'tome conce')).toEqual(['Conce', 'Tomé']);
    // Solo al comienzo de una palabra: «ago» no calza dentro de «pago».
    expect(matchRanges('BusPay · pago electrónico', 'ago')).toEqual([]);
    // Dos palabras que se pisan quedan en un solo tramo.
    expect(marked('Ruta 201 y 201 AU · Santa Juana', 'san santa')).toEqual(['Santa']);
    expect(matchRanges('Biotrén', '   ')).toEqual([]);
  });

  it('un campo vacío no busca', () => {
    expect(searchArticles('   ')).toEqual([]);
  });
});
