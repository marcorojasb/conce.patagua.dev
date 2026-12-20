// Calles y rutas principales para el plano de la red sobre la ciudad
// (src/brand/network-map.ts): autopistas, rutas y avenidas de OpenStreetMap
// que van de fondo para orientarse (Paicaví, Los Carrera, la Autopista, la
// Costanera, Pedro de Valdivia, la Ruta 160...). No es un mapa de calles:
// solo las troncales y las primarias, más algunas secundarias que se nombran
// en los letreros, unidas por nombre, simplificadas a unos 15 m y con 4
// decimales.
//
// Aparte, todas las calles del centro de Concepción (el damero, de la
// estación a la Universidad), para el recuadro del centro a escala mayor.
//
// Run: npm run sync:network-map-roads (con --cache=<carpeta> guarda y relee la
// respuesta de Overpass, para iterar sin volver a pedirla).

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { clipPolyline, joinWays, type LatLng, type Rect } from './lib/geo-clip.ts';
import { assertOverpassElements, overpass } from './lib/overpass.ts';
import { simplifyMeters } from './lib/simplify.ts';
import { writeGeneratedFiles } from './lib/write-generated.ts';

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT_PATH = resolve(__dirname, '../src/data/network-map-roads.generated.ts');

/** Lo que muestra el plano: de Dichato a Lota y Santa Juana, de Lenga a Hualqui. */
const CLIP: Rect = { south: -37.2, west: -73.25, north: -36.53, east: -72.88 };
/** El recuadro del centro (un poco más grande que lo que se ve, para que las calles entren por el borde). */
const CENTRO: Rect = { south: -36.8445, west: -73.07, north: -36.812, east: -73.03 };

// Secundarias que llevan nombre en el plano o son la salida de un barrio
// grande; las demás secundarias no van (serían un mapa de calles).
const SECONDARY = new Set([
  'Avenida Ignacio Collao',
  'Avenida General Bonilla',
  'Michimalonco',
  'Michimalongo',
  'Avenida Andalién',
  'Avenida Costanera Mar',
  'Avenida Las Golondrinas',
  'Avenida Tumbes',
  'Camino Nonguén',
  'Avenida Gran Bretaña',
  'Avenida Colón',
  'Avenida Manuel Rodríguez',
]);

type Kind = 'motorway' | 'trunk' | 'primary' | 'secondary';

interface OverpassWay {
  type: 'way';
  id: number;
  geometry?: Array<{ lat: number; lon: number }>;
  tags?: Record<string, string>;
}

const cacheArg = process.argv.find((a) => a.startsWith('--cache='));
const CACHE_DIR = cacheArg ? resolve(cacheArg.slice('--cache='.length)) : null;

async function query(name: string, highways: string, r: Rect): Promise<OverpassWay[]> {
  const cached = CACHE_DIR ? resolve(CACHE_DIR, `${name}.json`) : null;
  if (cached && existsSync(cached)) return (JSON.parse(readFileSync(cached, 'utf8')) as { elements: OverpassWay[] }).elements;
  const bbox = `${r.south},${r.west},${r.north},${r.east}`;
  const { elements } = await overpass<OverpassWay>(`[out:json][timeout:170];way["highway"~"^(${highways})$"](${bbox});out tags geom;`);
  assertOverpassElements(elements, name);
  if (cached) {
    mkdirSync(dirname(cached), { recursive: true });
    writeFileSync(cached, JSON.stringify({ elements }));
  }
  return elements;
}

const round = (v: number) => Math.round(v * 1e4) / 1e4;

function tidy(line: LatLng[], meters = 15): LatLng[] {
  const out: LatLng[] = [];
  for (const [lat, lng] of simplifyMeters(line, meters)) {
    const p: LatLng = [round(lat), round(lng)];
    const prev = out[out.length - 1];
    if (!prev || prev[0] !== p[0] || prev[1] !== p[1]) out.push(p);
  }
  return out;
}

function kindOf(tags: Record<string, string>): Kind | null {
  const h = tags.highway;
  if (h === 'motorway' || h === 'motorway_link') return h === 'motorway' ? 'motorway' : null;
  if (h === 'trunk') return 'trunk';
  if (h === 'primary') return 'primary';
  if (h === 'secondary' && SECONDARY.has(tags.name ?? '')) return 'secondary';
  return null;
}

const RANK: Record<Kind, number> = { motorway: 0, trunk: 1, primary: 2, secondary: 3 };

