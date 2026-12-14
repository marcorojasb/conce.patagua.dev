// Lo puro de scripts/fetch-ferias.ts: leer los días, el horario y las calles
// de una feria como los escribe ODEPA, y encontrar en las calles de
// OpenStreetMap el tramo que ocupa («Reconquista, de Bremen a Curanilahue»).

import { distanceMeters, pointToSegmentMeters, type LatLng } from './geo.ts';

/** Días de ODEPA (columna Dia, una fila por día) → 0 lunes … 6 domingo, como chileClock (src/lib/chile-time.ts). */
const WEEKDAYS: Record<string, number> = {
  lunes: 0,
  martes: 1,
  miercoles: 2,
  jueves: 3,
  viernes: 4,
  sabado: 5,
  domingo: 6,
};

/** Sin tildes ni mayúsculas, con los espacios juntos. */
export function fold(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** El día de la semana de una fila de ODEPA; null si no es uno («No definido», en las que se ponen una vez al mes). */
export function weekdayOf(dia: string): number | null {
  return WEEKDAYS[fold(dia)] ?? null;
}

/** Los ordinales con que ODEPA dice qué semana del mes («Segundo lunes», «Primera Semana»). */
const ORDINALS: Record<string, number> = { primer: 1, primera: 1, primero: 1, segunda: 2, segundo: 2, tercer: 3, tercera: 3, tercero: 3, cuarta: 4, cuarto: 4, quinta: 5, quinto: 5 };

/**
 * Si la feria no es de cada semana sino del mes («Segundo lunes de cada mes»,
 * «Una vez al mes (Primera Semana)»): qué vez del mes es (1 la primera semana,
 * días 1 a 7), o null si no lo dice. Una de cada semana da null entero.
 */
export function monthlyOf(daysText: string): { week: number | null } | null {
  const words = fold(daysText).replace(/[^a-z0-9 ]/g, ' ').split(' ').filter(Boolean);
  if (!words.some((w) => w === 'mes' || w === 'mensual')) return null;
  const week = words.map((w) => ORDINALS[w]).find((n) => n != null) ?? null;
  return { week };
}

/** «07:00 a 15:00 Hrs» → minutos desde 00:00 de apertura y cierre; null si no se entiende. */
export function parseHours(text: string): { opens: number; closes: number } | null {
  const m = /(\d{1,2})[:.](\d{2})\s*(?:a|-|–|hasta)\s*(\d{1,2})[:.](\d{2})/i.exec(text);
  if (!m) return null;
  const opens = Number(m[1]) * 60 + Number(m[2]);
  const closes = Number(m[3]) * 60 + Number(m[4]);
  if (opens >= closes || closes > 24 * 60) return null;
  return { opens, closes };
}

/** Lo que no es nombre de una calle: «Avenida Central» y «Central» son la misma. */
const GENERIC = new Set(['avenida', 'av', 'avda', 'calle', 'pasaje', 'psje', 'pje', 'camino', 'a', 'de', 'del', 'la', 'las', 'los', 'el', 'y']);
/** Abreviaturas de los nombres de calle. */
const SHORT: Record<string, string> = { gral: 'general', pdte: 'presidente', sta: 'santa', sto: 'santo', tte: 'teniente', cmdte: 'comandante' };

/** Los números en letras, como en «Nueva Uno» (OSM: «Nueva 1»). */
const NUMBERS: Record<string, string> = { uno: '1', una: '1', dos: '2', tres: '3', cuatro: '4', cinco: '5', seis: '6', siete: '7', ocho: '8', nueve: '9', diez: '10' };

/** Las palabras que nombran una calle, sin tildes ni palabras genéricas; un paréntesis («Suecia (Hasta Patria Vieja)») no es del nombre. */
export function streetWords(name: string): string[] {
  return fold(name.replace(/\([^)]*\)/g, ' '))
    .replace(/[^a-z0-9ñ ]/g, ' ')
    .split(' ')
    .map((w) => SHORT[w] ?? NUMBERS[w] ?? w)
    .filter((w) => w && !GENERIC.has(w));
}

/** Si dos palabras distintas son una letra de diferencia (cambiada, de más o de menos). */
function oneEditApart(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++;
      j++;
      continue;
    }
    if (++edits > 1) return false;
    if (a.length > b.length) i++;
    else if (b.length > a.length) j++;
    else {
      i++;
      j++;
    }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}

/**
 * Si dos palabras de un nombre de calle son la misma: iguales, una inicial
 * de la otra («J. J. Manzano») o, con la misma primera letra, una letra de
 * diferencia: ODEPA y OSM escriben distinto el mismo nombre («Ditborn» y
 * «Dittborn», «Nef» y «Neff», «Baudillo» y «Baudilio»). Una letra cambiada
 * solo en palabras de seis letras o más: «Lota» y «Lata» son otras calles.
 */
