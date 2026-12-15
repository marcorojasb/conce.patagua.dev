// Copia del GTFS de la app Transapp (data/transapp/gtfs.json) al día, sola.
//
// Fuente: el recolector privado de velocidades guarda cada versión nueva del
// GTFS que publica la app (la mira una vez al día) y la entrega por el
// binding del visor, `/api/app-gtfs` (worker/velocidad.ts: solo los campos de
// la copia). Este script nunca consulta Transapp: pide esa ruta a
// conce.patagua.dev, la pasa a la forma de la copia y la revisa contra la de
// hoy (scripts/lib/transapp-copy.ts: que no falten de golpe servicios, días ni
// paraderos, que cada recorrido tenga trazado y paraderos conocidos, que los
// paraderos estén en la zona y que el calendario siga vigente).
//
// - Si la versión no es más nueva que la copia, no hace nada.
// - Si pasa la revisión, reemplaza la copia; después `npm run sync:gtfs`
//   arma con ella líneas, recorridos y paraderos (las líneas nuevas entran
//   solas, newLineOfService).
// - Si no pasa o la ruta no responde, la copia queda como estaba y sale con
//   error y un aviso (::warning) que dice por qué.
//
// Run: npm run sync:transapp [-- --from archivo.json]   (por omisión, APP_GTFS_URL o la del sitio)

import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { readAppGtfs } from '../worker/app-gtfs.ts';
import { chileDate } from '../src/lib/chile-time.ts';
import { copyFromExport, formatTransappCopy, reviewTransappCopy, type AppGtfsExport, type CopyReview } from './lib/transapp-copy.ts';

const COPY = resolve('data/transapp/gtfs.json');
const SOURCE = process.env.APP_GTFS_URL?.trim() || 'https://conce.patagua.dev/api/app-gtfs';
const TIMEOUT_MS = 60_000;
const ATTEMPTS = 3;

function summary(lines: string[]): void {
  const file = process.env.GITHUB_STEP_SUMMARY;
  if (file) appendFileSync(file, `${lines.join('\n')}\n`);
}

function fail(reason: string, details: string[] = []): never {
  console.warn(`::warning title=GTFS de la app::${reason} La copia queda como estaba.`);
  for (const line of details) console.warn(`  - ${line}`);
  summary([`### GTFS de la app: la copia queda como estaba`, '', reason, ...details.map((d) => `- ${d}`), '']);
  process.exit(1);
}

async function download(): Promise<unknown> {
  let last = '';
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    try {
      const res = await fetch(SOURCE, { signal: AbortSignal.timeout(TIMEOUT_MS), headers: { accept: 'application/json' } });
      if (res.ok) return await res.json();
      last = `HTTP ${res.status}`;
    } catch (error) {
      last = error instanceof Error ? error.message : String(error);
    }
    if (attempt < ATTEMPTS) await new Promise((done) => setTimeout(done, attempt * 5_000));
  }
  fail(`No se pudo bajar ${SOURCE} (${last}).`);
}

const fromIndex = process.argv.indexOf('--from');
const raw = fromIndex > 0 ? JSON.parse(readFileSync(resolve(process.argv[fromIndex + 1]), 'utf8')) : await download();
// Lo bajado pasa por la misma lista de campos que la intermediaria (también un archivo a mano).
const next = readAppGtfs(raw);
if (!next) fail('La respuesta no tiene la forma del GTFS de la app (versión, fecha, recorridos, paraderos y trazados).');

const currentText = readFileSync(COPY, 'utf8');
let review: CopyReview;
try {
  review = reviewTransappCopy(JSON.parse(currentText), next as AppGtfsExport, chileDate(new Date()));
} catch (error) {
  fail(`No se pudo revisar contra la copia de hoy: ${error instanceof Error ? error.message : String(error)}`);
}

const current = JSON.parse(currentText) as { fetchedAt: string };
if (review.status === 'unchanged') {
  console.log(`GTFS de la app: sin versión nueva (la copia es del ${current.fetchedAt}; el recolector tiene ${next.version}, del ${next.fetchedAt}).`);
  process.exit(0);
}
if (review.status === 'rejected') {
  fail(`La versión ${next.version} (del ${next.fetchedAt}) no pasa la revisión.`, review.problems);
}

writeFileSync(COPY, formatTransappCopy(copyFromExport(next as AppGtfsExport)));
const lines = [
  `### GTFS de la app: versión ${next.version} (del ${next.fetchedAt})`,
  '',
  `- recorridos: ${review.routesBefore} → ${review.routesAfter}; paraderos: ${review.stopsBefore} → ${review.stopsAfter}`,
  `- servicios nuevos: ${review.addedServices.join(', ') || '—'}`,
  `- servicios que ya no están: ${review.removedServices.join(', ') || '—'}`,
  '',
];
console.log(lines.join('\n'));
summary(lines);
