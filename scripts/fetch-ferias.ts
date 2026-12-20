// Ferias libres del Gran Concepción: la capa «Ferias libres» del mapa y, en
// los avisos del GPS (desvíos y tacos), que ese día hay feria en esa calle.
//
// Fuente: el Localizador Nacional de Ferias Libres de ODEPA (Ministerio de
// Agricultura, con la Asociación Gremial de Ferias Libres, ASOF), un informe
// público de Power BI en apps.odepa.gob.cl. Por cada feria: comuna, nombre,
// la calle y de dónde a dónde va, los días, el horario y un punto. ODEPA
// avisa en el mismo informe que los datos se actualizan con lo que le
// informan las ferias y pueden no estar al día; la fecha de actualización que
// dice el informe queda en FERIAS_SOURCE. No se guarda el número de puestos:
// en varias comunas es el mismo para todas sus ferias.
//
// Cada feria «en la calle» (con calle de inicio y de término distintas de la
// principal) se ubica en las calles de OpenStreetMap: el tramo de la calle
// principal entre esas dos esquinas que pasa por el punto de ODEPA
// (scripts/lib/ferias.ts). Si no se encuentra, o si la feria es en un
// estacionamiento, una plaza o una manzana, queda solo el punto.
//
// Si ODEPA o Overpass fallan, o la lista viene corta, el archivo queda como
// estaba.
//
// Run: npm run sync:ferias

import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { feriaStreetPath, fold, isRailName, monthlyOf, parseHours, SEARCH_M, streetNames, weekdayOf, type StreetWay } from './lib/ferias.ts';
import type { LatLng } from './lib/geo.ts';
import { overpass } from './lib/overpass.ts';
import { curlPostJson, decodeDsr, queryBody, readReportModel, type PublicReport, type QueryColumn } from './lib/powerbi.ts';
import { simplifyMeters } from './lib/simplify.ts';
import { writeGeneratedFiles } from './lib/write-generated.ts';

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT_PATH = resolve(__dirname, '../src/data/ferias.generated.ts');

/** La página de ODEPA con el informe. */
const PAGE = 'https://apps.odepa.gob.cl/powerBI/reporte_ferias_libres.html';
/**
 * El informe: el clúster de Power BI que lo sirve y la clave de su enlace
 * público (el `k` del `r=` del iframe de PAGE, que es un JSON en base64).
 */
const REPORT: PublicReport = {
  api: 'https://wabi-south-central-us-api.analysis.windows.net',
  resourceKey: 'deb2816b-90fc-44d9-a201-74dce7dc5d80',
};
/** Las comunas del visor: las del Gran Concepción y Santa Juana (la 201). */
const COMMUNES = ['Concepción', 'Talcahuano', 'San Pedro de la Paz', 'Coronel', 'Hualpén', 'Chiguayante', 'Tomé', 'Penco', 'Lota', 'Hualqui', 'Santa Juana'];
/** Hoy son 53: muchas menos es una respuesta degradada. */
const MIN_FERIAS = 40;
/** Tolerancia al simplificar el tramo de calle. */
const SIMPLIFY_M = 4;

const UA = 'conce-patagua-dev/0.1 (https://github.com/marcorojasb/conce.patagua.dev)';

console.log('Ferias libres de ODEPA…');
const model = await readReportModel(REPORT, { 'User-Agent': UA });
const updated = model.texts.map((t) => /fecha de actualizaci[oó]n:\s*(.+)$/i.exec(t)?.[1]?.trim()).find(Boolean) ?? null;
console.log(`  → modelo ${model.modelId}; actualización: ${updated ?? 'no la dice'}`);

const post = (body: unknown) =>
  curlPostJson(`${REPORT.api}/public/reports/querydata?synchronous=true`, body, {
    'User-Agent': UA,
    'X-PowerBI-ResourceKey': REPORT.resourceKey,
  }).then((raw) => JSON.parse(raw) as unknown);

