// Establecimientos de salud del Gran Concepción para la capa «Salud»: los
// hospitales y clínicas, las urgencias de atención primaria (SAPU y SAR) y la
// atención primaria (CESFAM, CECOSF y postas rurales). Salen de la capa
// oficial del Minsal en el geoportal de la IDE de Chile (servicio WFS, sin
// clave), la misma que lista minsal.cl en «IDE-Minsal Geoportal Catálogo de
// Geodatos»: los establecimientos en funcionamiento a la fecha de la versión.
// Laboratorios, vacunatorios, centros de diálisis y clínicas dentales quedan
// fuera: la capa es para saber adónde ir a atenderse.
//
// El Minsal publica una versión nueva unas veces al año, cada una en su propia
// capa del geoportal (EstablecimientosdesaluddeChile<año>:
// establecimientos_de_salud_<mes>_<año>). El script busca la más reciente en
// los espacios de este año y el anterior; si no los puede leer, usa la última
// conocida (FALLBACK). Si el servicio falla o viene corto, el archivo queda
// como estaba.
//
// Run: npm run sync:health

import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { curlGet } from './lib/overpass.ts';
import { writeGeneratedFiles } from './lib/write-generated.ts';

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT_PATH = resolve(__dirname, '../src/data/health.generated.ts');

const GEOSERVER = 'https://geoportal.cl/geoserver';
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const FALLBACK = { workspace: 'EstablecimientosdesaluddeChile2026', layer: 'establecimientos_de_salud_junio_2026' };
const CATALOG = 'https://www.minsal.cl/ide-minsal-geoportal-catalogo-de-geodatos/';
// Bbox compartido con los demás sync: de Coronel a Tomé.
const BBOX = { south: -37.1, north: -36.65, west: -73.25, east: -72.8 };
// Hoy son ~100 en el bbox: muchos menos es una respuesta degradada.
const MIN_PLACES = 60;

type HealthKind = 'hospital' | 'urgency' | 'primary';

interface WfsProperties {
  cod_vig?: number | null;
  tipo?: string | null;
  nombre?: string | null;
  pertenenci?: string | null;
  tipo_urge?: string | null;
  via?: string | null;
  direccion?: string | null;
  numero?: string | null;
  nom_comuna?: string | null;
  estado?: string | null;
  latitud?: number | null;
  longitud?: number | null;
}

interface HealthPlace {
  id: string;
  kind: HealthKind;
  /** Tipo corto para el globo: «CESFAM», «SAR», «Hospital». */
  type: string;
  name: string;
  /** Del Sistema Nacional de Servicios de Salud (público). */
  public: boolean;
  /** Hospital con servicio de urgencia (UEH). */
  emergency: boolean;
  address: string | null;
  commune: string | null;
  lat: number;
  lng: number;
}

/** Tipo del Minsal → grupo de la capa y rótulo corto; null = fuera de la capa. */
function classify(tipo: string, urgency: string): { kind: HealthKind; type: string } | null {
  if (tipo === 'Hospital') return { kind: 'hospital', type: 'Hospital' };
  if (tipo === 'Clínica') return { kind: 'hospital', type: 'Clínica' };
  if (tipo.includes('(SAR)')) return { kind: 'urgency', type: 'SAR' };
  if (tipo.includes('(SAPU)')) return { kind: 'urgency', type: urgency === 'SAPU Dental' ? 'SAPU dental' : 'SAPU' };
  if (tipo.includes('(CESFAM)')) return { kind: 'primary', type: 'CESFAM' };
  if (tipo.includes('(CECOSF)')) return { kind: 'primary', type: 'CECOSF' };
  if (tipo.includes('(PSR)')) return { kind: 'primary', type: 'Posta rural' };
  return null;
}

const text = (value: unknown): string | null => (typeof value === 'string' && value.trim() ? value.trim() : null);

function toPlace(p: WfsProperties): HealthPlace | null {
  const tipo = text(p.tipo);
  const name = text(p.nombre);
  if (!tipo || !name || typeof p.latitud !== 'number' || typeof p.longitud !== 'number') return null;
  if (!/vigente/i.test(p.estado ?? '')) return null;
  const { latitud: lat, longitud: lng } = p;
  if (lat < BBOX.south || lat > BBOX.north || lng < BBOX.west || lng > BBOX.east) return null;
  // Un hospital de un recinto penitenciario no atiende al público.
  if (/penitenciari/i.test(name)) return null;
  const urgency = text(p.tipo_urge) ?? '';
  const kind = classify(tipo, urgency);
  if (!kind) return null;
  const street = [text(p.direccion), text(p.numero)].filter(Boolean).join(' ');
  return {
    id: `minsal-${p.cod_vig ?? `${lat},${lng}`}`,
    ...kind,
    name,
    public: /^perteneciente/i.test(p.pertenenci ?? ''),
    emergency: kind.kind === 'hospital' && /hospitalaria/i.test(urgency),
    address: street || null,
    commune: text(p.nom_comuna),
    lat: Math.round(lat * 1e6) / 1e6,
    lng: Math.round(lng * 1e6) / 1e6,
  };
}

