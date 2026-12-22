// Ruta relativa con extensión: scripts/validate-map-links.ts carga este archivo con Node, sin el alias "@/".
import {
  BADGE_NAME_BY_ROUTE,
  BADGE_NAMES,
  BUS_LINES,
  INTERURBAN_NETWORKS,
  LIVERY_BY_NAME,
  LIVERY_LINES,
  type BusLine,
} from '../data/bus-lines.ts';
import { routeCodeKey } from './route-code-key.ts';
import type { Route } from '@/types/transport';
import type { DirectionId } from '@/types/ui-contracts';

export { routeCodeKey };

function directionsInOrder(route: Pick<Route, 'directions'>) {
  return [...(route.directions ?? [])].sort((a, b) => a.directionId - b.directionId);
}

/**
 * Nombre corto para listas. Con dos sentidos, los destinos de los letreros
 * oficiales en el orden de la píldora: 10A/N → "Centinela ↔ Los Bloques"
 * (10A va a Centinela, 10N a Los Bloques); con uno, "Hacia <destino>", con
 * mayúscula porque abre la fila (las frases con el código delante, como "10A
 * hacia Centinela", van en minúscula). Sin sentidos se quita el código del
 * nombre: "02A: Centinela I" → "Centinela I", "Biotrén L1 · Hualqui ↔ …" →
 * "Hualqui ↔ …".
 */
export function routeShortName(route: Pick<Route, 'code' | 'name' | 'directions'>): string {
  const destinations = directionsInOrder(route)
    .map((d) => d.destination)
    .filter((d): d is string => !!d);
  if (destinations.length === 2 && destinations[0] !== destinations[1]) {
    return placePair(destinations[0], destinations[1]);
  }
  if (destinations.length >= 1) return `Hacia ${destinations[0]}`;
  const code = route.code.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const stripped = route.name.replace(new RegExp(`^(Biotrén\\s+)?${code}\\s*[:·]\\s*`), '');
  return stripped || route.name;
}

/**
 * El destino de un recorrido de un solo sentido («Mirador del Pacífico»):
 * junto a su insignia se escribe «a Mirador del Pacífico», como cualquier
 * sentido, y no «Hacia …» (hoja de estilo de textos del manual). null si
 * tiene dos sentidos con destino distinto o ninguno.
 */
export function routeOneWayDestination(route: Pick<Route, 'directions'>): string | null {
  const destinations = directionsInOrder(route)
    .map((d) => d.destination)
    .filter((d): d is string => !!d);
  if (destinations.length === 2 && destinations[0] !== destinations[1]) return null;
  return destinations[0] ?? null;
}

/**
 * El texto de un recorrido junto a su insignia, en una fila: «a Mirador del
 * Pacífico» si va en un solo sentido (`destination`, la fila pone la «a») y
 * «Palomares ↔ Hualqui» si va y vuelve (`name`). Como título de su ficha, solo,
 * sigue siendo routeShortName («Hacia Mirador del Pacífico»).
 */
export function routeRowText(route: Pick<Route, 'code' | 'name' | 'directions'>): { destination?: string; name?: string } {
  const one = routeOneWayDestination(route);
  return one ? { destination: one } : { name: routeShortName(route) };
}

/** Dos lugares que un recorrido o una línea une, de punta a punta: «Concepción ↔ Tomé». Nunca «–» ni «/». */
export function placePair(from: string, to: string): string {
  return `${from} ↔ ${to}`;
}

/** Para pintarlo: la «↔» va pegada al primer lugar. Si parte de renglón, el corte es siempre después de la flecha. */
export function keepArrow(text: string): string {
  return text.replaceAll(' ↔ ', '\u00a0↔ ');
}

/** Lo que trae `operator` cuando ninguna fuente dice quién opera el recorrido (routes.ts). */
export const UNKNOWN_OPERATOR = 'Operador sin confirmar';

/** Palabras de empresa que no distinguen nada: «Transportes Santa Juana» bajo la insignia «Santa Juana». */
const COMPANY_WORDS = /^(?:empresa\s+de\s+)?(?:transportes?|buses|expresos?|sociedad|l[ií]nea)\s+/i;

