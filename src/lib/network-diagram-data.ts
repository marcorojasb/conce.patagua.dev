// Lo que dibuja el plano esquemático sobre su esqueleto
// (network-diagram-skeleton.generated.ts), sacado del GTFS y de la vía del
// Biotrén con el ajuste de network-diagram-match.ts: cuántos recorridos
// urbanos van por cada tramo y en qué sentido, por dónde van los interurbanos
// de cada red y dónde terminan, y por dónde van la L1 y la L2 con sus
// estaciones. Lo usa scripts/build-network-diagram.ts para escribir
// network-diagram.generated.ts, y la prueba del plano lo rehace igual.

import { BIOBIO_BRIDGES, type BiobioBridgeId } from '../data/biobio-bridges.ts';
import { bridgeRouteCodes } from './bridge-crossings.ts';
import { alongGrid, simplePath, SkeletonMatcher, type DiagramSkeleton, type EdgeStep, type SkeletonEdge } from './network-diagram-match.ts';
import { diagramInterchanges, type DiagramPlace } from './network-diagram-edges.ts';

type LatLng = readonly [number, number];

export interface DiagramRoute {
  code: string;
  /** Red del GTFS: las urbanas son «GTFS Gran Concepción», los interurbanos «Interurbano …». */
  network?: string;
  directions: ReadonlyArray<{ path: ReadonlyArray<LatLng> }>;
}

/** Un tramo con micros urbanas: recorridos hacia el lado que más tiene (el ancho) y los códigos que lo hacen. */
export interface DiagramCorridor {
  edge: number;
  routes: number;
  codes: readonly string[];
}

export interface DiagramInterurbanNetwork {
  network: string;
  codes: readonly string[];
  /** Tramos por donde pasa algún recorrido de la red. */
  edges: readonly number[];
  /** Dónde termina cada código: el lugar clave junto a su punta más lejos del centro. */
  termini: ReadonlyArray<{ node: string; codes: readonly string[] }>;
}

/** Un camino de tramos en orden: el índice del tramo, negativo (−1 − índice) si va de `b` a `a`. */
export type DiagramWay = readonly number[];

export interface DiagramBiotrenLine {
  way: DiagramWay;
  /**
   * De qué lado de cada tramo de `way` va la vía de verdad, mirando hacia
   * donde avanza la línea: 1 a la izquierda, −1 a la derecha, 0 si no se sabe
   * (la vía va por el medio o el tramo es solo de la vía).
   */
  sides: readonly number[];
  /** Estaciones en el orden de la línea, con su punto en la grilla. */
  stations: ReadonlyArray<{ name: string; xy: readonly [number, number] }>;
}

const isInterurban = (r: DiagramRoute) => r.network?.startsWith('Interurbano') === true;
const roads = (e: SkeletonEdge) => e.kind === 'road';
const roadsAndRail = (e: SkeletonEdge) => e.kind === 'road' || e.kind === 'rail';

const M_PER_DEG = 111_320;
const KX = Math.cos((-36.9 * Math.PI) / 180);
const meters = (a: LatLng, b: LatLng) => Math.hypot((a[1] - b[1]) * M_PER_DEG * KX, (a[0] - b[0]) * M_PER_DEG);
/** Un código termina en el lugar clave más cerca de su punta, si está a menos de esto (la 421 sigue a Coliumo, pasado Dichato). */
const TERMINUS_REACH_M = 15_000;

export const encodeWay = (steps: readonly EdgeStep[]): number[] => steps.map((s) => (s.forward ? s.edge : -1 - s.edge));
export const decodeWay = (way: DiagramWay): EdgeStep[] => way.map((w) => (w >= 0 ? { edge: w, forward: true } : { edge: -1 - w, forward: false }));

