// Caminatas del planificador por calles y veredas de OpenStreetMap.
//
// Dos cosas, para cada paradero del GTFS y estación del Biotrén:
//
// 1. Cambios a pie: los metros por la red peatonal hasta cada paradero que
//    queda a LINK_MAX_M o menos caminando. Con esto el cambio de micro deja de
//    cruzar el Biobío, un cerro o una autopista en línea recta.
// 2. Factor de rodeo: cuánto más que la línea recta se camina para llegar al
//    paradero desde cada lado (16 sectores de 22,5°) y a cada distancia (hasta
//    250 m, 500 m, 900 m y 2 km, WALK_RINGS_M). Sale de una grilla de puntos
//    alrededor del paradero (cada 40 m hasta 900 m y cada 80 m más allá): para
//    cada punto con calles a 60 m, los metros por la red hasta el paradero
//    divididos por los metros en línea recta; el factor del sector es la
//    mediana. Un río, la vía del tren o un cerro sin paso salen ahí: lo del
//    otro lado queda lejos por calles. El visor estima la caminata de A o B al
//    paradero como la línea recta por el factor del lado donde queda el punto
//    (interpolado entre sectores), sin mandar A ni B a ningún servicio.
//
// Al final mide el error de esa estimación contra la caminata exacta por la
// red, con puntos al azar (semilla fija) cerca de los paraderos (hasta 800 m) y
// entre 900 m y 2 km, y lo deja en WALK_LINKS_META: es lo que cuenta el
// planificador en «Sobre estos datos» y el artículo del wiki.
//
// Igual que «Distancia al paradero», se rehace solo si cambiaron los
// paraderos o si la última tiene más de 30 días (`--force` siempre). Si
// Overpass no responde o la red viene incompleta, el archivo queda como estaba.
//
// Run: npm run sync:walks

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { GTFS_STOPS } from '../src/data/gtfs-stops.generated.ts';
import { BIOTREN_L1_STOPS, BIOTREN_L2_STOPS } from '../src/data/biotren.generated.ts';
import {
  WALK_FACTOR_ALPHABET,
  WALK_FACTOR_MAX,
  WALK_FACTOR_MIN,
  WALK_FACTOR_STEP,
  WALK_LINK_ALPHABET,
  WALK_LINK_MAX_M,
  WALK_LINK_STEP_M,
  WALK_RINGS_M,
  WALK_SECTORS,
} from '../src/lib/walk-codec.ts';
import { buildWalkGraph, distMeters, fetchWalkElements, stopSeeds, WalkSearch, type WalkElements } from './lib/walk-network.ts';
import { writeGeneratedFiles } from './lib/write-generated.ts';

const OUT = resolve('src/data/walk-links.generated.ts');

/** Un cambio a pie más largo que esto no se guarda. */
const LINK_MAX_M = WALK_LINK_MAX_M;
/** Un paradero a más de esto de la red no entra (queda con la línea recta). */
const STOP_SNAP_M = 150;
/** Puntos de la grilla alrededor de cada paradero; más allá del tercer anillo, uno de cada cuatro (cada 80 m). */
const SAMPLE_STEP_M = 40;
/** Un punto de la grilla sin calles a esto no cuenta (mar, campo). */
const SAMPLE_SNAP_M = 60;
/** Más cerca que esto, la línea recta y la calle son lo mismo. */
const SAMPLE_MIN_M = 60;
/** Hasta dónde busca por la red: lo que no se alcanza cuenta como el factor máximo (a 2 km, un rodeo del doble). */
const SEARCH_MAX_M = 4_000;
/** Menos puntos que esto en un sector y distancia: sin factor (el visor usa el del paradero). */
const MIN_SAMPLES = 3;
const MAX_AGE_DAYS = 30;
/** Puntos al azar para medir el error de la estimación. */
const CHECK_POINTS = 1_500;
/** Paraderos al azar, y puntos por paradero, para medirlo entre el tercer anillo y el último. */
const CHECK_FAR_STOPS = 400;
const CHECK_FAR_POINTS = 15;

const seen = new Set<string>();
const stops = [...GTFS_STOPS, ...BIOTREN_L1_STOPS, ...BIOTREN_L2_STOPS]
  .filter((s) => !seen.has(s.id) && seen.add(s.id))
  .map((s) => ({ id: s.id, lat: s.lat, lng: s.lng }))
  .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
