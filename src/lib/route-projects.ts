// Qué tramos futuros (src/data/future-projects.ts) tocan una línea de hoy: la
// ficha de la línea los muestra en «En proyecto» y la del proyecto, las líneas
// que hoy van por ahí. Primero se miran los encuadres, que van con los textos;
// solo si el de la línea se cruza con el de un proyecto se pide la geometría,
// que vive en su propio chunk. Así abrir una línea lejos de todo proyecto no lo
// baja.
//
// La regla es la misma para todo proyecto y toda línea, sin listas a mano:
// - «por su recorrido» (`via`): la línea andaría por la obra (el tren por la
//   vía, las micros y los interurbanos por el camino) y al menos el 30 % del
//   trazado del proyecto queda a 150 m o menos de ella;
// - «sigue desde» (`extends`): un servicio nuevo del mismo medio arranca a
//   150 m o menos de una cabecera de la línea (la L2 y su extensión a Lota);
// - «en paralelo» (`parallel`): un servicio nuevo de otro medio (un tren, un
//   bus) va junto a la línea en el mismo 30 %: cambia el viaje de quien hoy lo
//   hace en micro. Una obra para otro medio (un corredor de buses junto a la
//   vía del tren) no le cambia nada a la línea y no sale.

import type { FutureProject, FutureProjectMode } from '@/data/future-projects';
import type { FutureProjectGeometry } from '@/data/future-projects-geometry';
import { distanceMeters, type LatLng } from '@/lib/geo';
import { routeMode, type RouteMode } from '@/lib/route-labels';
import type { LatLngTuple, Route } from '@/types/transport';

/** A cuánto de la línea cuenta un punto del proyecto como «junto a ella». */
export const PROJECT_NEAR_METERS = 150;
/** Qué parte del trazado del proyecto tiene que ir junto a la línea. */
export const PROJECT_SHARE_MIN = 0.3;
/** Cada cuánto se mide el trazado del proyecto. */
const SAMPLE_METERS = 25;

export type ProjectRelation = 'via' | 'extends' | 'parallel';

export interface RouteProjectLink {
  projectId: string;
  routeId: string;
  relation: ProjectRelation;
  /** Kilómetros del proyecto a PROJECT_NEAR_METERS o menos de la línea. */
  km: number;
  /** `extends`: el paradero de la cabecera donde arranca el proyecto, si hay uno cerca. */
  from?: string;
}

/** Qué medios andarían por la obra: el tren por la vía; las micros y los interurbanos por el camino. */
const RUNS_ON: Record<FutureProjectMode, readonly RouteMode[]> = {
  tren: ['biotren'],
  corredor: ['micro', 'interurbano'],
  vialidad: ['micro', 'interurbano'],
  bus: ['micro', 'interurbano'],
};

/** Un servicio nuevo importa también a quien hoy hace ese viaje en otra cosa; una obra, solo a quien pasa por ella. */
const NEW_SERVICE: Record<FutureProjectMode, boolean> = { tren: true, bus: true, corredor: false, vialidad: false };

interface Box {
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
}

// 150 m en grados, holgados para la latitud del Gran Concepción (cos 37° ≈ 0,8).
const PAD_LAT = PROJECT_NEAR_METERS / 111_320;
const PAD_LNG = PROJECT_NEAR_METERS / (111_320 * 0.79);

function boxOf(points: readonly LatLngTuple[]): Box {
  const box = { minLat: Infinity, maxLat: -Infinity, minLng: Infinity, maxLng: -Infinity };
  for (const [lat, lng] of points) {
    if (lat < box.minLat) box.minLat = lat;
    if (lat > box.maxLat) box.maxLat = lat;
    if (lng < box.minLng) box.minLng = lng;
    if (lng > box.maxLng) box.maxLng = lng;
  }
  return box;
}

function padded(box: Box): Box {
  return { minLat: box.minLat - PAD_LAT, maxLat: box.maxLat + PAD_LAT, minLng: box.minLng - PAD_LNG, maxLng: box.maxLng + PAD_LNG };
}

