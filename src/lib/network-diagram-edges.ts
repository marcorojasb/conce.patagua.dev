// Qué recorridos pasan entre dos lugares clave del plano esquemático de la red
// (/wiki/plano-red-gran-concepcion). Para cada sentido de cada recorrido se
// anota en qué orden pasa por cada lugar; dos lugares seguidos en esa lista
// son un tramo que el recorrido hace, salvo que entre uno y otro dé una vuelta
// larga (más de 1,6 veces la distancia en línea recta más 1,5 km): eso es un
// recorrido que se mete a un barrio y sale por otro lado, no un corredor. Lo
// usan scripts/build-network-diagram.ts y su prueba; el visor y el wiki leen
// solo el resultado (network-diagram.generated.ts).
//
// Un lugar es un punto con radio, un área (el damero del centro, con su borde
// real) o un puente (se pasa por él cuando el trazado va por su tablero, como
// cuenta src/lib/bridge-crossings.ts). Cada recorrido llega hasta el lugar más
// cerca de donde termina de verdad, aunque no entre a su radio. El ancho de un
// tramo es cuántos sentidos de recorrido lo hacen hacia cada lado (el mayor de
// los dos): uno de ida y vuelta cuenta uno, como uno que solo va.

import { pathCrossesBridge } from './bridge-crossings.ts';

export type DiagramLatLng = readonly [number, number];

export interface DiagramPlace {
  id: string;
  at: DiagramLatLng;
  /** Radio en metros: un trazado que pasa más cerca toca el lugar. En un área, el margen alrededor de su borde. */
  radius: number;
  /** Área (polígono): se pasa por el lugar al entrar a ella o andar a menos de `radius` de su borde. */
  outline?: readonly DiagramLatLng[];
  /** Puente: de orilla a orilla por el tablero. Se pasa por él solo si el trazado lo cruza. */
  deck?: readonly [DiagramLatLng, DiagramLatLng];
}

export interface DiagramRouteInput {
  code: string;
  directions: ReadonlyArray<{ path: ReadonlyArray<DiagramLatLng> }>;
}

const SAMPLE_M = 25;
const DETOUR_FACTOR = 1.6;
const DETOUR_SLACK_M = 1500;
/** Hasta dónde se estira la punta de un recorrido para llegar al lugar más cerca de donde termina. */
const END_REACH_M = 3000;
const M_PER_DEG = 111_320;
const KX = Math.cos((-36.9 * Math.PI) / 180);

type XY = readonly [number, number];
const xy = (p: DiagramLatLng): XY => [p[1] * M_PER_DEG * KX, p[0] * M_PER_DEG];

function meters(a: DiagramLatLng, b: DiagramLatLng): number {
  return Math.hypot((a[0] - b[0]) * M_PER_DEG, (a[1] - b[1]) * M_PER_DEG * KX);
}

function segmentDistance(p: XY, a: XY, b: XY): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2));
  return Math.hypot(a[0] + t * dx - p[0], a[1] + t * dy - p[1]);
}

