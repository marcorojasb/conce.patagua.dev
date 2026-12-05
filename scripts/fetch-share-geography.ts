// Geografía mínima para el mapa de las piezas para compartir
// (src/brand/share-card.ts): el mar armado con la costa, lagunas y ríos
// anchos, ríos con nombre, límites comunales y nombres de lugares (ciudades,
// localidades, barrios conocidos y bahías), todo de OpenStreetMap. Sirve para
// ubicar el trazado de una línea, no para orientarse calle a calle: por eso
// va simplificada a unos 25 m y con 4 decimales, y pesa poco (la cargan el
// diálogo de compartir y el manual, no el visor).
//
// El rectángulo cubre lo que puede mostrar el recuadro de cualquier recorrido
// del visor, con el mar del Golfo de Arauco y la Isla Santa María; lo prueba
// route-share-card.test.ts.
//
// Run: npm run sync:share-geography (con --cache=<carpeta> guarda y relee las
// respuestas de Overpass, para iterar sin volver a pedirlas).

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { clipPolyline, clipRing, isClosed, joinWays, ringAreaKm2, seaPolygons, type LatLng, type Rect } from './lib/geo-clip.ts';
import { assertOverpassElements, overpass } from './lib/overpass.ts';
import { simplifyMeters } from './lib/simplify.ts';
import { writeGeneratedFiles } from './lib/write-generated.ts';

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT_PATH = resolve(__dirname, '../src/data/share-geography.generated.ts');

const CLIP: Rect = { south: -37.55, west: -73.7, north: -36.25, east: -72.45 };
// Un poco más grande que el recorte, para que cada costa entre y salga por el borde.
const FETCH = `${CLIP.south - 0.05},${CLIP.west - 0.05},${CLIP.north + 0.05},${CLIP.east + 0.05}`;

/** Lagunas y orillas de río más chicas que esto no se ven en el recuadro. */
const MIN_WATER_KM2 = 0.05;
/** Pedazos de río más cortos que esto quedan fuera. */
const MIN_RIVER_KM = 1;

// Barrios con place=neighbourhood que se nombran en los letreros y los
// recorridos (los place=quarter entran todos). Un nombre repetido en OSM
// (Bellavista, Libertad) no va: no se sabe cuál es.
const NEIGHBOURHOODS = new Set([
  'Pedro de Valdivia',
  'Agüita de la Perdiz',
  'Barrio Universitario',
  'Barrio Estación',
  'Lomas de San Andrés',
  'Lomas Verdes',
  'Las Higueras',
  'Las Salinas',
  'Centinela',
  'Gaete',
  'Candelaria',
  'San Pedro de la Costa',
  'Los Fresnos',
  'Leonera',
  'Cosmito',
  'Penco Chico',
  'La Greda',
  'Rahue',
  'Maule',
  'Villa Mora',
  'Pingueral',
]);

type Geometry = Array<{ lat: number; lon: number }>;

interface OverpassEl {
  type: 'node' | 'way' | 'relation';
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  geometry?: Geometry;
  members?: Array<{ type: string; role: string; geometry?: Geometry }>;
  tags?: Record<string, string>;
}

const cacheArg = process.argv.find((a) => a.startsWith('--cache='));
const CACHE_DIR = cacheArg ? resolve(cacheArg.slice('--cache='.length)) : null;

async function query(name: string, ql: string): Promise<OverpassEl[]> {
  const cached = CACHE_DIR ? resolve(CACHE_DIR, `${name}.json`) : null;
  if (cached && existsSync(cached)) return (JSON.parse(readFileSync(cached, 'utf8')) as { elements: OverpassEl[] }).elements;
  console.log(`Overpass: ${name}`);
  const { elements } = await overpass<OverpassEl>(`[out:json][timeout:170];${ql}`);
  assertOverpassElements(elements, name);
  if (cached) {
    mkdirSync(dirname(cached), { recursive: true });
    writeFileSync(cached, JSON.stringify({ elements }));
  }
  return elements;
}

const toLine = (g: Geometry | undefined): LatLng[] =>
  (g ?? []).filter((p) => typeof p?.lat === 'number' && typeof p?.lon === 'number').map((p) => [p.lat, p.lon]);

const round = (v: number) => Math.round(v * 1e4) / 1e4;

/** Simplifica, redondea a 4 decimales y saca los puntos repetidos. */
function tidy(line: LatLng[], meters: number): LatLng[] {
  const out: LatLng[] = [];
  for (const [lat, lng] of simplifyMeters(line, meters)) {
    const p: LatLng = [round(lat), round(lng)];
    const prev = out[out.length - 1];
    if (!prev || prev[0] !== p[0] || prev[1] !== p[1]) out.push(p);
  }
  return out;
}