/**
 * La empresa, solo si dice algo que el nombre de la línea (la insignia) no
 * dice: sin «Biotrén» en «EFE Sur · Biotrén» y nada cuando es ese nombre con
 * «Transportes» o «Buses» delante («Transportes Santa Juana» bajo «201 Santa
 * Juana»). Un operador que no se sabe no se dice: «Operador sin confirmar»
 * bajo la 302 no le sirve a quien viaja.
 */
export function operatorNote(operator: string | undefined | null, lineName: string | undefined): string | null {
  const text = operator?.trim();
  if (!text || text === UNKNOWN_OPERATOR) return null;
  if (!lineName) return text;
  const rest = text
    .split(/\s+·\s+/)
    .filter((part) => fold(part) !== fold(lineName))
    .join(' · ');
  if (!rest || fold(rest.replace(COMPANY_WORDS, '')) === fold(lineName)) return null;
  return rest;
}

/** operatorNote de un recorrido, contra el nombre de su insignia. */
export function routeOperatorNote(route: Pick<Route, 'code' | 'type' | 'operator' | 'network'>): string | null {
  return operatorNote(route.operator, routeLineName(route));
}

/**
 * Lo que dice el letrero en cada sentido: "10A a Centinela, 10N a Los
 * Bloques". null si ningún sentido trae destino (Biotrén).
 */
export function routeDirectionsLabel(route: Pick<Route, 'code' | 'directions'>): string | null {
  const parts = directionsInOrder(route)
    .filter((d) => d.destination)
    .map((d) => `${d.variant ?? route.code} a ${d.destination}`);
  return parts.length > 0 ? parts.join(', ') : null;
}

/** Texto para comparar sin tildes ni mayúsculas: "Lirquén" → "lirquen". */
export const fold = (text: string) => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

/** Palabras sin tildes ni mayúsculas: "Flota Las Lilas 43T - Hualpencillo" → flota, las, lilas, 43t, hualpencillo. */
const foldedWords = (text: string) => fold(text).split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/**
 * Si lo buscado aparece desde el comienzo de una palabra, con o sin espacios:
 * "riviera bio bio" calza con "Riviera Biobío" y "biobus" con "Biobús", pero
 * "lota" no con "Flota Las Lilas" ni "an" con "Chiguayante". Con `wholeWords`
 * además termina donde termina una palabra: "hualpencillo" calza con "Buses
 * Hualpencillo" y "hualpen" no.
 */
function matchesFromWordStart(text: string, query: string, wholeWords = false): boolean {
  const q = foldedWords(query).join('');
  if (!q) return false;
  const words = foldedWords(text);
  const joined = words.join('');
  // Dónde empieza cada palabra en `joined`, y al final su largo.
  const bounds = [0];
  for (const word of words) bounds.push(bounds[bounds.length - 1] + word.length);
  return bounds
    .slice(0, -1)
    .some((start) => joined.startsWith(q, start) && (!wholeWords || bounds.includes(start + q.length)));
}

/** Lo buscado, sin tildes y sin un "línea" adelante ("línea 14" → "14"). */
const normalizeQuery = (query: string) => fold(query.trim()).replace(/^linea\s+/, '');

/** Un nombre buscado con menos letras calzaría con casi todo. */
const MIN_NAME_QUERY = 2;

/**
 * Línea a la que pertenece un recorrido urbano, que es su empresa (unidad de
 * negocio): "30Q" y "30B" son la 30, "02A" la 2, "B02" la B0 (Biobús). La
 * línea se conoce por la empresa y su número ("Vía Láctea", la 10); el
 * recorrido, por el letrero (número, letra y destino: "10A Centinela").
 */
export function lineFamily(code: string): string {
  const trimmed = code.trim();
  if (/^B0\d/i.test(trimmed)) return 'B0';
  const match = /^0*(\d+)/.exec(trimmed);
  return match ? match[1] : trimmed;
}

const LINES_BY_KEY = new Map(BUS_LINES.map((line) => [lineFamily(line.number), line]));
const curatedLine = (key: string): BusLine | undefined => LINES_BY_KEY.get(key);

