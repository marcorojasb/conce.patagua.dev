import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const ASSETS_DIR = join(process.cwd(), 'dist', 'assets');
const KB = 1024;

const budgets: Array<{ pattern: RegExp; maxBytes: number; maxGzipBytes: number; label: string }> = [
  // `index` es el chunk de entrada: React 19 + ReactDOM + Radix (vía
  // TooltipProvider) + main.tsx. Se lo lleva también el wiki, así que es costo
  // fijo de cualquier ruta. El gzip subió de ~73 KB a ~94 KB al pasar de
  // React 18 a 19; el límite se movió con esa base, no por código propio.
  { pattern: /^index-.*\.js$/, maxBytes: 800 * KB, maxGzipBytes: 100 * KB, label: 'main app' },
  { pattern: /^App-.*\.js$/, maxBytes: 700 * KB, maxGzipBytes: 180 * KB, label: 'React app shell' },
  // GTFS oficial DTPR (2025-02-28): recorridos con ambos sentidos (723 KB,
  // 104 KB gzip) y 2.239 paraderos con más viajes en la frecuencia (1.019 KB,
  // 67 KB gzip). Crecimiento propio de los datos; los topes dejan ~15 % de margen.
  { pattern: /gtfs-bus-routes.*\.js$/, maxBytes: 840 * KB, maxGzipBytes: 120 * KB, label: 'GTFS routes' },
  { pattern: /gtfs-schedule.*\.js$/, maxBytes: 800 * KB, maxGzipBytes: 65 * KB, label: 'GTFS schedules' },
  { pattern: /gtfs-stop-frequency.*\.js$/, maxBytes: 1_175 * KB, maxGzipBytes: 77 * KB, label: 'GTFS stop frequency' },
  { pattern: /gtfs-stop-services.*\.js$/, maxBytes: 5_600 * KB, maxGzipBytes: 360 * KB, label: 'GTFS stop services' },
  // Caminatas del planificador (sync:walks): 2.233 paraderos con su factor de
  // rodeo (80 letras cada uno: 16 sectores × 5 distancias hasta 2 km, casi no
  // se comprime; 264 KB, 137 KB gzip el 11-12-2026) y 16.218 cambios a pie.
  // Baja solo al abrir el planificador.
  { pattern: /walk-links.*\.js$/, maxBytes: 300 * KB, maxGzipBytes: 160 * KB, label: 'planner walks' },
  // Esquinas para escribir A y B (sync:corners): ~18 mil esquinas de 5.800
  // calles de OSM con su comuna (374 KB, 140 KB gzip). Baja solo cuando
  // alguien escribe en A o B.
  { pattern: /street-corners.*\.js$/, maxBytes: 430 * KB, maxGzipBytes: 160 * KB, label: 'planner corners' },
  { pattern: /greenspace.*\.js$/, maxBytes: 1_500 * KB, maxGzipBytes: 230 * KB, label: 'green spaces' },
  // Mapa base vectorial: MapLibre GL 6 (~1.050 KB, 292 KB gzip) y su worker
  // (538 KB, 154 KB gzip), cargados después del mapa (map/basemap-layer.tsx).
  // Es la librería entera: el tope solo deja margen para subir de versión.
  { pattern: /^basemap-gl-.*\.js$/, maxBytes: 1_150 * KB, maxGzipBytes: 320 * KB, label: 'MapLibre basemap' },
  { pattern: /^maplibre-gl-worker-.*\.mjs$/, maxBytes: 600 * KB, maxGzipBytes: 175 * KB, label: 'MapLibre worker' },
];

function budgetFor(file: string): { maxBytes: number; maxGzipBytes: number; label: string } {
  return budgets.find((budget) => budget.pattern.test(file)) ?? {
    maxBytes: 500 * KB,
    maxGzipBytes: 170 * KB,
    label: 'unclassified chunk',
  };
}

const jsFiles = readdirSync(ASSETS_DIR).filter((file) => file.endsWith('.js') || file.endsWith('.mjs'));
const failures: string[] = [];

for (const file of jsFiles) {
  const path = join(ASSETS_DIR, file);
  const size = statSync(path).size;
  const gzipSize = gzipSync(readFileSync(path)).length;
  const budget = budgetFor(file);
  if (size > budget.maxBytes) {
    failures.push(
      `${file}: raw ${(size / KB).toFixed(1)} KB > ${(budget.maxBytes / KB).toFixed(0)} KB (${budget.label})`,
    );
  }
  if (gzipSize > budget.maxGzipBytes) {
    failures.push(
      `${file}: gzip ${(gzipSize / KB).toFixed(1)} KB > ${(budget.maxGzipBytes / KB).toFixed(0)} KB (${budget.label})`,
    );
  }
}

if (failures.length > 0) {
  console.error('Bundle budget exceeded:');
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}

console.log(`Bundle budget OK (${jsFiles.length} JS chunks checked, raw + gzip).`);
