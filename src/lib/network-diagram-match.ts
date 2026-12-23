// Recorridos sobre el esqueleto del plano esquemático: cada trazado del GTFS
// (y la vía del Biotrén) pasa a una sucesión de tramos del esqueleto
// (network-diagram-skeleton.generated.ts), sin saltos ni zigzag, para contar
// cuántos recorridos van por cada tramo y en qué sentido y por dónde se dibuja
// cada línea.
//
// Es un ajuste a la red como los de GPS (Newson y Krumm, 2009): cada punto del
// trazado, cada 0,1 km del dibujo, puede ir en los tramos que tiene cerca
// (`MATCH_RADIUS`); de todas las sucesiones posibles se queda la más
// probable, la que pide menos distancia del punto a su tramo y en la que el
// camino por el esqueleto entre dos puntos seguidos mide lo mismo que la recta
// entre ellos. Un trecho del trazado lejos de todo tramo (una vuelta por
// calles de barrio que el esqueleto no lleva) se salta y lo cubre el camino
// más corto por el esqueleto: el recorrido queda entero, sin cortes. Todo va
// en km del dibujo (diagram-lens.ts), donde el esqueleto se armó: la
// tolerancia es la misma en el centro agrandado que afuera.

import { makeLens, type DiagramLens, type LensPoint } from './diagram-lens.ts';

export type GridPoint = readonly [number, number];
export type SkeletonKind = 'road' | 'rail' | 'river' | 'coast';

export interface SkeletonEdge {
  a: number;
  b: number;
  kind: SkeletonKind;
  /** Calle o ruta principal del tramo (OpenStreetMap). */
  name?: string;
  /** Cuánto lo usan los autos según el modelo: 0, 1 o 2 (arteria principal). */
  level?: number;
  /** La vía del Biotrén va junto a esta calle. */
  rail?: boolean;
  /** Puntos de la grilla del plano, de `a` a `b`: rectas horizontales, verticales o a 45°. */
  path: readonly GridPoint[];
  /** Trazado de la calle o la vía en km del dibujo (con la lupa), de `a` a `b`. Sin él en el agua. */
  line?: ReadonlyArray<readonly [number, number]>;
}

export interface DiagramSkeleton {
  lens: DiagramLens;
  /** Columnas y filas de la grilla. */
  size: readonly [number, number];
  /** Punto de la grilla de cada nudo. */
  nodes: readonly GridPoint[];
  /** Nudo de cada lugar clave (id de network-diagram-layout.ts). */
  places: Readonly<Record<string, number>>;
  edges: readonly SkeletonEdge[];
}

/** Un tramo recorrido entero, de `a` a `b` si `forward`. */
export interface EdgeStep {
  edge: number;
  forward: boolean;
}

/** Hasta dónde un punto del trazado puede ir en un tramo, en km del dibujo. */
const MATCH_RADIUS = 0.6;
/** Cada cuánto se toma un punto del trazado. */
const SAMPLE_STEP = 0.1;
/** Desvío típico de un punto a su tramo (el esqueleto junta calles a menos de 0,4). */
const SIGMA = 0.15;
/** Cuánto pesa que el camino por el esqueleto mida distinto que la recta. */
const BETA = 0.25;
/** Tramos candidatos por punto (los más cercanos). */
const MAX_CANDIDATES = 8;
/** Un tramo de una punta cuenta si el trazado recorre al menos esta parte. */
const END_COVER = 0.5;

interface EdgeGeometry {
  points: LensPoint[];
  /** Largo acumulado hasta cada punto. */
  at: number[];
  length: number;
}

interface Candidate {
  edge: number;
  /** Posición a lo largo del tramo, desde `a`. */
  s: number;
  d: number;
}

/** Distancias más cortas entre nudos por los tramos permitidos, con el tramo de llegada para rehacer el camino. */
interface NodeDistances {
  dist: Float64Array;
  via: Int32Array;
}

export class SkeletonMatcher {
  readonly lens: (lat: number, lng: number) => LensPoint;
  private readonly geometry: Array<EdgeGeometry | null>;
  private readonly n: number;
  private readonly cache = new Map<string, NodeDistances>();
  readonly skeleton: DiagramSkeleton;

