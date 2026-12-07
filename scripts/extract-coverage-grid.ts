// Grilla de la capa «Distancia al paradero»: para cada celda de ~170 × 130 m
// del Gran Concepción, cuánto se camina por calles y veredas hasta el
// paradero del GTFS o la estación del Biotrén más cercana.
//
// La red peatonal sale de OpenStreetMap (Overpass): calles, pasajes, veredas,
// escaleras y senderos donde se puede caminar, sin autopistas ni accesos
// privados. Desde todos los paraderos a la vez se calcula la distancia por esa
// red (Dijkstra con varios orígenes); cada celda sale por el punto de la red
// cercano a su centro que mejor le sirve, más ese tramo en línea recta. Así
// cuentan el Biobío, los cerros y las autopistas, que en línea recta no
// estaban. Una celda sin calles a menos de 100 m de su centro queda fuera
// (mar, cerros y campo sin calles), igual que las que quedan a más de 3 km.
//
// Corre después de cada sync:gtfs. La red de OSM cambia un poco cada día:
// la grilla se rehace solo si cambiaron los paraderos o si la última tiene
// más de 30 días (`--force` la rehace siempre), así no hay un commit diario
// por unas veredas nuevas. Si Overpass no responde, el archivo queda como
// estaba y el sync sigue con un aviso.
//
// Run: npm run sync:coverage

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
// Directo a los archivos de datos: el barrel gtfs-concepcion.generated.ts
// re-exporta sin extensión (para Vite) y Node no lo puede resolver.
import { GTFS_STOPS } from '../src/data/gtfs-stops.generated.ts';
import { BIOTREN_L1_STOPS, BIOTREN_L2_STOPS } from '../src/data/biotren.generated.ts';
import { COVERAGE_STEP_DEG } from '../src/lib/map-theme.ts';
import { overpass } from './lib/overpass.ts';
import { writeGeneratedFiles } from './lib/write-generated.ts';

const OUT = resolve('src/data/coverage.generated.ts');

// Bbox compartido con los demás sync: de Coronel a Tomé.
const BBOX = { south: -37.1, north: -36.65, west: -73.25, east: -72.8 };
const STEP = COVERAGE_STEP_DEG;
/** Más lejos que esto (caminando) la celda no entra. */
const MAX_WALK_M = 3000;
/** Una celda sin red peatonal a esta distancia de su centro no entra. */
const CELL_SNAP_M = 100;
/** Un paradero a más de esto de la red no es origen (fuera del bbox, sobre todo). */
const STOP_SNAP_M = 150;
/** Puntos de la red a los que llega cada paradero directo (vereda y calzada). */
const STOP_REACH_M = 40;
/** Tramos de la red partidos cada tanto: una celda o un paradero se pega a la calle, no solo a sus esquinas. */
const SEGMENT_M = 30;
const MAX_AGE_DAYS = 30;

const WALKABLE =
  'trunk|trunk_link|primary|primary_link|secondary|secondary_link|tertiary|tertiary_link|unclassified|residential|living_street|service|pedestrian|footway|path|steps|track|corridor|cycleway';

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
}
type Element = OverpassNode | OverpassWay;

const M_PER_DEG_LAT = 111_320;
function distMeters(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const dy = (aLat - bLat) * M_PER_DEG_LAT;
  const dx = (aLng - bLng) * M_PER_DEG_LAT * Math.cos(((aLat + bLat) / 2) * (Math.PI / 180));
  return Math.sqrt(dx * dx + dy * dy);
}

const sources = [...GTFS_STOPS, ...BIOTREN_L1_STOPS, ...BIOTREN_L2_STOPS].map((s) => ({ lat: s.lat, lng: s.lng }));
const sourcesHash = createHash('sha256')
  .update(JSON.stringify(sources.map((s) => [s.lat, s.lng]).sort((a, b) => a[0] - b[0] || a[1] - b[1])))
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

console.log(`Red peatonal de OSM en ${BBOX.south},${BBOX.west},${BBOX.north},${BBOX.east}…`);
let elements: Element[];
try {
  const response = await overpass<Element>(
    `[out:json][timeout:240];
way["highway"~"^(${WALKABLE})$"]["foot"!~"^(no|private)$"]["access"!~"^(no|private)$"](${BBOX.south},${BBOX.west},${BBOX.north},${BBOX.east});
(._;>;);
out skel qt;`,
    { timeoutSec: 300 },
  );
  elements = response.elements;
} catch (error) {
  // Sin red no hay grilla nueva: la de antes sigue sirviendo.
  console.warn(`::warning title=Distancia al paradero::No se pudo bajar la red peatonal; la grilla queda como estaba. ${String(error)}`);
  process.exit(0);
}
const networkFetchedAt = new Date().toISOString();

