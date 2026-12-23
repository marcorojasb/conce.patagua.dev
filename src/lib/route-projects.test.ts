import { beforeAll, describe, expect, it, vi } from 'vitest';
import * as routes from '@/data/routes';
import { FUTURE_PROJECT_BY_ID, FUTURE_PROJECTS, type FutureProject } from '@/data/future-projects';
import { FUTURE_PROJECT_GEOMETRY } from '@/data/future-projects-geometry';
import {
  linkRouteProject,
  projectRouteLinks,
  projectsNearRoute,
  relationText,
  routeProjectLinks,
  type RouteProjectLink,
} from '@/lib/route-projects';
import type { LatLngTuple, Route } from '@/types/transport';

beforeAll(async () => {
  await vi.waitFor(() => expect(routes.microRoutesReady).toBe(true), { timeout: 10_000 });
});

function route(code: string): Route {
  const found = routes.findRoute(code)?.route;
  if (!found) throw new Error(`No está la línea ${code}`);
  return found;
}

const linksOf = (code: string) => routeProjectLinks(route(code), FUTURE_PROJECTS, FUTURE_PROJECT_GEOMETRY);
const summary = (links: RouteProjectLink[]) => links.map((link) => `${link.projectId}:${link.relation}`);

describe('proyectos de la red de hoy', () => {
  it('la 302 y la 304 van por el corredor de la Ruta 160 y corren en paralelo al Biotrén a Lota', () => {
    for (const code of ['302', '304']) {
      expect(summary(linksOf(code)), code).toEqual(['corredor-ruta-160:via', 'biotren-extension-coronel-lota:parallel']);
    }
    const [corridor] = linksOf('302');
    // Todo el tramo licitado, de Daniel Belmar al acceso a Escuadrón.
    expect(corridor.km).toBeGreaterThan(13);
  });

  it('la extensión a Lota sigue a la L2 desde Coronel; el corredor de buses no es del tren', () => {
    const links = linksOf('L2');
    expect(summary(links)).toEqual(['biotren-extension-coronel-lota:extends']);
    expect(relationText(links[0])).toBe('sigue desde Coronel');
  });

  it('las micros que hacen un tramo de la Ruta 160 lo tienen por su recorrido, con sus km', () => {
    for (const code of ['23CH', '22RC', '20NF']) {
      const [link] = linksOf(code);
      expect(link?.relation, code).toBe('via');
      expect(link.km, code).toBeGreaterThan(4);
      expect(link.km, code).toBeLessThan(13);
    }
    // Las que solo la cruzan o la tocan en un trecho corto, no.
    for (const code of ['20TM', '22JO', '23BS']) expect(linksOf(code), code).toEqual([]);
  });

  it('la 10AN se cruza con un encuadre pero con ningún proyecto', () => {
    expect(projectsNearRoute(route('10AN'), FUTURE_PROJECTS).length).toBeGreaterThan(0);
    expect(linksOf('10AN')).toEqual([]);
  });

  it('la 30QE no se cruza con ningún encuadre: su ficha no pide la geometría', () => {
    expect(projectsNearRoute(route('30QE'), FUTURE_PROJECTS)).toEqual([]);
  });

  it('cada proyecto, sus líneas de hoy: primero las que van por él, a la par por código', () => {
    const codes = (id: string) =>
      projectRouteLinks(FUTURE_PROJECT_BY_ID.get(id)!, routes.ROUTES, FUTURE_PROJECT_GEOMETRY[id]).map(
        (link) => routes.ROUTES_BY_ID.get(link.routeId)!.code,
      );
    expect(codes('corredor-ruta-160')).toEqual(['302', '304', '23CH', '22RC', '20NF']);
    expect(codes('biotren-extension-coronel-lota')).toEqual(['L2', '302', '304']);
  });
});

describe('la regla, con trazados de ejemplo', () => {
  // Una recta de 1 km de oeste a este; un punto cada 100 m.
  const LAT = -36.9;
  const DEG_PER_M_LNG = 1 / (111_320 * Math.cos((LAT * Math.PI) / 180));
  const DEG_PER_M_LAT = 1 / 111_320;
  const east = (meters: number, northMeters = 0): LatLngTuple => [LAT + northMeters * DEG_PER_M_LAT, -73.1 + meters * DEG_PER_M_LNG];
  const line = (from: number, to: number, north = 0) =>
    Array.from({ length: Math.round((to - from) / 100) + 1 }, (_, i) => east(from + i * 100, north));

  const project = (mode: FutureProject['mode']): FutureProject => ({ ...FUTURE_PROJECTS[0], id: `ejemplo-${mode}`, mode, bounds: [east(0, -10), east(1000, 10)] });
  const geometry = { lines: [line(0, 1000)], stations: [] };
  const fake = (type: Route['type'], path: LatLngTuple[], stops: Route['stops'] = []): Route =>
    ({ ...route('302'), id: `ejemplo-${type}`, type, network: undefined, path, directions: undefined, stops }) as Route;

  it('por su recorrido desde el 30 % del proyecto a 150 m o menos', () => {
    // A 100 m de la obra, una línea cubre hasta 112 m más allá de donde termina.
    expect(linkRouteProject(fake('micro', line(-500, 200, 100)), project('corredor'), geometry)?.relation).toBe('via');
    expect(linkRouteProject(fake('micro', line(-500, 100, 100)), project('corredor'), geometry)).toBeNull();
    // A 200 m de la obra no pasa por ella.
    expect(linkRouteProject(fake('micro', line(-500, 1000, 200)), project('corredor'), geometry)).toBeNull();
  });

  it('una obra para otro medio no toca la línea; un servicio nuevo de otro medio va en paralelo', () => {
    const train = fake('biotren', line(0, 1000, 50));
    expect(linkRouteProject(train, project('corredor'), geometry)).toBeNull();
    expect(linkRouteProject(fake('micro', line(0, 1000, 50)), project('tren'), geometry)?.relation).toBe('parallel');
    expect(linkRouteProject(train, project('tren'), geometry)?.relation).toBe('via');
  });

  it('un servicio del mismo medio que arranca en una cabecera la sigue; una obra, no', () => {
    const stop = { id: 'x', name: 'Cabecera', lat: east(-80)[0], lng: east(-80)[1] } as Route['stops'][number];
    const train = fake('biotren', line(-3000, -100), [stop]);
    const link = linkRouteProject(train, project('tren'), geometry);
    expect(link?.relation).toBe('extends');
    expect(link && relationText(link)).toBe('sigue desde Cabecera');
    // A 300 m de la cabecera ya no la sigue.
    expect(linkRouteProject(fake('biotren', line(-3000, -300)), project('tren'), geometry)).toBeNull();
    expect(linkRouteProject(fake('micro', line(-3000, -100)), project('corredor'), geometry)).toBeNull();
  });
});