export function networkDiagramLines(
  skeleton: DiagramSkeleton,
  routes: ReadonlyArray<DiagramRoute>,
  places: ReadonlyArray<DiagramPlace & { name: string }>,
  biotren: { L1: { track: readonly LatLng[]; stops: ReadonlyArray<{ name: string; at: LatLng }> }; L2: { track: readonly LatLng[]; stops: ReadonlyArray<{ name: string; at: LatLng }> } },
  center: LatLng,
) {
  const matcher = new SkeletonMatcher(skeleton);

  // Micros urbanas: cada sentido de cada recorrido suma «código#sentido» a los tramos que recorre, en su sentido.
  const urban = routes.filter((r) => !isInterurban(r));
  const use = new Map<number, { forward: Set<string>; backward: Set<string>; codes: Set<string> }>();
  for (const route of urban) {
    route.directions.forEach((d, i) => {
      for (const step of matcher.match(d.path, 'roads', roads)) {
        const u = use.get(step.edge) ?? { forward: new Set(), backward: new Set(), codes: new Set() };
        use.set(step.edge, u);
        (step.forward ? u.forward : u.backward).add(`${route.code}#${i}`);
        u.codes.add(route.code);
      }
    });
  }
  const corridors: DiagramCorridor[] = [...use]
    .map(([edge, u]) => ({ edge, routes: Math.max(u.forward.size, u.backward.size), codes: [...u.codes].sort() }))
    .sort((a, b) => b.routes - a.routes || a.edge - b.edge);

  // Interurbanos: los tramos de cada red y dónde termina cada código.
  const nets = new Map<string, { codes: string[]; edges: Set<number>; termini: Map<string, string[]> }>();
  for (const route of routes.filter(isInterurban)) {
    const net = nets.get(route.network!) ?? { codes: [], edges: new Set<number>(), termini: new Map<string, string[]>() };
    nets.set(route.network!, net);
    net.codes.push(route.code);
    let far: LatLng | null = null;
    for (const d of route.directions) {
      for (const step of matcher.match(d.path, 'roads', roads)) net.edges.add(step.edge);
      for (const end of [d.path[0], d.path[d.path.length - 1]]) if (end && (!far || meters(end, center) > meters(far, center))) far = end;
    }
    const place = far && nearestPlace(far, places);
    if (!place) throw new Error(`El interurbano ${route.code} no termina junto a un lugar clave del plano`);
    if (!net.termini.get(place)?.includes(route.code)) net.termini.set(place, [...(net.termini.get(place) ?? []), route.code]);
  }
  const interurban: DiagramInterurbanNetwork[] = [...nets].map(([network, net]) => ({
    network,
    codes: net.codes,
    edges: [...net.edges].sort((a, b) => a - b),
    termini: [...net.termini].map(([node, codes]) => ({ node, codes })),
  }));

  // Biotrén: la vía de cada línea, sin vueltas, y cada estación en el punto de la línea más cerca de ella.
  const line = (l: (typeof biotren)['L1']): DiagramBiotrenLine => {
    const steps = simplePath(skeleton, matcher.match(l.track, 'rail', roadsAndRail));
    return {
      way: encodeWay(steps),
      sides: steps.map((s) => railSide(matcher, s, l.track)),
      stations: l.stops.map((s) => ({ name: s.name, xy: stationPoint(matcher, steps, s.at) })),
    };
  };

  return { corridors, interurban, urbanRoutes: urban.length, biotren: { L1: line(biotren.L1), L2: line(biotren.L2) } };
}

/** El lugar clave más cerca de un punto, si está a menos de TERMINUS_REACH_M. */
function nearestPlace(p: LatLng, places: ReadonlyArray<DiagramPlace & { name: string }>): string | null {
  let best: { id: string; d: number } | null = null;
  for (const place of places) {
    if (place.deck || place.outline) continue;
    const d = meters(p, place.at);
    if (d <= TERMINUS_REACH_M && (!best || d < best.d)) best = { id: place.id, d };
  }
  return best?.id ?? null;
}

/** Punto de la grilla de una estación: donde su línea pasa más cerca de ella. */
function stationPoint(matcher: SkeletonMatcher, steps: readonly EdgeStep[], at: LatLng): [number, number] {
  const p = matcher.lens(at[0], at[1]);
  let best: { edge: number; s: number; d: number } | null = null;
  for (const { edge } of steps) {
    const { s, d } = matcher.project(edge, p);
    if (!best || d < best.d) best = { edge, s, d };
  }
  if (!best) throw new Error('Plano: una línea del Biotrén sin tramos');
  const e = matcher.skeleton.edges[best.edge];
  const [x, y] = alongGrid(e.path, best.s / matcher.edgeLength(best.edge));
  return [Math.round(x * 100) / 100, Math.round(y * 100) / 100];
}

