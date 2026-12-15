// La lista abierta de esquinas de calles (scripts/lib/corners-json.ts) en
// dist/data/street-corners.json, que el sitio sirve en
// conce.patagua.dev/data/street-corners.json. Corre dentro de `npm run build`
// (también en Workers Builds), después de `vite build`: sale de los datos de
// cada despliegue y no se guarda en el repo. La baja el recolector
// (conce-velocidad) para ubicar los avisos oficiales de cortes sin mapa.

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import {
  CORNER_COMMUNE_OF,
  CORNER_COMMUNES,
  CORNER_POINTS,
  CORNER_STREETS,
  STREET_CORNERS_META,
} from '../src/data/street-corners.generated.ts';
import { CORNERS_JSON_PATH, cornersJson } from './lib/corners-json.ts';

const ROOT = join(import.meta.dirname, '..');

const data = cornersJson({
  streets: CORNER_STREETS,
  points: CORNER_POINTS,
  communes: CORNER_COMMUNES,
  communeOf: CORNER_COMMUNE_OF,
  fetchedAt: STREET_CORNERS_META.fetchedAt,
});
if (data.corners.length !== STREET_CORNERS_META.corners) {
  throw new Error(`Se leyeron ${data.corners.length} esquinas y el generado dice ${STREET_CORNERS_META.corners}`);
}
const file = join(ROOT, 'dist', CORNERS_JSON_PATH);
mkdirSync(dirname(file), { recursive: true });
const text = JSON.stringify(data);
writeFileSync(file, text);
console.log(`${CORNERS_JSON_PATH}: ${data.corners.length} esquinas de ${data.streets.length} calles, ${(text.length / 1024).toFixed(1)} KB`);
