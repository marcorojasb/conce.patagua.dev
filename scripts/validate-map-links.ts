// Valida el puente wiki ↔ visor:
//  1. Cada <MapLink …> en artículos apunta a una entidad que existe.
//  2. Cada slug del índice reverso MAP_WIKI_LINKS existe en ARTICLES.
//  3. Cada key del índice (route code / terminal / corridor) existe en data.
//  4. El wikiSlug de cada corredor y de cada tramo futuro existe en ARTICLES.
//  5. Cada <TraceFigure project=…> apunta a un tramo futuro que existe.
//
// Se corre con: npm run maplinks:validate  (incluido en npm run check).

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BIOTREN_L1_STOPS, BIOTREN_L2_STOPS } from '../src/data/biotren.generated.ts';
import { GTFS_BUS_ROUTES } from '../src/data/gtfs-bus-routes.generated.ts';
import { GTFS_STOPS } from '../src/data/gtfs-stops.generated.ts';
import { FUTURE_PROJECTS } from '../src/data/future-projects.ts';
import { RURAL_SERVICE_BY_CODE } from '../src/data/rural-services.ts';
import { CORRIDOR_BY_ID, INTERURBAN_CORRIDORS } from '../src/data/interurban-corridors.ts';
import { routeCodeKey } from '../src/lib/route-labels.ts';
import { POIS } from '../src/data/pois.generated.ts';
import { TERMINALS } from '../src/data/terminals.generated.ts';
import { MAP_WIKI_LINK_INDEX } from '../src/wiki/map-links.ts';

const ROOT = join(import.meta.dirname, '..');
const ARTICLES_DIR = join(ROOT, 'src/wiki/articles');
const ARTICLES_REGISTRY = join(ROOT, 'src/wiki/articles.ts');

const errors: string[] = [];

function fail(msg: string) {
  errors.push(msg);
}

// --- Entity sets -----------------------------------------------------------

// Mismas reglas que findRoute en src/data/routes.ts: el visor acepta el
// código del recorrido ("10AN", "201 AU") o la variante de un sentido ("10A").
const routeCodeKeys = new Set<string>(['L1', 'L2']);
const variantKeys = new Set<string>();
const routeIds = new Set<string>(['bt-l1', 'bt-l2']);
for (const r of GTFS_BUS_ROUTES) {
  routeCodeKeys.add(routeCodeKey(r.ref));
  routeIds.add(r.id);
  for (const d of r.directions ?? []) if (d.variant) variantKeys.add(routeCodeKey(d.variant));
}
const isRouteRef = (ref: string) =>
  routeIds.has(ref) || routeCodeKeys.has(routeCodeKey(ref)) || variantKeys.has(routeCodeKey(ref));

const stopIds = new Set<string>();
for (const s of [...BIOTREN_L1_STOPS, ...BIOTREN_L2_STOPS]) stopIds.add(s.id);
for (const s of GTFS_STOPS) stopIds.add(s.id);

const terminalIds = new Set(TERMINALS.map((t) => t.id));
const poiIds = new Set(POIS.map((p) => p.id));
const corridorIds = new Set(INTERURBAN_CORRIDORS.map((c) => c.id));
const projectIds = new Set(FUTURE_PROJECTS.map((p) => p.id));

// Article slugs from the registry (avoid importing lazy React components).
const articleSource = readFileSync(ARTICLES_REGISTRY, 'utf8');
const articleSlugs = new Set(
  [...articleSource.matchAll(/slug:\s*'([^']+)'/g)].map((m) => m[1]!),
);

// --- Scan MapLink usages in article TSX ------------------------------------

type MapLinkKind = 'route' | 'corridor' | 'terminal' | 'stop' | 'poi' | 'project' | 'rural';

interface MapLinkHit {
  file: string;
  kind: MapLinkKind;
  id: string;
  line: number;
}

function scanArticleFile(filePath: string, relative: string): MapLinkHit[] {
  const text = readFileSync(filePath, 'utf8');
  const hits: MapLinkHit[] = [];
  // Match <MapLink … prop="value" …> across a single tag (no nested JSX).
  const tagRe = /<MapLink\b([^>]*)\/?>/g;
  let tagMatch: RegExpExecArray | null;
  while ((tagMatch = tagRe.exec(text)) !== null) {
    const attrs = tagMatch[1] ?? '';
    const line = text.slice(0, tagMatch.index).split('\n').length;
    const propRe = /\b(route|corridor|terminal|stop|poi|project|rural)=["']([^"']+)["']/g;
    let propMatch: RegExpExecArray | null;
    let found = false;
    while ((propMatch = propRe.exec(attrs)) !== null) {
      found = true;
      hits.push({
        file: relative,
        kind: propMatch[1] as MapLinkKind,
        id: propMatch[2]!,
        line,
      });
    }
    // rural={service.code}: las fichas del artículo de buses rurales recorren
    // RURAL_SERVICES, así que el código siempre existe (y no hay literal que leer).
    if (!found && /\brural=\{\s*service\.code\s*\}/.test(attrs)) found = true;
    if (!found) {
      fail(`${relative}:${line}: <MapLink> without route/corridor/terminal/stop/poi/project/rural prop`);
    }
  }
  return hits;
}