/** Lado de la vía respecto de un tramo (ver DiagramBiotrenLine.sides). */
function railSide(matcher: SkeletonMatcher, step: EdgeStep, track: readonly LatLng[]): number {
  const e = matcher.skeleton.edges[step.edge];
  if (e.kind === 'rail') return 0;
  const rail = track.map(([lat, lng]) => matcher.lens(lat, lng));
  const len = matcher.edgeLength(step.edge);
  let sum = 0;
  let n = 0;
  for (let s = 0.05; s < len; s += 0.1) {
    const p = matcher.pointAt(step.edge, s);
    const q = matcher.pointAt(step.edge, Math.min(len, s + 0.05));
    const dir = [q[0] - p[0], q[1] - p[1]];
    let best: { d: number; v: [number, number] } | null = null;
    for (let i = 1; i < rail.length; i++) {
      const [ax, ay] = rail[i - 1];
      const [dx, dy] = [rail[i][0] - ax, rail[i][1] - ay];
      const len2 = dx * dx + dy * dy;
      const t = len2 > 0 ? Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - ay) * dy) / len2)) : 0;
      const v: [number, number] = [ax + dx * t - p[0], ay + dy * t - p[1]];
      const d = Math.hypot(v[0], v[1]);
      if (!best || d < best.d) best = { d, v };
    }
    if (!best || best.d > 0.6 || best.d < 0.02) continue;
    // Arriba es el norte (km del dibujo): cruz positiva = a la izquierda de a→b.
    sum += Math.sign(dir[0] * best.v[1] - dir[1] * best.v[0]);
    n++;
  }
  if (!n || Math.abs(sum) / n < 0.3) return 0;
  return Math.sign(sum) * (step.forward ? 1 : -1);
}

interface StopInput {
  name: string;
  lat: number;
  lng: number;
}

/**
 * Todo lo que el plano saca de los datos (network-diagram.generated.ts):
 * `routes` como vienen del GTFS (gtfs-bus-routes.generated.ts) y las paradas
 * del Biotrén como vienen de OSM (biotren.generated.ts, de Hualqui y de
 * Coronel hacia Concepción: aquí van al revés, de Talcahuano y de Concepción).
 */
export function networkDiagramData(input: {
  skeleton: DiagramSkeleton;
  routes: ReadonlyArray<{ ref: string; network?: string; directions?: ReadonlyArray<{ path: ReadonlyArray<LatLng> }> }>;
  places: ReadonlyArray<DiagramPlace & { name: string; junction?: boolean }>;
  biotren: Record<'L1' | 'L2', { track: readonly LatLng[]; stops: readonly StopInput[] }>;
  source: { label: string; url: string; date: string };
}) {
  const routes: DiagramRoute[] = input.routes.map((r) => ({ code: r.ref, network: r.network, directions: r.directions ?? [] }));
  const stops = (l: readonly StopInput[]) => [...l].reverse().map((s) => ({ name: s.name, at: [s.lat, s.lng] as const }));
  const places = input.places.filter((p) => !p.junction);
  const center = places.find((p) => p.id === 'centro');
  if (!center) throw new Error('Plano: falta el lugar del centro');
  const lines = networkDiagramLines(
    input.skeleton,
    routes,
    places,
    { L1: { track: input.biotren.L1.track, stops: stops(input.biotren.L1.stops) }, L2: { track: input.biotren.L2.track, stops: stops(input.biotren.L2.stops) } },
    center.at,
  );
  const stations = [...stops(input.biotren.L1.stops), ...stops(input.biotren.L2.stops)];
  return {
    source: input.source,
    urbanRoutes: lines.urbanRoutes,
    corridors: lines.corridors,
    interurban: lines.interurban,
    interchanges: diagramInterchanges(routes, places, stations),
    biotren: lines.biotren,
    bridges: BIOBIO_BRIDGES.map((b) => ({ id: b.id as BiobioBridgeId, codes: b.axis ? bridgeRouteCodes(routes, b.axis) : [] })),
  };
}