// La región como la escribe el informe («Biobío»).
const regionColumn: QueryColumn = { source: 'h', property: 'Nombre Región' };
const regions = decodeDsr(await post(queryBody(model, [{ name: 'h', entity: 'Hoja2' }], [regionColumn])), 1).map((r) => String(r[0]));
const region = regions.find((name) => fold(name).replace(/[^a-z]/g, '') === 'biobio');
if (!region) throw new Error(`ODEPA no trae la región del Biobío (trae ${regions.join(', ')}); el archivo queda como estaba.`);

const COLUMNS = ['ID', 'COMUNA', 'NOMBRE', 'Calle_Principal', 'Calle_Inicio', 'Calle_Término', 'Dias_de_Postura', 'Dia', 'HORARIO', 'Latitud', 'Longitud'] as const;
const rows = decodeDsr(
  await post(
    queryBody(
      model,
      [
        { name: 't', entity: 'Tabla2' },
        { name: 'h', entity: 'Hoja2' },
      ],
      COLUMNS.map((property) => ({ source: 't', property })),
      [{ column: regionColumn, values: [region] }],
    ),
  ),
  COLUMNS.length,
).map((r) => Object.fromEntries(COLUMNS.map((c, i) => [c, r[i]])) as Record<(typeof COLUMNS)[number], string | number | null>);
console.log(`  → ${rows.length} filas en ${region}`);

const text = (value: unknown): string | null => (typeof value === 'string' && value.trim() ? value.trim().replace(/\s+/g, ' ') : null);
/** «Malaquias Concha» queda como lo escribe ODEPA; solo la primera letra en mayúscula («almirante Juan Latorre»). */
const upperFirst = (s: string | null) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
const communeOf = new Map(COMMUNES.map((c) => [fold(c), c]));

interface Feria {
  id: number;
  name: string;
  commune: string;
  street: string;
  from: string | null;
  to: string | null;
  days: number[];
  daysText: string;
  monthWeek: number | null;
  opens: number | null;
  closes: number | null;
  lat: number;
  lng: number;
  onStreet: boolean;
  path: LatLng[] | null;
}

// Una fila por feria y día: se juntan los días de cada feria.
const byId = new Map<number, Feria>();
for (const row of rows) {
  const commune = communeOf.get(fold(text(row.COMUNA) ?? ''));
  const id = typeof row.ID === 'number' ? row.ID : Number(row.ID);
  const lat = Number(row.Latitud);
  const lng = Number(row.Longitud);
  const street = upperFirst(text(row.Calle_Principal));
  if (!commune || !Number.isFinite(id) || !street || !Number.isFinite(lat) || !Number.isFinite(lng) || lat === 0) continue;
  const day = weekdayOf(text(row.Dia) ?? '');
  const known = byId.get(id);
  if (known) {
    if (day != null && !known.days.includes(day)) known.days.push(day);
    continue;
  }
  const hours = parseHours(text(row.HORARIO) ?? '');
  byId.set(id, {
    id,
    name: text(row.NOMBRE) ?? street,
    commune,
    street,
    from: upperFirst(text(row.Calle_Inicio)),
    to: upperFirst(text(row['Calle_Término'])),
    days: day == null ? [] : [day],
    daysText: text(row.Dias_de_Postura) ?? '',
    monthWeek: null,
    opens: hours?.opens ?? null,
    closes: hours?.closes ?? null,
    lat: Math.round(lat * 1e6) / 1e6,
    lng: Math.round(lng * 1e6) / 1e6,
    onStreet: false,
    path: null,
  });
}
const ferias = [...byId.values()].sort((a, b) => COMMUNES.indexOf(a.commune) - COMMUNES.indexOf(b.commune) || a.name.localeCompare(b.name, 'es'));
for (const f of ferias) {
  f.days.sort((a, b) => a - b);
  // Una del mes: su día de la semana vale solo la semana que dice («Segundo lunes de cada mes»); si no dice cuál, no se
  // sabe qué día se pone (la columna Dia trae igual un día, que no es de cada semana).
  const monthly = monthlyOf(f.daysText);
  if (monthly) {
    f.monthWeek = monthly.week;
    if (monthly.week == null) f.days = [];
  }
}
console.log(`  → ${ferias.length} ferias en ${new Set(ferias.map((f) => f.commune)).size} comunas del visor`);
if (ferias.length < MIN_FERIAS) {
  throw new Error(`Solo ${ferias.length} ferias (mínimo ${MIN_FERIAS}): respuesta degradada, el archivo queda como estaba.`);
}