/** Todas las comunas de las líneas: lo buscado que empieza como una de ellas es esa comuna. */
const COMMUNES = Array.from(new Set(BUS_LINES.flatMap((line) => line.communes)));

/** Nombres curados de la línea de un código ("10AN" → Vía Láctea); vacío si no es una línea urbana conocida. */
function curatedLineNames(code: string): readonly string[] {
  const line = curatedLine(lineFamily(code));
  return line ? [line.name, ...(line.aliases ?? [])] : [];
}

/**
 * Empresa de un recorrido para fichas, comparador de operadores y búsqueda:
 * la de su línea en bus-lines.ts ("Buses Cóndor" y no el "Buses Condor" del
 * letrero; la 31 y la 32 por separado), salvo en la 50, donde cada recorrido
 * conserva la de su letrero (Buses Campanil o Denavi Sur). Sin línea curada
 * (interurbanos, o una línea que aún no está en la tabla), la del letrero.
 */
export function lineOperatorName(code: string, headsignOperator: string | undefined): string | undefined {
  const line = curatedLine(lineFamily(code));
  return line && !line.operatorPerRoute ? line.name : headsignOperator;
}

/**
 * Cómo calza una búsqueda con un recorrido, de mejor a peor (null si no calza):
 * 0, el número de la línea exacto ("30" → 30M/B, 30N/C…; "línea 14" → la 14);
 * 1, un código o variante que empieza igual ("30" → 302, "30E" → 30Q/E,
 * "201 au" → 201-AU); 2, el letrero o el destino; 3, la empresa, también con
 * los nombres curados ("condor", "expreso chiguayante", "riviera bio bio").
 * Un número solo busca códigos: "2" no trae la 12A por su nombre. Sin tildes
 * ("tome" encuentra Tomé) y desde el comienzo de una palabra: "lota" no trae
 * la 43 por "Flota Las Lilas". Sin búsqueda, todo calza igual (0).
 */
export function routeMatchScore(
  route: Pick<Route, 'code' | 'name' | 'operator' | 'directions'>,
  query: string,
): 0 | 1 | 2 | 3 | null {
  const q = normalizeQuery(query);
  if (!q) return 0;
  // Con el cero escrito ("02") se busca tal cual: la 02 y no las 20.
  const codeKey = /^0\d/.test(q) ? (code: string) => code.toUpperCase().replace(/[\s/-]+/g, '') : routeCodeKey;
  const key = codeKey(q);
  if (key !== '' && routeCodeKey(q) === lineFamily(route.code)) return 0;
  const directions = route.directions ?? [];
  // También lo que muestra la píldora ("30Q/E"): quien copia la etiqueta la encuentra.
  const codes = [route.code, routePillCode(route), ...directions.flatMap((d) => (d.variant ? [d.variant] : []))];
  if (key !== '' && codes.some((code) => codeKey(code).startsWith(key))) return 1;
  if (/^\d+$/.test(q)) return null;
  const signs = [route.name, ...directions.flatMap((d) => (d.destination ? [d.headsign, d.destination] : [d.headsign]))];
  if (signs.some((text) => matchesFromWordStart(text, q))) return 2;
  const operators = [route.operator, ...curatedLineNames(route.code)];
  return operators.some((text) => matchesFromWordStart(text, q)) ? 3 : null;
}

/** Los recorridos que calzan, del mejor calce al peor y, con el mismo, en el orden recibido (⌘K). */
export function rankRoutes<R extends Pick<Route, 'code' | 'name' | 'operator' | 'directions'>>(
  routes: readonly R[],
  query: string,
): R[] {
  return routes
    .map((route) => ({ route, score: routeMatchScore(route, query) }))
    .filter((hit): hit is { route: R; score: 0 | 1 | 2 | 3 } => hit.score !== null)
    .sort((a, b) => a.score - b.score)
    .map(({ route }) => route);
}

/** Si la búsqueda calza con el recorrido (ver routeMatchScore). */
export function matchesRouteQuery(
  route: Pick<Route, 'code' | 'name' | 'operator' | 'directions'>,
  query: string,
): boolean {
  return routeMatchScore(route, query) !== null;
}