// Con los paraderos va el formato: si cambian los anillos, los sectores o el largo de un cambio, se rehace.
const sourcesHash = createHash('sha256')
  .update(JSON.stringify({ stops: stops.map((s) => [s.id, s.lat, s.lng]), rings: WALK_RINGS_M, sectors: WALK_SECTORS, links: LINK_MAX_M }))
  .digest('hex')
  .slice(0, 16);

function previousMeta(): { sourcesHash?: string; networkFetchedAt?: string } {
  try {
    const text = readFileSync(OUT, 'utf8');
    return {
      sourcesHash: /sourcesHash: "([0-9a-f]+)"/.exec(text)?.[1],
      networkFetchedAt: /networkFetchedAt: "([^"]+)"/.exec(text)?.[1],
    };
  } catch {
    return {};
  }
}

const force = process.argv.includes('--force');
const prev = previousMeta();
const ageDays = prev.networkFetchedAt ? (Date.now() - Date.parse(prev.networkFetchedAt)) / 86_400_000 : Infinity;
if (!force && prev.sourcesHash === sourcesHash && ageDays < MAX_AGE_DAYS) {
  console.log(`Paraderos iguales y red de hace ${ageDays.toFixed(0)} días: ${OUT} queda como está.`);
  process.exit(0);
}

let network: WalkElements;
try {
  network = await fetchWalkElements({ fresh: force });
} catch (error) {
  console.warn(`::warning title=Caminatas del planificador::No se pudo bajar la red peatonal; quedan como estaban. ${String(error)}`);
  process.exit(0);
}
const graph = buildWalkGraph(network.elements);
console.log(`  → ${graph.ways.toLocaleString('en-US')} vías, ${graph.size.toLocaleString('en-US')} puntos de red`);

const seeds = stops.map((s) => stopSeeds(graph, s.lat, s.lng, STOP_SNAP_M));
const snapped = seeds.filter((s) => s.length > 0).length;
console.log(`  → ${snapped.toLocaleString('en-US')} de ${stops.length.toLocaleString('en-US')} paraderos y estaciones sobre la red`);
if (snapped < stops.length * 0.9) {
  console.warn('::warning title=Caminatas del planificador::La red peatonal vino incompleta; quedan como estaban.');
  process.exit(0);
}

// Paraderos por celdas de ~700 m: los vecinos de un cambio están en la propia y las de al lado.
const CELL_DEG = 0.006;
const cellKey = (lat: number, lng: number) => `${Math.floor(lat / CELL_DEG)},${Math.floor(lng / CELL_DEG)}`;
const stopCells = new Map<string, number[]>();
stops.forEach((s, i) => {
  const key = cellKey(s.lat, s.lng);
  const list = stopCells.get(key);
  if (list) list.push(i);
  else stopCells.set(key, [i]);
});
function stopsNear(lat: number, lng: number): number[] {
  const cy = Math.floor(lat / CELL_DEG);
  const cx = Math.floor(lng / CELL_DEG);
  const out: number[] = [];
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) out.push(...(stopCells.get(`${cy + dy},${cx + dx}`) ?? []));
  return out;
}

const search = new WalkSearch(graph);
/** Metros por la red hasta el paradero `j` en la última búsqueda. */
function reach(j: number): number {
  let best = Infinity;
  for (const { node, meters } of seeds[j]) best = Math.min(best, search.dist[node] + meters);
  return best;
}

const M_PER_DEG_LAT = 111_320;
const sectorOf = (dx: number, dy: number) => Math.floor((((Math.atan2(dx, dy) + 2 * Math.PI) % (2 * Math.PI)) / (2 * Math.PI)) * WALK_SECTORS) % WALK_SECTORS;
const ringOf = (meters: number) => WALK_RINGS_M.findIndex((limit) => meters <= limit);
const median = (values: number[]) => {
  values.sort((a, b) => a - b);
  return values[values.length >> 1];
};


