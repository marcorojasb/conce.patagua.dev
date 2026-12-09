// Esquinas del Gran Concepción para escribir A y B en el planificador
// («O'Higgins con Caupolicán»), desde las calles con nombre de OpenStreetMap.
//
// Una esquina es un punto de OSM donde se tocan dos calles de nombre
// distinto. No cuentan:
// - el punto donde una calle solo cambia de nombre (las dos terminan ahí, no
//   hay otra y siguen casi derecho), y
// - dos nombres de la misma calle («Avenida O'Higgins» y «O'Higgins»).
// Una avenida con bandejón cruza la misma calle en dos o más puntos: los que
// quedan a ESQUINA_M o menos son una sola esquina, en su punto medio.
//
// Solo calles por donde anda la gente y los autos (de troncal a pasaje
// residencial y peatonal), no caminos de servicio ni senderos. «Avenida» va
// como «Av.», como en los nombres de los paraderos. Cada esquina lleva su
// comuna (límites comunales de OSM): hay una O'Higgins con Caupolicán en
// Concepción y otra en Chiguayante.
//
// El visor lo baja recién cuando alguien escribe en A o B
// (src/lib/street-corners.ts) y lo busca en el teléfono: lo escrito no sale
// a ningún servicio. Las calles cambian poco: se rehace si la última tiene
// más de 30 días (`--force` siempre). Si Overpass no responde, el archivo
// queda como estaba.
//
// Run: npm run sync:corners

import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { CORNER_ALPHABET, CORNER_LAT0, CORNER_LNG0, CORNER_SCALE } from '../src/lib/street-corners-codec.ts';
import { overpass } from './lib/overpass.ts';
import { distMeters, WALK_BBOX } from './lib/walk-network.ts';
import { writeGeneratedFiles } from './lib/write-generated.ts';

const OUT = resolve('src/data/street-corners.generated.ts');
const ROADS = 'trunk|primary|secondary|tertiary|unclassified|residential|living_street|pedestrian';
/** Dos cruces de las mismas calles a esto o menos son una sola esquina (bandejones, rotondas chicas). */
const ESQUINA_M = 120;
/** Menos que esto de giro entre dos calles que terminan en el mismo punto: es la misma calle con otro nombre. */
const STRAIGHT_DEG = 35;
/** Menos esquinas que esto: la respuesta vino incompleta y no se escribe. */
const MIN_CORNERS = 10_000;
const CACHE_MAX_AGE_MS = 6 * 3_600_000;

interface OverpassNode {
  type: 'node';
  id: number;
  lat: number;
  lon: number;
}
interface OverpassWay {
  type: 'way';
  id: number;
  nodes: number[];
  tags?: { name?: string };
}
type Element = OverpassNode | OverpassWay;

interface OverpassBoundary {
  type: 'relation';
  id: number;
  tags?: { name?: string };
  members: Array<{ type: string; role: string; geometry?: Array<{ lat: number; lon: number }> }>;
}

const { south, west, north, east } = WALK_BBOX;
const STREETS_QUERY = `[out:json][timeout:240];
way["highway"~"^(${ROADS})$"]["name"](${south},${west},${north},${east});
out body qt;
>;
out skel qt;`;
const COMMUNES_QUERY = `[out:json][timeout:120];
relation["boundary"="administrative"]["admin_level"="8"](${south},${west},${north},${east});
out geom;`;

/** Una consulta a Overpass, con unas horas de caché en .cache/street-corners/. */
async function fetchCached<T>(query: string, label: string): Promise<{ elements: T[]; fetchedAt: string }> {
  const cache = resolve(`.cache/street-corners/osm-${createHash('sha256').update(query).digest('hex').slice(0, 12)}.json`);
  try {
    if (Date.now() - statSync(cache).mtimeMs < CACHE_MAX_AGE_MS && !process.argv.includes('--force')) {
      const cached = JSON.parse(readFileSync(cache, 'utf8')) as { elements: T[]; fetchedAt: string };
      if (cached.elements.length > 0) {
        console.log(`${label} de la caché (bajado ${cached.fetchedAt}).`);
        return cached;
      }
    }
  } catch {
    // Sin caché: se baja.
  }
  console.log(`${label} de OSM…`);
  const response = await overpass<T>(query, { timeoutSec: 300 });
  const result = { elements: response.elements, fetchedAt: new Date().toISOString() };
  try {
    mkdirSync(dirname(cache), { recursive: true });
    writeFileSync(cache, JSON.stringify(result));
  } catch {
    // La caché es solo un atajo.
  }
  return result;
}

/** «Avenida Collao» → «Av. Collao»; espacios de más fuera. */
function cornerStreetName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').replace(/^Avenida\s/i, 'Av. ');
}

/** Palabras que dicen qué calle es, sin tildes ni el tipo de vía. */
function streetWords(name: string): string[] {
  return name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w && !['av', 'avenida', 'calle', 'pasaje', 'pje', 'de', 'del', 'la', 'las', 'los', 'el'].includes(w));
}

