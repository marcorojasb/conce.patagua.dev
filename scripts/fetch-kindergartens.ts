// Jardines de la JUNJI y de Fundación Integra del Gran Concepción para la capa
// «Educación» (reglas en scripts/lib/kindergartens.ts):
// - cuáles funcionan: el resumen de matrícula de educación parvularia por
//   establecimiento del Mineduc (datosabiertos.mineduc.cl, un RAR por año con
//   un CSV; el script toma el del año más reciente): los de la JUNJI (ORIGEN 2)
//   y de Integra (ORIGEN 3) con párvulos matriculados;
// - dónde están: las capas de puntos del Mineduc que publica la IDE de la
//   Superintendencia del Medio Ambiente (ArcGIS): «Jardines Infantiles JUNJI»
//   (abril de 2024, con el programa de cada uno) y «Establecimientos de
//   Educación Parvularia» (2021, con los de Integra).
// Los jardines de OSM que repiten uno de estos se quitan al cargar la capa
// (src/lib/places.ts). Si una fuente falla o llegan muy pocos, el archivo
// queda como estaba.
//
// Run: npm run sync:kindergartens

import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createExtractorFromData } from 'node-unrar-js';
import { locateKindergartens, parseEnrollment, programOf, type LocatedPoint } from './lib/kindergartens.ts';
import { writeGeneratedFiles } from './lib/write-generated.ts';

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT_PATH = resolve(__dirname, '../src/data/kindergartens.generated.ts');
const PAGE = 'https://datosabiertos.mineduc.cl/resumen-de-matricula-en-educacion-parvularia-por-establecimiento-educacional/';
const LAYERS = 'https://ideserver.sma.gob.cl/arcgis/rest/services/IDE/Infraestructura_rural_urbana/MapServer';
const JUNJI_LAYER = 3;
const PARVULARIA_LAYER = 4;
// Bbox compartido con los demás sync: de Coronel a Tomé.
const BBOX = { south: -37.1, north: -36.65, west: -73.25, east: -72.8 };
// Hoy son ~190: muchos menos es una fuente cambiada o cortada.
const MIN_KINDERGARTENS = 120;
const UA = 'conce.patagua.dev data sync (+https://conce.patagua.dev)';

async function get(url: string): Promise<Response> {
  const res = await fetch(url, { headers: { 'User-Agent': UA } });
  if (!res.ok) throw new Error(`${url} respondió ${res.status}`);
  return res;
}

/** El RAR del año más reciente que lista la página. */
function latestArchive(html: string): { url: string; year: number } {
  const found: Array<{ url: string; year: number }> = [];
  for (const [, url] of html.matchAll(/href="(https:\/\/datosabiertos\.mineduc\.cl\/wp-content\/uploads\/[^"]+\.rar)"/gi)) {
    const name = url.split('/').pop() ?? '';
    const year = /parvularia/i.test(name) ? Number(/(20\d{2})/.exec(name)?.[1]) : NaN;
    if (Number.isFinite(year)) found.push({ url, year });
  }
  found.sort((a, b) => b.year - a.year);
  if (!found[0]) throw new Error('La página del resumen no lista ningún RAR');
  return found[0];
}

interface ArcgisFeature {
  attributes?: Record<string, unknown>;
  geometry?: { x?: unknown; y?: unknown };
}

/** Los puntos de una capa dentro del bbox, en grados. */
async function layerPoints(layer: number, fields: string[]): Promise<ArcgisFeature[]> {
  const params = new URLSearchParams({
    geometry: JSON.stringify({ xmin: BBOX.west, ymin: BBOX.south, xmax: BBOX.east, ymax: BBOX.north, spatialReference: { wkid: 4326 } }),
    geometryType: 'esriGeometryEnvelope',
    inSR: '4326',
    spatialRel: 'esriSpatialRelIntersects',
    outFields: fields.join(','),
    outSR: '4326',
    f: 'json',
  });
  const body = (await (await get(`${LAYERS}/${layer}/query?${params}`)).json()) as { features?: unknown; error?: unknown; exceededTransferLimit?: unknown };
  if (body.error || !Array.isArray(body.features)) throw new Error(`La capa ${layer} respondió con error: ${JSON.stringify(body.error)}`);
  if (body.exceededTransferLimit) throw new Error(`La capa ${layer} cortó la respuesta: hay que paginar.`);
  return body.features as ArcgisFeature[];
}

const point = (f: ArcgisFeature): { lat: number; lng: number } | null => {
  const lng = f.geometry?.x;
  const lat = f.geometry?.y;
  return typeof lat === 'number' && typeof lng === 'number' && Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
};