function sameWord(a: string, b: string): boolean {
  if (a === b) return true;
  // Un número no es una inicial ni se escribe distinto: «1» y «15» son otras calles.
  if (/\d/.test(a + b)) return false;
  if (a.length === 1 || b.length === 1) return a[0] === b[0];
  if (a[0] !== b[0]) return false;
  const shortest = Math.min(a.length, b.length);
  return (a.length === b.length ? shortest >= 6 : shortest >= 3) && oneEditApart(a, b);
}

/** Una vía del tren nombrada como punta de una feria («Línea Férrea»): vale cualquier vía del tren. */
export const isRailName = (name: string) => /\b(linea|via) ferrea\b|\bferrocarril\b/.test(fold(name));

/** Las calles de un campo de ODEPA: «Raimundo Morris/Avenida Los Héroes» son dos. */
export function streetNames(field: string | null | undefined): string[] {
  if (!field) return [];
  return field
    .split('/')
    .map((s) => s.trim())
    .filter((s) => streetWords(s).length > 0);
}

/**
 * Si dos nombres son la misma calle: las palabras del más corto están todas
 * en el otro y el otro tiene a lo más una más («Reconquista» y «La
 * Reconquista», «Almirante Juan Latorre» y «Almirante Latorre»; no
 * «Talcahuano» y «Autopista Concepción - Talcahuano»); una inicial vale por
 * la palabra («J. J. Manzano»).
 */
export function sameStreet(a: string, b: string): boolean {
  const x = streetWords(a);
  const y = streetWords(b);
  if (x.length === 0 || y.length === 0 || Math.abs(x.length - y.length) > 1) return false;
  const [short, long] = x.length <= y.length ? [x, y] : [y, x];
  const pool = [...long];
  for (const w of short) {
    const i = pool.findIndex((p) => sameWord(w, p));
    if (i < 0) return false;
    pool.splice(i, 1);
  }
  return true;
}

/** Una calle de OSM (o una vía del tren, `rail`): sus puntos en orden y su nombre. */
export interface StreetWay {
  name: string;
  nodes: number[];
  rail?: boolean;
}

/** Si la calle de OSM es una de estas calles de ODEPA. */
const isNamed = (way: StreetWay, names: readonly string[]) =>
  names.some((name) => (way.rail ? isRailName(name) : sameStreet(name, way.name)));

/** Hasta dónde se busca el tramo desde el punto de ODEPA. */
export const SEARCH_M = 1200;
/** El tramo tiene que pasar a esto o menos del punto de ODEPA. */
export const NEAR_POINT_M = 250;
/** Una feria no ocupa más que esto de una calle (la más larga del Gran Concepción, ~1 km). */
export const MAX_LENGTH_M = 3000;
/** Ni menos que esto: un tramo más corto es que las dos calles de punta llegan a la misma esquina. */
export const MIN_LENGTH_M = 40;
/** Dos calles que no comparten punto en OSM pero se tocan a esto o menos (una rotonda, un bandejón, un tramo cortado) se cruzan. */
const TOUCH_M = 30;
/** Una calle de punta que no toca la principal pero termina a esto o menos de ella: la feria llega hasta su altura. */
const REACH_M = 150;

/** Distancia del punto `p` a una polilínea. */
export function pointToPathMeters(p: LatLng, path: readonly LatLng[]): number {
  if (path.length === 1) return distanceMeters(p, path[0]);
  let best = Infinity;
  for (let i = 1; i < path.length; i++) best = Math.min(best, pointToSegmentMeters(p, path[i - 1], path[i]));
  return best;
}

/**
 * El tramo de calle que ocupa una feria: por las calles principales, de una
 * esquina con la de inicio a una con la de término, el que pasa más cerca del
 * punto de ODEPA y, entre los que pasan igual de cerca, el más corto. Null si
 * no se encuentran las calles o las esquinas, o si el tramo no pasa cerca del
 * punto o es demasiado largo: entonces la feria queda como un punto.
 */
