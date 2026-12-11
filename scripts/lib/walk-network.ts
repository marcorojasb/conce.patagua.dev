// Red peatonal de OpenStreetMap para los sync que miden a pie por calles:
// la capa «Distancia al paradero» (extract-coverage-grid.ts) y las caminatas
// del planificador (extract-walk-links.ts).
//
// Calles, pasajes, veredas, escaleras y senderos donde se puede caminar, sin
// autopistas ni accesos privados, en un grafo compacto (CSR) con los tramos
// partidos cada 30 m: así un punto se pega a la calle y no solo a sus
// esquinas. La respuesta de Overpass (~45 MB) queda unas horas en
// .cache/walk-network/ para que los dos sync de una misma corrida la bajen
// una sola vez.

import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { overpass } from './overpass.ts';

/**
 * Todo lo que cubren los paraderos, con margen: de Santa Juana (−37,17) a
 * Tomé y Dichato (−36,54), y de la costa de Coronel al interior de Hualqui.
 */
export const WALK_BBOX = { south: -37.2, north: -36.5, west: -73.25, east: -72.8 } as const;

// `platform`: andenes de paradero mapeados como vía (en un bandejón, por
// ejemplo); sin ellos, un paradero así quedaba sin camino a la vereda.
const WALKABLE =
  'trunk|trunk_link|primary|primary_link|secondary|secondary_link|tertiary|tertiary_link|unclassified|residential|living_street|service|pedestrian|footway|path|steps|track|corridor|cycleway|platform';

/** Tramos de la red partidos cada tanto: un punto se pega a la calle, no solo a sus esquinas. */
const SEGMENT_M = 30;
/** Cuánto sirve la red bajada antes: una corrida de sync completa la reusa. */
const CACHE_MAX_AGE_MS = 6 * 3_600_000;

interface OverpassNode {
  type: 'node';
  id: number;
  lat: number;
  lon: number;
}
interface OverpassWay {
  type: 'way';
  id: number;
  nodes: number[];
}
type Element = OverpassNode | OverpassWay;

export interface WalkElements {
  elements: Element[];
  /** Cuándo se bajó de Overpass (ISO). */
  fetchedAt: string;
}

const M_PER_DEG_LAT = 111_320;
/** Metros en línea recta (equirrectangular: sobra a esta escala). */
export function distMeters(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const dy = (aLat - bLat) * M_PER_DEG_LAT;
  const dx = (aLng - bLng) * M_PER_DEG_LAT * Math.cos(((aLat + bLat) / 2) * (Math.PI / 180));
  return Math.sqrt(dx * dx + dy * dy);
}

/**
 * La red peatonal de WALK_BBOX: de la caché si tiene menos de 6 horas, si no
 * de Overpass. Lanza si Overpass no responde (cada sync decide qué hacer).
 */
export async function fetchWalkElements({ fresh = false } = {}): Promise<WalkElements> {
  const { south, west, north, east } = WALK_BBOX;
  const query = `[out:json][timeout:240];
way["highway"~"^(${WALKABLE})$"]["foot"!~"^(no|private)$"]["access"!~"^(no|private)$"](${south},${west},${north},${east});
(._;>;);
out skel qt;`;
  // Una caché por consulta: si cambia la consulta, no se reusa la de antes.
  const CACHE = resolve(`.cache/walk-network/osm-${createHash('sha256').update(query).digest('hex').slice(0, 12)}.json`);
  if (!fresh) {
    try {
      const age = Date.now() - statSync(CACHE).mtimeMs;
      if (age < CACHE_MAX_AGE_MS) {
        const cached = JSON.parse(readFileSync(CACHE, 'utf8')) as WalkElements;
        if (Array.isArray(cached.elements) && cached.elements.length > 0) {
          console.log(`Red peatonal de OSM de la caché (bajada ${cached.fetchedAt}).`);
          return cached;
        }
      }
    } catch {
      // Sin caché: se baja.
    }
  }
  console.log(`Red peatonal de OSM en ${south},${west},${north},${east}…`);
  const response = await overpass<Element>(query, { timeoutSec: 300 });
  const result: WalkElements = { elements: response.elements, fetchedAt: new Date().toISOString() };
  try {
    mkdirSync(dirname(CACHE), { recursive: true });
    writeFileSync(CACHE, JSON.stringify(result));
  } catch {
    // La caché es solo un atajo.
  }
  return result;
}