  constructor(skeleton: DiagramSkeleton) {
    this.skeleton = skeleton;
    this.lens = makeLens(skeleton.lens);
    this.n = skeleton.nodes.length;
    this.geometry = skeleton.edges.map((e) => {
      if (!e.line || e.line.length < 2) return null;
      const points = e.line.map((p) => [p[0], p[1]] as LensPoint);
      const at = [0];
      for (let i = 1; i < points.length; i++) at.push(at[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
      return { points, at, length: at[at.length - 1] };
    });
  }

  /** Largo de un tramo en km del dibujo. */
  edgeLength(edge: number): number {
    return this.geometry[edge]?.length ?? 0;
  }

  /** Punto del tramo a `s` km de `a`. */
  pointAt(edge: number, s: number): LensPoint {
    const g = this.geometry[edge]!;
    const t = Math.max(0, Math.min(g.length, s));
    let i = 1;
    while (i < g.at.length - 1 && g.at[i] < t) i++;
    const seg = g.at[i] - g.at[i - 1] || 1;
    const f = (t - g.at[i - 1]) / seg;
    return [g.points[i - 1][0] + (g.points[i][0] - g.points[i - 1][0]) * f, g.points[i - 1][1] + (g.points[i][1] - g.points[i - 1][1]) * f];
  }

  /** El punto más cercano de un tramo a `p`. */
  project(edge: number, p: LensPoint): { s: number; d: number } {
    const g = this.geometry[edge]!;
    let best = { s: 0, d: Infinity };
    for (let i = 1; i < g.points.length; i++) {
      const [ax, ay] = g.points[i - 1];
      const [bx, by] = g.points[i];
      const [dx, dy] = [bx - ax, by - ay];
      const len2 = dx * dx + dy * dy;
      const t = len2 > 0 ? Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - ay) * dy) / len2)) : 0;
      const d = Math.hypot(p[0] - ax - dx * t, p[1] - ay - dy * t);
      if (d < best.d) best = { s: g.at[i - 1] + (g.at[i] - g.at[i - 1]) * t, d };
    }
    return best;
  }

  /** El tramo permitido más cercano a `p` y dónde. */
  nearest(p: LensPoint, allow: (e: SkeletonEdge) => boolean): Candidate | null {
    let best: Candidate | null = null;
    this.skeleton.edges.forEach((e, edge) => {
      if (!this.geometry[edge] || !allow(e)) return;
      const { s, d } = this.project(edge, p);
      if (!best || d < best.d) best = { edge, s, d };
    });
    return best;
  }

  private distances(key: string, allow: (e: SkeletonEdge) => boolean): NodeDistances {
    const hit = this.cache.get(key);
    if (hit) return hit;
    const { n } = this;
    const adj: Array<Array<{ to: number; edge: number; w: number }>> = Array.from({ length: n }, () => []);
    this.skeleton.edges.forEach((e, edge) => {
      if (!this.geometry[edge] || !allow(e)) return;
      const w = this.geometry[edge]!.length;
      adj[e.a].push({ to: e.b, edge, w });
      adj[e.b].push({ to: e.a, edge, w });
    });
    const dist = new Float64Array(n * n).fill(Infinity);
    const via = new Int32Array(n * n).fill(-1);
    // Dijkstra desde cada nudo (unos 200: alcanza con buscar el mínimo a mano).
    for (let src = 0; src < n; src++) {
      const row = src * n;
      const done = new Uint8Array(n);
      dist[row + src] = 0;
      for (;;) {
        let u = -1;
        let du = Infinity;
        for (let i = 0; i < n; i++) if (!done[i] && dist[row + i] < du) [u, du] = [i, dist[row + i]];
        if (u < 0) break;
        done[u] = 1;
        for (const { to, edge, w } of adj[u]) {
          if (du + w < dist[row + to]) {
            dist[row + to] = du + w;
            via[row + to] = edge;
          }
        }
      }
    }
    const out = { dist, via };
    this.cache.set(key, out);
    return out;
  }

  /** Tramos del camino más corto de `from` a `to` (nudos), en orden. */
  private nodePath(d: NodeDistances, from: number, to: number): EdgeStep[] {
    const steps: EdgeStep[] = [];
    let cur = to;
    while (cur !== from) {
      const edge = d.via[from * this.n + cur];
      if (edge < 0) return [];
      const e = this.skeleton.edges[edge];
      const prev = e.a === cur ? e.b : e.a;
      steps.push({ edge, forward: e.b === cur });
      cur = prev;
    }
    return steps.reverse();
  }

  /**
   * Los tramos por donde va un trazado (lat, lng), en orden: los de en medio
   * enteros y los de las puntas solo si el trazado recorre al menos la mitad.
   * `key` nombra el conjunto de tramos permitidos (se guardan sus distancias).
   */
  match(path: ReadonlyArray<readonly [number, number]>, key: string, allow: (e: SkeletonEdge) => boolean): EdgeStep[] {
    const pts = path.map(([lat, lng]) => this.lens(lat, lng));
    const samples = resample(pts, SAMPLE_STEP);
    const d = this.distances(key, allow);
    const allowed = this.skeleton.edges.map((e, i) => !!this.geometry[i] && allow(e));

    interface Layer {
      p: LensPoint;
      cands: Candidate[];
      cost: number[];
      back: number[];
    }
    const layers: Layer[] = [];
    for (const p of samples) {
      const cands: Candidate[] = [];
      allowed.forEach((ok, edge) => {
        if (!ok) return;
        const { s, d: dd } = this.project(edge, p);
        if (dd <= MATCH_RADIUS) cands.push({ edge, s, d: dd });
      });
      if (!cands.length) continue;
      cands.sort((x, y) => x.d - y.d);
      cands.length = Math.min(cands.length, MAX_CANDIDATES);
      const emit = cands.map((c) => 0.5 * (c.d / SIGMA) ** 2);
      const prev = layers[layers.length - 1];
      if (!prev) {
        layers.push({ p, cands, cost: emit, back: cands.map(() => -1) });
        continue;
      }
      const straight = Math.hypot(p[0] - prev.p[0], p[1] - prev.p[1]);
      const cost: number[] = [];
      const back: number[] = [];
      cands.forEach((c, j) => {
        let best = Infinity;
        let arg = 0;
        prev.cands.forEach((q, i) => {
          const route = this.routeDistance(d, q, c);
          const total = prev.cost[i] + Math.abs(route - straight) / BETA;
          if (total < best) [best, arg] = [total, i];
        });
        cost.push(best + emit[j]);
        back.push(arg);
      });
      layers.push({ p, cands, cost, back });
    }
    if (!layers.length) return [];
    // De atrás hacia adelante, la sucesión más probable.
    const states: Candidate[] = [];
    let k = layers[layers.length - 1].cost.indexOf(Math.min(...layers[layers.length - 1].cost));
    for (let i = layers.length - 1; i >= 0; i--) {
      states.push(layers[i].cands[k]);
      k = layers[i].back[k];
    }
    states.reverse();
    return this.toSteps(d, states);
  }

  /** Lo que se anda por el esqueleto de un punto de un tramo a otro. */
  private routeDistance(d: NodeDistances, from: Candidate, to: Candidate): number {
    if (from.edge === to.edge) return Math.abs(to.s - from.s);
    const e1 = this.skeleton.edges[from.edge];
    const e2 = this.skeleton.edges[to.edge];
    const l1 = this.geometry[from.edge]!.length;
    const l2 = this.geometry[to.edge]!.length;
    const outs: Array<[number, number]> = [
      [e1.a, from.s],
      [e1.b, l1 - from.s],
    ];
    const ins: Array<[number, number]> = [
      [e2.a, to.s],
      [e2.b, l2 - to.s],
    ];
    let best = Infinity;
    for (const [n1, w1] of outs) for (const [n2, w2] of ins) best = Math.min(best, w1 + d.dist[n1 * this.n + n2] + w2);
    return best;
  }

  /** Pasa de puntos en tramos a tramos recorridos, con los caminos entre medio. */
  private toSteps(d: NodeDistances, states: Candidate[]): EdgeStep[] {
    interface Run {
      edge: number;
      from: number;
      to: number;
      whole: boolean;
    }
    const runs: Run[] = [];
    let cur: Run = { edge: states[0].edge, from: states[0].s, to: states[0].s, whole: false };
    for (const st of states.slice(1)) {
      if (st.edge === cur.edge) {
        cur.to = st.s;
        continue;
      }
      const e1 = this.skeleton.edges[cur.edge];
      const e2 = this.skeleton.edges[st.edge];
      const l1 = this.geometry[cur.edge]!.length;
      const l2 = this.geometry[st.edge]!.length;
      let best = { cost: Infinity, out: e1.a, outS: 0, inn: e2.a, inS: 0 };
      for (const [n1, s1] of [
        [e1.a, 0],
        [e1.b, l1],
      ] as const) {
        for (const [n2, s2] of [
          [e2.a, 0],
          [e2.b, l2],
        ] as const) {
          const cost = Math.abs(cur.to - s1) + d.dist[n1 * this.n + n2] + Math.abs(st.s - s2);
          if (cost < best.cost) best = { cost, out: n1, outS: s1, inn: n2, inS: s2 };
        }
      }
      cur.to = best.outS;
      runs.push(cur);
      for (const step of this.nodePath(d, best.out, best.inn)) {
        const len = this.geometry[step.edge]!.length;
        runs.push({ edge: step.edge, from: step.forward ? 0 : len, to: step.forward ? len : 0, whole: true });
      }
      cur = { edge: st.edge, from: best.inS, to: st.s, whole: false };
    }
    runs.push(cur);
    // Un tramo de una punta (o uno donde el trazado entra y vuelve) cuenta si se recorre la mitad.
    const steps: EdgeStep[] = [];
    for (const r of runs) {
      const len = this.geometry[r.edge]!.length;
      if (!r.whole && Math.abs(r.to - r.from) < END_COVER * len) continue;
      const step = { edge: r.edge, forward: r.to >= r.from };
      const last = steps[steps.length - 1];
      if (last && last.edge === step.edge) {
        // Ida y vuelta por el mismo tramo: se anulan.
        if (last.forward !== step.forward) steps.pop();
        continue;
      }
      steps.push(step);
    }
    // Un recorrido corto que no cubre la mitad de ningún tramo (la 80BV dentro
    // de Hualqui) igual queda en el plano: en el tramo donde más anda.
    if (!steps.length) {
      const longest = runs.reduce((a, b) => (Math.abs(b.to - b.from) > Math.abs(a.to - a.from) ? b : a));
      steps.push({ edge: longest.edge, forward: longest.to >= longest.from });
    }
    return steps;
  }
}

