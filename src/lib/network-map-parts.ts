// Lo que dibuja el plano de la red sobre la ciudad, salvo el trazado a mano:
// las calles con micros urbanas (corridorFlow) y los interurbanos por red, en
// puntos del afiche. Lo usan scripts/build-network-map.ts y su prueba; el
// wiki lee solo el resultado (network-map.generated.ts).

import { MIN_CORRIDOR_ROUTES } from '../data/network-diagram-layout.ts';
import { CENTRO_FLOW_CELL, CENTRO_FLOW_RADIUS, CENTRO_INSET, CENTRO_ZONE, BUNDLE_RADIUS_KM, FLOW_CELL, FLOW_RADIUS_KM, MAP_LENS, MAP_STRAIGHTEN } from '../data/network-map-layout.ts';
import { PIPE_TIERS } from '../brand/network-diagram.ts';
import { bundleLines, corridorFlow, densify, insetProjector, lensLength, lensProjector, simplifyPoints, smoothAlong, smoothPoints, type LatLng, type Point } from './network-map-flow.ts';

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

/** Punto dentro de un polígono (par-impar). */
function insidePolygon([x, y]: Point, poly: readonly Point[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Los pedazos de un trazado que quedan fuera de un polígono (con `pad` puntos de margen). */
function outsideOf(points: readonly Point[], poly: readonly Point[], pad: number): Point[][] {
  const c: Point = [poly.reduce((s, p) => s + p[0], 0) / poly.length, poly.reduce((s, p) => s + p[1], 0) / poly.length];
  const grown = poly.map(([x, y]): Point => {
    const d = Math.hypot(x - c[0], y - c[1]) || 1;
    return [x + ((x - c[0]) / d) * pad, y + ((y - c[1]) / d) * pad];
  });
  const out: Point[][] = [[]];
  for (const p of points) {
    if (!insidePolygon(p, grown)) out[out.length - 1].push(p);
    else if (out[out.length - 1].length > 0) out.push([]);
  }
  return out.filter((l) => l.length > 1);
}

const round = (p: Point): Point => [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10];

/** Cómo se dibuja cada cosa en una proyección: grilla y radio de los corredores y cuánto se enderezan las líneas. */
interface PartsStyle {
  cell: number;
  radius: number | ((p: Point) => number);
  /** Tolerancia (puntos) para enderezar trazados; 0 deja la calle real. */
  straighten: number;
  /** Radio en que se juntan los trazados de un corredor antes de contar (con `straighten`). */
  bundle?: number | ((p: Point) => number);
  /** Interurbanos: todos los pedazos de un sentido (recuadro) o el más largo sin vueltas (plano). */
  bothDirections: boolean;
  /** Sin interurbanos (el recuadro: cada uno es un solo recorrido por calles del damero). */
  noInterurban?: boolean;
  /** Los interurbanos llegan hasta el borde de esta zona (el centro, que va en el recuadro). */
  endAt?: readonly Point[];
}

/** Calles con micros y redes interurbanas pasadas por una proyección. */
function partsFor(routes: readonly MapRouteInput[], project: (p: LatLng) => Point, style: PartsStyle) {
  const urban = routes.filter((r) => !isInterurban(r));
  const k = style.straighten;
  const traces = urban.flatMap((r) => r.directions.map((d) => ({ code: r.code, points: d.path.map(project) })));
  // Enderezado: los trazados de un mismo corredor se juntan en una línea y se simplifican.
  // Se suaviza igual a todos (sin Douglas-Peucker por trazado, que elige vértices
  // distintos en cada uno y deja bordes con dientes donde se superponen).
  const bundled = k
    ? bundleLines(
        traces.map((t) => simplifyPoints(t.points, 0.8)),
        { radius: style.bundle ?? style.radius, step: 1.5, iterations: 5, strength: 0.7, smooth: Math.round(k * k * 1.5) },
      )
    : traces.map((t) => t.points);
  const tubes = corridorFlow(
    traces.map((t, i) => ({ code: t.code, points: bundled[i] })),
    {
      cell: style.cell,
      radius: style.radius,
      minRoutes: MIN_CORRIDOR_ROUTES,
      tiers: PIPE_TIERS,
      finish: k ? (pts) => simplifyPoints(pts, 0.25) : undefined,
    },
  ).map((s) => ({ tier: s.tier, points: simplifyPoints(s.points, 0.3).map(round) }));
  const networks = new Map<string, { codes: string[]; lines: Point[][] }>();
  for (const route of style.noInterurban ? [] : routes.filter(isInterurban)) {
    const net = networks.get(route.network!) ?? { codes: [], lines: [] };
    networks.set(route.network!, net);
    net.codes.push(route.code);
    // Basta un sentido: los dos van por las mismas calles salvo vueltas en el
    // centro. En el recuadro van todos los pedazos del más largo que entran.
    const longest = route.directions.reduce((a, b) => (b.path.length > a.path.length ? b : a), route.directions[0]);
    const directions = style.bothDirections ? route.directions.filter((d) => d.sense === longest?.sense) : [longest];
    for (const d of directions) {
      if (!d) continue;
      const pts = simplifyPoints(d.path.map(project), 1.2);
      const pieces = style.endAt ? outsideOf(pts, style.endAt, 4).filter((l) => l.length > 1) : [pts];
      for (const piece of pieces) {
        // Enderezado: sin vueltas cortas y suavizado parejo (una curva de la costa queda, cada recodo no).
        const line = (
          style.bothDirections || !k ? simplifyPoints(smoothPoints(piece, 1), 0.3) : simplifyPoints(smoothAlong(densify(withoutLoops(piece, 16, 36), 1.5), Math.round(k * k * 1.6)), 0.3)
        ).map(round);
        if (line.length > 1 && line.reduce((sum, p, i) => (i ? sum + Math.hypot(p[0] - line[i - 1][0], p[1] - line[i - 1][1]) : 0), 0) > 40) net.lines.push(line);
      }
    }
  }
  return { urbanRoutes: urban.length, tubes, interurban: [...networks].map(([network, n]) => ({ network, codes: n.codes, lines: n.lines })) };
}

export function networkMapParts(routes: readonly MapRouteInput[]) {
  const main = partsFor(routes, lensProjector(MAP_LENS), {
    cell: FLOW_CELL,
    radius: lensLength(MAP_LENS, FLOW_RADIUS_KM, FLOW_CELL),
    bundle: lensLength(MAP_LENS, BUNDLE_RADIUS_KM, 4),
    straighten: MAP_STRAIGHTEN,
    bothDirections: false,
    endAt: CENTRO_ZONE.map(lensProjector(MAP_LENS)),
  });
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
  const centro = partsFor(clipped, inset, { cell: CENTRO_FLOW_CELL, radius: CENTRO_FLOW_RADIUS, straighten: 0, bothDirections: true, noInterurban: true });
  return {
    urbanRoutes: main.urbanRoutes,
    tubes: main.tubes,
    interurban: main.interurban,
    centro: { tubes: centro.tubes, interurban: centro.interurban.filter((n) => n.lines.length > 0) },
  };
}