export interface WalkGraph {
  /** Puntos de la red (esquinas y cortes cada 30 m). */
  size: number;
  lat: Float64Array;
  lng: Float64Array;
  /** CSR: las aristas del punto i van de start[i] a start[i + 1]. */
  start: Int32Array;
  neighbor: Int32Array;
  weight: Float32Array;
  ways: number;
  /** Cada punto de la red a `maxM` metros o menos (en línea recta), con esa distancia. Hasta ~180 m. */
  nodesNear(lat: number, lng: number, maxM: number): Array<{ node: number; meters: number }>;
}

export function buildWalkGraph(elements: readonly Element[]): WalkGraph {
  const coords = new Map<number, [number, number]>();
  for (const e of elements) if (e.type === 'node') coords.set(e.id, [e.lat, e.lon]);
  const lat: number[] = [];
  const lng: number[] = [];
  const indexOf = new Map<number, number>();
  const nodeIndex = (id: number): number => {
    let i = indexOf.get(id);
    if (i === undefined) {
      const c = coords.get(id);
      if (!c) return -1;
      i = lat.length;
      lat.push(c[0]);
      lng.push(c[1]);
      indexOf.set(id, i);
    }
    return i;
  };
  const edgeA: number[] = [];
  const edgeB: number[] = [];
  const edgeW: number[] = [];
  let ways = 0;
  for (const e of elements) {
    if (e.type !== 'way') continue;
    ways += 1;
    for (let k = 1; k < e.nodes.length; k++) {
      const a = nodeIndex(e.nodes[k - 1]);
      const b = nodeIndex(e.nodes[k]);
      if (a < 0 || b < 0) continue;
      const d = distMeters(lat[a], lng[a], lat[b], lng[b]);
      const parts = Math.max(1, Math.ceil(d / SEGMENT_M));
      let from = a;
      for (let p = 1; p <= parts; p++) {
        let to = b;
        if (p < parts) {
          to = lat.length;
          lat.push(lat[a] + ((lat[b] - lat[a]) * p) / parts);
          lng.push(lng[a] + ((lng[b] - lng[a]) * p) / parts);
        }
        edgeA.push(from);
        edgeB.push(to);
        edgeW.push(d / parts);
        from = to;
      }
    }
  }
  const size = lat.length;
  const start = new Int32Array(size + 1);
  for (let i = 0; i < edgeA.length; i++) {
    start[edgeA[i] + 1] += 1;
    start[edgeB[i] + 1] += 1;
  }
  for (let i = 0; i < size; i++) start[i + 1] += start[i];
  const neighbor = new Int32Array(start[size]);
  const weight = new Float32Array(start[size]);
  const cursor = start.slice(0, size);
  for (let i = 0; i < edgeA.length; i++) {
    neighbor[cursor[edgeA[i]]] = edgeB[i];
    weight[cursor[edgeA[i]]++] = edgeW[i];
    neighbor[cursor[edgeB[i]]] = edgeA[i];
    weight[cursor[edgeB[i]]++] = edgeW[i];
  }

  // Punto de la red más cercano: hash espacial con celdas de ~180 m.
  const HASH_STEP = 0.002;
  const buckets = new Map<string, number[]>();
  for (let i = 0; i < size; i++) {
    const key = `${Math.floor(lat[i] / HASH_STEP)},${Math.floor(lng[i] / HASH_STEP)}`;
    const list = buckets.get(key);
    if (list) list.push(i);
    else buckets.set(key, [i]);
  }
  const latArr = Float64Array.from(lat);
  const lngArr = Float64Array.from(lng);
  function nodesNear(la: number, lo: number, maxM: number): Array<{ node: number; meters: number }> {
    const cy = Math.floor(la / HASH_STEP);
    const cx = Math.floor(lo / HASH_STEP);
    const near: Array<{ node: number; meters: number }> = [];
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const list = buckets.get(`${cy + dy},${cx + dx}`);
        if (!list) continue;
        for (const node of list) {
          const meters = distMeters(la, lo, latArr[node], lngArr[node]);
          if (meters <= maxM) near.push({ node, meters });
        }
      }
    }
    return near;
  }
  return { size, lat: latArr, lng: lngArr, start, neighbor, weight, ways, nodesNear };
}