// ── Grafo: nodos en arreglos planos, aristas en CSR ─────────────────────────
const coords = new Map<number, [number, number]>();
for (const e of elements) if (e.type === 'node') coords.set(e.id, [e.lat, e.lon]);
const lat: number[] = [];
const lng: number[] = [];
const indexOf = new Map<number, number>();
function nodeIndex(id: number): number {
  let i = indexOf.get(id);
  if (i === undefined) {
    const c = coords.get(id);
    if (!c) return -1;
    i = lat.length;
    lat.push(c[0]);
    lng.push(c[1]);
    indexOf.set(id, i);
  }
  return i;
}
const edgeA: number[] = [];
const edgeB: number[] = [];
const edgeW: number[] = [];
let ways = 0;
for (const e of elements) {
  if (e.type !== 'way') continue;
  ways += 1;
  for (let k = 1; k < e.nodes.length; k++) {
    const a = nodeIndex(e.nodes[k - 1]);
    const b = nodeIndex(e.nodes[k]);
    if (a < 0 || b < 0) continue;
    const d = distMeters(lat[a], lng[a], lat[b], lng[b]);
    const parts = Math.max(1, Math.ceil(d / SEGMENT_M));
    let from = a;
    for (let p = 1; p <= parts; p++) {
      let to = b;
      if (p < parts) {
        to = lat.length;
        lat.push(lat[a] + ((lat[b] - lat[a]) * p) / parts);
        lng.push(lng[a] + ((lng[b] - lng[a]) * p) / parts);
      }
      edgeA.push(from);
      edgeB.push(to);
      edgeW.push(d / parts);
      from = to;
    }
  }
}
const N = lat.length;
const start = new Int32Array(N + 1);
for (let i = 0; i < edgeA.length; i++) {
  start[edgeA[i] + 1] += 1;
  start[edgeB[i] + 1] += 1;
}
for (let i = 0; i < N; i++) start[i + 1] += start[i];
const neighbor = new Int32Array(start[N]);
const weight = new Float32Array(start[N]);
const cursor = start.slice(0, N);
for (let i = 0; i < edgeA.length; i++) {
  neighbor[cursor[edgeA[i]]] = edgeB[i];
  weight[cursor[edgeA[i]]++] = edgeW[i];
  neighbor[cursor[edgeB[i]]] = edgeA[i];
  weight[cursor[edgeB[i]]++] = edgeW[i];
}
console.log(`  → ${ways.toLocaleString('en-US')} vías, ${N.toLocaleString('en-US')} puntos de red`);

// ── Punto de la red más cercano (hash espacial) ─────────────────────────────
const HASH_STEP = 0.002;
const buckets = new Map<string, number[]>();
for (let i = 0; i < N; i++) {
  const key = `${Math.floor(lat[i] / HASH_STEP)},${Math.floor(lng[i] / HASH_STEP)}`;
  const list = buckets.get(key);
  if (list) list.push(i);
  else buckets.set(key, [i]);
}
/** Cada punto de la red a `maxM` metros o menos, con su distancia en línea recta. */
function nodesNear(la: number, lo: number, maxM: number): Array<{ node: number; meters: number }> {
  const cy = Math.floor(la / HASH_STEP);
  const cx = Math.floor(lo / HASH_STEP);
  // Celdas del hash de ~180 m: un radio de 1 cubre los 150 m que se buscan.
  const near: Array<{ node: number; meters: number }> = [];
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const list = buckets.get(`${cy + dy},${cx + dx}`);
      if (!list) continue;
      for (const node of list) {
        const meters = distMeters(la, lo, lat[node], lng[node]);
        if (meters <= maxM) near.push({ node, meters });
      }
    }
  }
  return near;
}

// ── Dijkstra desde todos los paraderos a la vez (montículo binario) ─────────
const walk = new Float64Array(N).fill(Infinity);
const heapNode: number[] = [];
const heapDist: number[] = [];
function push(node: number, d: number): void {
  heapNode.push(node);
  heapDist.push(d);
  let i = heapNode.length - 1;
  while (i > 0) {
    const parent = (i - 1) >> 1;
    if (heapDist[parent] <= heapDist[i]) break;
    [heapNode[parent], heapNode[i]] = [heapNode[i], heapNode[parent]];
    [heapDist[parent], heapDist[i]] = [heapDist[i], heapDist[parent]];
    i = parent;
  }
}
function pop(): [number, number] {
  const top: [number, number] = [heapNode[0], heapDist[0]];
  const lastNode = heapNode.pop()!;
  const lastDist = heapDist.pop()!;
  if (heapNode.length > 0) {
    heapNode[0] = lastNode;
    heapDist[0] = lastDist;
    let i = 0;
    for (;;) {
      const l = 2 * i + 1;
      const r = l + 1;
      let m = i;
      if (l < heapNode.length && heapDist[l] < heapDist[m]) m = l;
      if (r < heapNode.length && heapDist[r] < heapDist[m]) m = r;
      if (m === i) break;
      [heapNode[m], heapNode[i]] = [heapNode[i], heapNode[m]];
      [heapDist[m], heapDist[i]] = [heapDist[i], heapDist[m]];
      i = m;
    }
  }
  return top;
}

