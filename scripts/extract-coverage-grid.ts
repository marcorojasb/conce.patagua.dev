// Grilla de la capa «Distancia al paradero»: para cada celda de ~170 × 130 m
// del Gran Concepción, cuánto se camina por calles y veredas hasta el
// paradero del GTFS o la estación del Biotrén más cercana.
//
// La red peatonal sale de OpenStreetMap (scripts/lib/walk-network.ts, la
// misma de las caminatas del planificador): calles, pasajes, veredas,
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
import { buildWalkGraph, fetchWalkElements, stopSeeds, WalkSearch, type WalkElements } from './lib/walk-network.ts';
import { writeGeneratedFiles } from './lib/write-generated.ts';

const OUT = resolve('src/data/coverage.generated.ts');

// La grilla cubre de Coronel a Tomé (la red peatonal baja un poco más amplia, WALK_BBOX).
const BBOX = { south: -37.1, north: -36.65, west: -73.25, east: -72.8 };
const STEP = COVERAGE_STEP_DEG;
/** Más lejos que esto (caminando) la celda no entra. */
const MAX_WALK_M = 3000;
/** Una celda sin red peatonal a esta distancia de su centro no entra. */
const CELL_SNAP_M = 100;
/** Un paradero a más de esto de la red no es origen (fuera del bbox, sobre todo). */
const STOP_SNAP_M = 150;
const MAX_AGE_DAYS = 30;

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

let network: WalkElements;
try {
  network = await fetchWalkElements({ fresh: force });
} catch (error) {
  // Sin red no hay grilla nueva: la de antes sigue sirviendo.
  console.warn(`::warning title=Distancia al paradero::No se pudo bajar la red peatonal; la grilla queda como estaba. ${String(error)}`);
  process.exit(0);
}
const networkFetchedAt = network.fetchedAt;
const graph = buildWalkGraph(network.elements);
console.log(`  → ${graph.ways.toLocaleString('en-US')} vías, ${graph.size.toLocaleString('en-US')} puntos de red`);

// Dijkstra desde todos los paraderos a la vez: cada uno entra a la red por su
// punto más cercano y los que tiene a 40 m (vereda y calzada).
const search = new WalkSearch(graph);
const seeds = sources.map((s) => stopSeeds(graph, s.lat, s.lng, STOP_SNAP_M));
const snapped = seeds.filter((s) => s.length > 0).length;
search.run(seeds.flat(), MAX_WALK_M);
const walk = search.dist;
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
    for (const { node, meters } of graph.nodesNear(la, lo, CELL_SNAP_M)) d = Math.min(d, meters + walk[node]);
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
