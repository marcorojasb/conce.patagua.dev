// Búsqueda de paraderos por nombre como los escribe la gente: sin tildes,
// signos ni mayúsculas ("ohiggins" = "O'Higgins"), con las palabras en
// cualquier orden ("salas o'higgins" = "O'Higgins esq. Salas"), con las
// abreviaturas del GTFS ("esquina" = "esq", "avenida" = "av"), b o v
// ("paicabi" = "Paicaví") y algunas siglas ("UBB", "UdeC").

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

/**
 * Siglas y nombres de uso diario que no están en los datos: «UBB» es la
 * Universidad del Bío-Bío y la Plaza de la Independencia es la de los
 * paraderos «Plaza de Armas». Se cambian por palabras que sí están.
 */
const ALIASES: ReadonlyArray<[RegExp, string]> = [
  [/^ubb$/, 'universidad bio'],
  [/^(?:udec|u de c|udc)$/, 'universidad de concepcion'],
  [/^(?:ucsc|u catolica|catolica)$/, 'universidad catolica'],
  [/^(?:unab|u andres bello)$/, 'universidad andres bello'],
  [/^(?:ust|u santo tomas)$/, 'santo tomas'],
  [/^plaza (?:de la )?independencia$/, 'plaza de armas'],
];

function withAliases(words: string[]): string[] {
  const phrase = words.join(' ');
  for (const [pattern, replacement] of ALIASES) {
    if (pattern.test(phrase)) return replacement.split(' ');
  }
  return words;
}

/** «Paicabí» encuentra Paicaví: la b y la v suenan igual. */
const sound = (word: string) => word.replaceAll('v', 'b');

interface Searchable {
  name: string;
}

/**
 * Cada palabra buscada calza con una palabra distinta del nombre: «colo colo»
 * es Colo Colo y no Loma Colorada, donde las dos caían en «colorada».
 */
function eachInItsOwnWord(queryWords: readonly string[], words: readonly string[], fits: (word: string, q: string) => boolean): boolean {
  const [q, ...rest] = queryWords;
  if (q === undefined) return true;
  return words.some((word, i) => fits(word, q) && eachInItsOwnWord(rest, words.filter((_, j) => j !== i), fits));
}

/** Qué tan bien calza un nombre, de mejor (0) a peor (3). */
export type StopMatchScore = 0 | 1 | 2 | 3;

/**
 * Los que tienen todas las palabras de lo buscado (cada una dentro de una
 * palabra distinta del nombre), de mejor a peor: los que empiezan con lo
 * buscado (0), los que lo traen seguido desde el comienzo de una palabra, o
 * escrito junto («bio bio» en Biobío) (1), los que tienen cada palabra al
 * comienzo de una del nombre (2) y el resto (3), cada grupo en el orden de la
 * lista.
 */
export function rankStops<T extends Searchable>(stops: readonly T[], query: string): Array<{ item: T; score: StopMatchScore }> {
  const queryWords = withAliases(searchWords(query)).map(sound);
  if (queryWords.length === 0) return [];
  const phrase = queryWords.join(' ');
  const squashed = queryWords.join('');
  const score = (name: string): StopMatchScore | null => {
    const words = searchWords(name).map(sound);
    const joined = words.join(' ');
    if (joined.startsWith(phrase)) return 0;
    if (` ${joined}`.includes(` ${phrase}`) || words.some((word) => word.startsWith(squashed))) return 1;
    if (eachInItsOwnWord(queryWords, words, (word, q) => word.startsWith(q))) return 2;
    return eachInItsOwnWord(queryWords, words, (word, q) => word.includes(q)) ? 3 : null;
  };
  return stops
    .flatMap((item) => {
      const fit = score(item.name);
      return fit === null ? [] : [{ item, score: fit }];
    })
    .sort((a, b) => a.score - b.score);
}

/** Los que calzan, de mejor a peor (rankStops). */
export function searchStops<T extends Searchable>(stops: readonly T[], query: string): T[] {
  return rankStops(stops, query).map(({ item }) => item);
}

/**
 * El código que muestra la ficha («Código 38520») es el `stop_id` del GTFS, y
 * la fuente en vivo lo escribe con una P delante. Acepta los dos, con o sin
 * «código» o «paradero» antes. null si lo buscado no es un código.
 */
export function stopCodeQuery(query: string): string | null {
  const match = /^(?:(?:codigo|cod|paradero)\.?\s*)?p?\s*(\d{3,9})$/.exec(fold(query.trim()));
  return match ? match[1] : null;
}

/**
 * Paraderos por su código: el exacto primero y, desde 4 cifras, los que
 * empiezan así (alguien que va escribiendo «3852…»).
 */
export function searchStopsByCode<T extends { id: string }>(stops: readonly T[], query: string): T[] {
  const code = stopCodeQuery(query);
  if (!code) return [];
  const exact = `gtfs-stop-${code}`;
  const first = stops.filter((stop) => stop.id === exact);
  if (code.length < 4) return first;
  return first.concat(stops.filter((stop) => stop.id !== exact && stop.id.startsWith(exact)));
}

/**
 * Paraderos por código («38520», «P38520») y después por nombre, y qué tan
 * bien calza el primero, para decidir si van antes que los lugares.
 */
export function findStops<T extends Searchable & { id: string }>(stops: readonly T[], query: string): { items: T[]; best: StopMatchScore | null } {
  const byCode = searchStopsByCode(stops, query);
  const byName = rankStops(stops, query).filter(({ item }) => !byCode.includes(item));
  return { items: byCode.concat(byName.map(({ item }) => item)), best: byCode.length > 0 ? 0 : (byName[0]?.score ?? null) };
}

/** Una línea que se detiene en el paradero, como la dibujan StopRow y LineLabel. */
export interface StopLineRef {
  routeId: string;
  code: string;
  color: string;
  /** Destino del sentido que pasa; sin él si pasan los dos o el paradero es el final. */
  destination?: string;
  /** El único sentido que pasa termina aquí. */
  ends?: true;
}

/**
 * Las líneas que se detienen en el paradero, una vez cada letrero: el del
 * sentido si pasa uno solo ("10A" en una vereda, "10N" en la del frente, así
 * se distinguen los paraderos con el mismo nombre) con su destino, y el de la
 * línea si pasan los dos o los sentidos no cargaron.
 */
export function stopLineRefs(
  stopId: string,
  routes: readonly Pick<Route, 'id' | 'code' | 'color' | 'directions'>[],
): StopLineRef[] {
  const refs = new Map<string, StopLineRef>();
  for (const route of routes) {
    const serving = (route.directions ?? []).filter((d) => d.stops.some((stop) => stop.id === stopId));
    const only = serving.length === 1 ? serving[0] : null;
    const code = only ? directionCode(route, only.directionId) : routePillCode(route);
    if (refs.has(code)) continue;
    const ends = only != null && only.stops[only.stops.length - 1]?.id === stopId;
    const destination = only && !ends ? (only.destination ?? only.headsign) : undefined;
    refs.set(code, {
      routeId: route.id,
      code,
      color: route.color,
      ...(destination ? { destination } : {}),
      ...(ends ? { ends: true as const } : {}),
    });
  }
  return [...refs.values()];
}
