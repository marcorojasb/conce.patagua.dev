import { describe, expect, it } from 'vitest';
import { findArticle } from './articles';
import { chileDayNumber, DID_YOU_KNOW, DID_YOU_KNOW_PER_DAY, FEATURED_ARTICLES, forDay, splitLink } from './portal';

describe('portada del wiki', () => {
  it('destaca solo artículos que existen, sin repetir', () => {
    for (const { slug } of FEATURED_ARTICLES) expect(findArticle(slug), slug).not.toBeNull();
    expect(new Set(FEATURED_ARTICLES.map((f) => f.slug)).size).toBe(FEATURED_ARTICLES.length);
  });

  it('cada «¿Sabías que…?» enlaza una vez a un artículo que existe', () => {
    for (const item of DID_YOU_KNOW) {
      expect(findArticle(item.slug), item.slug).not.toBeNull();
      expect(item.text.match(/\[/g)?.length, item.text).toBe(1);
      const { before, link, after } = splitLink(item.text);
      expect(link.length).toBeGreaterThan(0);
      expect(`${before}[${link}]${after}`).toBe(item.text);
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
