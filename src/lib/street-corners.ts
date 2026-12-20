// Esquinas para escribir A y B en el planificador: «O'Higgins con
// Caupolicán», «caupolican ohiggins» o «paicavi y chacabuco». El índice
// (scripts/extract-street-corners.ts, ~18 mil esquinas de OSM) baja recién
// cuando alguien escribe, en un chunk aparte, y se busca en el teléfono: lo
// escrito no sale a ningún servicio.

import { useEffect, useState } from 'react';
import { decodeCorners, type StreetCorner } from './street-corners-codec.ts';
import { searchWords } from './stop-search.ts';

export interface CornerIndex {
  streets: readonly string[];
  /** De más a menos habitantes. */
  communes: readonly string[];
  corners: readonly StreetCorner[];
  /** Palabras comparables de cada calle (como searchWords, con b = v). */
  words: ReadonlyArray<readonly string[]>;
}

export interface CornerHit {
  /** «Caupolicán esq. O'Higgins»: la calle que más calza primero. */
  name: string;
  /** La comuna: hay esquinas con los mismos nombres en varias. */
  commune: string | null;
  lat: number;
  lng: number;
}

const sound = (word: string) => word.replaceAll('v', 'b');

/** Una palabra por bit. */
const MAX_WORDS = 16;
const bits = (mask: number) => {
  let count = 0;
  for (let m = mask; m; m &= m - 1) count += 1;
  return count;
};

/** Lo que separa las dos calles al escribir: no es parte de ningún nombre. */
const JOINERS = new Set(['con', 'y', 'esq', 'esquina']);

export function buildCornerIndex(
  streets: readonly string[],
  points: readonly number[],
  communes: readonly string[] = [],
  communeOf = '',
): CornerIndex {
  return { streets, communes, corners: decodeCorners(points, communeOf), words: streets.map((name) => searchWords(name).map(sound)) };
}

/**
 * Las esquinas con todas las palabras de lo buscado repartidas entre sus dos
 * calles, de mejor a peor: cada palabra al comienzo de una palabra de la
 * calle antes que dentro de ella, las calles de nombre más corto antes
 * («Caupolicán» antes que «Pasaje Caupolicán Norte») y, con los mismos
 * nombres, la comuna con más habitantes antes. Con «con», «y» o «esq.» entre
 * las dos, cada lado tiene que estar en una calle distinta. La calle que
 * calza con lo primero que se escribió va primero en el nombre.
 */
export function searchCorners(index: CornerIndex, query: string, limit = 5): CornerHit[] {
  const typed = searchWords(query).map(sound);
  // «manuel rodriguez chiguayante»: la comuna al final acota (si queda algo de calle antes).
  const { words: raw, commune: onlyCommune } = communeAtEnd(index, typed);
  // «con» o «y» solos entre dos calles las separan; al comienzo o al final son parte de lo escrito.
  const cut = raw.findIndex((word, i) => i > 0 && i < raw.length - 1 && JOINERS.has(word));
  const sides = cut > 0 ? [raw.slice(0, cut), raw.slice(cut + 1).filter((w) => !JOINERS.has(w))] : null;
  const words = (sides ? sides.flat() : raw).slice(0, MAX_WORDS);
  if (words.length === 0 || words.join('').length < 3) return [];
  // Por calle, qué palabras de lo buscado tiene (bit por palabra) y si todas al comienzo de una palabra.
  const masks = new Uint32Array(index.streets.length);
  const prefixMasks = new Uint32Array(index.streets.length);
  index.words.forEach((streetWords, s) => {
    words.forEach((q, k) => {
      if (streetWords.some((w) => w.includes(q))) masks[s] |= 1 << k;
      if (streetWords.some((w) => w.startsWith(q))) prefixMasks[s] |= 1 << k;
    });
  });
  const all = (1 << words.length) - 1;
  const left = sides ? (1 << sides[0].length) - 1 : 0;
  const right = all & ~left;
  const scored: Array<{ corner: StreetCorner; first: number; second: number; score: number }> = [];
  for (const corner of index.corners) {
    if (onlyCommune >= 0 && corner.commune !== onlyCommune) continue;
    const ma = masks[corner.a];
    const mb = masks[corner.b];
    if ((ma | mb) !== all) continue;
    let first = corner.a;
    let second = corner.b;
    if (sides) {
      // Cada lado entero en una calle: a con el primero o b con el primero.
      if ((ma & left) === left && (mb & right) === right) {
        first = corner.a;
        second = corner.b;
      } else if ((mb & left) === left && (ma & right) === right) {
        first = corner.b;
        second = corner.a;
      } else continue;
    } else if ((mb & 1) > (ma & 1) || ((mb & 1) === (ma & 1) && bits(mb) > bits(ma))) {
      // Sin separador, primero la calle de la primera palabra (o la que trae más de lo escrito).
      first = corner.b;
      second = corner.a;
    }
    const prefix = (prefixMasks[corner.a] | prefixMasks[corner.b]) === all ? 0 : 1;
    // Una esquina con una sola de las calles escritas va después de las que tienen las dos.
    const both = ma !== 0 && mb !== 0 ? 0 : 1;
    const commune = corner.commune < 0 ? index.communes.length : corner.commune;
    scored.push({
      corner,
      first,
      second,
      score: (both * 2 + prefix) * 1e6 + (index.streets[first].length + index.streets[second].length) * 100 + commune,
    });
  }
  scored.sort((x, y) => x.score - y.score);
  return scored.slice(0, limit).map(({ corner, first, second }) => ({
    name: `${index.streets[first]} esq. ${index.streets[second]}`,
    commune: index.communes[corner.commune] ?? null,
    lat: corner.lat,
    lng: corner.lng,
  }));
}

/** Las últimas palabras como el comienzo del nombre de una comuna («san pedro», «chiguayante», «conce»); −1 si no. */
function communeAtEnd(index: CornerIndex, words: string[]): { words: string[]; commune: number } {
  for (let take = Math.min(5, words.length - 1); take >= 1; take--) {
    const tail = words.slice(-take);
    const found = index.communes.findIndex((name) => {
      const parts = searchWords(name).map(sound);
      return tail.length <= parts.length && tail.every((word, i) => (i === tail.length - 1 ? parts[i].startsWith(word) : parts[i] === word));
    });
    // Con 4 letras o más: «san» solo no es San Pedro.
    if (found >= 0 && tail.join('').length >= 4) return { words: words.slice(0, -take), commune: found };
  }
  return { words, commune: -1 };
}

let loading: Promise<CornerIndex> | null = null;

/** El índice, que baja una sola vez por visita. */
export function loadCornerIndex(): Promise<CornerIndex> {
  loading ??= import('@/data/street-corners.generated').then((data) =>
    buildCornerIndex(data.CORNER_STREETS, data.CORNER_POINTS, data.CORNER_COMMUNES, data.CORNER_COMMUNE_OF),
  );
  return loading;
}

/** El índice cuando `wanted` (alguien escribe en A o B); null mientras baja o si falló. */
export function useCornerIndex(wanted: boolean): CornerIndex | null {
  const [index, setIndex] = useState<CornerIndex | null>(null);
  useEffect(() => {
    if (!wanted || index) return;
    let cancelled = false;
    loadCornerIndex()
      .then((loaded) => {
        if (!cancelled) setIndex(loaded);
      })
      .catch(() => {
        loading = null;
      });
    return () => {
      cancelled = true;
    };
  }, [wanted, index]);
  return index;
}
