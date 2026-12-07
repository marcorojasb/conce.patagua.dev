// Trazados de los buses rurales subsidiados (src/data/rural-services.ts) →
// src/data/rural-routes.generated.ts. Ninguno está en el GTFS y las bases de
// licitación solo nombran localidades, así que hay dos clases de trazado:
//
// - `osm-relation`: la relación route=bus de OpenStreetMap con el código de la
//   licitación en `ref` (`osmRelation` de la ruta; hoy CTR0201 y CTR0222,
//   mapeadas por colaboradores de OSM). Se copia solo la geometría de sus vías, en el
//   sentido de ida: las etiquetas de la relación pueden nombrar al operador,
//   y cuatro de estos contratos son de personas naturales.
// - `approximate`: une las localidades ubicadas de la ruta, en el orden de las
//   bases, por el camino más corto sobre las calles y caminos de OSM (incluidos
//   los rurales: unclassified, residential y track, más caros para que gane
//   la ruta principal cuando la hay). Cada vértice es un nodo real de OSM. Si
//   entre dos localidades no hay camino dentro de la franja, la línea se corta
//   ahí: nunca se dibuja una recta inventada. La ficha lo rotula «trazado
//   aproximado».
//
// El archivo no guarda una línea por ruta sino tramos únicos con las rutas que
// pasan por cada uno (scripts/lib/shared-segments.ts): varias rutas comparten
// caminos (las seis del CTR0238, o el CTR0237 y el CTR0238 hacia Santa Juana),
// y dos líneas punteadas encima se ven continuas.
//
// Run: npm run sync:rural-routes

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { RURAL_PLACES, RURAL_SERVICES, type RuralRoute } from '../src/data/rural-services.ts';
import { dijkstra, type AdjEntry } from './lib/dijkstra.ts';
import { distanceMeters, pointToSegmentMeters, type LatLng } from './lib/geo.ts';
import { overpass } from './lib/overpass.ts';
import { sharedSegments } from './lib/shared-segments.ts';
import { simplify } from './lib/simplify.ts';

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT_PATH = resolve(__dirname, '../src/data/rural-routes.generated.ts');

// Costo por metro según la clase de vía: a igual largo gana la ruta principal.
const ROAD_COST: Record<string, number> = {
  motorway: 1,
  trunk: 1,
  primary: 1,
  secondary: 1,
  tertiary: 1.05,
  motorway_link: 1.1,
  trunk_link: 1.1,
  primary_link: 1.1,
  secondary_link: 1.1,
  tertiary_link: 1.1,
  unclassified: 1.15,
  residential: 1.35,
  track: 1.7,
};

const BBOX_MARGIN_DEG = 0.03;
// ~5 m: mantiene las curvas de los caminos rurales y recorta las rectas.
const SIMPLIFY_TOLERANCE = 5e-5;

interface OsmWay {
  type: 'way';
  id: number;
  nodes?: number[];
  geometry?: Array<{ lat: number; lon: number }>;
  tags?: Record<string, string>;
}

interface OsmRelation {
  type: 'relation';
  id: number;
  members?: Array<{
    type: string;
    ref: number;
    role: string;
    geometry?: Array<{ lat: number; lon: number }>;
  }>;
}

interface Geometry {
  source: 'osm-relation' | 'approximate';
  osm?: string;
  /** Sin simplificar: los tramos compartidos se buscan por vértice. */
  lines: LatLng[][];
  km: number;
}

const round = (p: LatLng): LatLng => [Number(p[0].toFixed(5)), Number(p[1].toFixed(5))];
const same = (a: LatLng, b: LatLng) => a[0] === b[0] && a[1] === b[1];

function lineKm(line: LatLng[]): number {
  let m = 0;
  for (let i = 1; i < line.length; i++) m += distanceMeters(line[i - 1], line[i]);
  return m / 1000;
}

// ── Relaciones de OSM ───────────────────────────────────────────────────────

/** Une las vías de la relación en su orden, dando vuelta las que vienen al revés. */
function stitchRelation(relation: OsmRelation): LatLng[][] {
  const pieces = (relation.members ?? [])
    .filter((m) => m.type === 'way' && (m.role === '' || m.role === 'forward' || m.role === 'backward') && m.geometry)
    .map((m) => m.geometry!.map((g): LatLng => [g.lat, g.lon]));
  const lines: LatLng[][] = [];
  let current: LatLng[] = [];
  for (const piece of pieces) {
    if (current.length === 0) {
      current = [...piece];
      continue;
    }
    const tail = current[current.length - 1];
    if (same(tail, piece[0])) current.push(...piece.slice(1));
    else if (same(tail, piece[piece.length - 1])) current.push(...piece.slice(0, -1).reverse());
    else if (current.length === pieces[0].length && same(current[0], piece[0])) {
      // La primera vía venía al revés.
      current.reverse();
      current.push(...piece.slice(1));
    } else if (current.length === pieces[0].length && same(current[0], piece[piece.length - 1])) {
      current.reverse();
      current.push(...piece.slice(0, -1).reverse());
    } else {
      lines.push(current);
      current = [...piece];
    }
  }
  if (current.length > 1) lines.push(current);
  return lines;
}

