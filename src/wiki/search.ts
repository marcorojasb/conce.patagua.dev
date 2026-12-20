// Buscador del wiki: busca en el título, el resumen, la categoría y las
// palabras clave de cada artículo («tne» lleva a BusPay), sin tildes ni
// mayúsculas. Los cuerpos se cargan recién al abrir un artículo, así que no
// entran: el resumen dice de qué trata cada uno.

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
  rest: ` ${foldText(`${article.summary} ${SECTION_LABELS[article.section]} ${(article.keywords ?? []).join(' ')}`)} `,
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
 * Dónde calza cada palabra de la búsqueda en un texto, con la misma regla de
 * `searchArticles` (comienzo de palabra, sin tildes ni mayúsculas), como
 * tramos [desde, hasta) del texto tal cual, ordenados y sin solaparse: para
 * marcarlos en los resultados. «pago» en «BusPay · pago electrónico» da [[9, 13]].
 */
export function matchRanges(text: string, query: string): Array<[number, number]> {
  const words = foldText(query).split(' ').filter(Boolean);
  if (words.length === 0) return [];
  // Una letra plegada por cada carácter del texto (un espacio si no es letra ni
  // cifra), así las posiciones del plegado son las del texto.
  const folded = Array.from({ length: text.length }, (_, i) => {
    const letter = text[i].normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    return /^[a-z0-9ñ]$/.test(letter) ? letter : ' ';
  }).join('');
  const ranges: Array<[number, number]> = [];
  for (const word of words) {
    for (let at = folded.indexOf(word); at >= 0; at = folded.indexOf(word, at + 1)) {
      if (at === 0 || folded[at - 1] === ' ') ranges.push([at, at + word.length]);
    }
  }
  ranges.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  const merged: Array<[number, number]> = [];
  for (const [from, to] of ranges) {
    const last = merged[merged.length - 1];
    if (last && from <= last[1]) last[1] = Math.max(last[1], to);
    else merged.push([from, to]);
  }
  return merged;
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