/** «O'Higgins» y «Av. Bernardo O'Higgins» son la misma calle: las palabras de una están en la otra. */
function sameStreet(a: string, b: string): boolean {
  const wa = streetWords(a);
  const wb = streetWords(b);
  if (wa.length === 0 || wb.length === 0) return false;
  const [short, long] = wa.length <= wb.length ? [wa, wb] : [wb, wa];
  return short.every((w) => long.includes(w));
}

/** Rumbo en grados de a hacia b. */
function bearing(a: [number, number], b: [number, number]): number {
  const dy = b[0] - a[0];
  const dx = (b[1] - a[1]) * Math.cos((a[0] * Math.PI) / 180);
  return (Math.atan2(dx, dy) * 180) / Math.PI;
}

const MAX_AGE_DAYS = 30;
const previous = (() => {
  try {
    return /fetchedAt: "([^"]+)"/.exec(readFileSync(OUT, 'utf8'))?.[1] ?? null;
  } catch {
    return null;
  }
})();
if (previous && !process.argv.includes('--force') && Date.now() - Date.parse(previous) < MAX_AGE_DAYS * 86_400_000) {
  console.log(`Esquinas de ${previous}: menos de ${MAX_AGE_DAYS} días, quedan como están (\`-- --force\` para rehacerlas).`);
  process.exit(0);
}

const [{ elements, fetchedAt }, { elements: boundaries }] = await Promise.all([
  fetchCached<Element>(STREETS_QUERY, 'Calles con nombre'),
  fetchCached<OverpassBoundary>(COMMUNES_QUERY, 'Límites comunales'),
]).catch((error: unknown) => {
  console.error(`Overpass no respondió (${String(error)}); ${OUT} queda como estaba.`);
  process.exit(0);
});

const coords = new Map<number, [number, number]>();
for (const e of elements) if (e.type === 'node') coords.set(e.id, [e.lat, e.lon]);

// Por punto: cada calle que pasa, si termina ahí y hacia dónde sale.
interface Touch {
  name: string;
  end: boolean;
  /** Rumbos desde el punto por esa calle (uno si termina ahí, dos si pasa). */
  out: number[];
}
const touches = new Map<number, Touch[]>();
let ways = 0;
for (const e of elements) {
  if (e.type !== 'way' || !e.tags?.name) continue;
  ways += 1;
  const name = cornerStreetName(e.tags.name);
  e.nodes.forEach((id, k) => {
    const here = coords.get(id);
    if (!here) return;
    const out: number[] = [];
    for (const j of [k - 1, k + 1]) {
      const there = coords.get(e.nodes[j]);
      if (there) out.push(bearing(here, there));
    }
    const list = touches.get(id) ?? [];
    list.push({ name, end: k === 0 || k === e.nodes.length - 1, out });
    touches.set(id, list);
  });
}

// Pares de calles por punto.
const byPair = new Map<string, Array<[number, number]>>();
let renamed = 0;
for (const [id, list] of touches) {
  const names = [...new Set(list.map((t) => t.name))];
  if (names.length < 2) continue;
  // Una calle que solo cambia de nombre: dos tramos que terminan aquí y siguen casi derecho.
  if (list.length === 2 && list.every((t) => t.end)) {
    const turn = Math.abs(((list[0].out[0] - list[1].out[0] + 540) % 360) - 180);
    if (180 - turn < STRAIGHT_DEG) {
      renamed += 1;
      continue;
    }
  }
  names.sort((x, y) => x.localeCompare(y, 'es'));
  for (let i = 0; i < names.length; i++) {
    for (let j = i + 1; j < names.length; j++) {
      if (sameStreet(names[i], names[j])) continue;
      const key = `${names[i]}\u0000${names[j]}`;
      const points = byPair.get(key) ?? [];
      points.push(coords.get(id) as [number, number]);
      byPair.set(key, points);
    }
  }
}

const names = [...new Set([...byPair.keys()].flatMap((key) => key.split('\u0000')))].sort((x, y) => x.localeCompare(y, 'es'));
const nameIndex = new Map(names.map((name, i) => [name, i]));
const corners: Array<{ a: number; b: number; lat: number; lng: number }> = [];
for (const [key, points] of byPair) {
  const [a, b] = key.split('\u0000').map((name) => nameIndex.get(name) as number);
  const groups: Array<Array<[number, number]>> = [];
  for (const p of points) {
    const group = groups.find((g) => distMeters(g[0][0], g[0][1], p[0], p[1]) <= ESQUINA_M);
    if (group) group.push(p);
    else groups.push([p]);
  }
  for (const group of groups) {
    const lat = group.reduce((sum, p) => sum + p[0], 0) / group.length;
    const lng = group.reduce((sum, p) => sum + p[1], 0) / group.length;
    corners.push({ a, b, lat, lng });
  }
}
corners.sort((x, y) => x.a - y.a || x.b - y.b || x.lat - y.lat);