const links: Array<Array<[number, number]>> = stops.map(() => []);
const factors: Array<Array<number | null>> = [];
const allRatios: number[] = [];
const outer = WALK_RINGS_M[WALK_RINGS_M.length - 1];
/** Hasta aquí la grilla va cada SAMPLE_STEP_M y más allá cada el doble; era el último anillo hasta el 11-12-2026. */
const near3 = 900;
const near3Ring = WALK_RINGS_M.indexOf(near3);
const started = Date.now();
for (let i = 0; i < stops.length; i++) {
  const slots = WALK_SECTORS * WALK_RINGS_M.length;
  if (seeds[i].length === 0) {
    factors.push(Array.from({ length: slots }, () => null));
    continue;
  }
  const s = stops[i];
  search.run(seeds[i], SEARCH_MAX_M);

  for (const j of stopsNear(s.lat, s.lng)) {
    if (j <= i || seeds[j].length === 0) continue;
    const meters = reach(j);
    if (meters <= LINK_MAX_M) {
      const rounded = Math.max(1, Math.round(meters / WALK_LINK_STEP_M));
      links[i].push([j, rounded]);
      links[j].push([i, rounded]);
    }
  }

  const buckets: number[][] = Array.from({ length: slots }, () => []);
  const mPerDegLng = M_PER_DEG_LAT * Math.cos((s.lat * Math.PI) / 180);
  for (let dy = -outer; dy <= outer; dy += SAMPLE_STEP_M) {
    for (let dx = -outer; dx <= outer; dx += SAMPLE_STEP_M) {
      const straight = Math.hypot(dx, dy);
      if (straight < SAMPLE_MIN_M || straight > outer) continue;
      if (straight > near3 && ((dx / SAMPLE_STEP_M) % 2 !== 0 || (dy / SAMPLE_STEP_M) % 2 !== 0)) continue;
      const near = graph.nodesNear(s.lat + dy / M_PER_DEG_LAT, s.lng + dx / mPerDegLng, SAMPLE_SNAP_M);
      if (near.length === 0) continue;
      let walk = Infinity;
      for (const { node, meters } of near) walk = Math.min(walk, meters + search.dist[node]);
      const ratio = Math.min(WALK_FACTOR_MAX, walk / straight);
      buckets[ringOf(straight) * WALK_SECTORS + sectorOf(dx, dy)].push(ratio);
      allRatios.push(ratio);
    }
  }
  factors.push(buckets.map((b) => (b.length >= MIN_SAMPLES ? median(b) : null)));
}
const defaultFactor = Math.round(median(allRatios) / WALK_FACTOR_STEP) * WALK_FACTOR_STEP;
const linkCount = links.reduce((n, l) => n + l.length, 0) / 2;
console.log(`  → ${linkCount.toLocaleString('en-US')} cambios a pie de ${LINK_MAX_M} m o menos, factor típico ${defaultFactor.toFixed(2)} (${((Date.now() - started) / 1000).toFixed(0)} s)`);

// ── Codificación compacta (la lee src/lib/walk-codec.ts) ────────────────────
const encodeFactor = (f: number | null) =>
  f === null
    ? WALK_FACTOR_ALPHABET[WALK_FACTOR_ALPHABET.length - 1]
    : WALK_FACTOR_ALPHABET[Math.max(0, Math.min(WALK_FACTOR_ALPHABET.length - 2, Math.round((f - WALK_FACTOR_MIN) / WALK_FACTOR_STEP)))];
const encodeIndex = (i: number) => WALK_LINK_ALPHABET[Math.floor(i / 64)] + WALK_LINK_ALPHABET[i % 64];
const factorText = factors.map((row) => row.map(encodeFactor).join(''));
// Cada cambio una sola vez, en el paradero de índice menor: índice de 2 letras y metros/10 en 1.
const linkText = links.map((row, i) =>
  row
    .filter(([j]) => j > i)
    .sort((a, b) => a[0] - b[0])
    .map(([j, m]) => encodeIndex(j) + WALK_LINK_ALPHABET[m])
    .join(''),
);