async function relationGeometry(relationId: number): Promise<Geometry> {
  const data = await overpass<OsmRelation>(`[out:json][timeout:120];relation(id:${relationId});out geom;`);
  const relation = data.elements.find((e) => e.type === 'relation' && e.id === relationId);
  if (!relation) throw new Error(`OSM no devolvió la relación ${relationId}`);
  const lines = stitchRelation(relation);
  if (lines.length !== 1) console.warn(`  ! relación ${relationId}: ${lines.length} tramos sin unir`);
  return {
    source: 'osm-relation',
    osm: `relation/${relationId}`,
    lines,
    km: lines.reduce((sum, l) => sum + lineKm(l), 0),
  };
}

// ── Trazado aproximado ──────────────────────────────────────────────────────

interface Graph {
  coords: Map<number, LatLng>;
  adj: Map<number, AdjEntry[]>;
}

async function roadGraph(points: LatLng[]): Promise<Graph> {
  const lats = points.map((p) => p[0]);
  const lngs = points.map((p) => p[1]);
  const bbox = [
    Math.min(...lats) - BBOX_MARGIN_DEG,
    Math.min(...lngs) - BBOX_MARGIN_DEG,
    Math.max(...lats) + BBOX_MARGIN_DEG,
    Math.max(...lngs) + BBOX_MARGIN_DEG,
  ]
    .map((v) => v.toFixed(4))
    .join(',');
  const classes = Object.keys(ROAD_COST).join('|');
  const data = await overpass<OsmWay>(
    `[out:json][timeout:180];way["highway"~"^(${classes})$"]["access"!~"^(private|no)$"](${bbox});out body geom;`,
  );
  const coords = new Map<number, LatLng>();
  const adj = new Map<number, AdjEntry[]>();
  const link = (from: number, to: number, w: number) => {
    const list = adj.get(from) ?? [];
    const existing = list.find((e) => e.to === to);
    if (!existing) list.push({ to, w });
    else if (w < existing.w) existing.w = w;
    adj.set(from, list);
  };
  for (const way of data.elements) {
    if (way.type !== 'way' || !way.nodes || !way.geometry || way.nodes.length !== way.geometry.length) continue;
    const cost = ROAD_COST[way.tags?.highway ?? ''] ?? 2;
    for (let i = 0; i < way.nodes.length; i++) coords.set(way.nodes[i], [way.geometry[i].lat, way.geometry[i].lon]);
    for (let i = 1; i < way.nodes.length; i++) {
      const a = way.nodes[i - 1];
      const b = way.nodes[i];
      const w = cost * distanceMeters(coords.get(a)!, coords.get(b)!);
      // Sin sentido de tránsito: el trazado es aproximado y llega al nodo del
      // pueblo, que en el centro puede quedar en una calle de un solo sentido.
      link(a, b, w);
      link(b, a, w);
    }
  }
  console.log(`  → ${data.elements.length} vías, ${coords.size} nodos`);
  return { coords, adj };
}

/** Franja alrededor del tramo recto entre dos localidades: los caminos rurales dan vueltas. */
function corridorHalfWidth(a: LatLng, b: LatLng): number {
  return Math.min(6000, Math.max(2500, 0.6 * distanceMeters(a, b)));
}

/** Camino más corto entre dos localidades dentro de la franja; si no hay, prueba con una el doble de ancha. */
function legNodes(graph: Graph, a: LatLng, b: LatLng): number[] {
  for (const factor of [1, 2]) {
    const half = factor * corridorHalfWidth(a, b);
    const allowed = new Set<number>();
    for (const [id, c] of graph.coords) if (pointToSegmentMeters(c, a, b) <= half) allowed.add(id);
    const start = nearestNode(graph, allowed, a);
    const end = nearestNode(graph, allowed, b);
    const nodes = start != null && end != null ? dijkstra(graph.adj, start, end, allowed) : [];
    if (nodes.length >= 2) return nodes;
  }
  return [];
}

function nearestNode(graph: Graph, allowed: Set<number>, target: LatLng): number | null {
  let best: { id: number; d: number } | null = null;
  for (const id of allowed) {
    if (!graph.adj.has(id)) continue;
    const d = distanceMeters(graph.coords.get(id)!, target);
    if (!best || d < best.d) best = { id, d };
  }
  // Una localidad a más de 1,5 km de todo camino no se une: mejor cortar la línea.
  return best && best.d <= 1500 ? best.id : null;
}

