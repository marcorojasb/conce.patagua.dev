// Junta los trazados de varias rutas en tramos únicos: cada pedazo de camino
// sale una sola vez, con las rutas que pasan por él. Sirve para las líneas
// punteadas: dos líneas punteadas encima una de otra, con el punteado
// corrido, se ven como una línea continua.
//
// Un vértice es el mismo si tiene las mismas coordenadas (los trazados salen
// de los nodos de OSM, así que un camino compartido trae los mismos puntos).
// Un tramo se corta donde se cruzan caminos o donde cambia el grupo de rutas,
// así que cualquier conjunto de rutas se dibuja con tramos enteros.

import type { LatLng } from './geo.ts';

export interface SharedSegment {
  /** Rutas que pasan por el tramo, ordenadas. */
  routes: string[];
  line: LatLng[];
}

const keyOf = (p: LatLng) => `${p[0].toFixed(7)},${p[1].toFixed(7)}`;

export function sharedSegments(lines: ReadonlyMap<string, LatLng[][]>): SharedSegment[] {
  const coord = new Map<string, LatLng>();
  const edges = new Map<string, { a: string; b: string; routes: Set<string> }>();
  const incident = new Map<string, string[]>();
  for (const [route, routeLines] of lines) {
    for (const line of routeLines) {
      for (let i = 1; i < line.length; i++) {
        const a = keyOf(line[i - 1]);
        const b = keyOf(line[i]);
        if (a === b) continue;
        coord.set(a, line[i - 1]);
        coord.set(b, line[i]);
        const key = a < b ? `${a}|${b}` : `${b}|${a}`;
        let edge = edges.get(key);
        if (!edge) {
          edge = { a, b, routes: new Set() };
          edges.set(key, edge);
          for (const node of [a, b]) incident.set(node, [...(incident.get(node) ?? []), key]);
        }
        edge.routes.add(route);
      }
    }
  }

  const label = (key: string) => [...edges.get(key)!.routes].sort().join(' ');
  const isBreak = (node: string) => {
    const around = incident.get(node)!;
    return around.length !== 2 || label(around[0]) !== label(around[1]);
  };
  const visited = new Set<string>();
  const out: SharedSegment[] = [];
  const walk = (start: string, first: string) => {
    const nodes = [start];
    let node = start;
    let key = first;
    for (;;) {
      visited.add(key);
      const edge = edges.get(key)!;
      node = edge.a === node ? edge.b : edge.a;
      nodes.push(node);
      if (node === start || isBreak(node)) break;
      const next = incident.get(node)!.find((k) => k !== key)!;
      if (visited.has(next)) break;
      key = next;
    }
    out.push({ routes: [...edges.get(first)!.routes].sort(), line: nodes.map((n) => coord.get(n)!) });
  };
  for (const [node, around] of incident) {
    if (!isBreak(node)) continue;
    for (const key of around) if (!visited.has(key)) walk(node, key);
  }
  // Lo que queda son anillos sin cruces ni cambio de rutas.
  for (const [key, edge] of edges) if (!visited.has(key)) walk(edge.a, key);
  return out;
}