interface Release {
  workspace: string;
  layer: string;
  /** «junio 2026». */
  version: string;
  order: number;
}

function release(workspace: string, layer: string): Release | null {
  const m = /^establecimientos_de_salud_([a-z]+)_(\d{4})$/.exec(layer);
  const month = m ? MONTHS.indexOf(m[1]) : -1;
  if (!m || month < 0) return null;
  return { workspace, layer, version: `${m[1]} ${m[2]}`, order: Number(m[2]) * 12 + month };
}

/** La versión más reciente publicada este año o el anterior. */
async function latestRelease(): Promise<Release> {
  const year = new Date().getUTCFullYear();
  const found: Release[] = [];
  for (const y of [year, year - 1]) {
    const workspace = `EstablecimientosdesaluddeChile${y}`;
    try {
      const caps = await curlGet(`${GEOSERVER}/${workspace}/wfs?service=WFS&version=2.0.0&request=GetCapabilities`, 60);
      for (const [, name] of caps.matchAll(/<Name>[^:<]+:([^<]+)<\/Name>/g)) {
        const r = release(workspace, name);
        if (r) found.push(r);
      }
    } catch {
      // Un año sin espacio (aún no publicado) responde 404: se sigue con el otro.
    }
  }
  found.sort((a, b) => b.order - a.order);
  if (found[0]) return found[0];
  console.warn('  ! No se pudo leer el catálogo del geoportal; se usa la última versión conocida.');
  return release(FALLBACK.workspace, FALLBACK.layer)!;
}

const { workspace: WFS_WORKSPACE, layer: WFS_LAYER, version: VERSION } = await latestRelease();
const url =
  `${GEOSERVER}/${WFS_WORKSPACE}/wfs?service=WFS&version=2.0.0&request=GetFeature` +
  `&typeNames=${WFS_WORKSPACE}:${WFS_LAYER}&outputFormat=application/json` +
  `&CQL_FILTER=${encodeURIComponent("cut_region='08'")}`;

console.log(`Establecimientos de salud del Minsal (${VERSION})…`);
const body = await curlGet(url, 120);
let features: Array<{ properties?: WfsProperties }>;
try {
  const parsed = JSON.parse(body) as { features?: unknown };
  if (!Array.isArray(parsed.features)) throw new Error('sin "features"');
  features = parsed.features as Array<{ properties?: WfsProperties }>;
} catch (error) {
  throw new Error(`El WFS del Minsal no respondió GeoJSON: ${String(error)} · ${body.slice(0, 160)}`);
}

const places = features
  .map((f) => (f.properties ? toPlace(f.properties) : null))
  .filter((p): p is HealthPlace => p != null)
  .sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name, 'es'));
const counts = { hospital: 0, urgency: 0, primary: 0 };
for (const p of places) counts[p.kind] += 1;
console.log(`  → ${features.length} en la región, ${places.length} en la capa`, counts);
if (places.length < MIN_PLACES) {
  throw new Error(`Solo ${places.length} establecimientos (mínimo ${MIN_PLACES}): respuesta degradada, no se toca el dataset.`);
}

const fetchedAt = new Date().toISOString();
const output = `// AUTO-GENERATED by scripts/fetch-health.ts on ${fetchedAt}.
// Fuente: Minsal, establecimientos de salud de Chile (${VERSION}), geoportal de
// la IDE de Chile (WFS ${WFS_WORKSPACE}:${WFS_LAYER}). Hospitales y clínicas,
// urgencias de atención primaria (SAPU y SAR) y atención primaria (CESFAM,
// CECOSF y postas rurales) en el Gran Concepción.
// ${places.length} establecimientos · ${JSON.stringify(counts)}.
// Re-generate: \`npm run sync:health\`.

export type HealthKind = 'hospital' | 'urgency' | 'primary';

export interface HealthPlace {
  id: string;
  kind: HealthKind;
  /** Tipo corto: «CESFAM», «SAR», «Hospital». */
  type: string;
  name: string;
  /** Del Sistema Nacional de Servicios de Salud (público). */
  public: boolean;
  /** Hospital con servicio de urgencia. */
  emergency: boolean;
  address: string | null;
  commune: string | null;
  lat: number;
  lng: number;
}

export const HEALTH_SOURCE = {
  version: ${JSON.stringify(VERSION)},
  catalog: ${JSON.stringify(CATALOG)},
  fetchedAt: ${JSON.stringify(fetchedAt)},
} as const;

export const HEALTH_PLACES: HealthPlace[] = [
${places.map((p) => `  ${JSON.stringify(p)},`).join('\n')}
];
`;

const [changed] = writeGeneratedFiles([{ path: OUT_PATH, content: output }]);
console.log(`${changed ? 'Wrote' : 'Unchanged'} ${OUT_PATH}`);