function approximateGeometry(route: RuralRoute, graph: Graph): Geometry {
  const stops = route.places
    .map((id) => ({ id, at: RURAL_PLACES[id]?.at }))
    .filter((p): p is { id: string; at: LatLng } => p.at != null);
  const lines: LatLng[][] = [];
  let current: LatLng[] = [];
  for (let i = 1; i < stops.length; i++) {
    const a = stops[i - 1];
    const b = stops[i];
    const nodes = legNodes(graph, a.at, b.at);
    if (nodes.length < 2) {
      console.warn(`  ! ${route.id}: sin camino entre ${a.id} y ${b.id}; la línea se corta`);
      if (current.length > 1) lines.push(current);
      current = [];
      continue;
    }
    for (const id of nodes) {
      const c = graph.coords.get(id)!;
      if (current.length === 0 || !same(current[current.length - 1], c)) current.push(c);
    }
  }
  if (current.length > 1) lines.push(current);
  return { source: 'approximate', lines, km: lines.reduce((sum, l) => sum + lineKm(l), 0) };
}

// ── Archivo generado ────────────────────────────────────────────────────────

function render(geometries: Map<string, Geometry>): string {
  const segments = sharedSegments(new Map([...geometries].map(([id, g]) => [id, g.lines])));
  const out: string[] = [];
  out.push(`// AUTO-GENERATED by scripts/fetch-rural-routes.ts on ${new Date().toISOString()}.`);
  out.push('// © colaboradores de OpenStreetMap, ODbL. Re-generate: `npm run sync:rural-routes`.');
  for (const [id, g] of geometries) {
    out.push(`//   ${id.padEnd(10)} ${g.source.padEnd(12)} ${g.km.toFixed(1).padStart(5)} km · ${g.lines.length} tramo(s)`);
  }
  out.push(`//   ${segments.length} tramos únicos (los compartidos, una sola vez)`);
  out.push('');
  out.push(`import type { LatLngTuple } from '@/types/transport';`);
  out.push('');
  out.push('export interface RuralSegment {');
  out.push('  /** Rutas (`RuralRoute.id`) que pasan por este tramo de camino. */');
  out.push('  routes: string[];');
  out.push('  line: LatLngTuple[];');
  out.push('}');
  out.push('');
  out.push('export const RURAL_SEGMENTS: RuralSegment[] = [');
  for (const segment of segments) {
    const line = (simplify(segment.line, SIMPLIFY_TOLERANCE) as LatLng[]).map(round);
    out.push(`  { routes: ${JSON.stringify(segment.routes)}, line: ${JSON.stringify(line)} },`);
  }
  out.push('];');
  return out.join('\n') + '\n';
}

async function main(): Promise<void> {
  const geometries = new Map<string, Geometry>();
  for (const service of RURAL_SERVICES) {
    const approximate = service.routes.filter((r) => r.osmRelation == null);
    let graph: Graph | null = null;
    if (approximate.length > 0) {
      console.log(`${service.code}: calles y caminos de OSM…`);
      const points = approximate.flatMap((r) => r.places.map((id) => RURAL_PLACES[id]?.at).filter((p): p is LatLng => p != null));
      // react-doctor-disable-next-line react-doctor/async-await-in-loop -- Un pedido a Overpass a la vez: los espejos públicos limitan la concurrencia.
      graph = await roadGraph(points);
    }
    for (const route of service.routes) {
      const relation = route.osmRelation;
      // react-doctor-disable-next-line react-doctor/async-await-in-loop -- Idem: Overpass de a uno.
      const geometry = relation != null ? await relationGeometry(relation) : approximateGeometry(route, graph!);
      console.log(`  ${route.id}: ${geometry.source}, ${geometry.km.toFixed(1)} km (bases: ${route.km} km), ${geometry.lines.length} tramo(s)`);
      if (geometry.lines.length === 0) throw new Error(`${route.id} quedó sin trazado; no sobreescribo.`);
      geometries.set(route.id, geometry);
    }
  }

  const next = render(geometries);
  if (existsSync(OUT_PATH)) {
    const body = (s: string) => s.split('\n').filter((l) => !l.startsWith('// AUTO-GENERATED')).join('\n');
    if (body(readFileSync(OUT_PATH, 'utf8')) === body(next)) {
      console.log('Sin cambios; archivo intacto.');
      return;
    }
  }
  writeFileSync(OUT_PATH, next);
  console.log(`Wrote ${OUT_PATH}`);
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
