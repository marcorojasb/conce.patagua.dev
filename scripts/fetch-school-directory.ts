// Colegios del Gran Concepción para la capa «Educación», desde el Directorio
// Oficial de Establecimientos Educacionales del Mineduc (datosabiertos.mineduc.cl):
// todos los establecimientos con reconocimiento oficial, con su dependencia
// (municipal, SLEP, particular subvencionado o pagado), matrícula y niveles.
// Reemplaza a los amenity=school de OSM, que no dicen nada de eso y tienen
// huecos. Jardines, institutos y universidades siguen saliendo de OSM
// (scripts/fetch-schools.ts).
//
// El Mineduc publica un directorio por año, en un RAR con un CSV adentro. El
// script toma el del año más reciente que lista la página. Entran los que
// están en funcionamiento (ESTADO_ESTAB 1) y tienen matrícula este año.
// Si la página o el archivo fallan, o vienen cortos, el archivo queda como
// estaba.
//
// Run: npm run sync:school-directory

import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createExtractorFromData } from 'node-unrar-js';
import { schoolName } from './lib/school-name.ts';
import { writeGeneratedFiles } from './lib/write-generated.ts';

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT_PATH = resolve(__dirname, '../src/data/school-directory.generated.ts');
const PAGE = 'https://datosabiertos.mineduc.cl/directorio-de-establecimientos-educacionales/';
// Bbox compartido con los demás sync: de Coronel a Tomé.
const BBOX = { south: -37.1, north: -36.65, west: -73.25, east: -72.8 };
// Hoy son ~450: muchos menos es un archivo cambiado o cortado.
const MIN_SCHOOLS = 300;
const UA = 'conce.patagua.dev data sync (+https://conce.patagua.dev)';

type SchoolDependency = 'municipal' | 'slep' | 'subsidized' | 'private' | 'delegated';
type SchoolLevel = 'parvularia' | 'basica' | 'media' | 'tecnica' | 'especial' | 'adultos';

interface OfficialSchool {
  id: string;
  name: string;
  commune: string;
  dependency: SchoolDependency;
  /** Servicio Local de Educación Pública, si depende de uno. */
  slep: string | null;
  enrollment: number;
  levels: SchoolLevel[];
  lat: number;
  lng: number;
}

/** COD_DEPE2 del directorio. */
const DEPENDENCY: Record<string, SchoolDependency> = {
  '1': 'municipal',
  '2': 'subsidized',
  '3': 'private',
  '4': 'delegated',
  '5': 'slep',
};

/** Código de enseñanza (ENS_01…ENS_11) → nivel del globo. */
function levelOf(code: number): SchoolLevel | null {
  if (code === 10) return 'parvularia';
  if (code === 110) return 'basica';
  if (code >= 200 && code < 300) return 'especial';
  if (code === 310) return 'media';
  if (code >= 410 && code <= 910 && code % 100 === 10) return 'tecnica';
  // 160-167, 360-363, 460-963: educación de adultos.
  if (code % 100 >= 60) return 'adultos';
  return null;
}

const LEVEL_ORDER: readonly SchoolLevel[] = ['parvularia', 'basica', 'media', 'tecnica', 'especial', 'adultos'];

/** «SAN PEDRO DE LA PAZ» → «San Pedro de la Paz». */
const communeName = (raw: string): string => schoolName(raw);

async function getText(url: string): Promise<string> {
  const res = await fetch(url, { headers: { 'User-Agent': UA } });
  if (!res.ok) throw new Error(`${url} respondió ${res.status}`);
  return res.text();
}

async function getBytes(url: string): Promise<ArrayBuffer> {
  const res = await fetch(url, { headers: { 'User-Agent': UA } });
  if (!res.ok) throw new Error(`${url} respondió ${res.status}`);
  return res.arrayBuffer();
}

/** El RAR del año más reciente que lista la página. */
function latestArchive(html: string): { url: string; year: number } {
  const found: Array<{ url: string; year: number }> = [];
  for (const [, url] of html.matchAll(/href="(https:\/\/datosabiertos\.mineduc\.cl\/wp-content\/uploads\/[^"]+\.rar)"/gi)) {
    const name = url.split('/').pop() ?? '';
    const year = /directorio/i.test(name) ? Number(/(20\d{2})/.exec(name)?.[1]) : NaN;
    if (Number.isFinite(year)) found.push({ url, year });
  }
  found.sort((a, b) => b.year - a.year);
  if (!found[0]) throw new Error('La página del directorio no lista ningún RAR');
  return found[0];
}

/** Separa una línea del CSV (`;`, comillas dobles opcionales). */
function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ';') {
      out.push(cur);
      cur = '';
    } else cur += ch;
  }
  out.push(cur);
  return out;
}

const num = (value: string | undefined): number => Number((value ?? '').trim().replace(',', '.'));

