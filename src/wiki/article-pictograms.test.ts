import { describe, expect, it } from 'vitest';
import { PICTOGRAM_IDS } from '@/brand/pictograms';
import { ARTICLE_PICTOGRAM } from './article-pictograms';
import { findArticle } from './articles';

describe('pictogramas de los artículos', () => {
  it('solo nombran artículos que existen y pictogramas del sistema', () => {
    const entries = Object.entries(ARTICLE_PICTOGRAM);
    expect(entries.filter(([slug]) => !findArticle(slug)).map(([slug]) => slug)).toEqual([]);
    expect(entries.filter(([, id]) => !PICTOGRAM_IDS.includes(id!)).map(([slug]) => slug)).toEqual([]);
  });
});
