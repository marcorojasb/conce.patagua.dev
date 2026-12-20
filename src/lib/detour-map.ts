// Lo que se dibuja en el mapa de un desvío: el recorrido oficial por donde las
// micros no están pasando, de donde lo dejan a donde lo retoman; por dónde
// van, por las calles, si el recolector lo pudo ajustar (src/lib/gps-detours.ts;
// la calle, nunca posiciones del GPS); los paraderos por donde no pasan, y las
// dos puntas. Vale igual para los desvíos que ve el GPS y para los de los
// avisos curados (src/data/service-notices.ts), que traen sus paraderos pero
// no las puntas ni la calle: esos se dibujan del primer al último paradero por
// donde no pasan. Puro: entran los desvíos, las líneas y qué se está mirando.
//
// Un desvío del GPS junto a una feria libre de hoy (GpsDetourSection.feria)
// dibuja también la feria: el tramo de calle que ocupa o, sin tramo, su punto.
// Y uno con aviso oficial (GpsDetourSection.notice), el aviso: sus calles y
// sus lugares, como los da su ficha o, sin mapa, las calles que nombra. El
// aviso no entra al encuadre: una corrida puede cruzar media ciudad. Un corte
// avisado de hoy también se dibuja solo, sin desvío (noticeDrawing), y ahí sí
// se encuadra en él.
//
// Qué se mira decide qué se dibuja: con la ficha de avisos abierta, todos los
// desvíos que siguen; con la de una línea, los de esa línea (y ese sentido, si
// hay uno elegido); con la de un paradero, los de las líneas que se lo saltan.
// Los que terminaron no se dibujan: las micros ya volvieron a su recorrido.
//
// Las líneas de un tramo suelen dejar el mismo recorrido por las mismas calles,
// cada una con su trazado apenas corrido: el tramo saltado se dibuja una vez,
// y de cada línea solo lo que agrega (más allá de las puntas de las otras, u
// otra calle). Una decena de trazados cortados encimados, con los guiones
// desfasados, se ve como una línea sucia.

import type { ServiceNotice } from '@/data/service-notices';
import { densifyPath, distanceMeters } from '@/lib/geo';
import { visorServiceNames } from '@/realtime/source-names';
import type { LatLngTuple, Route, Stop } from '@/types/transport';

/** Qué se está mirando: de eso depende qué desvíos se dibujan. */
export type DetourView =
  | { kind: 'all' }
  | { kind: 'route'; routeId: string; directionId: 0 | 1 | null }
  | { kind: 'stop'; stopId: string };

/** Un sentido desviado: los paraderos por donde no pasa y, si se saben, el último antes de dejar el recorrido y el primero al volver. */
export interface DetourLineToDraw {
  routeId: string;
  directionId: 0 | 1;
  stopIds: readonly string[];
  fromStopId: string | null;
  toStopId: string | null;
}

/** Por dónde van unas líneas del desvío, por las calles. */
export interface DetourStreet {
  lines: readonly { routeId: string; directionId: 0 | 1 }[];
  points: readonly LatLngTuple[];
}

/** Un desvío que se puede dibujar: un tramo del GPS (GpsDetourSection) o un desvío de un aviso curado. */
export interface DetourToDraw {
  id: string;
  /** Dónde dejan y retoman el recorrido las micros del tramo, como lo dicen las fichas de avisos y de paradero; sin ellas, no se sabe. */
  fromStopId?: string | null;
  toStopId?: string | null;
  lines: readonly DetourLineToDraw[];
  /** Por dónde van: solo los desvíos del GPS que el recolector pudo ajustar a las calles. */
  paths: readonly DetourStreet[];
  endedAt: number | null;
  /** La feria libre de hoy por la que es el desvío, si la hay (solo los del GPS). */
  feria?: { id: number; lat: number; lng: number; path: readonly (readonly [number, number])[] | null } | null;
  /** El aviso oficial por el que es, si lo hay (solo los del GPS): sus lugares y sus calles. */
  notice?: { id: string; points: readonly (readonly [number, number])[]; lines: readonly (readonly (readonly [number, number])[])[] } | null;
}

/** Una feria libre junto a su desvío: el tramo de calle que ocupa (null si no se sabe) y su punto. */
export interface DetourFeria {
  id: number;
  path: LatLngTuple[] | null;
  point: LatLngTuple;
}

/** Un aviso oficial junto a su desvío: sus lugares sueltos y sus calles. */
export interface DetourNotice {
  id: string;
  points: LatLngTuple[];
  lines: LatLngTuple[][];
}