export function feriaStreetPath(
  point: LatLng,
  main: readonly string[],
  from: readonly string[],
  to: readonly string[],
  ways: readonly StreetWay[],
  nodes: ReadonlyMap<number, LatLng>,
): LatLng[] | null {
  if (main.length === 0 || from.length === 0 || to.length === 0) return null;
  const near = (way: StreetWay) => way.nodes.some((id) => {
    const at = nodes.get(id);
    return at != null && distanceMeters(point, at) <= SEARCH_M;
  });
  const named = (names: readonly string[]) => ways.filter((w) => isNamed(w, names) && near(w));
  // Una punta que también es calle principal («Los Andes/Escocia, de Los Andes a Italia») es la esquina, no la feria.
  const ends = [...from, ...to];
  const own = main.filter((m) => !ends.some((e) => sameStreet(m, e)));
  const mainWays = named(own.length > 0 ? own : main).filter((w) => !w.rail);
  if (mainWays.length === 0) return null;
  // El grafo de las calles principales.
  const edges = new Map<number, Array<{ to: number; m: number }>>();
  const link = (a: number, b: number) => {
    const pa = nodes.get(a);
    const pb = nodes.get(b);
    if (!pa || !pb || a === b) return;
    const m = distanceMeters(pa, pb);
    if (!edges.has(a)) edges.set(a, []);
    if (!edges.has(b)) edges.set(b, []);
    edges.get(a)!.push({ to: b, m });
    edges.get(b)!.push({ to: a, m });
  };
  for (const way of mainWays) for (let i = 1; i < way.nodes.length; i++) link(way.nodes[i - 1], way.nodes[i]);
  // Una calle cortada en OSM (sus tramos no comparten punto): cada punta se une al punto más cercano de otro tramo, si se tocan.
  for (const way of mainWays) {
    for (const end of [way.nodes[0], way.nodes[way.nodes.length - 1]]) {
      const at = nodes.get(end);
      if (!at) continue;
      let nearest: { id: number; m: number } | null = null;
      for (const other of mainWays) {
        if (other === way || other.nodes.includes(end)) continue;
        for (const id of other.nodes) {
          const p = nodes.get(id);
          const m = p ? distanceMeters(at, p) : Infinity;
          if (m <= TOUCH_M && (!nearest || m < nearest.m)) nearest = { id, m };
        }
      }
      if (nearest) link(end, nearest.id);
    }
  }
  // Las esquinas: puntos de las calles principales que también son de la otra calle, o que la tocan.
  const corners = (names: readonly string[]): number[] => {
    const others = named(names).filter((w) => !mainWays.includes(w));
    const shared = new Set(others.flatMap((w) => w.nodes));
    const hits = [...edges.keys()].filter((id) => shared.has(id));
    if (hits.length > 0) return hits;
    const otherPoints = [...shared].flatMap((id) => (nodes.has(id) ? [nodes.get(id)!] : []));
    const gap = (id: number) => Math.min(...otherPoints.map((p) => distanceMeters(p, nodes.get(id)!)));
    const touching = [...edges.keys()].filter((id) => gap(id) <= TOUCH_M);
    if (touching.length > 0) return touching;
    // Sin cruce: el punto de la principal más cerca de la otra calle, si queda a su altura.
    let closest: { id: number; m: number } | null = null;
    for (const id of edges.keys()) {
      const m = gap(id);
      if (m <= REACH_M && (!closest || m < closest.m)) closest = { id, m };
    }
    return closest ? [closest.id] : [];
  };
  const starts = corners(from);
  const finishes = new Set(corners(to));
  if (starts.length === 0 || finishes.size === 0) return null;
  // Las dos puntas llegan a la misma esquina junto al punto de ODEPA: no dicen hasta dónde va; queda como punto.
  // (Una calle que es de las dos puntas, como «Avenida Los Héroes» en las dos de Raimundo Morris, no cuenta.)
  const nearPoint = (id: number) => distanceMeters(point, nodes.get(id)!) <= NEAR_POINT_M;
  const onlyFrom = from.filter((name) => !to.some((other) => sameStreet(name, other)));
  const onlyTo = to.filter((name) => !from.some((other) => sameStreet(name, other)));
  const fromCorners = onlyFrom.length > 0 ? corners(onlyFrom).filter(nearPoint) : [];
  const toCorners = onlyTo.length > 0 ? corners(onlyTo).filter(nearPoint) : [];
  for (const start of fromCorners) {
    for (const end of toCorners) {
      if (distanceMeters(nodes.get(start)!, nodes.get(end)!) < MIN_LENGTH_M) return null;
    }
  }
  let best: { path: LatLng[]; score: number } | null = null;
  for (const start of starts) {
    // Dijkstra simple: son unos cientos de puntos.
    const dist = new Map<number, number>([[start, 0]]);
    const prev = new Map<number, number>();
    const done = new Set<number>();
    for (;;) {
      let current: number | null = null;
      for (const [id, d] of dist) if (!done.has(id) && (current == null || d < dist.get(current)!)) current = id;
      if (current == null || dist.get(current)! > MAX_LENGTH_M) break;
      done.add(current);
      for (const edge of edges.get(current) ?? []) {
        const d = dist.get(current)! + edge.m;
        if (d < (dist.get(edge.to) ?? Infinity)) {
          dist.set(edge.to, d);
          prev.set(edge.to, current);
        }
      }
    }
    for (const end of finishes) {
      const length = dist.get(end);
      if (end === start || length == null || length < MIN_LENGTH_M || length > MAX_LENGTH_M) continue;
      const ids = [end];
      while (ids[0] !== start) ids.unshift(prev.get(ids[0])!);
      const path = ids.map((id) => nodes.get(id)!);
      const off = pointToPathMeters(point, path);
      if (off > NEAR_POINT_M) continue;
      // Pasar cerca del punto pesa más que ser corto: el punto de ODEPA está en la feria.
      const score = length + 4 * off;
      if (!best || score < best.score) best = { path, score };
    }
  }
  return best?.path ?? null;
}