/** En la calle: con calle de inicio y de término, y que no sean la principal (estacionamiento, plaza, manzana). */
const onStreet = (f: Feria) =>
  f.from != null && f.to != null && fold(f.from) !== fold(f.street) && fold(f.to) !== fold(f.street) && fold(f.from) !== fold(f.to);
for (const f of ferias) f.onStreet = onStreet(f);
const placed = ferias.filter((f) => f.onStreet);

// Una feria que ODEPA no cambió (calles y punto) conserva el tramo que ya tenía, también si no se encontró: así el sync
// de cada día no le pregunta nada a Overpass mientras ODEPA siga igual. `--force` las vuelve a ubicar todas.
const previous = await import(OUT_PATH).then((m: { FERIAS?: Feria[] }) => m.FERIAS ?? []).catch(() => [] as Feria[]);
const sameAs = (a: Feria, b: Feria) => a.street === b.street && a.from === b.from && a.to === b.to && a.lat === b.lat && a.lng === b.lng;
const pending: Feria[] = [];
for (const f of placed) {
  const before = process.argv.includes('--force') ? undefined : previous.find((p) => p.id === f.id && sameAs(p, f));
  if (before) f.path = before.path;
  else pending.push(f);
}

type OsmElement = { type: string; id: number; lat?: number; lon?: number; nodes?: number[]; tags?: Record<string, string> };
/** Cuánto sirve una respuesta de Overpass ya bajada: correr el sync dos veces seguidas no vuelve a preguntar. */
const CACHE_MAX_AGE_MS = 6 * 3_600_000;
async function cachedOverpass(query: string): Promise<OsmElement[]> {
  const file = resolve(__dirname, `../.cache/ferias/osm-${createHash('sha256').update(query).digest('hex').slice(0, 12)}.json`);
  try {
    if (Date.now() - statSync(file).mtimeMs < CACHE_MAX_AGE_MS) return JSON.parse(readFileSync(file, 'utf8')) as OsmElement[];
  } catch {
    // Sin caché: se pregunta.
  }
  const { elements } = await overpass<OsmElement>(query, { timeoutSec: 120 });
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(elements));
  return elements;
}