/**
 * Si el letrero o el nombre oficial del recorrido nombran el lugar con
 * palabras enteras ("hualqui" → 80H hacia Hualqui, y la 80J, que sale de
 * Hualqui), sin calzar con el comienzo de una empresa ("hualpen" no trae la
 * 02 por "Hualpensan").
 */
function routeNamesPlace(route: Pick<Route, 'name' | 'directions'>, place: string): boolean {
  return [route.name, ...(route.directions ?? []).map((d) => d.headsign)].some((text) =>
    matchesFromWordStart(text, place, true),
  );
}

const collator = new Intl.Collator('es', { numeric: true, sensitivity: 'base' });

/** Orden natural de códigos: 2A < 10A < 10B < 30Q < 201. */
export function compareRouteCodes(a: string, b: string): number {
  return collator.compare(a, b);
}

/**
 * Cuántos recorridos hay, dicho igual en la bienvenida, Calidad de datos y
 * Exportar: "102 de micro y 2 del Biotrén". Solo la cifra va pegada a la
 * palabra que sigue (espacio duro): a 280 px la casilla de Calidad mide unos
 * 53 px y un "102 de micro" sin cortes se sale de ella.
 */
export function routeCountsText(counts: { micro: number; biotren: number }): string {
  return `${counts.micro.toLocaleString('es-CL')}\u00a0de micro y ${counts.biotren.toLocaleString('es-CL')}\u00a0del Biotrén`;
}

/**
 * Servicios interurbanos que DTPR publica en el mismo GTFS que la red urbana:
 * "Interurbano Santa Juana" (201, 201-AU), "Interurbano Tomé" (401, 401Y,
 * 411, 421) e "Interurbano Lota" (302, 304).
 */
export function isInterurban(route: Pick<Route, 'network'>): boolean {
  return route.network?.startsWith('Interurbano') ?? false;
}

/**
 * Medio de un recorrido, para su pictograma (mismo id en src/brand/pictograms.ts)
 * y su nombre: el GTFS trae los interurbanos como micros.
 */
export type RouteMode = 'micro' | 'interurbano' | 'biotren';

export const ROUTE_MODE_LABEL: Record<RouteMode, string> = { micro: 'Micro', interurbano: 'Interurbano', biotren: 'Biotrén' };

export function routeMode(route: Pick<Route, 'type' | 'network'>): RouteMode {
  if (route.type === 'biotren') return 'biotren';
  return isInterurban(route) ? 'interurbano' : 'micro';
}

/**
 * Nombre de la línea que va bajo el código en la insignia, como lo dice la
 * gente y la micro: urbanas, su empresa ("San Remo" en la 24M, "Vía Láctea"
 * en la 10A; en la 50, la del letrero de cada recorrido), con los ajustes a
 * mano de BADGE_NAMES ("Cóndor", no "Buses Cóndor"); interurbanos, su
 * corredor ("Santa Juana", "Lota", "Tomé"; la 411, "Tomé – Dichato");
 * Biotrén, "Biotrén". undefined si no se sabe (una urbana sin empresa en la
 * tabla ni en el letrero).
 */
export function routeLineName(route: Pick<Route, 'code' | 'type' | 'operator' | 'network'>): string | undefined {
  if (route.type === 'biotren') return 'Biotrén';
  const own = BADGE_NAME_BY_ROUTE[routeCodeKey(route.code)];
  if (own) return own;
  if (isInterurban(route)) {
    const corridor = INTERURBAN_NETWORKS.find((c) => c.network === route.network);
    return corridor?.name ?? route.network?.replace(/^Interurbano\s+/, '');
  }
  const line = curatedLine(lineFamily(route.code));
  const name =
    line && !line.operatorPerRoute
      ? line.name
      : route.operator && route.operator !== UNKNOWN_OPERATOR
        ? route.operator
        : undefined;
  return name && (BADGE_NAMES[name] ?? name);
}

/**
 * Código de la línea completa para píldoras y títulos: con dos sentidos de
 * letrero distinto que solo cambian en la última letra, las dos juntas
 * ("30QE" → "30Q/E", "23BS" → "23B/S"); con dos letreros distintos de otra
 * forma, "v0/v1"; si no, el código tal cual ("201", "201-AU", "02C-Y", "L1").
 * Así se lee lo que dice la micro y no un código que no aparece en la calle.
 */