/** Puntos cada `step` a lo largo de una línea (con sus dos puntas). */
function resample(pts: LensPoint[], step: number): LensPoint[] {
  if (pts.length < 2) return pts.slice();
  const out: LensPoint[] = [pts[0]];
  let carry = 0;
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1];
    const [bx, by] = pts[i];
    const len = Math.hypot(bx - ax, by - ay);
    let t = step - carry;
    while (t <= len) {
      out.push([ax + ((bx - ax) * t) / len, ay + ((by - ay) * t) / len]);
      t += step;
    }
    carry = len - (t - step);
  }
  const last = pts[pts.length - 1];
  if (Math.hypot(out[out.length - 1][0] - last[0], out[out.length - 1][1] - last[1]) > 1e-9) out.push(last);
  return out;
}

/** Quita las vueltas de un camino de tramos: si pasa dos veces por un nudo, se queda con lo de afuera. */
export function simplePath(skeleton: DiagramSkeleton, steps: readonly EdgeStep[]): EdgeStep[] {
  const out: EdgeStep[] = [];
  const seenAt = new Map<number, number>();
  const startOf = (s: EdgeStep) => (s.forward ? skeleton.edges[s.edge].a : skeleton.edges[s.edge].b);
  const endOf = (s: EdgeStep) => (s.forward ? skeleton.edges[s.edge].b : skeleton.edges[s.edge].a);
  for (const step of steps) {
    if (!out.length) seenAt.set(startOf(step), 0);
    out.push(step);
    const end = endOf(step);
    const before = seenAt.get(end);
    if (before !== undefined) {
      for (const s of out.splice(before)) seenAt.delete(endOf(s));
      seenAt.set(end, out.length);
      continue;
    }
    seenAt.set(end, out.length);
  }
  return out;
}

/** Punto de la grilla a una fracción `f` (0 a 1) del largo de una línea de puntos de grilla. */
export function alongGrid(path: readonly GridPoint[], f: number): [number, number] {
  const seg = path.slice(1).map((q, i) => Math.hypot(q[0] - path[i][0], q[1] - path[i][1]));
  const total = seg.reduce((a, b) => a + b, 0);
  let t = Math.max(0, Math.min(1, f)) * total;
  for (let i = 0; i < seg.length; i++) {
    if (t <= seg[i] || i === seg.length - 1) {
      const g = seg[i] ? Math.min(1, t / seg[i]) : 0;
      return [path[i][0] + (path[i + 1][0] - path[i][0]) * g, path[i][1] + (path[i + 1][1] - path[i][1]) * g];
    }
    t -= seg[i];
  }
  return [path[0][0], path[0][1]];
}