function parseDirectory(csv: string): { schools: OfficialSchool[]; rows: number } {
  const lines = csv.replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim());
  const header = splitCsvLine(lines[0]).map((h) => h.trim());
  const col = (name: string): number => {
    const i = header.indexOf(name);
    if (i < 0) throw new Error(`El CSV no trae la columna ${name}`);
    return i;
  };
  const c = {
    rbd: col('RBD'),
    name: col('NOM_RBD'),
    commune: col('NOM_COM_RBD'),
    dep: col('COD_DEPE2'),
    slep: col('NOMBRE_SLEP'),
    lat: col('LATITUD'),
    lng: col('LONGITUD'),
    mat: col('MAT_TOTAL'),
    hasMat: col('MATRICULA'),
    state: col('ESTADO_ESTAB'),
    ens: Array.from({ length: 11 }, (_, i) => col(`ENS_${String(i + 1).padStart(2, '0')}`)),
  };
  const schools: OfficialSchool[] = [];
  for (const line of lines.slice(1)) {
    const f = splitCsvLine(line);
    const lat = num(f[c.lat]);
    const lng = num(f[c.lng]);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    if (lat < BBOX.south || lat > BBOX.north || lng < BBOX.west || lng > BBOX.east) continue;
    if (f[c.state]?.trim() !== '1' || f[c.hasMat]?.trim() !== '1') continue;
    const dependency = DEPENDENCY[f[c.dep]?.trim() ?? ''];
    const enrollment = num(f[c.mat]);
    if (!dependency || !(enrollment > 0)) continue;
    const levels = new Set<SchoolLevel>();
    for (const i of c.ens) {
      const level = levelOf(num(f[i]));
      if (level) levels.add(level);
    }
    const slep = f[c.slep]?.trim();
    schools.push({
      id: `rbd-${f[c.rbd].trim()}`,
      name: schoolName(f[c.name]),
      commune: communeName(f[c.commune]),
      dependency,
      // El directorio escribe «ANDALIEN SUR» y «ANDALIÉN COSTA».
      slep: dependency === 'slep' && slep ? schoolName(slep).replace(/\bAndalien\b/, 'Andalién') : null,
      enrollment,
      levels: LEVEL_ORDER.filter((l) => levels.has(l)),
      lat: Math.round(lat * 1e6) / 1e6,
      lng: Math.round(lng * 1e6) / 1e6,
    });
  }
  schools.sort((a, b) => a.name.localeCompare(b.name, 'es') || a.id.localeCompare(b.id));
  return { schools, rows: lines.length - 1 };
}

const page = await getText(PAGE);
const archive = latestArchive(page);
console.log(`Directorio oficial de establecimientos ${archive.year} (Mineduc)…`);
const rar = await getBytes(archive.url);
const extractor = await createExtractorFromData({ data: rar });
const { files } = extractor.extract({ files: (h) => /\.csv$/i.test(h.name) });
const csvFiles = [...files];
if (csvFiles.length !== 1 || !csvFiles[0].extraction) {
  throw new Error(`El RAR trae ${csvFiles.length} CSV: se esperaba uno.`);
}
const csvName = csvFiles[0].fileHeader.name;
const { schools, rows } = parseDirectory(new TextDecoder('utf-8').decode(csvFiles[0].extraction));
const byDependency: Record<string, number> = {};
for (const s of schools) byDependency[s.dependency] = (byDependency[s.dependency] ?? 0) + 1;
console.log(`  → ${rows} en el país, ${schools.length} en el Gran Concepción`, byDependency);
if (schools.length < MIN_SCHOOLS) {
  throw new Error(`Solo ${schools.length} colegios (mínimo ${MIN_SCHOOLS}): archivo cambiado o cortado, no se toca el dataset.`);
}

const fetchedAt = new Date().toISOString();
const output = `// AUTO-GENERATED by scripts/fetch-school-directory.ts on ${fetchedAt}.
// Fuente: Mineduc, Directorio Oficial de Establecimientos Educacionales ${archive.year}
// (${csvName}). Colegios en funcionamiento y con matrícula en el Gran Concepción.
// ${schools.length} colegios · ${JSON.stringify(byDependency)}.
// Re-generate: \`npm run sync:school-directory\`.

/** municipal y slep: públicos; subsidized: particular subvencionado; delegated: administración delegada. */
export type SchoolDependency = 'municipal' | 'slep' | 'subsidized' | 'private' | 'delegated';
export type SchoolLevel = 'parvularia' | 'basica' | 'media' | 'tecnica' | 'especial' | 'adultos';

export interface OfficialSchool {
  /** rbd-<RBD>. */
  id: string;
  name: string;
  commune: string;
  dependency: SchoolDependency;
  /** Servicio Local de Educación Pública, si depende de uno. */
  slep: string | null;
  enrollment: number;
  levels: SchoolLevel[];
  lat: number;
  lng: number;
}

export const SCHOOL_DIRECTORY_SOURCE = {
  year: ${archive.year},
  page: ${JSON.stringify(PAGE)},
  fetchedAt: ${JSON.stringify(fetchedAt)},
} as const;

export const OFFICIAL_SCHOOLS: OfficialSchool[] = [
${schools.map((s) => `  ${JSON.stringify(s)},`).join('\n')}
];
`;

const [changed] = writeGeneratedFiles([{ path: OUT_PATH, content: output }]);
console.log(`${changed ? 'Wrote' : 'Unchanged'} ${OUT_PATH}`);