export function routePillCode(route: Pick<Route, 'code' | 'directions'>): string {
  const variants = directionsInOrder(route).map((d) => d.variant);
  if (variants.length !== 2) return route.code;
  const [first, second] = variants;
  if (!first || !second || first === second) return route.code;
  if (first.length === second.length && first.slice(0, -1) === second.slice(0, -1)) {
    return `${first}/${second.slice(-1)}`;
  }
  return `${first}/${second}`;
}

/**
 * Código de un sentido: el letrero de la micro en ese sentido ("30E"), o el
 * de la línea si no tiene ("401"). Sin sentido (ambos, o Biotrén) es el de
 * la línea completa, igual que routePillCode.
 */
export function directionCode(
  route: Pick<Route, 'code' | 'directions'>,
  directionId: DirectionId | null,
): string {
  if (directionId == null) return routePillCode(route);
  const direction = route.directions?.find((d) => d.directionId === directionId);
  return direction?.variant ?? route.code;
}

/** «24F a Candelaria»: un sentido como se nombra en una nota de la ficha, o su código si no tiene destino. */
export function directionName(route: Pick<Route, 'code' | 'directions'>, directionId: DirectionId): string {
  const direction = route.directions?.find((d) => d.directionId === directionId);
  return direction?.destination ? `${directionCode(route, directionId)} a ${direction.destination}` : directionCode(route, directionId);
}

// ── Grupos de la lista: líneas urbanas y corredores interurbanos ───────────

type GroupableRoute = Pick<Route, 'code' | 'name' | 'operator' | 'directions' | 'network'>;

export interface RouteGroup<R extends GroupableRoute = Route> {
  /** Línea: su número sin ceros ("10", "2", "B0"). Corredor: su red del GTFS. */
  key: string;
  kind: 'line' | 'corridor';
  /** Número de la unidad de negocio ("02", "10", "B0"); null en los corredores. */
  number: string | null;
  /** Como se conoce: la empresa ("Vía Láctea") o el destino del corredor ("Tomé"). */
  name: string;
  /** Comunas que recorre la línea; la primera y la última son sus extremos. */
  communes: readonly string[];
  /** Corredores: operador con fuente, o null si no está confirmado. */
  operator: string | null;
  aliases: readonly string[];
  /** Empresas que dicen los letreros del GTFS; más de una en la 50 (Campanil y Denavi Sur). */
  operators: readonly string[];
  /** En orden de código. */
  routes: R[];
}

function bucket<R extends GroupableRoute>(routes: readonly R[], keyOf: (route: R) => string): Map<string, R[]> {
  const map = new Map<string, R[]>();
  for (const route of routes) {
    const key = keyOf(route);
    const list = map.get(key);
    if (list) list.push(route);
    else map.set(key, [route]);
  }
  for (const list of map.values()) list.sort((a, b) => compareRouteCodes(a.code, b.code));
  return map;
}

const uniqueOperators = (routes: readonly GroupableRoute[]) =>
  Array.from(new Set(routes.map((r) => r.operator).filter(Boolean)));

/**
 * Micros urbanas por línea, de menor a mayor número (02, 10, 11 … 90, B0),
 * el orden de las señales de paradero oficiales. Se agrupa por número y no
 * por el nombre del letrero: la 31 y la 32 dicen "Ruta del Mar" y son
 * empresas distintas, y la 50 trae dos nombres.
 */
export function groupByLine<R extends GroupableRoute>(routes: readonly R[]): RouteGroup<R>[] {
  return Array.from(bucket(routes, (r) => lineFamily(r.code)), ([key, list]): RouteGroup<R> => {
    const line = curatedLine(key);
    const operators = uniqueOperators(list);
    return {
      key,
      kind: 'line',
      number: line?.number ?? key,
      name: line?.name ?? (operators.join(' y ') || `Línea ${key}`),
      communes: line?.communes ?? [],
      operator: null,
      aliases: line?.aliases ?? [],
      operators,
      routes: list,
    };
  }).sort((a, b) => compareRouteCodes(a.key, b.key));
}

