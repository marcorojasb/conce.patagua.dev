// Buscador del wiki: busca en el título, el resumen y la categoría de cada
// artículo, sin tildes ni mayúsculas. Los cuerpos se cargan recién al abrir un
// artículo, así que no entran: el resumen dice de qué trata cada uno.

import { ARTICLES, SECTION_LABELS, type ArticleMeta } from './articles';

/** «Biotrén, Lirquén» → «biotren lirquen». */
export function foldText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9ñ]+/g, ' ')
    .trim();
}

interface Indexed {
  article: ArticleMeta;
  title: string;
  rest: string;
}

const INDEX: Indexed[] = ARTICLES.map((article) => ({
  article,
  title: ` ${foldText(article.title)} `,
  rest: ` ${foldText(`${article.summary} ${SECTION_LABELS[article.section]}`)} `,
}));

/**
 * Artículos con todas las palabras de la búsqueda (cada una como comienzo de
 * palabra). Primero los que las tienen en el título.
 */
export function searchArticles(query: string): ArticleMeta[] {
  const words = foldText(query).split(' ').filter(Boolean);
  if (words.length === 0) return [];
  const scored: Array<{ article: ArticleMeta; score: number }> = [];
  for (const { article, title, rest } of INDEX) {
    let score = 0;
    let all = true;
    for (const word of words) {
      if (title.includes(` ${word}`)) score += 3;
      else if (rest.includes(` ${word}`)) score += 1;
      else {
        all = false;
        break;
      }
    }
    if (all) scored.push({ article, score });
  }
  return scored.sort((a, b) => b.score - a.score).map((s) => s.article);
}

/**
 * Para una dirección que no existe («/wiki/biotren-tarifas»): los artículos
 * que tienen más de sus palabras (de 3 letras o más), primero los que las
 * tienen en el título.
 */
export function similarArticles(slug: string, limit = 5): ArticleMeta[] {
  const words = foldText(decodeURIComponent(slug)).split(' ').filter((word) => word.length >= 3);
  const hits = new Map<ArticleMeta, number>();
  for (const word of words) {
    searchArticles(word).forEach((article, rank) => hits.set(article, (hits.get(article) ?? 0) + 100 - rank));
  }
  return [...hits.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([article]) => article);
}