const articleFiles = readdirSync(ARTICLES_DIR).filter(
  (f) => f.endsWith('.tsx') && !f.startsWith('_'),
);

const allHits: MapLinkHit[] = [];
for (const file of articleFiles) {
  allHits.push(...scanArticleFile(join(ARTICLES_DIR, file), `src/wiki/articles/${file}`));
}

// <TraceFigure project="…"> dibuja la geometría de un tramo futuro: el id
// tiene que estar en future-projects.ts (si no, la figura no se muestra).
for (const file of articleFiles) {
  const relative = `src/wiki/articles/${file}`;
  const text = readFileSync(join(ARTICLES_DIR, file), 'utf8');
  for (const tag of text.matchAll(/<TraceFigure\b([^>]*)\/?>/g)) {
    const line = text.slice(0, tag.index).split('\n').length;
    const id = /\bproject=["']([^"']+)["']/.exec(tag[1] ?? '')?.[1];
    if (!id) fail(`${relative}:${line}: <TraceFigure> without a literal project prop`);
    else if (!projectIds.has(id)) fail(`${relative}:${line} TraceFigure project="${id}": project id not found in future-projects.ts`);
  }
}

for (const hit of allHits) {
  const label = `${hit.file}:${hit.line} MapLink ${hit.kind}="${hit.id}"`;
  switch (hit.kind) {
    case 'route':
      if (!isRouteRef(hit.id)) {
        fail(`${label}: route id, code or direction variant not found in Biotrén or GTFS datasets`);
      }
      break;
    case 'stop':
      if (!stopIds.has(hit.id)) {
        fail(`${label}: stop id not found in Biotrén/GTFS stops`);
      }
      break;
    case 'terminal':
      if (!terminalIds.has(hit.id)) {
        fail(`${label}: terminal id not found in terminals.generated.ts`);
      }
      break;
    case 'poi':
      if (!poiIds.has(hit.id)) {
        fail(`${label}: poi id not found in pois.generated.ts`);
      }
      break;
    case 'corridor':
      if (!corridorIds.has(hit.id) && !CORRIDOR_BY_ID.has(hit.id)) {
        fail(`${label}: corridor id not found in interurban-corridors.ts`);
      }
      break;
    case 'project':
      if (!projectIds.has(hit.id)) {
        fail(`${label}: project id not found in future-projects.ts`);
      }
      break;
    case 'rural':
      if (!RURAL_SERVICE_BY_CODE.has(hit.id)) {
        fail(`${label}: rural service code not found in rural-services.ts`);
      }
      break;
  }
}

// --- Reverse index integrity -----------------------------------------------

for (const [code, slug] of Object.entries(MAP_WIKI_LINK_INDEX.byRouteCode)) {
  if (!articleSlugs.has(slug)) {
    fail(`map-links byRouteCode["${code}"] → slug "${slug}" not in articles.ts`);
  }
  // La ficha busca el wiki por route.code: una clave que no es código de
  // ningún recorrido nunca muestra el botón.
  if (!routeCodeKeys.has(routeCodeKey(code))) {
    fail(`map-links byRouteCode["${code}"]: not a route code in Biotrén or GTFS datasets`);
  }
}

for (const [id, slug] of Object.entries(MAP_WIKI_LINK_INDEX.byCorridorId)) {
  if (!articleSlugs.has(slug)) {
    fail(`map-links byCorridorId["${id}"] → slug "${slug}" not in articles.ts`);
  }
  if (!corridorIds.has(id)) {
    fail(`map-links byCorridorId["${id}"]: corridor not in INTERURBAN_CORRIDORS`);
  }
}

for (const [id, slug] of Object.entries(MAP_WIKI_LINK_INDEX.byTerminalId)) {
  if (!articleSlugs.has(slug)) {
    fail(`map-links byTerminalId["${id}"] → slug "${slug}" not in articles.ts`);
  }
  if (!terminalIds.has(id)) {
    fail(`map-links byTerminalId["${id}"]: terminal not in terminals.generated.ts`);
  }
}

// Corridor wikiSlug must also resolve.
for (const c of INTERURBAN_CORRIDORS) {
  if (!articleSlugs.has(c.wikiSlug)) {
    fail(`INTERURBAN_CORRIDORS["${c.id}"].wikiSlug "${c.wikiSlug}" not in articles.ts`);
  }
}

for (const p of FUTURE_PROJECTS) {
  if (p.wikiSlug && !articleSlugs.has(p.wikiSlug)) {
    fail(`FUTURE_PROJECTS["${p.id}"].wikiSlug "${p.wikiSlug}" not in articles.ts`);
  }
}

// --- Report ----------------------------------------------------------------

if (errors.length > 0) {
  console.error('Map-link validation failed:');
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}

console.log(
  `Map-links OK: ${allHits.length} MapLink(s) in articles, ` +
    `${Object.keys(MAP_WIKI_LINK_INDEX.byRouteCode).length} route reverse, ` +
    `${Object.keys(MAP_WIKI_LINK_INDEX.byTerminalId).length} terminal reverse, ` +
    `${Object.keys(MAP_WIKI_LINK_INDEX.byCorridorId).length} corridor reverse, ` +
    `${INTERURBAN_CORRIDORS.length} corridor pin(s), ` +
    `${FUTURE_PROJECTS.length} future project(s).`,
);