export interface DetourDrawing {
  id: string;
  /** El recorrido oficial por donde no están pasando, sin repetir lo que comparten sus líneas. */
  skipped: LatLngTuple[][];
  /** Por dónde van, por las calles (vacío si no se sabe). */
  streets: LatLngTuple[][];
  /** Paraderos por donde no pasan. */
  stops: LatLngTuple[];
  /** El último paradero por donde pasan antes de dejar el recorrido y el primero al volver. */
  ends: LatLngTuple[];
  /** La feria libre de hoy por la que es, si la hay. */
  feria: DetourFeria | null;
  /** El aviso oficial por el que es, si lo hay. */
  notice: DetourNotice | null;
  /** Los puntos del desvío y de su feria, para encuadrarlo (el aviso no). */
  bounds: LatLngTuple[];
}

/** Dos trazados por la misma calle (otra fuente, otra pista) se apartan menos que esto. */
export const SAME_STREET_M = 18;
/** Cada cuánto se mira si un trazado va encima de otro: un tramo largo entre dos vértices puede quedar medio encima. */
const STEP_M = 10;
/** Lo que queda de un trazado tras quitarle lo encimado y mide menos que esto es la esquina de otro trazado, no otra calle. */
const MIN_PIECE_M = 30;
/** La grilla para buscar trazados cerca: con pasos de STEP_M, un tramo a menos de SAME_STREET_M tiene una punta en la celda o en una vecina. */
const CELL_M = SAME_STREET_M + STEP_M + 2;
const M_PER_DEG = 111_320;

type XY = [number, number];

const at = (stop: Stop): LatLngTuple => [stop.lat, stop.lng];

/** Los desvíos de estos avisos curados como desvíos para dibujar: uno por desvío del aviso, con los sentidos de sus líneas que se saltan algún paradero. */
export function noticeDetoursToDraw(notices: readonly ServiceNotice[], routes: readonly Route[]): DetourToDraw[] {
  const out: DetourToDraw[] = [];
  for (const notice of notices) {
    notice.detours.forEach((detour, index) => {
      const skipped = new Set(detour.skippedStops);
      const lines: DetourLineToDraw[] = [];
      for (const route of routes) {
        for (const direction of route.directions ?? []) {
          if (!visorServiceNames(route.code, direction).some((name) => detour.lines.includes(name))) continue;
          const stopIds = direction.stops.filter((s) => skipped.has(s.id)).map((s) => s.id);
          if (stopIds.length > 0) lines.push({ routeId: route.id, directionId: direction.directionId, stopIds, fromStopId: null, toStopId: null });
        }
      }
      if (lines.length > 0) out.push({ id: `${notice.id}#${index}`, lines, paths: [], endedAt: null });
    });
  }
  return out;
}

const shows = (view: DetourView, line: DetourLineToDraw): boolean =>
  view.kind === 'all'
    ? true
    : view.kind === 'route'
      ? line.routeId === view.routeId && (view.directionId == null || line.directionId === view.directionId)
      : line.stopIds.includes(view.stopId);

/**
 * Los desvíos que siguen, dibujados para lo que se está mirando; los que no
 * tocan lo mirado no salen. Las puntas son las que dice la ficha que se mira:
 * en la de una línea, las de cada sentido; en las de avisos y de paradero, las
 * del tramo. Cada sentido se dibuja desde la punta donde lo deja hasta la
 * punta donde lo retoma si son esas, y si no, desde o hasta su paradero
 * saltado de ese lado: las puntas propias de una línea (a veces a cientos de
 * metros, donde se la vio pasar por última vez) llenaban el mapa de trazos
 * inciertos en un tramo de 27 líneas.
 */
