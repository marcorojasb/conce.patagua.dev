import { describe, expect, it } from 'vitest';
import { ARTICLES, findArticle, SECTIONS } from './articles';
import { relatedArticles, sameSectionArticles, SEE_ALSO_SLUGS } from './related';

describe('Véase también', () => {
  it('solo nombra artículos que existen', () => {
    expect(SEE_ALSO_SLUGS.filter((slug) => !findArticle(slug))).toEqual([]);
  });

  it('vale en los dos sentidos y no se nombra a sí mismo', () => {
    for (const article of ARTICLES) {
      for (const other of relatedArticles(article.slug)) {
        expect(other.slug).not.toBe(article.slug);
        expect(relatedArticles(other.slug, Infinity).map((a) => a.slug)).toContain(article.slug);
      }
    }
  });

  it('cada artículo lleva a otro, por la tabla o por su categoría', () => {
    const alone = ARTICLES.filter((a) => {
      const related = relatedArticles(a.slug);
      return related.length + sameSectionArticles(a, related).length === 0;
    });
    expect(alone.map((a) => a.slug)).toEqual([]);
  });
});

describe('categorías', () => {
  it('cada artículo está en una categoría de la portada', () => {
    const ids = new Set(SECTIONS.map((s) => s.id));
    expect(ARTICLES.filter((a) => !ids.has(a.section)).map((a) => a.slug)).toEqual([]);
  });
});
