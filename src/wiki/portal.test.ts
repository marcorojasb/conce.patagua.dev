import { describe, expect, it } from 'vitest';
import { findArticle } from './articles';
import {
  chileDayNumber,
  DID_YOU_KNOW,
  DID_YOU_KNOW_PER_DAY,
  FEATURED_ARTICLES,
  forDay,
  NEWS,
  NEWS_COUNT,
  ONGOING,
  splitLink,
} from './portal';

/** El texto tiene un solo enlace, entre corchetes, y se vuelve a armar igual. */
function expectOneLink(text: string): void {
  expect(text.match(/\[/g)?.length, text).toBe(1);
  const { before, link, after } = splitLink(text);
  expect(link.length, text).toBeGreaterThan(0);
  expect(`${before}[${link}]${after}`).toBe(text);
}

describe('portada del wiki', () => {
  it('destaca solo artículos que existen, sin repetir, con el tema enlazado', () => {
    for (const { slug, blurb } of FEATURED_ARTICLES) {
      expect(findArticle(slug), slug).not.toBeNull();
      expectOneLink(blurb);
    }
    expect(new Set(FEATURED_ARTICLES.map((f) => f.slug)).size).toBe(FEATURED_ARTICLES.length);
  });

  it('«Actualidad» enlaza artículos que existen, la más nueva primero y no después de su artículo', () => {
    expect(NEWS.length).toBeGreaterThanOrEqual(NEWS_COUNT);
    for (const item of NEWS) {
      const article = findArticle(item.slug);
      expect(article, item.slug).not.toBeNull();
      expect(item.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      // El artículo ya cuenta el hecho: se actualizó ese día o después.
      expect(article!.updated >= item.date, item.text).toBe(true);
      expectOneLink(item.text);
      expect(item.text.endsWith('.'), item.text).toBe(true);
    }
    const dates = NEWS.map((item) => item.date);
    expect(dates).toEqual([...dates].sort().reverse());
    for (const item of ONGOING) {
      expect(findArticle(item.slug), item.slug).not.toBeNull();
      expectOneLink(item.text);
    }
  });

  it('cada «¿Sabías que…?» enlaza una vez a un artículo que existe', () => {
    for (const item of DID_YOU_KNOW) {
      expect(findArticle(item.slug), item.slug).not.toBeNull();
      expectOneLink(item.text);
      expect(item.text.startsWith('… que ')).toBe(true);
      expect(item.text.endsWith('?')).toBe(true);
    }
    // La portada salta los del artículo destacado: igual quedan para llenar la caja.
    for (const { slug } of FEATURED_ARTICLES) {
      expect(DID_YOU_KNOW.filter((item) => item.slug !== slug).length, slug).toBeGreaterThanOrEqual(DID_YOU_KNOW_PER_DAY);
    }
  });

  it('cambia a medianoche de Chile, no de UTC', () => {
    // 2-dic-2026 a las 23:30 en Concepción (UTC−3) ya es 3-dic en UTC.
    const lateNight = chileDayNumber(new Date('2026-12-03T02:30:00Z'));
    const sameEvening = chileDayNumber(new Date('2026-12-02T15:00:00Z'));
    const nextMorning = chileDayNumber(new Date('2026-12-03T12:00:00Z'));
    expect(lateNight).toBe(sameEvening);
    expect(nextMorning).toBe(sameEvening + 1);
  });

  it('toma elementos seguidos y da la vuelta al final', () => {
    const list = ['a', 'b', 'c', 'd'];
    expect(forDay(list, 3, 0)).toEqual(['a', 'b', 'c']);
    expect(forDay(list, 3, 3)).toEqual(['d', 'a', 'b']);
    expect(forDay(list, 3, 6)).toEqual(['c', 'd', 'a']);
    expect(forDay(list, 9, 1)).toEqual(['b', 'c', 'd', 'a']);
    expect(forDay([], 3, 5)).toEqual([]);
  });
});
