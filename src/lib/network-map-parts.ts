// Lo que dibuja el plano de la red sobre la ciudad, salvo el trazado a mano:
// las calles con micros urbanas (corridorFlow) y los interurbanos por red, en
// puntos del afiche. Lo usan scripts/build-network-map.ts y su prueba; el
// wiki lee solo el resultado (network-map.generated.ts).

import { BUNDLE_RADIUS_KM, CENTRO_FLOW_CELL, CENTRO_FLOW_RADIUS, CENTRO_INSET, CENTRO_ZONE, FLOW_CELL, FLOW_RADIUS_KM, MAP_GRAPH, MAP_LENS, MAP_STRAIGHTEN } from '../data/network-map-layout.ts';
import { PIPE_TIERS } from '../brand/network-diagram.ts';
import { bundleLines, corridorGraph, densify, insetProjector, lensLength, lensProjector, simplifyPoints, smoothAlong, smoothPoints, type LatLng, type Point } from './network-map-flow.ts';

export interface MapRouteInput {
  code: string;
  network?: string;
  directions: ReadonlyArray<{ path: ReadonlyArray<LatLng>; sense?: number }>;
}

const isInterurban = (r: MapRouteInput) => r.network?.startsWith('Interurbano') === true;
/**
 * Se dibuja toda calle por donde va al menos un recorrido urbano (fina si son
 * pocos), como los tramos del esquemático: con un mínimo mayor, un recorrido
 * quedaba a pedazos donde la calle siguiente tenía uno menos.
 */
const MIN_CORRIDOR_ROUTES = 1;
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

function distanceToPolygon(p: Point, poly: readonly Point[]): number {
  if (insidePolygon(p, poly)) return 0;
  let best = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const [a, b] = [poly[i], poly[(i + 1) % poly.length]];
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy));
  }
  return best;
}

/**
 * Un interurbano que llega al centro o lo cruza: lo que pasa a menos de `near`
 * puntos de la mancha del centro, y las salidas cortas entre dos pasadas (una
 * vuelta por el borde, de menos de `excursion` puntos), se cambia por un tramo
 * que va por el medio de la zona, debajo de la mancha. Así la línea entra al
 * centro y sale del otro lado (o termina ahí) sin rulos ni muñones en el borde.
 */
function throughZone(points: readonly Point[], poly: readonly Point[], near: number, excursion: number): Point[] {
  const pts = densify(points, 2);
  const c: Point = [poly.reduce((s, p) => s + p[0], 0) / poly.length, poly.reduce((s, p) => s + p[1], 0) / poly.length];
  const close = pts.map((p) => distanceToPolygon(p, poly) < near);
  const runs: Array<{ from: number; to: number; close: boolean }> = [];
  close.forEach((v, i) => (runs.length && runs[runs.length - 1].close === v ? (runs[runs.length - 1].to = i) : runs.push({ from: i, to: i, close: v })));
  const length = (from: number, to: number) => pts.slice(from, to + 1).reduce((sum, p, i, a) => (i ? sum + Math.hypot(p[0] - a[i - 1][0], p[1] - a[i - 1][1]) : 0), 0);
  for (let r = 1; r < runs.length - 1; r++) if (!runs[r].close && length(runs[r].from, runs[r].to) < excursion) runs[r].close = true;
  // Un cabo corto antes de la primera pasada o después de la última (la vuelta del terminal) también va al centro.
  for (const r of [0, runs.length - 1]) {
    const next = runs[r === 0 ? 1 : runs.length - 2];
    if (runs.length > 1 && !runs[r].close && next.close && length(runs[r].from, runs[r].to) < excursion / 2) runs[r].close = true;
  }
  const out: Point[] = [];
  let inZone = false;
  for (const run of runs) {
    if (run.close) {
      if (!inZone) {
        if (run.from > 0) out.push(pts[run.from]);
        out.push(c);
        inZone = true;
      }
      continue;
    }
    if (inZone) inZone = false;
    out.push(...pts.slice(run.from, run.to + 1));
  }
  return out;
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
  /** Los interurbanos cruzan esta zona por el medio, debajo de la mancha (el centro, que va en el recuadro). */
  endAt?: readonly Point[];
}

/** Calles con micros y redes interurbanas pasadas por una proyección. */
function partsFor(routes: readonly MapRouteInput[], project: (p: LatLng) => Point, style: PartsStyle) {
  const urban = routes.filter((r) => !isInterurban(r));
  const k = style.straighten;
  // Cada sentido cuenta aparte: el ancho de una calle es cuántos la hacen hacia el lado que más tiene.
  const traces = urban.flatMap((r) => r.directions.map((d, i) => ({ code: `${r.code}#${i}`, points: d.path.map(project) })));
  // Enderezado: los trazados de un mismo corredor se juntan en una línea y se simplifican.
  // Se suaviza igual a todos (sin Douglas-Peucker por trazado, que elige vértices
  // distintos en cada uno y deja bordes con dientes donde se superponen).
  // En el recuadro (sin enderezar) solo se juntan los trazados de una misma calle.
  const bundled = bundleLines(
    traces.map((t) => simplifyPoints(t.points, k ? 0.8 : 0.4)),
    k
      ? { radius: style.bundle ?? style.radius, step: 1.5, iterations: 5, strength: 0.7, smooth: Math.round(k * k * 1.5) }
      : { radius: style.radius, step: 1, iterations: 4, strength: 0.7, smooth: 2 },
  );
  // Los corredores como red: un ancho por tramo entre cruces. En el plano los tramos van
  // rectos a 0°, 45° o 90°; en el recuadro, rectos por su calle (el damero va girado).
  const tubes = corridorGraph(
    traces.map((t, i) => ({ code: t.code, points: bundled[i] })),
    k ? { ...MAP_GRAPH, minRoutes: MIN_CORRIDOR_ROUTES, tiers: PIPE_TIERS } : { cell: style.cell, tolerance: 1.5, fillet: 4, minRun: 30, minRoutes: MIN_CORRIDOR_ROUTES, tiers: PIPE_TIERS },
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
      const pieces = style.endAt ? [throughZone(pts, style.endAt, 48, 320)] : [pts];
      for (const piece of pieces) {
        // Enderezado: sin vueltas cortas y suavizado parejo (una curva de la costa queda, cada recodo no).
        const line = (
          style.bothDirections || !k ? simplifyPoints(smoothPoints(piece, 1), 0.3) : simplifyPoints(smoothAlong(densify(withoutLoops(piece, 16, 36), 1.5), Math.round(k * k * 1.6)), 0.3)
        ).map(round);
        if (line.length > 1 && line.reduce((sum, p, i) => (i ? sum + Math.hypot(p[0] - line[i - 1][0], p[1] - line[i - 1][1]) : 0), 0) > 40) net.lines.push(line);
      }
    }
  }
  // Enderezado: cada red interurbana como una red de tramos rectos (los recorridos de la
  // red que van juntos son una sola línea).
  if (k) {
    for (const net of networks.values()) {
      const lines = bundleLines(net.lines, { radius: 8, step: 1.5, iterations: 5, strength: 0.7 });
      net.lines = corridorGraph(
        lines.map((points) => ({ code: 'red', points })),
        { ...MAP_GRAPH, fillet: MAP_GRAPH.fillet * 2, minRoutes: 1, tiers: [{ min: 1 }], minRun: 0, dropDetours: 240 },
      ).map((s) => simplifyPoints(s.points, 0.3).map(round));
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