const page = await (await get(PAGE)).text();
const archive = latestArchive(page);
console.log(`Resumen de matrícula de educación parvularia ${archive.year} (Mineduc)…`);
const extractor = await createExtractorFromData({ data: await (await get(archive.url)).arrayBuffer() });
const csvFiles = [...extractor.extract({ files: (h) => /\.csv$/i.test(h.name) }).files];
if (csvFiles.length !== 1 || !csvFiles[0].extraction) throw new Error(`El RAR trae ${csvFiles.length} CSV: se esperaba uno.`);
const csvName = csvFiles[0].fileHeader.name;
const rows = parseEnrollment(new TextDecoder('utf-8').decode(csvFiles[0].extraction));
console.log(`  → ${rows.length} jardines de la JUNJI y de Integra con párvulos en el país`);

const junjiPoints = new Map<number, LocatedPoint>();
for (const f of await layerPoints(JUNJI_LAYER, ['COD_JUNJI', 'PROGRAMA_E'])) {
  const code = f.attributes?.COD_JUNJI;
  const at = point(f);
  if (typeof code === 'number' && at) junjiPoints.set(code, { ...at, program: programOf(String(f.attributes?.PROGRAMA_E ?? '')) });
}
const parvulariaPoints = new Map<string, LocatedPoint>();
for (const f of await layerPoints(PARVULARIA_LAYER, ['ID_ESTAB', 'ORIGEN'])) {
  const code = f.attributes?.ID_ESTAB;
  const origin = f.attributes?.ORIGEN;
  const operator = origin === 2 ? 'junji' : origin === 3 ? 'integra' : null;
  const at = point(f);
  if (operator && typeof code === 'number' && at) parvulariaPoints.set(`${operator}-${code}`, at);
}
console.log(`  → capas del Mineduc: ${junjiPoints.size} de la JUNJI (2024), ${parvulariaPoints.size} de la JUNJI e Integra (2021) en el bbox`);

const { kindergartens, unlocated } = locateKindergartens(rows, junjiPoints, parvulariaPoints, BBOX);
const byOperator: Record<string, number> = {};
for (const k of kindergartens) byOperator[k.operator] = (byOperator[k.operator] ?? 0) + 1;
console.log(`  → ${kindergartens.length} en el Gran Concepción`, byOperator, `· ${unlocated} sin ubicar`);
if (kindergartens.length < MIN_KINDERGARTENS) {
  throw new Error(`Solo ${kindergartens.length} jardines (mínimo ${MIN_KINDERGARTENS}): fuente cambiada o cortada, no se toca el dataset.`);
}

const fetchedAt = new Date().toISOString();
const output = `// AUTO-GENERATED by scripts/fetch-kindergartens.ts on ${fetchedAt}.
// Fuente: Mineduc, resumen de matrícula de educación parvularia ${archive.year}
// (${csvName}): jardines de la JUNJI y de Integra con párvulos, ubicados con
// las capas del Mineduc en la IDE de la SMA (JUNJI abril 2024, parvularia 2021).
// ${kindergartens.length} jardines · ${JSON.stringify(byOperator)} · ${unlocated} del Gran Concepción sin ubicar (quedan fuera).
// Re-generate: \`npm run sync:kindergartens\`.

export type KindergartenOperator = 'junji' | 'integra';
/** Cómo lo lleva la JUNJI: lo administra ella, un tercero con sus fondos (VTF) o es un programa alternativo. */
export type KindergartenProgram = 'direct' | 'vtf' | 'alternative';

export interface OfficialKindergarten {
  /** junji-<código JUNJI> o integra-<código Integra>. */
  id: string;
  name: string;
  commune: string;
  operator: KindergartenOperator;
  /** Solo los de la JUNJI que trae su capa de 2024. */
  program: KindergartenProgram | null;
  enrollment: number;
  lat: number;
  lng: number;
}

export const KINDERGARTEN_SOURCE = {
  year: ${archive.year},
  page: ${JSON.stringify(PAGE)},
  layers: ${JSON.stringify(LAYERS)},
  unlocated: ${unlocated},
  fetchedAt: ${JSON.stringify(fetchedAt)},
} as const;

export const OFFICIAL_KINDERGARTENS: OfficialKindergarten[] = [
${kindergartens.map((k) => `  ${JSON.stringify(k)},`).join('\n')}
];
`;

const [changed] = writeGeneratedFiles([{ path: OUT_PATH, content: output }]);
console.log(`${changed ? 'Wrote' : 'Unchanged'} ${OUT_PATH}`);