// Cada paradero entra a la red por su punto más cercano y por todos los que
// tiene a STOP_REACH_M: en OSM la vereda y la calzada suelen ser vías aparte,
// a veces sin unir, y el paradero tiene que llegar a las dos.
let snapped = 0;
for (const s of sources) {
  const near = nodesNear(s.lat, s.lng, STOP_SNAP_M);
  if (near.length === 0) continue;
  snapped += 1;
  const closest = Math.min(...near.map((n) => n.meters));
  for (const { node, meters } of near) {
    if (meters > Math.max(closest, STOP_REACH_M) || meters >= walk[node]) continue;
    walk[node] = meters;
    push(node, meters);
  }
}
while (heapNode.length > 0) {
  const [node, d] = pop();
  if (d > walk[node] || d > MAX_WALK_M) continue;
  for (let k = start[node]; k < start[node + 1]; k++) {
    const next = neighbor[k];
    const nd = d + weight[k];
    if (nd < walk[next]) {
      walk[next] = nd;
      push(next, nd);
    }
  }
}
console.log(`  → ${snapped.toLocaleString('en-US')} de ${sources.length.toLocaleString('en-US')} paraderos y estaciones sobre la red`);
// Sin la mayoría de los paraderos sobre la red, la respuesta vino incompleta: mejor no tocar nada.
if (snapped < sources.length * 0.9) {
  console.warn('::warning title=Distancia al paradero::La red peatonal vino incompleta; la grilla queda como estaba.');
  process.exit(0);
}

// ── Grilla ──────────────────────────────────────────────────────────────────
const cells: Array<[number, number, number]> = [];
let scanned = 0;
// Índices enteros: sumar STEP en coma flotante corre la grilla al final del bbox.
const rows = Math.round((BBOX.north - BBOX.south) / STEP);
const cols = Math.round((BBOX.east - BBOX.west) / STEP);
for (let r = 0; r <= rows; r++) {
  const la = BBOX.south + r * STEP;
  for (let c = 0; c <= cols; c++) {
    const lo = BBOX.west + c * STEP;
    scanned += 1;
    // Desde el centro de la celda se sale por el punto de la red que deja más cerca del paradero.
    let d = Infinity;
    for (const { node, meters } of nodesNear(la, lo, CELL_SNAP_M)) d = Math.min(d, meters + walk[node]);
    if (!(d <= MAX_WALK_M)) continue;
    // lat/lng a 4 decimales (~11 m) y metros enteros: la mitad del peso.
    cells.push([Math.round(la * 1e4) / 1e4, Math.round(lo * 1e4) / 1e4, Math.round(d)]);
  }
}
console.log(`  → ${scanned.toLocaleString('en-US')} celdas revisadas, ${cells.length.toLocaleString('en-US')} con calles a menos de ${MAX_WALK_M} m caminando`);

const banner = `// AUTO-GENERATED by scripts/extract-coverage-grid.ts on ${networkFetchedAt}.
// Grilla de «Distancia al paradero» en el Gran Concepción. Cada entrada es
// [lat, lng, metros caminando por calles y veredas hasta el paradero del GTFS
// o la estación del Biotrén más cercana]. Paso: ${STEP}°. Red peatonal de
// OpenStreetMap (ODbL). Fuera: celdas sin calles a ${CELL_SNAP_M} m o a más de ${MAX_WALK_M} m.
// Re-generate: \`npm run sync:coverage\` (\`-- --force\` aunque no hayan cambiado los paraderos).

import type { CoverageCell } from '@/types/transport';
`;

const body = '[\n' + cells.map(([la, ln, d]) => `  [${la},${ln},${d}],`).join('\n') + '\n]';

const output = `${banner}
export const COVERAGE_CELLS: CoverageCell[] = ${body};

export const COVERAGE_META = {
  generatedAt: ${JSON.stringify(networkFetchedAt)},
  networkFetchedAt: ${JSON.stringify(networkFetchedAt)},
  sourcesHash: ${JSON.stringify(sourcesHash)},
  cells: ${cells.length},
  stepDeg: ${STEP},
  bbox: ${JSON.stringify(BBOX)},
} as const;
`;

const [changed] = writeGeneratedFiles([{ path: OUT, content: output }]);
console.log(`${changed ? 'Wrote' : 'Unchanged'} ${OUT} (${(output.length / 1024).toFixed(1)} KB raw)`);
