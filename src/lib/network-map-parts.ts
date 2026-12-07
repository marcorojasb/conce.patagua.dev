// Lo que dibuja el plano de la red sobre la ciudad, salvo el trazado a mano:
// las calles con micros urbanas (corridorFlow) y los interurbanos por red, en
// puntos del afiche. Lo usan scripts/build-network-map.ts y su prueba; el
// wiki lee solo el resultado (network-map.generated.ts).

import { MIN_CORRIDOR_ROUTES } from '../data/network-diagram-layout.ts';
import { CENTRO_FLOW_CELL, CENTRO_FLOW_RADIUS, CENTRO_INSET, FLOW_CELL, FLOW_RADIUS, MAP_LENS } from '../data/network-map-layout.ts';
import { PIPE_TIERS } from '../brand/network-diagram.ts';
import { corridorFlow, insetProjector, lensProjector, simplifyPoints, smoothPoints, type LatLng, type Point } from './network-map-flow.ts';

export interface MapRouteInput {
  code: string;
  network?: string;
  directions: ReadonlyArray<{ path: ReadonlyArray<LatLng>; sense?: number }>;
}

const isInterurban = (r: MapRouteInput) => r.network?.startsWith('Interurbano') === true;
/**
 * Saca las vueltas cortas de un trazado (una manzana en el terminal, un
 * retorno): si el trazado vuelve a pasar a menos de `near` puntos de donde
 * estuvo después de recorrer más de `loop`, se corta lo de entremedio.
 */
export function withoutLoops(points: readonly Point[], near: number, loop: number): Point[] {
  const out: Point[] = [];
  let i = 0;
  while (i < points.length) {
    out.push(points[i]);
    let walked = 0;
    let jump = -1;
    for (let j = i + 1; j < points.length && walked < loop * 4; j++) {
      walked += Math.hypot(points[j][0] - points[j - 1][0], points[j][1] - points[j - 1][1]);
      if (walked > loop && Math.hypot(points[j][0] - points[i][0], points[j][1] - points[i][1]) < near) jump = j;
    }
    i = jump > 0 ? jump : i + 1;
  }
  return out;
}

const round = (p: Point): Point => [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10];

/** Calles con micros y redes interurbanas pasadas por una proyección. */
function partsFor(routes: readonly MapRouteInput[], project: (p: LatLng) => Point, flow: { cell: number; radius: number }, bothDirections: boolean) {
  const urban = routes.filter((r) => !isInterurban(r));
  const tubes = corridorFlow(
    urban.flatMap((r) => r.directions.map((d) => ({ code: r.code, points: d.path.map(project) }))),
    { ...flow, minRoutes: MIN_CORRIDOR_ROUTES, tiers: PIPE_TIERS },
  ).map((s) => ({ tier: s.tier, points: s.points.map(round) }));
  const networks = new Map<string, { codes: string[]; lines: Point[][] }>();
  for (const route of routes.filter(isInterurban)) {
    const net = networks.get(route.network!) ?? { codes: [], lines: [] };
    networks.set(route.network!, net);
    net.codes.push(route.code);
    // Basta un sentido: los dos van por las mismas calles salvo vueltas en el
    // centro. En el recuadro van todos los pedazos del más largo que entran.
    const longest = route.directions.reduce((a, b) => (b.path.length > a.path.length ? b : a), route.directions[0]);
    const directions = bothDirections ? route.directions.filter((d) => d.sense === longest?.sense) : [longest];
    for (const d of directions) {
      if (!d) continue;
      const pts = simplifyPoints(d.path.map(project), 1.2);
      net.lines.push(smoothPoints(bothDirections ? pts : withoutLoops(pts, 10, 24), 1).map(round));
    }
  }
  return { urbanRoutes: urban.length, tubes, interurban: [...networks].map(([network, n]) => ({ network, codes: n.codes, lines: n.lines })) };
}

export function networkMapParts(routes: readonly MapRouteInput[]) {
  const main = partsFor(routes, lensProjector(MAP_LENS), { cell: FLOW_CELL, radius: FLOW_RADIUS }, false);
  const inset = insetProjector(CENTRO_INSET);
  // En el recuadro solo lo que pasa cerca: el resto queda fuera del marco.
  const [x0, y0] = CENTRO_INSET.at;
  const [w, h] = CENTRO_INSET.size;
  const inside = ([x, y]: Point) => x > x0 - 60 && x < x0 + w + 60 && y > y0 - 60 && y < y0 + h + 60;
  const runs = (path: ReadonlyArray<LatLng>) => {
    const out: LatLng[][] = [[]];
    for (const p of path) {
      if (inside(inset(p))) out[out.length - 1].push(p);
      else if (out[out.length - 1].length > 0) out.push([]);
    }
    return out.filter((r) => r.length > 1);
  };
  // Cada pedazo recuerda de qué sentido salió, para dibujar uno solo de los interurbanos.
  const clipped = routes.map((r) => ({ ...r, directions: r.directions.flatMap((d, sense) => runs(d.path).map((path) => ({ path, sense }))) }));
  const centro = partsFor(clipped, inset, { cell: CENTRO_FLOW_CELL, radius: CENTRO_FLOW_RADIUS }, true);
  return {
    urbanRoutes: main.urbanRoutes,
    tubes: main.tubes,
    interurban: main.interurban,
    centro: { tubes: centro.tubes, interurban: centro.interurban.filter((n) => n.lines.length > 0) },
  };
}