function lengthKm(line: LatLng[]): number {
  let km = 0;
  for (let i = 1; i < line.length; i++) {
    const dy = (line[i][0] - line[i - 1][0]) * 111.32;
    const dx = (line[i][1] - line[i - 1][1]) * 111.32 * Math.cos((line[i][0] * Math.PI) / 180);
    km += Math.hypot(dx, dy);
  }
  return km;
}

function sea(coast: OverpassEl[]) {
  const ways = coast.filter((e) => e.type === 'way').map((e) => toLine(e.geometry));
  const { sea: rings, islands, dropped } = seaPolygons(ways, CLIP);
  if (dropped > 0) console.warn(`  ${dropped} tramos de costa terminan dentro del recorte (costa cortada en OSM): quedan fuera`);
  if (rings.length === 0) throw new Error('La costa no armó ningún mar: se aborta sin tocar el dataset.');
  return {
    sea: rings.map((r) => tidy(r, 30)).filter((r) => r.length >= 3),
    islands: islands.map((r) => tidy(r, 25)).filter((r) => r.length >= 3 && ringAreaKm2(r) >= MIN_WATER_KM2),
  };
}

function water(elements: OverpassEl[]): LatLng[][][] {
  const features: Array<{ rings: LatLng[][]; km2: number }> = [];
  for (const el of elements) {
    let outer: LatLng[][] = [];
    let inner: LatLng[][] = [];
    if (el.type === 'way') {
      const ring = toLine(el.geometry);
      if (isClosed(ring)) outer = [ring];
    } else if (el.type === 'relation') {
      const rings = (role: string) =>
        joinWays((el.members ?? []).filter((m) => m.type === 'way' && m.role === role).map((m) => toLine(m.geometry)), false).filter(isClosed);
      outer = rings('outer');
      inner = rings('inner');
    }
    // Los islotes de un río y los pedazos chicos de orilla no se ven: se van.
    const clip = (rs: LatLng[][], minKm2: number) =>
      rs.map((r) => tidy(clipRing(r, CLIP), 40)).filter((r) => r.length >= 3 && ringAreaKm2(r) >= minKm2);
    const o = clip(outer, 0.01);
    const i = clip(inner, MIN_WATER_KM2);
    const km2 = o.reduce((s, r) => s + ringAreaKm2(r), 0) - i.reduce((s, r) => s + ringAreaKm2(r), 0);
    if (km2 >= MIN_WATER_KM2) features.push({ rings: [...o, ...i], km2 });
  }
  features.sort((a, b) => b.km2 - a.km2);
  return features.map((f) => f.rings);
}

function rivers(elements: OverpassEl[]): Array<{ name: string; line: LatLng[] }> {
  const byName = new Map<string, LatLng[][]>();
  for (const el of elements) {
    const name = el.tags?.name;
    if (el.type !== 'way' || !name) continue;
    byName.set(name, [...(byName.get(name) ?? []), toLine(el.geometry)]);
  }
  const out: Array<{ name: string; line: LatLng[] }> = [];
  for (const [name, ways] of [...byName].sort(([a], [b]) => a.localeCompare(b, 'es'))) {
    for (const chain of joinWays(ways, false)) {
      for (const piece of clipPolyline(chain, CLIP)) {
        const line = tidy(piece, 60);
        if (line.length >= 2 && lengthKm(line) >= MIN_RIVER_KM) out.push({ name, line });
      }
    }
  }
  return out;
}

function borders(elements: OverpassEl[]): LatLng[][] {
  const ways = elements
    .filter((e) => e.type === 'way' && !e.tags?.maritime)
    .sort((a, b) => a.id - b.id)
    .map((e) => toLine(e.geometry));
  return joinWays(ways, false)
    .flatMap((chain) => clipPolyline(chain, CLIP))
    .map((line) => tidy(line, 80))
    .filter((line) => line.length >= 2 && lengthKm(line) >= 0.5);
}

type PlaceKind = 'city' | 'town' | 'village' | 'neighbourhood' | 'bay';