// ── Error de la estimación (puntos al azar, semilla fija) ───────────────────
let seed = 20261209;
const random = () => (seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648) / 2_147_483_648;
const decodeFactor = (i: number, slot: number) => {
  const code = WALK_FACTOR_ALPHABET.indexOf(factorText[i][slot]);
  return code === WALK_FACTOR_ALPHABET.length - 1 ? null : WALK_FACTOR_MIN + code * WALK_FACTOR_STEP;
};
/** Metros a pie estimados del punto al paradero `i`; `ring` fuerza un anillo (para comparar con antes). */
function estimate(i: number, lat: number, lng: number, straight: number, ring = Math.max(0, ringOf(straight))): number {
  const s = stops[i];
  const dy = (lat - s.lat) * M_PER_DEG_LAT;
  const dx = (lng - s.lng) * M_PER_DEG_LAT * Math.cos((s.lat * Math.PI) / 180);
  const pos = (((Math.atan2(dx, dy) + 2 * Math.PI) % (2 * Math.PI)) / (2 * Math.PI)) * WALK_SECTORS - 0.5;
  const k0 = Math.floor(pos);
  const t = pos - k0;
  const at = (k: number) => decodeFactor(i, ring * WALK_SECTORS + (((k % WALK_SECTORS) + WALK_SECTORS) % WALK_SECTORS)) ?? defaultFactor;
  return straight * ((1 - t) * at(k0) + t * at(k0 + 1));
}
const errors: number[] = [];
const errorsStraight: number[] = [];
const errorsDefault: number[] = [];
for (let n = 0; n < CHECK_POINTS; n++) {
  const base = stops[Math.floor(random() * stops.length)];
  const angle = random() * 2 * Math.PI;
  const radius = Math.sqrt(random()) * 800;
  const lat = base.lat + (radius * Math.cos(angle)) / M_PER_DEG_LAT;
  const lng = base.lng + (radius * Math.sin(angle)) / (M_PER_DEG_LAT * Math.cos((base.lat * Math.PI) / 180));
  const near = graph.nodesNear(lat, lng, SAMPLE_SNAP_M);
  if (near.length === 0) continue;
  search.run(near, 3_000);
  for (const i of stopsNear(lat, lng)) {
    if (seeds[i].length === 0) continue;
    const straight = distMeters(lat, lng, stops[i].lat, stops[i].lng);
    if (straight < 30 || straight > 800) continue;
    const exact = Math.min(3_000, reach(i));
    errors.push(Math.abs(estimate(i, lat, lng, straight) - exact));
    errorsStraight.push(Math.abs(straight - exact));
    errorsDefault.push(Math.abs(straight * defaultFactor - exact));
  }
}
// Entre el tercer anillo y el último (900 m a 2 km): puntos al azar alrededor de paraderos al azar, contra lo
// que se estimaba antes con el factor del tercer anillo (era el último) y contra la recta por el factor típico.
const farErrors: number[] = [];
const farBefore: number[] = [];
const farDefault: number[] = [];
let farShort = 0;
let farShortBefore = 0;
let farLong = 0;
let farLongBefore = 0;
for (let n = 0; n < CHECK_FAR_STOPS; n++) {
  const i = Math.floor(random() * stops.length);
  if (seeds[i].length === 0) continue;
  const s = stops[i];
  search.run(seeds[i], 6_000);
  for (let k = 0; k < CHECK_FAR_POINTS; k++) {
    const angle = random() * 2 * Math.PI;
    const radius = Math.sqrt(near3 ** 2 + random() * (outer ** 2 - near3 ** 2));
    const lat = s.lat + (radius * Math.cos(angle)) / M_PER_DEG_LAT;
    const lng = s.lng + (radius * Math.sin(angle)) / (M_PER_DEG_LAT * Math.cos((s.lat * Math.PI) / 180));
    const near = graph.nodesNear(lat, lng, SAMPLE_SNAP_M);
    if (near.length === 0) continue;
    let exact = Infinity;
    for (const { node, meters } of near) exact = Math.min(exact, meters + search.dist[node]);
    exact = Math.min(6_000, exact);
    const straight = distMeters(lat, lng, s.lat, s.lng);
    const now = estimate(i, lat, lng, straight);
    const before = estimate(i, lat, lng, straight, near3Ring);
    farErrors.push(Math.abs(now - exact));
    farBefore.push(Math.abs(before - exact));
    farDefault.push(Math.abs(straight * defaultFactor - exact));
    // Cuántas veces se estimaba 500 m o más de menos (un río o una vía sin paso), y de más.
    if (exact - now >= 500) farShort++;
    if (exact - before >= 500) farShortBefore++;
    if (now - exact >= 500) farLong++;
    if (before - exact >= 500) farLongBefore++;
  }
}
const quantile = (values: number[], q: number) => [...values].sort((a, b) => a - b)[Math.floor(values.length * q)];
const check = {
  pairs: errors.length,
  p50: Math.round(quantile(errors, 0.5)),
  p90: Math.round(quantile(errors, 0.9)),
  straightP50: Math.round(quantile(errorsStraight, 0.5)),
  straightP90: Math.round(quantile(errorsStraight, 0.9)),
  defaultP50: Math.round(quantile(errorsDefault, 0.5)),
  defaultP90: Math.round(quantile(errorsDefault, 0.9)),
  far: {
    pairs: farErrors.length,
    p50: Math.round(quantile(farErrors, 0.5)),
    p90: Math.round(quantile(farErrors, 0.9)),
    beforeP50: Math.round(quantile(farBefore, 0.5)),
    beforeP90: Math.round(quantile(farBefore, 0.9)),
    defaultP50: Math.round(quantile(farDefault, 0.5)),
    defaultP90: Math.round(quantile(farDefault, 0.9)),
    short500: farShort,
    short500Before: farShortBefore,
    long500: farLong,
    long500Before: farLongBefore,
  },
};
console.log(
  `  → error de la estimación a pie en ${check.pairs.toLocaleString('en-US')} pares: mediana ${check.p50} m, p90 ${check.p90} m` +
    ` (línea recta: ${check.straightP50} y ${check.straightP90} m; recta × ${defaultFactor.toFixed(2)}: ${check.defaultP50} y ${check.defaultP90} m)`,
);
console.log(
  `  → de ${near3} m a ${outer} m, en ${check.far.pairs.toLocaleString('en-US')} pares: mediana ${check.far.p50} m, p90 ${check.far.p90} m` +
    ` (con el anillo de ${near3} m: ${check.far.beforeP50} y ${check.far.beforeP90} m; recta × ${defaultFactor.toFixed(2)}: ${check.far.defaultP50} y ${check.far.defaultP90} m);` +
    ` 500 m o más de menos: ${check.far.short500} (antes ${check.far.short500Before}); de más: ${check.far.long500} (antes ${check.far.long500Before})`,
);