// La comuna de cada esquina: rayo hacia el este contra los bordes de cada
// comuna (anillos de afuera y de adentro: la paridad sale igual sin armarlos).
interface Edge {
  minLat: number;
  maxLat: number;
  maxLng: number;
  points: Array<{ lat: number; lon: number }>;
}
const communes = boundaries
  .filter((relation) => relation.tags?.name)
  .map((relation) => ({
    name: relation.tags?.name as string,
    edges: relation.members
      .filter((member) => member.type === 'way' && member.geometry && member.geometry.length > 1)
      .map((member): Edge => {
        const points = member.geometry as Array<{ lat: number; lon: number }>;
        return {
          minLat: Math.min(...points.map((p) => p.lat)),
          maxLat: Math.max(...points.map((p) => p.lat)),
          maxLng: Math.max(...points.map((p) => p.lon)),
          points,
        };
      }),
  }));
function communeAt(lat: number, lng: number): string | null {
  for (const commune of communes) {
    let inside = false;
    for (const edge of commune.edges) {
      if (lat < edge.minLat || lat > edge.maxLat || lng > edge.maxLng) continue;
      const pts = edge.points;
      for (let k = 1; k < pts.length; k++) {
        const p = pts[k - 1];
        const q = pts[k];
        if (p.lat > lat !== q.lat > lat && lng < p.lon + ((lat - p.lat) / (q.lat - p.lat)) * (q.lon - p.lon)) inside = !inside;
      }
    }
    if (inside) return commune.name;
  }
  return null;
}
// De más a menos habitantes (Censo 2024): entre dos esquinas con los mismos
// nombres va primero la de la comuna más grande. Las demás, al final.
const COMMUNE_ORDER = [
  'Concepción',
  'Talcahuano',
  'San Pedro de la Paz',
  'Coronel',
  'Hualpén',
  'Chiguayante',
  'Tomé',
  'Penco',
  'Lota',
  'Hualqui',
  'Santa Juana',
  'Florida',
];
const communeOf = corners.map((corner) => communeAt(corner.lat, corner.lng));
const communeNames = [
  ...COMMUNE_ORDER,
  ...[...new Set(communeOf.filter((name): name is string => !!name && !COMMUNE_ORDER.includes(name)))].sort((x, y) => x.localeCompare(y, 'es')),
];
const communeIndex = new Map(communeNames.map((name, i) => [name, i]));
const NO_COMMUNE = CORNER_ALPHABET.length - 1;
const communeText = communeOf.map((name) => CORNER_ALPHABET[name ? (communeIndex.get(name) ?? NO_COMMUNE) : NO_COMMUNE]).join('');
const withoutCommune = communeOf.filter((name) => !name).length;

if (corners.length < MIN_CORNERS) {
  console.error(`Solo ${corners.length} esquinas: la respuesta de Overpass parece incompleta; ${OUT} queda como estaba.`);
  process.exit(0);
}

// Cada esquina: calle a (diferencia con la anterior), calle b (diferencia con a)
// y la posición en diezmilésimas de grado (diferencia con la esquina anterior).
const packed: number[] = [];
let lastA = 0;
let lastY = 0;
let lastX = 0;
for (const { a, b, lat, lng } of corners) {
  const y = Math.round((lat - CORNER_LAT0) * CORNER_SCALE);
  const x = Math.round((lng - CORNER_LNG0) * CORNER_SCALE);
  packed.push(a - lastA, b - a, y - lastY, x - lastX);
  lastA = a;
  lastY = y;
  lastX = x;
}

const output = `// AUTO-GENERATED by scripts/extract-street-corners.ts on ${fetchedAt}.
// Esquinas de calles con nombre de OpenStreetMap (ODbL) en el Gran Concepción,
// para escribir A y B en el planificador. Formato en src/lib/street-corners-codec.ts.
// Re-generate: \`npm run sync:corners\`.

/** Nombres de las calles, en orden alfabético; su posición es su índice. */
export const CORNER_STREETS: readonly string[] = ${JSON.stringify(names)};

/** Por esquina, cuatro números: calle a (+ la anterior), calle b (+ a), y y x (+ la esquina anterior). */
export const CORNER_POINTS: readonly number[] = ${JSON.stringify(packed)};

/** Comunas, de más a menos habitantes; su posición es su índice. */
export const CORNER_COMMUNES: readonly string[] = ${JSON.stringify(communeNames)};

/** Por esquina, una letra de CORNER_ALPHABET con su comuna (la última: sin comuna). */
export const CORNER_COMMUNE_OF = ${JSON.stringify(communeText)};

export const STREET_CORNERS_META = {
  fetchedAt: ${JSON.stringify(fetchedAt)},
  streets: ${names.length},
  corners: ${corners.length},
  withoutCommune: ${withoutCommune},
} as const;
`;

const [changed] = writeGeneratedFiles([{ path: OUT, content: output }]);
console.log(
  `${changed ? 'Wrote' : 'Unchanged'} ${OUT}: ${corners.length.toLocaleString('en-US')} esquinas de ${names.length.toLocaleString('en-US')} calles ` +
    `(${ways.toLocaleString('en-US')} tramos; ${renamed} cambios de nombre fuera; ${withoutCommune} sin comuna; ${(output.length / 1024).toFixed(0)} KB)`,
);