const elements = await query('roads', 'motorway|trunk|primary|secondary|motorway_link|trunk_link', CLIP);
// Por nombre (o número de ruta si no tiene): una calle es una sola entrada,
// con la categoría más alta que tenga alguno de sus tramos.
const groups = new Map<string, { name: string; ref: string; kind: Kind; ways: LatLng[][] }>();
for (const el of elements) {
  if (el.type !== 'way' || !el.tags) continue;
  const kind = kindOf(el.tags);
  if (!kind) continue;
  const name = el.tags.name ?? (el.tags.ref ? `Ruta ${el.tags.ref}` : '');
  if (!name) continue;
  const line = (el.geometry ?? []).filter((p) => typeof p?.lat === 'number' && typeof p?.lon === 'number').map((p): LatLng => [p.lat, p.lon]);
  if (line.length < 2) continue;
  const g = groups.get(name) ?? { name, ref: el.tags.ref ?? '', kind, ways: [] };
  if (RANK[kind] < RANK[g.kind]) g.kind = kind;
  if (!g.ref && el.tags.ref) g.ref = el.tags.ref;
  g.ways.push(line);
  groups.set(name, g);
}

const out = [...groups.values()]
  .map((g) => ({
    name: g.name,
    ref: g.ref,
    kind: g.kind,
    lines: joinWays(g.ways, false)
      .flatMap((chain) => clipPolyline(chain, CLIP))
      .map((l) => tidy(l))
      .filter((l) => l.length >= 2),
  }))
  .filter((g) => g.lines.length > 0)
  .sort((a, b) => RANK[a.kind] - RANK[b.kind] || a.name.localeCompare(b.name, 'es'));

// El centro: todas las calles, por nombre; las peatonales aparte (Barros Arana).
type StreetKind = 'major' | 'street' | 'pedestrian';
const centroKind = (h: string): StreetKind | null =>
  ['trunk', 'primary', 'secondary', 'primary_link', 'secondary_link'].includes(h)
    ? 'major'
    : ['tertiary', 'unclassified', 'residential', 'living_street'].includes(h)
      ? 'street'
      : h === 'pedestrian'
        ? 'pedestrian'
        : null;
const centroGroups = new Map<string, { name: string; kind: StreetKind; ways: LatLng[][] }>();
for (const el of await query('centro', 'trunk|primary|secondary|tertiary|unclassified|residential|pedestrian|living_street|primary_link|secondary_link', CENTRO)) {
  if (el.type !== 'way' || !el.tags) continue;
  const kind = centroKind(el.tags.highway ?? '');
  if (!kind) continue;
  const line = (el.geometry ?? []).filter((p) => typeof p?.lat === 'number' && typeof p?.lon === 'number').map((p): LatLng => [p.lat, p.lon]);
  if (line.length < 2) continue;
  const name = el.tags.name ?? '';
  const key = `${kind}|${name || el.id}`;
  const g = centroGroups.get(key) ?? { name, kind, ways: [] };
  g.ways.push(line);
  centroGroups.set(key, g);
}
const STREET_RANK: Record<StreetKind, number> = { major: 0, pedestrian: 1, street: 2 };
const centro = [...centroGroups.values()]
  .map((g) => ({
    name: g.name,
    kind: g.kind,
    lines: joinWays(g.ways, false)
      .flatMap((chain) => clipPolyline(chain, CENTRO))
      .map((l) => tidy(l, 4))
      .filter((l) => l.length >= 2),
  }))
  .filter((g) => g.lines.length > 0)
  .sort((a, b) => STREET_RANK[a.kind] - STREET_RANK[b.kind] || a.name.localeCompare(b.name, 'es'));

const points = out.reduce((s, g) => s + g.lines.reduce((t, l) => t + l.length, 0), 0);
const content = `// AUTO-GENERATED by scripts/fetch-network-map-roads.ts on ${new Date().toISOString()}.
// Source: OpenStreetMap (Overpass API), © colaboradores de OpenStreetMap, ODbL:
// autopistas, rutas y avenidas principales del Gran Concepción, de fondo en el
// plano de la red sobre la ciudad. ${out.length} calles · ${points} puntos.
// Re-generate: \`npm run sync:network-map-roads\`.

import type { NetworkMapRoad, NetworkMapStreet } from '@/brand/network-map';

export const NETWORK_MAP_ROADS: NetworkMapRoad[] = [
${out.map((g) => `  ${JSON.stringify(g)},`).join('\n')}
];

/** Todas las calles del centro de Concepción, para el recuadro a escala mayor. */
export const NETWORK_MAP_CENTRO_STREETS: NetworkMapStreet[] = [
${centro.map((g) => `  ${JSON.stringify(g)},`).join('\n')}
];
`;
writeGeneratedFiles([{ path: OUT_PATH, content }]);
console.log(`${out.length} calles, ${points} puntos; ${centro.length} calles del centro → ${OUT_PATH}`);