/** Interurbanos por corredor (Santa Juana, Lota, Tomé), en orden de código. */
export function groupByCorridor<R extends GroupableRoute>(routes: readonly R[]): RouteGroup<R>[] {
  return Array.from(bucket(routes, (r) => r.network ?? ''), ([network, list]): RouteGroup<R> => {
    const corridor = INTERURBAN_NETWORKS.find((c) => c.network === network);
    const operator = corridor ? corridor.operator : null;
    return {
      key: network,
      kind: 'corridor',
      number: null,
      name: corridor?.name ?? network.replace(/^Interurbano\s+/, ''),
      communes: [],
      operator,
      aliases: [],
      operators: operator ? [operator] : [],
      routes: list,
    };
  }).sort((a, b) => compareRouteCodes(a.routes[0].code, b.routes[0].code));
}

/** Un nombre en los renglones de la insignia «como en la micro»: los de la tabla, o uno solo. */
export type LiveryName = readonly [string] | readonly [string, string];

function liveryOf(name: string): LiveryName {
  return LIVERY_BY_NAME[name] ?? [name];
}

/**
 * El nombre de la línea como va pintado en la micro, en sus renglones, para
 * la insignia «como en la micro» («22 | San / Pedro», «30 | Ruta / Las
 * Playas»): urbanas, la identificación de su unidad de negocio (en la 50, la
 * empresa de cada recorrido); interurbanos, su corredor; Biotrén, «Biotrén».
 * undefined si no se sabe.
 */
export function routeLiveryName(route: Pick<Route, 'code' | 'type' | 'operator' | 'network'>): LiveryName | undefined {
  if (route.type === 'biotren' || isInterurban(route) || BADGE_NAME_BY_ROUTE[routeCodeKey(route.code)]) {
    const name = routeLineName(route);
    return name ? liveryOf(name) : undefined;
  }
  const line = curatedLine(lineFamily(route.code));
  if (line && !line.operatorPerRoute) return LIVERY_LINES[line.number];
  const operator = route.operator && route.operator !== UNKNOWN_OPERATOR ? route.operator : undefined;
  return operator ? liveryOf(operator) : undefined;
}

/** La línea entera «como en la micro» («22 | San / Pedro»); los corredores, su nombre. */
export function lineLiveryName(group: Pick<RouteGroup<GroupableRoute>, 'number' | 'name'>): LiveryName {
  return (group.number && LIVERY_LINES[group.number]) || liveryOf(group.name);
}

/** Nombre corto de una comuna para la segunda línea del encabezado, que en un teléfono de 360 px no cabe entera. */
const SHORT_COMMUNE: Readonly<Record<string, string>> = { 'San Pedro de la Paz': 'San Pedro' };

/**
 * Segunda línea del encabezado. Línea: de qué comuna a qué comuna llega
 * ("Chiguayante ↔ Talcahuano", "San Pedro ↔ Concepción"; la lista completa,
 * con Concepción al medio y los nombres enteros, va en el title). Corredor:
 * su operador, o nada si no se sabe.
 */
export function groupDetail(group: Pick<RouteGroup<GroupableRoute>, 'kind' | 'communes' | 'operator'>): string {
  if (group.kind === 'corridor') return group.operator ?? '';
  const { communes } = group;
  // De punta a punta, como un recorrido (placePair): «Chiguayante ↔ Talcahuano».
  return (communes.length > 2 ? [communes[0], communes[communes.length - 1]] : communes)
    .map((commune) => SHORT_COMMUNE[commune] ?? commune)
    .join(' ↔ ');
}

/**
 * Para una fila que se lista fuera de su grupo (resultado suelto de una
 * búsqueda): "10 · Vía Láctea", "50 · Denavi Sur" (en la 50, la empresa de
 * su letrero), "Tomé · Transportes Tomé".
 */
export function routeGroupContext<R extends GroupableRoute>(group: RouteGroup<R>, route: R): string {
  if (group.kind === 'corridor') return [group.name, groupDetail(group)].filter(Boolean).join(' · ');
  const name = group.operators.length > 1 ? route.operator : group.name;
  return `${group.number} · ${name}`;
}