// Las calles con nombre alrededor de cada feria por ubicar, de a varias ferias por consulta: todas juntas no caben en la
// URL, y el espejo frena una consulta pegada a la anterior (429), así que entre una y otra se espera.
console.log(`Calles de OpenStreetMap: ${placed.length} ferias en la calle, ${pending.length} por ubicar…`);
const PER_QUERY = 22;
const PAUSE_MS = 20_000;
const nodes = new Map<number, LatLng>();
const ways = new Map<number, StreetWay>();
for (let i = 0; i < pending.length; i += PER_QUERY) {
  const clauses = pending.slice(i, i + PER_QUERY).flatMap((f) => {
    const at = `around:${SEARCH_M + 100},${f.lat},${f.lng}`;
    // La vía del tren solo donde ODEPA la nombra como punta («Línea Férrea»).
    const rail = isRailName(`${f.from} ${f.to}`) ? [`way["railway"~"^(rail|light_rail)$"](${at});`] : [];
    return [`way["highway"]["name"](${at});`, ...rail];
  });
  try {
    // react-doctor-disable-next-line react-doctor/async-await-in-loop -- Overpass: una consulta a la vez, sin cargar los espejos.
    if (i > 0) await new Promise((done) => setTimeout(done, PAUSE_MS));
    // react-doctor-disable-next-line react-doctor/async-await-in-loop -- Overpass: una consulta a la vez, sin cargar los espejos.
    const elements = await cachedOverpass(`[out:json][timeout:90];(${clauses.join('')});out body;>;out skel qt;`);
    for (const e of elements) {
      if (e.type === 'node' && typeof e.lat === 'number' && typeof e.lon === 'number') nodes.set(e.id, [e.lat, e.lon]);
      if (e.type === 'way' && e.nodes) ways.set(e.id, { name: e.tags?.name ?? '', nodes: e.nodes, rail: e.tags?.railway != null && e.tags?.highway == null });
    }
  } catch (error) {
    // Sin las calles no se escribe nada: una feria nueva sin tramo se quedaría así para siempre (se conserva lo de antes).
    console.error(`Overpass no respondió (${error instanceof Error ? error.message : String(error)}); ${OUT_PATH} queda como estaba.`);
    process.exit(0);
  }
}
const streetWays = [...ways.values()];
for (const f of pending) {
  const path = feriaStreetPath([f.lat, f.lng], streetNames(f.street), streetNames(f.from), streetNames(f.to), streetWays, nodes);
  f.path = path ? simplifyMeters(path, SIMPLIFY_M).map(([lat, lng]): LatLng => [Math.round(lat * 1e5) / 1e5, Math.round(lng * 1e5) / 1e5]) : null;
}
const withPath = ferias.filter((f) => f.path).length;
console.log(`  → ${withPath} de ${placed.length} ubicadas en su calle; ${ferias.length - withPath} como punto`);
for (const f of placed.filter((p) => !p.path)) console.log(`    · sin calle: ${f.commune} · ${f.name} · ${f.street}, de ${f.from} a ${f.to}`);

const fetchedAt = new Date().toISOString();
const output = `// AUTO-GENERATED by scripts/fetch-ferias.ts on ${fetchedAt}.
// Fuente: ODEPA, Localizador Nacional de Ferias Libres (${PAGE}),
// actualización de ${updated ?? 'fecha no informada'}. Calles: © OpenStreetMap.
// ${ferias.length} ferias, ${withPath} ubicadas en su calle.
// Re-generate: \`npm run sync:ferias\`.

export interface Feria {
  /** El ID de la feria en ODEPA. */
  id: number;
  name: string;
  commune: string;
  /** La calle principal y de dónde a dónde va, como los escribe ODEPA. */
  street: string;
  from: string | null;
  to: string | null;
  /** Días de la semana en que se pone, 0 lunes … 6 domingo (como chileClock); vacío si no se sabe cuál. */
  days: number[];
  /** Los días como los dice ODEPA («Martes y Viernes», «Una vez al mes (Primera Semana)»). */
  daysText: string;
  /** Si es del mes y no de cada semana: qué semana del mes (1 = días 1 a 7; «Segundo lunes de cada mes» = 2). */
  monthWeek: number | null;
  /** Horario en minutos desde las 00:00; null si ODEPA no lo da. */
  opens: number | null;
  closes: number | null;
  /** El punto de ODEPA. */
  lat: number;
  lng: number;
  /** En la calle (con calle de inicio y de término); si no, en un estacionamiento, una plaza o una manzana. */
  onStreet: boolean;
  /** El tramo de calle que ocupa, de esquina a esquina (OpenStreetMap); null si no se ubicó o no es en la calle. */
  path: Array<[number, number]> | null;
}

export const FERIAS_SOURCE = {
  page: ${JSON.stringify(PAGE)},
  /** La fecha de actualización que dice el informe («agosto 2025»). */
  updated: ${JSON.stringify(updated)},
  fetchedAt: ${JSON.stringify(fetchedAt)},
} as const;

export const FERIAS: Feria[] = [
${ferias.map((f) => `  ${JSON.stringify(f)},`).join('\n')}
];
`;
const [changed] = writeGeneratedFiles([{ path: OUT_PATH, content: output }]);
console.log(`${changed ? 'Wrote' : 'Unchanged'} ${OUT_PATH}`);