function overlaps(a: Box, b: Box): boolean {
  return a.minLat <= b.maxLat && b.minLat <= a.maxLat && a.minLng <= b.maxLng && b.minLng <= a.maxLng;
}

function projectBox(project: FutureProject): Box {
  const [[south, west], [north, east]] = project.bounds;
  return { minLat: south, maxLat: north, minLng: west, maxLng: east };
}

/** Los trazados de la línea por sentido (el `path` junta ida y regreso con un salto entre ellos). */
function routePaths(route: Route): LatLngTuple[][] {
  const byDirection = (route.directions ?? []).map((direction) => direction.path).filter((path) => path.length > 1);
  return byDirection.length > 0 ? byDirection : route.path.length > 1 ? [route.path] : [];
}

const routeBoxes = new WeakMap<Route, Box | null>();

function routeBox(route: Route): Box | null {
  let box = routeBoxes.get(route);
  if (box === undefined) {
    const paths = routePaths(route);
    box = paths.length > 0 ? padded(boxOf(paths.flat())) : null;
    routeBoxes.set(route, box);
  }
  return box;
}

/** Los proyectos cuyo encuadre se cruza con el de la línea, sin mirar su geometría. */
export function projectsNearRoute(route: Route, projects: readonly FutureProject[]): FutureProject[] {
  const box = routeBox(route);
  if (!box) return [];
  return projects.filter((project) => overlaps(box, projectBox(project)));
}

/** Las líneas cuyo encuadre se cruza con el del proyecto. */
export function routesNearProject(project: FutureProject, routes: readonly Route[]): Route[] {
  const box = projectBox(project);
  return routes.filter((route) => {
    const own = routeBox(route);
    return own !== null && overlaps(own, box);
  });
}

type Segment = readonly [LatLng, LatLng];

/** Los tramos de la línea que pasan por la caja (con su holgura): los demás no pueden quedar a 150 m. */
function segmentsIn(paths: readonly LatLngTuple[][], box: Box): Segment[] {
  const out: Segment[] = [];
  for (const path of paths) {
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1];
      const b = path[i];
      if (
        Math.max(a[0], b[0]) >= box.minLat &&
        Math.min(a[0], b[0]) <= box.maxLat &&
        Math.max(a[1], b[1]) >= box.minLng &&
        Math.min(a[1], b[1]) <= box.maxLng
      ) {
        out.push([a, b]);
      }
    }
  }
  return out;
}

const M_PER_DEG = 111_320;

/** ¿Queda el punto a `meters` o menos de algún tramo? Plano local, como distanceToPathMeters en geo.ts. */
function nearAny(point: LatLng, segments: readonly Segment[], meters: number): boolean {
  const cos = Math.cos(point[0] * (Math.PI / 180));
  const limit = meters * meters;
  for (const [a, b] of segments) {
    const ax = (a[1] - point[1]) * M_PER_DEG * cos;
    const ay = (a[0] - point[0]) * M_PER_DEG;
    const vx = (b[1] - a[1]) * M_PER_DEG * cos;
    const vy = (b[0] - a[0]) * M_PER_DEG;
    const t = Math.max(0, Math.min(1, -(ax * vx + ay * vy) / (vx * vx + vy * vy || 1)));
    const dx = ax + t * vx;
    const dy = ay + t * vy;
    if (dx * dx + dy * dy <= limit) return true;
  }
  return false;
}

/** Largo del proyecto y cuánto de él queda junto a la línea, en metros, midiendo cada SAMPLE_METERS. */
function sharedLength(lines: readonly LatLngTuple[][], segments: readonly Segment[]): { total: number; near: number } {
  let total = 0;
  let near = 0;
  for (const line of lines) {
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1];
      const b = line[i];
      const length = distanceMeters(a, b);
      const steps = Math.max(1, Math.ceil(length / SAMPLE_METERS));
      for (let j = 0; j < steps; j++) {
        // El medio de cada pedazo representa su largo.
        const t = (j + 0.5) / steps;
        const point: LatLng = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
        if (nearAny(point, segments, PROJECT_NEAR_METERS)) near += length / steps;
      }
      total += length;
    }
  }
  return { total, near };
}

