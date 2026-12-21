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
 * Los que tienen todas las palabras de lo buscado (cada una dentro de alguna
 * palabra del nombre), de mejor a peor: los que empiezan con lo buscado, los
 * que lo traen seguido desde el comienzo de una palabra, los que tienen cada
 * palabra al comienzo de una del nombre y el resto, cada grupo en el orden de
 * la lista.
 */
export function searchStops<T extends Searchable>(stops: readonly T[], query: string): T[] {
  const queryWords = withAliases(searchWords(query)).map(sound);
  if (queryWords.length === 0) return [];
  const phrase = queryWords.join(' ');
  const scored: Array<{ stop: T; score: number; index: number }> = [];
  stops.forEach((stop, index) => {
    const words = searchWords(stop.name).map(sound);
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

/** Lo que calza con lo escrito: primero por el código de la ficha («38520», «P38520») y después por el nombre. */
export function matchStops<T extends { id: string; name: string }>(stops: readonly T[], query: string): T[] {
  const byCode = searchStopsByCode(stops, query);
  const listed = new Set(byCode);
  return byCode.concat(searchStops(stops, query).filter((stop) => !listed.has(stop)));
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
