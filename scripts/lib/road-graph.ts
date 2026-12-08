// Grafo de calles y caminos de OpenStreetMap para trazar a mano lo que no
// tiene recorrido oficial: buses rurales (fetch-rural-routes.ts) y corredores
// interurbanos privados (fetch-corridor-routes.ts). Une dos puntos por el
// camino más corto dentro de una franja alrededor de la recta que los une;
// cada vértice es un nodo real de OSM y, si no hay camino, no se inventa una
// recta: el tramo queda vacío y quien llama corta la línea ahí.

import { dijkstra, type AdjEntry } from './dijkstra.ts';
import { distanceMeters, pointToSegmentMeters, type LatLng } from './geo.ts';
import { overpass } from './overpass.ts';

export interface OsmWay {
  type: 'way';
  id: number;
  nodes?: number[];
  geometry?: Array<{ lat: number; lon: number }>;
  tags?: Record<string, string>;
}

export interface RoadGraph {
  coords: Map<number, LatLng>;
  adj: Map<number, AdjEntry[]>;
}

export const round = (p: LatLng): LatLng => [Number(p[0].toFixed(5)), Number(p[1].toFixed(5))];
export const same = (a: LatLng, b: LatLng) => a[0] === b[0] && a[1] === b[1];

export function lineKm(line: LatLng[]): number {
  let m = 0;
  for (let i = 1; i < line.length; i++) m += distanceMeters(line[i - 1], line[i]);
  return m / 1000;
}

/**
 * Baja de Overpass las vías de las clases de `roadCost` en la caja de los
 * puntos (más `marginDeg`) y arma el grafo, con el costo por metro de cada
 * clase: a igual largo gana la ruta principal.
 */
export async function roadGraph(
  points: LatLng[],
  { roadCost, marginDeg, timeoutSec }: { roadCost: Record<string, number>; marginDeg: number; timeoutSec?: number },
): Promise<RoadGraph> {
  const lats = points.map((p) => p[0]);
  const lngs = points.map((p) => p[1]);
  const bbox = [
    Math.min(...lats) - marginDeg,
    Math.min(...lngs) - marginDeg,
    Math.max(...lats) + marginDeg,
    Math.max(...lngs) + marginDeg,
  ]
    .map((v) => v.toFixed(4))
    .join(',');
  const classes = Object.keys(roadCost).join('|');
  const data = await overpass<OsmWay>(
    `[out:json][timeout:180];way["highway"~"^(${classes})$"]["access"!~"^(private|no)$"](${bbox});out body geom;`,
    timeoutSec ? { timeoutSec } : undefined,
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
    const cost = roadCost[way.tags?.highway ?? ''] ?? 2;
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

/** Franja alrededor del tramo recto entre dos puntos: los caminos rurales dan vueltas. */
function corridorHalfWidth(a: LatLng, b: LatLng): number {
  return Math.min(6000, Math.max(2500, 0.6 * distanceMeters(a, b)));
}

function nearestNode(graph: RoadGraph, allowed: Set<number>, target: LatLng): number | null {
  let best: { id: number; d: number } | null = null;
  for (const id of allowed) {
    if (!graph.adj.has(id)) continue;
    const d = distanceMeters(graph.coords.get(id)!, target);
    if (!best || d < best.d) best = { id, d };
  }
  // Un punto a más de 1,5 km de todo camino no se une: mejor cortar la línea.
  return best && best.d <= 1500 ? best.id : null;
}

/** Camino más corto entre dos puntos dentro de la franja; si no hay, prueba con una el doble de ancha. */
export function legNodes(graph: RoadGraph, a: LatLng, b: LatLng): number[] {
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

/**
 * Une los puntos en orden por los caminos del grafo. Entre dos puntos sin
 * camino la línea se corta (`onGap` avisa cuál): nunca se dibuja una recta.
 */
export function stitchLegs(graph: RoadGraph, stops: LatLng[], onGap: (index: number) => void): LatLng[][] {
  const lines: LatLng[][] = [];
  let current: LatLng[] = [];
  for (let i = 1; i < stops.length; i++) {
    const nodes = legNodes(graph, stops[i - 1], stops[i]);
    if (nodes.length < 2) {
      onGap(i);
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
  return lines;
}
