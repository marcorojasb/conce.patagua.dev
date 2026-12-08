import { describe, expect, it } from 'vitest';
import { CORRIDOR_KM, CORRIDOR_SEGMENTS } from '@/data/interurban-corridors.generated';
import { CORRIDOR_BY_VARIANT, INTERURBAN_CORRIDORS, corridorBounds } from '@/data/interurban-corridors';
import { RURAL_SERVICE_BY_CODE } from '@/data/rural-services';
import { ARTICLES } from '@/wiki/articles';

const OSM_REF = /^(node|way)\/\d+$/;

type Pt = readonly [number, number];

/** Metros en un plano local (basta para «el trazado pasa por el punto»). */
function xy(p: Pt, lat0: number): [number, number] {
  return [p[1] * 111_320 * Math.cos((lat0 * Math.PI) / 180), p[0] * 111_320];
}

function meters(a: Pt, b: Pt): number {
  const [ax, ay] = xy(a, a[0]);
  const [bx, by] = xy(b, a[0]);
  return Math.hypot(ax - bx, ay - by);
}

/** Distancia del punto al trazado (a sus tramos, no solo a sus vértices: el trazado va simplificado). */
function toLine(p: Pt, lines: readonly (readonly Pt[])[]): number {
  const [px, py] = xy(p, p[0]);
  let best = Infinity;
  for (const line of lines) {
    for (let i = 1; i < line.length; i++) {
      const [ax, ay] = xy(line[i - 1], p[0]);
      const [bx, by] = xy(line[i], p[0]);
      const dx = bx - ax;
      const dy = by - ay;
      const t = dx === 0 && dy === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
      best = Math.min(best, Math.hypot(px - (ax + t * dx), py - (ay + t * dy)));
    }
  }
  return best;
}

describe('corredores interurbanos sin GTFS', () => {
  it('cada punto cita su nodo o vía de OpenStreetMap', () => {
    for (const c of INTERURBAN_CORRIDORS) {
      for (const place of [c.from, c.to, ...c.variants.flatMap((v) => v.via)]) {
        expect(place.osm, `${c.id} · ${place.name}`).toMatch(OSM_REF);
      }
    }
  });

  it('tiene artículo en el wiki, fuentes y buses rurales que existen', () => {
    const slugs = new Set(ARTICLES.map((a) => a.slug));
    for (const c of INTERURBAN_CORRIDORS) {
      expect(slugs.has(c.wikiSlug), c.wikiSlug).toBe(true);
      expect(c.sources.length, c.id).toBeGreaterThan(0);
      expect(c.operators.length, c.id).toBeGreaterThan(0);
      for (const code of c.ruralCodes ?? []) expect(RURAL_SERVICE_BY_CODE.has(code), code).toBe(true);
    }
  });

  it('el trazado generado tiene cada camino, sin caminos de más', () => {
    const variants = INTERURBAN_CORRIDORS.flatMap((c) => c.variants.map((v) => v.id)).sort();
    expect(Object.keys(CORRIDOR_KM).sort()).toEqual(variants);
    const drawn = new Set(CORRIDOR_SEGMENTS.flatMap((s) => s.variants));
    expect([...drawn].sort()).toEqual(variants);
    for (const id of drawn) expect(CORRIDOR_BY_VARIANT.has(id), id).toBe(true);
  });

  it('cada camino sale de donde se toma y llega al pueblo, con un largo creíble', () => {
    for (const c of INTERURBAN_CORRIDORS) {
      const crow = meters(c.from.at, c.to.at) / 1000;
      for (const v of c.variants) {
        const lines = CORRIDOR_SEGMENTS.filter((s) => s.variants.includes(v.id)).map((s) => s.line);
        const nearest = (target: Pt) => toLine(target, lines);
        // El trazado empieza y termina en el nodo de calle más cercano al punto.
        expect(nearest(c.from.at), `${v.id} salida`).toBeLessThan(300);
        expect(nearest(c.to.at), `${v.id} llegada`).toBeLessThan(300);
        for (const p of v.via) expect(nearest(p.at), `${v.id} · ${p.name}`).toBeLessThan(300);
        // Por los caminos es más largo que en línea recta, pero no el doble.
        expect(CORRIDOR_KM[v.id], v.id).toBeGreaterThan(crow);
        expect(CORRIDOR_KM[v.id], v.id).toBeLessThan(crow * 2);
      }
    }
  });

  it('el encuadre incluye la salida, los puntos de paso y la llegada', () => {
    for (const c of INTERURBAN_CORRIDORS) {
      const bounds = corridorBounds(c);
      expect(bounds[0]).toEqual(c.from.at);
      expect(bounds.at(-1)).toEqual(c.to.at);
      expect(bounds.length).toBe(2 + c.variants.reduce((n, v) => n + v.via.length, 0));
    }
  });
});