function insidePolygon(p: XY, poly: readonly XY[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Metros de un punto a un lugar: a su centro o, en un área, a su borde (0 adentro). */
export function placeDistance(p: DiagramLatLng, place: DiagramPlace): number {
  if (!place.outline) return meters(p, place.at);
  const q = xy(p);
  const poly = place.outline.map(xy);
  if (insidePolygon(q, poly)) return 0;
  let best = Infinity;
  for (let i = 0; i < poly.length; i++) best = Math.min(best, segmentDistance(q, poly[i], poly[(i + 1) % poly.length]));
  return best;
}

/** Metros andados por el trazado hasta cada vez que cruza el medio del tablero de un puente. */
function deckCrossings(path: ReadonlyArray<DiagramLatLng>, deck: readonly [DiagramLatLng, DiagramLatLng]): number[] {
  if (!pathCrossesBridge(path, deck)) return [];
  const a = xy(deck[0]);
  const b = xy(deck[1]);
  const mid: XY = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const n: XY = [-(b[1] - a[1]) / len, (b[0] - a[0]) / len];
  const c: XY = [mid[0] - n[0] * 40, mid[1] - n[1] * 40];
  const d: XY = [mid[0] + n[0] * 40, mid[1] + n[1] * 40];
  const out: number[] = [];
  let walked = 0;
  for (let i = 1; i < path.length; i++) {
    const p = xy(path[i - 1]);
    const q = xy(path[i]);
    const r: XY = [q[0] - p[0], q[1] - p[1]];
    const s: XY = [d[0] - c[0], d[1] - c[1]];
    const den = r[0] * s[1] - r[1] * s[0];
    const seg = Math.hypot(r[0], r[1]);
    if (Math.abs(den) > 1e-9) {
      const t = ((c[0] - p[0]) * s[1] - (c[1] - p[1]) * s[0]) / den;
      const u = ((c[0] - p[0]) * r[1] - (c[1] - p[1]) * r[0]) / den;
      if (t >= 0 && t <= 1 && u >= 0 && u <= 1) out.push(walked + seg * t);
    }
    walked += seg;
  }
  return out;
}

/** Lugares que toca un trazado, en orden, con los metros recorridos al llegar a cada uno. */
export function placeSequence(path: ReadonlyArray<DiagramLatLng>, places: ReadonlyArray<DiagramPlace>): Array<{ id: string; at: number }> {
  const areas = places.filter((p) => !p.deck);
  const events: Array<{ id: string; at: number }> = [];
  let walked = 0;
  const visit = (p: DiagramLatLng, at: number) => {
    // Si dos radios se pisan, gana el lugar más cerca en proporción a su radio.
    let best: DiagramPlace | null = null;
    let bestRatio = Infinity;
    for (const place of areas) {
      const ratio = placeDistance(p, place) / place.radius;
      if (ratio <= 1 && ratio < bestRatio) {
        bestRatio = ratio;
        best = place;
      }
    }
    events.push({ id: best?.id ?? '', at });
  };
  for (let i = 0; i < path.length; i++) {
    if (i === 0) {
      visit(path[0], 0);
      continue;
    }
    const a = path[i - 1];
    const b = path[i];
    const length = meters(a, b);
    const steps = Math.max(1, Math.ceil(length / SAMPLE_M));
    for (let k = 1; k <= steps; k++) {
      const t = k / steps;
      visit([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], walked + length * t);
    }
    walked += length;
  }
  for (const bridge of places.filter((p) => p.deck)) for (const at of deckCrossings(path, bridge.deck!)) events.push({ id: bridge.id, at });
  events.sort((x, y) => x.at - y.at);
  const visits: Array<{ id: string; at: number }> = [];
  for (const e of events) if (e.id && visits[visits.length - 1]?.id !== e.id) visits.push(e);
  return visits;
}

function pathLength(path: ReadonlyArray<DiagramLatLng>): number {
  let s = 0;
  for (let i = 1; i < path.length; i++) s += meters(path[i - 1], path[i]);
  return s;
}

/** El lugar (no un puente) más cerca de un punto, con su distancia. */
function nearestPlace(p: DiagramLatLng, places: ReadonlyArray<DiagramPlace>): { place: DiagramPlace; d: number } | null {
  let best: { place: DiagramPlace; d: number } | null = null;
  for (const place of places) {
    if (place.deck) continue;
    const d = placeDistance(p, place);
    if (!best || d < best.d) best = { place, d };
  }
  return best;
}

/**
 * Los lugares de un sentido, con cada punta estirada hasta el lugar más cerca
 * de donde el trazado empieza o termina de verdad, si ese lugar no es ya la
 * punta, está a menos de END_REACH_M y a menos de la mitad de lo que queda el
 * último lugar por donde pasó: termina claramente ahí, no a mitad de camino.
 */
export function routeSequence(path: ReadonlyArray<DiagramLatLng>, places: ReadonlyArray<DiagramPlace>): Array<{ id: string; at: number }> {
  const visits = placeSequence(path, places);
  if (path.length < 2) return visits;
  const byId = new Map(places.map((p) => [p.id, p]));
  const total = pathLength(path);
  const reach = (end: DiagramLatLng, current: string | undefined) => {
    const near = nearestPlace(end, places);
    if (!near || near.d > END_REACH_M || near.place.id === current) return null;
    if (current && placeDistance(end, byId.get(current)!) <= 2 * near.d) return null;
    return near;
  };
  const head = reach(path[0], visits[0]?.id);
  if (head) visits.unshift({ id: head.place.id, at: -head.d });
  const tail = reach(path[path.length - 1], visits[visits.length - 1]?.id);
  if (tail) visits.push({ id: tail.place.id, at: total + tail.d });
  return visits;
}

/** Clave de un tramo, igual en los dos sentidos. */
export function edgeKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

export interface CorridorUse {
  /** Códigos de los recorridos que hacen el tramo en algún sentido. */
  codes: Set<string>;
  /** Sentidos de recorrido («código#sentido») que lo hacen del primer lugar de la clave al segundo, y al revés. */
  forward: Set<string>;
  backward: Set<string>;
}

/** Por tramo (clave de edgeKey), quiénes lo hacen y en qué sentido. */
export function corridorEdges(routes: ReadonlyArray<DiagramRouteInput>, places: ReadonlyArray<DiagramPlace>): Map<string, CorridorUse> {
  const byId = new Map(places.map((p) => [p.id, p]));
  const edges = new Map<string, CorridorUse>();
  for (const route of routes) {
    route.directions.forEach((direction, d) => {
      const visits = routeSequence(direction.path, places);
      for (let i = 1; i < visits.length; i++) {
        const a = byId.get(visits[i - 1].id)!;
        const b = byId.get(visits[i].id)!;
        if (visits[i].at - visits[i - 1].at > meters(a.at, b.at) * DETOUR_FACTOR + DETOUR_SLACK_M) continue;
        const key = edgeKey(a.id, b.id);
        let use = edges.get(key);
        if (!use) edges.set(key, (use = { codes: new Set(), forward: new Set(), backward: new Set() }));
        use.codes.add(route.code);
        (a.id < b.id ? use.forward : use.backward).add(`${route.code}#${d}`);
      }
    });
  }
  return edges;
}

/** Recorridos de un tramo para su ancho: los sentidos que lo hacen hacia el lado que más tiene. */
export const corridorCount = (use: CorridorUse): number => Math.max(use.forward.size, use.backward.size);

/** Lugares por los que pasa un recorrido en sus dos sentidos, en el orden de cada uno. */
export function routePlaces(route: DiagramRouteInput, places: ReadonlyArray<DiagramPlace>): string[][] {
  return route.directions.map((d) => routeSequence(d.path, places).map((v) => v.id));
}

export interface DiagramNetworkRoute extends DiagramRouteInput {
  /** Red del GTFS: las urbanas son «GTFS Gran Concepción», los interurbanos «Interurbano …». */
  network?: string;
}

export interface DiagramStation {
  name: string;
  at: DiagramLatLng;
}

const isInterurban = (route: DiagramNetworkRoute) => route.network?.startsWith('Interurbano') === true;

/** Una lista de lugares contenida en otra, al derecho o al revés. */
function containedIn(inner: readonly string[], outer: readonly string[]): boolean {
  const a = inner.join('>');
  return outer.join('>').includes(a) || [...outer].reverse().join('>').includes(a);
}

/** Hasta cuántos metros de un lugar puede estar su estación para combinar. */
const INTERCHANGE_MAX_M = 1200;
/** Una combinación pide un recorrido que pase por el lugar y a menos de esto de la estación. */
const INTERCHANGE_WALK_M = 300;

function pathNear(path: ReadonlyArray<DiagramLatLng>, p: DiagramLatLng, within: number): boolean {
  const q = xy(p);
  for (let i = 1; i < path.length; i++) if (segmentDistance(q, xy(path[i - 1]), xy(path[i])) <= within) return true;
  return false;
}

/**
 * Combinaciones con el Biotrén: un lugar y una estación que son lo más cerca
 * uno del otro (la estación más cerca del lugar y el lugar más cerca de la
 * estación), a menos de INTERCHANGE_MAX_M, con algún recorrido que pasa por el
 * lugar y a menos de INTERCHANGE_WALK_M de la estación.
 */
export function diagramInterchanges(
  routes: ReadonlyArray<DiagramNetworkRoute>,
  places: ReadonlyArray<DiagramPlace>,
  stations: ReadonlyArray<DiagramStation>,
): Array<{ node: string; station: string }> {
  const candidates = places.filter((p) => !p.deck);
  const sequences = routes.flatMap((r) => r.directions.map((d) => ({ path: d.path, places: new Set(routeSequence(d.path, places).map((v) => v.id)) })));
  const out: Array<{ node: string; station: string }> = [];
  for (const place of candidates) {
    const distance = (s: DiagramStation) => placeDistance(s.at, place);
    const nearest = [...stations].sort((a, b) => distance(a) - distance(b))[0];
    if (!nearest || distance(nearest) > INTERCHANGE_MAX_M) continue;
    if (nearestPlace(nearest.at, candidates)?.place.id !== place.id) continue;
    if (!sequences.some((s) => s.places.has(place.id) && pathNear(s.path, nearest.at, INTERCHANGE_WALK_M))) continue;
    out.push({ node: place.id, station: nearest.name });
  }
  return out;
}

/**
 * Lo que dibuja el plano, salvo el trazado: tramos de micros urbanas con
 * cuántos recorridos los hacen por sentido y, por red interurbana, los
 * lugares por donde pasan sus recorridos (el sentido que toca más lugares; los
 * que caben en otro no se repiten) y dónde termina cada código: el lugar de su
 * punta más lejos del centro.
 */
export function networkDiagramParts(routes: ReadonlyArray<DiagramNetworkRoute>, places: ReadonlyArray<DiagramPlace>, options: { center: string }) {
  const urban = routes.filter((r) => !isInterurban(r));
  const edges = corridorEdges(urban, places);
  const corridors = [...edges]
    .map(([edge, use]) => ({ edge, routes: corridorCount(use), codes: [...use.codes].sort() }))
    .filter((c) => c.routes > 0)
    .sort((a, b) => b.routes - a.routes || a.edge.localeCompare(b.edge));

  const center = places.find((p) => p.id === options.center);
  if (!center) throw new Error(`Plano: falta el lugar del centro ${options.center}`);
  const byId = new Map(places.map((p) => [p.id, p]));
  type Network = { codes: string[]; paths: string[][]; termini: Map<string, string[]> };
  const networks = new Map<string, Network>();
  for (const route of routes.filter(isInterurban)) {
    const net: Network = networks.get(route.network!) ?? { codes: [], paths: [], termini: new Map() };
    networks.set(route.network!, net);
    net.codes.push(route.code);
    const path = routePlaces(route, places).reduce((best, p) => (p.length > best.length ? p : best), [] as string[]);
    if (path.length < 2) throw new Error(`El interurbano ${route.code} no pasa por dos lugares del plano`);
    // El término es la punta lejos del centro de Concepción.
    const away = (id: string) => meters(byId.get(id)!.at, center.at);
    const far = away(path[0]) >= away(path[path.length - 1]) ? path[0] : path[path.length - 1];
    net.termini.set(far, [...(net.termini.get(far) ?? []), route.code]);
    net.paths.push(path);
  }
  const interurban = [...networks].map(([network, net]) => ({
    network,
    codes: net.codes,
    paths: net.paths.filter((p, i) => !net.paths.some((q, j) => j !== i && containedIn(p, q) && (q.length > p.length || j < i))),
    termini: [...net.termini].map(([node, codes]) => ({ node, codes })),
  }));
  return { corridors, interurban, urbanRoutes: urban.length };
}