export function detourDrawings(detours: readonly DetourToDraw[], routes: readonly Route[], view: DetourView): DetourDrawing[] {
  const byId = new Map(routes.map((r) => [r.id, r] as const));
  const out: DetourDrawing[] = [];
  for (const detour of detours) {
    if (detour.endedAt != null) continue;
    const lines = detour.lines.filter((line) => shows(view, line));
    if (lines.length === 0) continue;
    const sectionEnds = view.kind === 'route' ? null : new Set([detour.fromStopId, detour.toStopId].filter((id): id is string => !!id));
    // Por par de puntas, una vez, con cuántas líneas lo hacen.
    const stretches = new Map<string, { path: LatLngTuple[]; lines: number }>();
    const stops = new Map<string, LatLngTuple>();
    const ends = new Map<string, LatLngTuple>();
    for (const line of lines) {
      const direction = byId.get(line.routeId)?.directions?.find((d) => d.directionId === line.directionId);
      if (!direction) continue;
      const byStop = new Map(direction.stops.map((s) => [s.id, s] as const));
      const own = line.stopIds.flatMap((id) => byStop.get(id) ?? []);
      for (const stop of own) stops.set(stop.id, at(stop));
      const endOf = (id: string | null) => (id && (!sectionEnds || sectionEnds.has(id)) && byStop.get(id)) || null;
      const from = endOf(line.fromStopId);
      const to = endOf(line.toStopId);
      if (from) ends.set(from.id, at(from));
      if (to) ends.set(to.id, at(to));
      const start = from ?? own[0];
      const end = to ?? own[own.length - 1];
      if (!start || !end || start.id === end.id) continue;
      const key = `${start.id}>${end.id}`;
      const known = stretches.get(key);
      if (known) known.lines += 1;
      else stretches.set(key, { path: cutBetween(direction.path, at(start), at(end)), lines: 1 });
    }
    const shown = new Set(lines.map((l) => `${l.routeId}#${l.directionId}`));
    const streets = detour.paths
      .filter((path) => path.lines.some((l) => shown.has(`${l.routeId}#${l.directionId}`)))
      .map((path) => path.points.map(([lat, lng]): LatLngTuple => [lat, lng]));
    if (stretches.size === 0 && streets.length === 0 && stops.size === 0) continue;
    // El de más líneas primero (a igualdad, el más largo): los demás le agregan lo suyo.
    const ordered = [...stretches.values()].sort((a, b) => b.lines - a.lines || pathMeters(b.path) - pathMeters(a.path));
    const skipped = withoutOverlap(ordered.map((s) => s.path));
    const endPoints = [...ends].filter(([id]) => !stops.has(id)).map(([, p]) => p);
    const feria: DetourFeria | null = detour.feria
      ? {
          id: detour.feria.id,
          path: detour.feria.path && detour.feria.path.length > 1 ? detour.feria.path.map(([lat, lng]): LatLngTuple => [lat, lng]) : null,
          point: [detour.feria.lat, detour.feria.lng],
        }
      : null;
    const noticeLines = (detour.notice?.lines ?? []).filter((line) => line.length > 1).map((line) => line.map(([lat, lng]): LatLngTuple => [lat, lng]));
    const noticePoints = (detour.notice?.points ?? []).map(([lat, lng]): LatLngTuple => [lat, lng]);
    const notice: DetourNotice | null =
      detour.notice && (noticeLines.length > 0 || noticePoints.length > 0) ? { id: detour.notice.id, points: noticePoints, lines: noticeLines } : null;
    out.push({
      id: detour.id,
      skipped,
      streets,
      stops: [...stops.values()],
      ends: endPoints,
      feria,
      notice,
      bounds: [
        ...ordered.flatMap((s) => s.path),
        ...streets.flat(),
        ...stops.values(),
        ...endPoints,
        ...(feria ? (feria.path ?? [feria.point]) : []),
      ],
    });
  }
  return out;
}

/**
 * Un corte avisado dibujado solo, sin un desvío del GPS junto a él (con la
 * ficha de avisos, la de una línea que pasa por él o la de un paradero
 * cerca): sus calles y sus lugares, y el encuadre en ellos. Sin lugar, nada.
 */
export function noticeDrawing(notice: NonNullable<DetourToDraw['notice']>): DetourDrawing | null {
  const lines = notice.lines.filter((line) => line.length > 1).map((line) => line.map(([lat, lng]): LatLngTuple => [lat, lng]));
  const points = notice.points.map(([lat, lng]): LatLngTuple => [lat, lng]);
  if (lines.length === 0 && points.length === 0) return null;
  return {
    id: `aviso:${notice.id}`,
    skipped: [],
    streets: [],
    stops: [],
    ends: [],
    feria: null,
    notice: { id: notice.id, points, lines },
    bounds: [...lines.flat(), ...points],
  };
}

/**
 * El trazado entre dos paraderos, cortado donde cada uno cae sobre él (su
 * proyección, el segundo después del primero). Cortar en el vértice más
 * cercano, con vértices a 100 m en una calle recta, dejaba una cola hacia
 * atrás antes de la punta.
 */