function places(nodes: OverpassEl[], bays: OverpassEl[]): Array<{ name: string; kind: PlaceKind; at: LatLng }> {
  const kindOf = (place: string | undefined, name: string): PlaceKind | null => {
    if (place === 'city') return 'city';
    if (place === 'town') return 'town';
    if (place === 'village' || place === 'suburb') return 'village';
    if (place === 'quarter') return 'neighbourhood';
    if (place === 'neighbourhood' && NEIGHBOURHOODS.has(name)) return 'neighbourhood';
    return null;
  };
  const seen = new Set<string>();
  const out: Array<{ name: string; kind: PlaceKind; at: LatLng }> = [];
  const push = (name: string, kind: PlaceKind, lat: number | undefined, lng: number | undefined) => {
    if (typeof lat !== 'number' || typeof lng !== 'number') return;
    const at: LatLng = [round(lat), round(lng)];
    if (seen.has(name) || at[0] < CLIP.south || at[0] > CLIP.north || at[1] < CLIP.west || at[1] > CLIP.east) return;
    seen.add(name);
    out.push({ name, kind, at });
  };
  // Un nombre que OSM repite en el mismo nivel no se sabe cuál es: no va.
  const counts = new Map<string, number>();
  for (const n of nodes) {
    const key = `${n.tags?.place}|${n.tags?.name}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  for (const n of [...nodes].sort((a, b) => a.id - b.id)) {
    const name = n.tags?.name;
    if (!name || (counts.get(`${n.tags?.place}|${name}`) ?? 0) > 1) continue;
    const kind = kindOf(n.tags?.place, name);
    if (kind) push(name, kind, n.lat, n.lon);
  }
  for (const b of [...bays].sort((a, b) => a.id - b.id)) {
    const name = b.tags?.name;
    if (name && /^(Bahía|Golfo) /.test(name)) push(name, 'bay', b.center?.lat ?? b.lat, b.center?.lon ?? b.lon);
  }
  const rank: Record<PlaceKind, number> = { city: 0, town: 1, village: 2, neighbourhood: 3, bay: 4 };
  return out.sort((a, b) => rank[a.kind] - rank[b.kind] || a.name.localeCompare(b.name, 'es'));
}

const fmtLine = (line: LatLng[]) => `[${line.map(([a, b]) => `[${a},${b}]`).join(',')}]`;

async function main() {
  const coast = await query('coast', `way[natural=coastline](${FETCH});out geom;`);
  const waterEls = await query('water', `(way[natural=water](${FETCH});relation[natural=water](${FETCH}););out geom;`);
  const riverEls = await query('rivers', `way[waterway=river][name~"^Río "](${FETCH});out geom;`);
  const borderEls = await query('borders', `relation[boundary=administrative][admin_level=8](${FETCH});way(r)[!natural];out geom;`);
  const placeEls = await query('places', `node[place~"^(city|town|village|suburb|quarter|neighbourhood)$"][name](${FETCH});out body;`);
  const bayEls = await query('bays', `nwr[natural=bay][name](${FETCH});out center tags;`);

  const { sea: seaRings, islands } = sea(coast);
  const waterFeatures = water(waterEls);
  const riverLines = rivers(riverEls);
  const borderLines = borders(borderEls);
  const placeList = places(placeEls, bayEls);
  const points =
    [...seaRings, ...islands, ...waterFeatures.flat(), ...riverLines.map((r) => r.line), ...borderLines].reduce((s, l) => s + l.length, 0);

  const content = `// AUTO-GENERATED by scripts/fetch-share-geography.ts on ${new Date().toISOString()}.
// Source: OpenStreetMap (Overpass API), © colaboradores de OpenStreetMap, ODbL:
// mar armado con la costa, lagunas y ríos anchos, ríos con nombre, límites
// comunales y nombres de lugares, para el mapa de las piezas para compartir.
// ${seaRings.length} mares · ${islands.length} islas · ${waterFeatures.length} aguas · ${riverLines.length} ríos · ${borderLines.length} límites · ${placeList.length} lugares · ${points} puntos.
// Re-generate: \`npm run sync:share-geography\`.

import type { ShareGeography } from '@/brand/share-card';

export const SHARE_GEOGRAPHY: ShareGeography = {
  bbox: [${CLIP.south}, ${CLIP.west}, ${CLIP.north}, ${CLIP.east}],
  sea: [
${seaRings.map((r) => `    ${fmtLine(r)},`).join('\n')}
  ],
  islands: [
${islands.map((r) => `    ${fmtLine(r)},`).join('\n')}
  ],
  water: [
${waterFeatures.map((f) => `    [${f.map(fmtLine).join(',')}],`).join('\n')}
  ],
  rivers: [
${riverLines.map((r) => `    { name: ${JSON.stringify(r.name)}, line: ${fmtLine(r.line)} },`).join('\n')}
  ],
  borders: [
${borderLines.map((l) => `    ${fmtLine(l)},`).join('\n')}
  ],
  places: [
${placeList.map((p) => `    { name: ${JSON.stringify(p.name)}, kind: '${p.kind}', at: [${p.at[0]}, ${p.at[1]}] },`).join('\n')}
  ],
};
`;
  const [changed] = writeGeneratedFiles([{ path: OUT_PATH, content }]);
  console.log(`${changed ? 'Escrito' : 'Sin cambios'}: ${OUT_PATH}`);
  console.log(
    `  ${seaRings.length} mares, ${islands.length} islas, ${waterFeatures.length} aguas, ${riverLines.length} ríos, ${borderLines.length} límites, ${placeList.length} lugares, ${points} puntos, ${(content.length / 1024).toFixed(0)} KB`,
  );
}

await main();
