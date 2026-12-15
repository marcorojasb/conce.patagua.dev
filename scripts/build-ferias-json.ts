// La lista abierta de ferias libres con sus paraderos (scripts/lib/ferias-json.ts)
// en dist/data/ferias.json, que el sitio sirve en conce.patagua.dev/data/ferias.json.
// Corre dentro de `npm run build` (también en Workers Builds), después de
// `vite build`: sale de los datos de cada despliegue y no se guarda en el
// repo. La baja el recolector (conce-velocidad) una vez al día.
//
// Los módulos del visor usan el alias "@/": se cargan con el SSR de Vite.

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createServer } from 'vite';
import type * as FeriasDataModule from '../src/data/ferias.generated.ts';
import type * as StopsModule from '../src/data/gtfs-stops.ts';
import type * as FeriasJsonModule from './lib/ferias-json.ts';

const ROOT = join(import.meta.dirname, '..');

const vite = await createServer({
  root: ROOT,
  logLevel: 'error',
  appType: 'custom',
  server: { middlewareMode: true, hmr: false, ws: false },
  optimizeDeps: { noDiscovery: true, include: [] },
});

try {
  const { feriasJson, FERIAS_JSON_PATH } = (await vite.ssrLoadModule('/scripts/lib/ferias-json.ts')) as typeof FeriasJsonModule;
  const { FERIAS, FERIAS_SOURCE } = (await vite.ssrLoadModule('/src/data/ferias.generated.ts')) as typeof FeriasDataModule;
  const { GTFS_STOPS } = (await vite.ssrLoadModule('/src/data/gtfs-stops.ts')) as typeof StopsModule;

  const data = feriasJson(FERIAS, FERIAS_SOURCE, GTFS_STOPS);
  if (data.ferias.length === 0) throw new Error('No hay ferias en src/data/ferias.generated.ts');
  const file = join(ROOT, 'dist', FERIAS_JSON_PATH);
  mkdirSync(dirname(file), { recursive: true });
  const text = JSON.stringify(data);
  writeFileSync(file, text);
  const withStops = data.ferias.filter((f) => f.stops.length > 0).length;
  console.log(
    `${FERIAS_JSON_PATH}: ${data.ferias.length} ferias (${withStops} con paraderos a ≤${data.stopsWithinM} m), ${(text.length / 1024).toFixed(1)} KB`,
  );
} finally {
  await vite.close();
}