/** El paradero de la línea más cerca de la cabecera `end` (a 300 m o menos), para decir desde dónde sigue. */
function stopNameAt(route: Route, end: LatLng): string | undefined {
  let best: { name: string; meters: number } | null = null;
  for (const stop of route.stops) {
    const meters = distanceMeters(end, [stop.lat, stop.lng]);
    if (meters <= 2 * PROJECT_NEAR_METERS && (!best || meters < best.meters)) best = { name: stop.name, meters };
  }
  return best?.name;
}

/** Cómo toca el proyecto a la línea, o null si no la toca. */
export function linkRouteProject(route: Route, project: FutureProject, geometry: FutureProjectGeometry): RouteProjectLink | null {
  const lines = geometry.lines.filter((line) => line.length > 1);
  if (lines.length === 0) return null;
  const paths = routePaths(route);
  if (paths.length === 0) return null;
  const segments = segmentsIn(paths, padded(boxOf(lines.flat())));
  if (segments.length === 0) return null;

  const mode = routeMode(route);
  const runsOn = RUNS_ON[project.mode].includes(mode);
  const service = NEW_SERVICE[project.mode];
  const { total, near } = sharedLength(lines, segments);
  const km = Math.round(near / 100) / 10;
  const base = { projectId: project.id, routeId: route.id, km };

  if (total > 0 && near / total >= PROJECT_SHARE_MIN) {
    if (runsOn) return { ...base, relation: 'via' };
    return service ? { ...base, relation: 'parallel' } : null;
  }
  if (!runsOn || !service) return null;
  // Un servicio del mismo medio que arranca en una cabecera de la línea la sigue.
  const termini = paths.flatMap((path) => [path[0], path[path.length - 1]]);
  for (const line of lines) {
    for (const end of [line[0], line[line.length - 1]]) {
      const terminus = termini.find((point) => distanceMeters(point, end) <= PROJECT_NEAR_METERS);
      if (terminus) return { ...base, relation: 'extends', from: stopNameAt(route, terminus) };
    }
  }
  return null;
}

const RELATION_ORDER: Record<ProjectRelation, number> = { via: 0, extends: 1, parallel: 2 };

/** Los proyectos que tocan la línea: primero los que van por su recorrido, después los que la siguen y los paralelos. */
export function routeProjectLinks(
  route: Route,
  projects: readonly FutureProject[],
  geometry: Readonly<Record<string, FutureProjectGeometry>>,
): RouteProjectLink[] {
  return projects
    .flatMap((project) => {
      const own = geometry[project.id];
      const link = own ? linkRouteProject(route, project, own) : null;
      return link ? [link] : [];
    })
    .sort((a, b) => RELATION_ORDER[a.relation] - RELATION_ORDER[b.relation] || b.km - a.km);
}

/**
 * Las líneas de hoy que toca el proyecto: primero las que van por él, las que
 * siguen y las paralelas; dentro, las que comparten más kilómetros enteros y,
 * a la par, por código («302» antes que «304»).
 */
export function projectRouteLinks(project: FutureProject, routes: readonly Route[], geometry: FutureProjectGeometry): RouteProjectLink[] {
  return routesNearProject(project, routes)
    .flatMap((route) => {
      const link = linkRouteProject(route, project, geometry);
      return link ? [{ link, code: route.code }] : [];
    })
    .sort(
      (a, b) =>
        RELATION_ORDER[a.link.relation] - RELATION_ORDER[b.link.relation] ||
        Math.round(b.link.km) - Math.round(a.link.km) ||
        a.code.localeCompare(b.code, 'es', { numeric: true }),
    )
    .map(({ link }) => link);
}

/** Lo que dice la fila: «en 14,2 km de su recorrido», «sigue desde Coronel», «4,8 km en paralelo». */
export function relationText(link: RouteProjectLink): string {
  const km = `${link.km.toLocaleString('es-CL', { maximumFractionDigits: 1 })} km`;
  switch (link.relation) {
    case 'via':
      return `en ${km} de su recorrido`;
    case 'extends':
      return link.from ? `sigue desde ${link.from}` : 'sigue desde su cabecera';
    case 'parallel':
      return `${km} en paralelo`;
  }
}
