// Búsqueda de paraderos por nombre como los escribe la gente: sin tildes,
// signos ni mayúsculas ("ohiggins" = "O'Higgins"), con las palabras en
// cualquier orden ("salas o'higgins" = "O'Higgins esq. Salas") y con las
// abreviaturas del GTFS ("esquina" = "esq", "avenida" = "av").

import { directionCode, fold, routePillCode } from './route-labels.ts';
import type { Route } from '@/types/transport';

const ABBREVIATIONS: Readonly<Record<string, string>> = {
  esquina: 'esq',
  avenida: 'av',
  avda: 'av',
  poblacion: 'pobl',
  pob: 'pobl',
};

/** Palabras comparables: sin tildes ni mayúsculas, el apóstrofo junta ("o'higgins" → "ohiggins"). */
export function searchWords(text: string): string[] {
  return fold(text)
    .replace(/['’`´]/g, '')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .map((word) => ABBREVIATIONS[word] ?? word);
}

interface Searchable {
  name: string;
}

/**
 * Los que tienen todas las palabras de lo buscado (cada una dentro de alguna
 * palabra del nombre), de mejor a peor: los que empiezan con lo buscado, los
 * que lo traen seguido desde el comienzo de una palabra, los que tienen cada
 * palabra al comienzo de una del nombre y el resto, cada grupo en el orden de
 * la lista.
 */
export function searchStops<T extends Searchable>(stops: readonly T[], query: string): T[] {
  const queryWords = searchWords(query);
  if (queryWords.length === 0) return [];
  const phrase = queryWords.join(' ');
  const scored: Array<{ stop: T; score: number; index: number }> = [];
  stops.forEach((stop, index) => {
    const words = searchWords(stop.name);
    if (!queryWords.every((q) => words.some((w) => w.includes(q)))) return;
    const joined = words.join(' ');
    const score = joined.startsWith(phrase)
      ? 0
      : ` ${joined}`.includes(` ${phrase}`)
        ? 1
        : queryWords.every((q) => words.some((w) => w.startsWith(q)))
          ? 2
          : 3;
    scored.push({ stop, score, index });
  });
  return scored.sort((a, b) => a.score - b.score || a.index - b.index).map((s) => s.stop);
}

/**
 * Letreros que se detienen en el paradero: el del sentido si pasa uno solo
 * ("10A" en una vereda, "10N" en la del frente), el de la línea si pasan los
 * dos o los sentidos no cargaron. Distingue los paraderos con el mismo nombre.
 */
export function stopLineCodes(stopId: string, routes: readonly Pick<Route, 'code' | 'directions'>[]): string[] {
  const codes = routes.map((route) => {
    const serving = (route.directions ?? []).filter((d) => d.stops.some((stop) => stop.id === stopId));
    return serving.length === 1 ? directionCode(route, serving[0].directionId) : routePillCode(route);
  });
  return [...new Set(codes)];
}