export function cutBetween(path: readonly LatLngTuple[], from: LatLngTuple, to: LatLngTuple): LatLngTuple[] {
  if (path.length < 2) return [from, to];
  const k = Math.cos((from[0] * Math.PI) / 180) * M_PER_DEG;
  const xy = ([lat, lng]: LatLngTuple): XY => [lng * k, lat * M_PER_DEG];
  const planar = path.map(xy);
  /** El punto del trazado más cerca de p, desde el segmento `first` (y en él, desde `minT`). */
  const project = (p: LatLngTuple, first = 0, minT = 0) => {
    const q = xy(p);
    let best = { i: first, t: minT, d: Infinity };
    for (let i = first; i < planar.length - 1; i++) {
      const [a, b] = [planar[i], planar[i + 1]];
      const vx = b[0] - a[0];
      const vy = b[1] - a[1];
      const lo = i === first ? minT : 0;
      const t = Math.max(lo, Math.min(1, ((q[0] - a[0]) * vx + (q[1] - a[1]) * vy) / (vx * vx + vy * vy || 1)));
      const d = Math.hypot(q[0] - a[0] - t * vx, q[1] - a[1] - t * vy);
      if (d < best.d) best = { i, t, d };
    }
    return best;
  };
  const point = ({ i, t }: { i: number; t: number }): LatLngTuple => [
    path[i][0] + (path[i + 1][0] - path[i][0]) * t,
    path[i][1] + (path[i + 1][1] - path[i][1]) * t,
  ];
  const a = project(from);
  const b = project(to, a.i, a.t);
  return [point(a), ...path.slice(a.i + 1, b.i + 1).map(([lat, lng]): LatLngTuple => [lat, lng]), point(b)];
}

function pathMeters(path: readonly LatLngTuple[]): number {
  let meters = 0;
  for (let i = 1; i < path.length; i++) meters += distanceMeters([path[i - 1][0], path[i - 1][1]], [path[i][0], path[i][1]]);
  return meters;
}

/**
 * Los trazados sin repetir lo ya dibujado: el primero entero y, de los demás,
 * los trozos que no van a menos de SAME_STREET_M de uno anterior, con el punto
 * de antes y el de después para que empalmen. Un trozo de menos de
 * MIN_PIECE_M no se dibuja.
 */
export function withoutOverlap(paths: readonly (readonly LatLngTuple[])[]): LatLngTuple[][] {
  const first = paths.find((p) => p.length >= 2);
  if (!first) return [];
  const k = Math.cos((first[0][0] * Math.PI) / 180) * M_PER_DEG;
  const xy = ([lat, lng]: LatLngTuple): XY => [lng * k, lat * M_PER_DEG];
  // Los tramos ya dibujados, por celda de la grilla.
  const grid = new Map<string, [XY, XY][]>();
  const cell = (p: XY) => [Math.floor(p[0] / CELL_M), Math.floor(p[1] / CELL_M)];
  const near = (p: XY): boolean => {
    const [cx, cy] = cell(p);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (const [a, b] of grid.get(`${cx + dx},${cy + dy}`) ?? []) if (segmentMeters(p, a, b) < SAME_STREET_M) return true;
      }
    }
    return false;
  };
  const out: LatLngTuple[][] = [];
  for (const path of paths) {
    if (path.length < 2) continue;
    const points = densifyPath(path.map(([lat, lng]): [number, number] => [lat, lng]), STEP_M) as LatLngTuple[];
    const planar = points.map(xy);
    const covered = planar.map(near);
    if (!covered.some(Boolean)) {
      // Nada encima: el trazado tal cual, sin los puntos agregados.
      out.push(path.map(([lat, lng]): LatLngTuple => [lat, lng]));
    } else {
      let piece: LatLngTuple[] = [];
      const flush = () => {
        if (piece.length >= 2 && pathMeters(piece) >= MIN_PIECE_M) out.push(piece);
        piece = [];
      };
      for (let i = 0; i < points.length; i++) {
        if (!covered[i]) {
          if (piece.length === 0 && i > 0) piece.push(points[i - 1]);
          piece.push(points[i]);
        } else if (piece.length > 0) {
          piece.push(points[i]);
          flush();
        }
      }
      flush();
    }
    for (let i = 1; i < planar.length; i++) {
      const segment: [XY, XY] = [planar[i - 1], planar[i]];
      for (const key of new Set([cell(planar[i - 1]).join(','), cell(planar[i]).join(',')])) {
        const list = grid.get(key);
        if (list) list.push(segment);
        else grid.set(key, [segment]);
      }
    }
  }
  return out;
}

function segmentMeters(p: XY, a: XY, b: XY): number {
  const vx = b[0] - a[0];
  const vy = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * vx + (p[1] - a[1]) * vy) / (vx * vx + vy * vy || 1)));
  return Math.hypot(p[0] - a[0] - t * vx, p[1] - a[1] - t * vy);
}