const banner = `// AUTO-GENERATED by scripts/extract-walk-links.ts on ${network.fetchedAt}.
// Caminatas del planificador por calles y veredas de OpenStreetMap (ODbL):
// cambios a pie de ${LINK_MAX_M} m o menos entre paraderos y el factor de rodeo de cada
// paradero por sector y distancia. Formato en src/lib/walk-codec.ts.
// Re-generate: \`npm run sync:walks\` (\`-- --force\` aunque no hayan cambiado los paraderos).
`;

const output = `${banner}
/** Ids de los paraderos y estaciones, en el orden de los índices de abajo. */
export const WALK_STOP_IDS: readonly string[] = ${JSON.stringify(stops.map((s) => s.id))};

/** Por paradero: ${WALK_SECTORS} sectores × ${WALK_RINGS_M.length} distancias, una letra cada uno. */
export const WALK_FACTORS = ${JSON.stringify(factorText.join(''))};

/** Por paradero, separados por coma: índice del vecino (2 letras) y metros/${WALK_LINK_STEP_M} (1 letra). */
export const WALK_LINKS = ${JSON.stringify(linkText.join(','))};

export const WALK_LINKS_META = {
  generatedAt: ${JSON.stringify(network.fetchedAt)},
  networkFetchedAt: ${JSON.stringify(network.fetchedAt)},
  sourcesHash: ${JSON.stringify(sourcesHash)},
  stops: ${stops.length},
  snapped: ${snapped},
  links: ${linkCount},
  linkMaxMeters: ${LINK_MAX_M},
  defaultFactor: ${defaultFactor.toFixed(2)},
  check: ${JSON.stringify(check)},
} as const;
`;

const [changed] = writeGeneratedFiles([{ path: OUT, content: output }]);
console.log(`${changed ? 'Wrote' : 'Unchanged'} ${OUT} (${(output.length / 1024).toFixed(1)} KB raw)`);
