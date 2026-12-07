// Qué recorridos pasan entre dos lugares clave del plano esquemático de la red
// (/wiki/plano-red-gran-concepcion). Para cada sentido de cada recorrido se
// anota en qué orden entra al radio de cada lugar; dos lugares seguidos en
// esa lista son un tramo que el recorrido hace, salvo que entre uno y otro dé
// una vuelta larga (más de 1,6 veces la distancia en línea recta más 1,5 km):
// eso es un recorrido que se mete a un barrio y sale por otro lado, no un
// corredor. Lo usan scripts/build-network-diagram.ts y su prueba; el visor y
// el wiki leen solo el resultado (network-diagram.generated.ts).

export type DiagramLatLng = readonly [number, number];

export interface DiagramPlace {
  id: string;
  at: DiagramLatLng;
  /** Radio en metros: un trazado que pasa más cerca toca el lugar. */
  radius: number;
}

export interface DiagramRouteInput {
  code: string;
  directions: ReadonlyArray<{ path: ReadonlyArray<DiagramLatLng> }>;
}

const SAMPLE_M = 25;
const DETOUR_FACTOR = 1.6;
const DETOUR_SLACK_M = 1500;
const M_PER_DEG = 111_320;
const KX = Math.cos((-36.9 * Math.PI) / 180);

function meters(a: DiagramLatLng, b: DiagramLatLng): number {
  return Math.hypot((a[0] - b[0]) * M_PER_DEG, (a[1] - b[1]) * M_PER_DEG * KX);
}

/** Lugares que toca un trazado, en orden, con los metros recorridos al entrar a cada uno. */
export function placeSequence(path: ReadonlyArray<DiagramLatLng>, places: ReadonlyArray<DiagramPlace>): Array<{ id: string; at: number }> {
  const visits: Array<{ id: string; at: number }> = [];
  let walked = 0;
  const visit = (p: DiagramLatLng, at: number) => {
    // Si dos radios se pisan, gana el lugar más cerca en proporción a su radio.
    let best: DiagramPlace | null = null;
    let bestRatio = Infinity;
    for (const place of places) {
      const ratio = meters(p, place.at) / place.radius;
      if (ratio <= 1 && ratio < bestRatio) {
        bestRatio = ratio;
        best = place;
      }
    }
    if (best && visits[visits.length - 1]?.id !== best.id) visits.push({ id: best.id, at });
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
  return visits;
}

/** Clave de un tramo, igual en los dos sentidos. */
export function edgeKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

/** Por tramo (clave de edgeKey), los códigos de los recorridos que lo hacen en algún sentido. */
export function corridorEdges(
  routes: ReadonlyArray<DiagramRouteInput>,
  places: ReadonlyArray<DiagramPlace>,
): Map<string, Set<string>> {
  const byId = new Map(places.map((p) => [p.id, p]));
  const edges = new Map<string, Set<string>>();
  for (const route of routes) {
    for (const direction of route.directions) {
      const visits = placeSequence(direction.path, places);
      for (let i = 1; i < visits.length; i++) {
        const a = byId.get(visits[i - 1].id)!;
        const b = byId.get(visits[i].id)!;
        if (visits[i].at - visits[i - 1].at > meters(a.at, b.at) * DETOUR_FACTOR + DETOUR_SLACK_M) continue;
        const key = edgeKey(a.id, b.id);
        let codes = edges.get(key);
        if (!codes) edges.set(key, (codes = new Set()));
        codes.add(route.code);
      }
    }
  }
  return edges;
}

/** Lugares por los que pasa un recorrido en sus dos sentidos, en el orden del primero. */
export function routePlaces(route: DiagramRouteInput, places: ReadonlyArray<DiagramPlace>): string[][] {
  return route.directions.map((d) => placeSequence(d.path, places).map((v) => v.id));
}

export interface DiagramNetworkRoute extends DiagramRouteInput {
  /** Red del GTFS: las urbanas son «GTFS Gran Concepción», los interurbanos «Interurbano …». */
  network?: string;
}

const isInterurban = (route: DiagramNetworkRoute) => route.network?.startsWith('Interurbano') === true;

/** Una lista de lugares contenida en otra, al derecho o al revés. */
function containedIn(inner: readonly string[], outer: readonly string[]): boolean {
  const a = inner.join('>');
  return outer.join('>').includes(a) || [...outer].reverse().join('>').includes(a);
}

/**
 * Lo que dibuja el plano, salvo el trazado: tramos de micros urbanas con
 * `minRoutes` recorridos o más (y los de `extraEdges` con al menos uno) y, por
 * red interurbana, los lugares por donde pasan sus recorridos (el sentido que
 * toca más lugares; los que caben en otro no se repiten) y dónde termina cada
 * código.
 */
export function networkDiagramParts(
  routes: ReadonlyArray<DiagramNetworkRoute>,
  places: ReadonlyArray<DiagramPlace>,
  options: { minRoutes: number; extraEdges: readonly string[] },
) {
  const urban = routes.filter((r) => !isInterurban(r));
  const edges = corridorEdges(urban, places);
  const corridors = [...edges]
    .filter(([key, codes]) => codes.size >= options.minRoutes || options.extraEdges.includes(key))
    .map(([edge, codes]) => ({ edge, codes: [...codes].sort() }))
    .sort((a, b) => b.codes.length - a.codes.length || a.edge.localeCompare(b.edge));
  const missing = options.extraEdges.filter((key) => !edges.has(key));
  if (missing.length > 0) throw new Error(`Tramos pedidos sin ningún recorrido: ${missing.join(', ')}`);

  type Network = { codes: string[]; paths: string[][]; termini: Map<string, string[]> };
  const networks = new Map<string, Network>();
  for (const route of routes.filter(isInterurban)) {
    const net: Network = networks.get(route.network!) ?? { codes: [], paths: [], termini: new Map() };
    networks.set(route.network!, net);
    net.codes.push(route.code);
    const path = routePlaces(route, places).reduce((best, p) => (p.length > best.length ? p : best), [] as string[]);
    if (path.length < 2) throw new Error(`El interurbano ${route.code} no pasa por dos lugares del plano`);
    // El término es la punta lejos de Concepción.
    const far = path[0] === 'centro' || path[0] === 'collao' ? path[path.length - 1] : path[0];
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
