import { describe, expect, it } from 'vitest';
import { FUTURE_PROJECTS } from '@/data/future-projects';
import { FUTURE_PROJECT_GEOMETRY } from '@/data/future-projects-geometry';
import { ARTICLES } from '@/wiki/articles';
import type { LatLngTuple } from '@/types/transport';

// Caja del Gran Concepción (la misma de los puntos A/B en view-state.ts).
const REGION = { minLat: -37.6, maxLat: -36.3, minLng: -73.6, maxLng: -72.5 };
const DATE = /^\d{4}-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?$/;

const inRegion = ([lat, lng]: LatLngTuple) =>
  lat >= REGION.minLat && lat <= REGION.maxLat && lng >= REGION.minLng && lng <= REGION.maxLng;

function isHttps(href: string): boolean {
  try {
    return new URL(href).protocol === 'https:';
  } catch {
    return false;
  }
}

describe('FUTURE_PROJECTS', () => {
  it('ids únicos, en kebab', () => {
    const ids = FUTURE_PROJECTS.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });

  it.each(FUTURE_PROJECTS.map((p) => [p.id, p] as const))('%s: respaldo oficial, fuentes y textos', (_, project) => {
    expect(['acto', 'documento']).toContain(project.backing);
    expect(isHttps(project.act.href), project.act.href).toBe(true);
    expect(project.act.label.trim()).not.toBe('');
    expect(project.act.date).toMatch(DATE);
    if (project.act.accessed) expect(project.act.date, project.act.href).toBe(project.checkedAt);
    expect(project.checkedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const dated = project.sources.filter((s) => isHttps(s.href) && DATE.test(s.date));
    expect(dated.length).toBeGreaterThan(0);
    const all = [...project.sources, ...(project.investment ? [project.investment.source] : []), ...project.milestones.flatMap((m) => m.sources)];
    for (const source of all) {
      expect(isHttps(source.href), source.href).toBe(true);
      expect(source.date, source.href).toMatch(DATE);
      // Nada fechado después de la verificación; una fecha de consulta es la de la verificación.
      expect(source.date <= project.checkedAt, `${source.href} después de checkedAt`).toBe(true);
      if (source.accessed) expect(source.date, source.href).toBe(project.checkedAt);
    }
    expect(project.act.date <= project.checkedAt).toBe(true);
    expect(project.statusLabel.trim()).not.toBe('');
    expect(project.backingAbout.trim()).not.toBe('');
    expect(project.precisionAbout.trim()).not.toBe('');
    // La ficha: etapas hasta el servicio, una sola en curso, y la tira con al menos sus dos puntas.
    expect(project.stages.length).toBeGreaterThanOrEqual(2);
    expect(project.stages.length).toBeLessThanOrEqual(5);
    expect(project.stages.filter((stage) => stage.state === 'now')).toHaveLength(1);
    expect(project.line.stops.length).toBeGreaterThanOrEqual(2);
    for (const milestone of project.milestones) {
      expect(milestone.when, milestone.title).toMatch(/^\d{4}(-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?)?$/);
      expect(milestone.sources.length, milestone.title).toBeGreaterThan(0);
    }
  });

  it.each(FUTURE_PROJECTS.map((p) => [p.id, p] as const))('%s: geometría en el Gran Concepción y dentro de su encuadre', (_, project) => {
    const geometry = FUTURE_PROJECT_GEOMETRY[project.id];
    expect(geometry, `sin geometría para ${project.id}`).toBeDefined();
    expect(geometry.lines.some((line) => line.length >= 2)).toBe(true);
    const [[south, west], [north, east]] = project.bounds;
    // "Centrar en el mapa" y los enlaces vuelan a estos bounds: también dentro de la región.
    expect(inRegion(project.bounds[0]) && inRegion(project.bounds[1]), `bounds de ${project.id}`).toBe(true);
    expect(south).toBeLessThan(north);
    expect(west).toBeLessThan(east);
    const points = [...geometry.lines.flat(), ...geometry.stations.map((s) => s.at)];
    for (const point of points) {
      expect(inRegion(point), `${point} fuera del Gran Concepción`).toBe(true);
      const [lat, lng] = point;
      expect(lat >= south && lat <= north && lng >= west && lng <= east, `${point} fuera de bounds`).toBe(true);
    }
    for (const station of geometry.stations) expect(station.source.trim()).not.toBe('');
  });

  it('no hay geometría de proyectos que no existen', () => {
    const ids = new Set(FUTURE_PROJECTS.map((p) => p.id));
    for (const id of Object.keys(FUTURE_PROJECT_GEOMETRY)) expect(ids.has(id), id).toBe(true);
  });

  it('el wikiSlug, si viene, es un artículo del wiki', () => {
    const slugs = new Set(ARTICLES.map((a) => a.slug));
    for (const project of FUTURE_PROJECTS) {
      if (project.wikiSlug) expect(slugs.has(project.wikiSlug), project.wikiSlug).toBe(true);
    }
  });
});