export type GroupMatch = 'open' | 'closed' | null;

/**
 * Cómo calza una búsqueda con un grupo entero:
 * - 'open': el número exacto ("14", "02", "línea 14") o la empresa desde el
 *   comienzo de una palabra, sin tildes ni espacios ("via lactea", "condor",
 *   "denavi", "riviera bio bio"): se muestra la línea completa y abierta. Si
 *   lo buscado empieza como una comuna, la empresa tiene que calzar con
 *   palabras enteras: "hualpencillo" abre la 42, "hualpen" no abre la 02
 *   (Hualpensan) ni la 42.
 * - 'closed': el comienzo de un número ("1" → 10…18) o una comuna ("penco",
 *   "hualpen"): la línea completa, cerrada.
 * - null: a lo más calzan recorridos sueltos (matchesRouteQuery).
 */
export function matchGroupQuery(
  group: Pick<RouteGroup<GroupableRoute>, 'number' | 'name' | 'aliases' | 'operators' | 'communes'>,
  query: string,
): GroupMatch {
  const q = normalizeQuery(query);
  if (!q) return null;
  if (group.number) {
    const key = routeCodeKey(q);
    const number = routeCodeKey(group.number);
    if (key === number) return 'open';
    // Tal como se escribe: "2" es el comienzo de 20…24 (y la 02 por el número exacto); "02" solo la 02.
    if (/^\d+$/.test(q) && group.number.startsWith(q)) return 'closed';
  }
  if (q.length < MIN_NAME_QUERY) return null;
  const cq = foldedWords(q).join('');
  const looksLikeCommune = COMMUNES.some((commune) => foldedWords(commune).join('').startsWith(cq));
  const names = [group.name, ...group.aliases, ...group.operators];
  if (names.some((name) => matchesFromWordStart(name, q, looksLikeCommune))) return 'open';
  if (group.communes.some((commune) => matchesFromWordStart(commune, q))) return 'closed';
  return null;
}

export type GroupSearchResult<R extends GroupableRoute> = RouteGroup<R> & { match: GroupMatch };

/**
 * Los grupos que deja una búsqueda. Si calza el grupo entero (matchGroupQuery)
 * van todos sus recorridos; si no, solo los que calzan por sí mismos, y la
 * lista los muestra sueltos con su línea al lado. Una línea que calza por
 * comuna muestra sueltos los recorridos cuyo letrero la nombra ("hualqui" →
 * 80H, 80Q…, "80 · Las Galaxias"); si ninguno la nombra (los de la 62 a Penco
 * dicen "Lirquen"), va entera y cerrada. Sin búsqueda, todo.
 *
 * Los grupos van del mejor calce de sus recorridos al peor (routeMatchScore;
 * los que calzan solo por comuna, al final) y, con el mismo calce, en su
 * orden: así, dentro de la sección, "30" pone la línea 30 primero. Las filas
 * de cada grupo siguen en el orden de sus letras.
 */
export function searchGroups<R extends GroupableRoute>(
  groups: readonly RouteGroup<R>[],
  query: string,
): GroupSearchResult<R>[] {
  if (!query.trim()) return groups.map((group) => ({ ...group, match: null }));
  const byNumber = /^\d+$/.test(normalizeQuery(query));
  const ranked = (group: GroupSearchResult<R>) => ({
    group,
    score: Math.min(...group.routes.map((route) => routeMatchScore(route, query) ?? 4)),
  });
  const hits = groups.flatMap((group) => {
    const match = matchGroupQuery(group, query);
    if (match === 'open') return [ranked({ ...group, match })];
    if (match === 'closed') {
      const naming = byNumber ? [] : group.routes.filter((route) => routeNamesPlace(route, query));
      return [ranked(naming.length > 0 ? { ...group, routes: naming, match: null } : { ...group, match })];
    }
    const routes = group.routes.filter((route) => matchesRouteQuery(route, query));
    return routes.length > 0 ? [ranked({ ...group, routes, match })] : [];
  });
  return hits.sort((a, b) => a.score - b.score).map(({ group }) => group);
}