/** Un paradero entra a la red por su punto más cercano y por todos los que tiene a este radio. */
const STOP_REACH_M = 40;

/**
 * Por dónde entra un paradero a la red: su punto más cercano (a `snapM` o
 * menos) y todos los que tiene a STOP_REACH_M. En OSM la vereda y la calzada
 * suelen ser vías aparte, a veces sin unir, y el paradero tiene que llegar a
 * las dos. Vacío si no hay red a `snapM`.
 */
export function stopSeeds(graph: WalkGraph, lat: number, lng: number, snapM: number): Array<{ node: number; meters: number }> {
  const near = graph.nodesNear(lat, lng, snapM);
  if (near.length === 0) return [];
  const closest = Math.min(...near.map((n) => n.meters));
  return near.filter(({ meters }) => meters <= Math.max(closest, STOP_REACH_M));
}

/**
 * Dijkstra con montículo binario y varios orígenes. `dist` y `touched`
 * se reusan entre corridas: cada corrida deja en `touched` los puntos que
 * alcanzó y la siguiente los limpia, así 2.000 corridas no recorren los
 * millones de puntos de la red cada vez.
 */
export class WalkSearch {
  readonly dist: Float64Array;
  private touched: number[] = [];
  private heapNode: number[] = [];
  private heapDist: number[] = [];
  private readonly graph: WalkGraph;

  constructor(graph: WalkGraph) {
    this.graph = graph;
    this.dist = new Float64Array(graph.size).fill(Infinity);
  }

  /** Los puntos que alcanzó la última corrida. */
  reached(): readonly number[] {
    return this.touched;
  }

  run(seeds: ReadonlyArray<{ node: number; meters: number }>, maxM: number): void {
    const { dist, graph } = this;
    for (const node of this.touched) dist[node] = Infinity;
    this.touched = [];
    for (const { node, meters } of seeds) {
      if (meters >= dist[node]) continue;
      if (dist[node] === Infinity) this.touched.push(node);
      dist[node] = meters;
      this.push(node, meters);
    }
    while (this.heapNode.length > 0) {
      const [node, d] = this.pop();
      if (d > dist[node] || d > maxM) continue;
      for (let k = graph.start[node]; k < graph.start[node + 1]; k++) {
        const next = graph.neighbor[k];
        const nd = d + graph.weight[k];
        if (nd < dist[next]) {
          if (dist[next] === Infinity) this.touched.push(next);
          dist[next] = nd;
          this.push(next, nd);
        }
      }
    }
  }

  private push(node: number, d: number): void {
    const { heapNode, heapDist } = this;
    heapNode.push(node);
    heapDist.push(d);
    let i = heapNode.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (heapDist[parent] <= heapDist[i]) break;
      [heapNode[parent], heapNode[i]] = [heapNode[i], heapNode[parent]];
      [heapDist[parent], heapDist[i]] = [heapDist[i], heapDist[parent]];
      i = parent;
    }
  }

  private pop(): [number, number] {
    const { heapNode, heapDist } = this;
    const top: [number, number] = [heapNode[0], heapDist[0]];
    const lastNode = heapNode.pop()!;
    const lastDist = heapDist.pop()!;
    if (heapNode.length > 0) {
      heapNode[0] = lastNode;
      heapDist[0] = lastDist;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < heapNode.length && heapDist[l] < heapDist[m]) m = l;
        if (r < heapNode.length && heapDist[r] < heapDist[m]) m = r;
        if (m === i) break;
        [heapNode[m], heapNode[i]] = [heapNode[i], heapNode[m]];
        [heapDist[m], heapDist[i]] = [heapDist[i], heapDist[m]];
        i = m;
      }
    }
    return top;
  }
}
