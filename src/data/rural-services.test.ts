import { describe, expect, it } from 'vitest';
import { RURAL_PLACES, RURAL_SERVICES, ruralServiceBounds } from '@/data/rural-services';
import { RURAL_SEGMENTS } from '@/data/rural-routes.generated';

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

describe('rural services', () => {
  it('has unique codes and route ids', () => {
    const codes = RURAL_SERVICES.map((s) => s.code);
    expect(new Set(codes).size).toBe(codes.length);
    const routes = RURAL_SERVICES.flatMap((s) => s.routes.map((r) => r.id));
    expect(new Set(routes).size).toBe(routes.length);
    for (const service of RURAL_SERVICES) {
      for (const route of service.routes) expect(route.id.startsWith(service.code)).toBe(true);
    }
  });

  it('only names places that exist, and cites OSM for every located one', () => {
    for (const service of RURAL_SERVICES) {
      for (const route of service.routes) {
        for (const id of route.places) expect(RURAL_PLACES[id], `${route.id}: ${id}`).toBeDefined();
        for (const fare of route.fares) {
          expect(RURAL_PLACES[fare.from], `${route.id}: ${fare.from}`).toBeDefined();
          expect(RURAL_PLACES[fare.to], `${route.id}: ${fare.to}`).toBeDefined();
          expect(fare.clp).toBeGreaterThan(0);
        }
      }
    }
    for (const [id, place] of Object.entries(RURAL_PLACES)) {
      if (!place.at) continue;
      expect(place.osm, id).toMatch(/^(node|way)\/\d+$/);
      // Provincia de Concepción, con holgura.
      expect(place.at[0], id).toBeGreaterThan(-37.5);
      expect(place.at[0], id).toBeLessThan(-36.5);
      expect(place.at[1], id).toBeGreaterThan(-73.3);
      expect(place.at[1], id).toBeLessThan(-72.4);
    }
  });

  it('has departures in order, in HH:MM, every route running some day', () => {
    for (const service of RURAL_SERVICES) {
      for (const route of service.routes) {
        for (const list of [route.outbound, route.inbound]) {
          expect(list.length, route.id).toBeGreaterThan(0);
          for (const entry of list) {
            expect(entry.days.length).toBeGreaterThan(0);
            for (const t of entry.times) expect(t, route.id).toMatch(TIME);
            expect([...entry.times].sort()).toEqual(entry.times);
          }
        }
      }
    }
  });

  it('never stores the name of an operator that is a natural person', () => {
    // Como los comercios de BusApp: «persona natural» y el decreto, nunca el nombre.
    for (const service of RURAL_SERVICES) {
      if (service.operator.kind === 'person') expect(Object.keys(service.operator)).toEqual(['kind']);
      else expect(service.operator.name).toMatch(/\b(Ltda\.|EIRL|SpA|S\.A\.)$/);
    }
    const text = JSON.stringify(RURAL_SERVICES);
    expect(text).not.toMatch(/Hualpensan|San Agustín/);
  });

  it('has a drawn trace for every route, each stretch of road once', () => {
    const routeIds = new Set(RURAL_SERVICES.flatMap((s) => s.routes.map((r) => r.id)));
    const drawn = new Set(RURAL_SEGMENTS.flatMap((s) => s.routes));
    for (const id of routeIds) expect(drawn.has(id), id).toBe(true);
    const edges = new Set<string>();
    for (const segment of RURAL_SEGMENTS) {
      expect(segment.line.length).toBeGreaterThan(1);
      expect(segment.routes.length).toBeGreaterThan(0);
      for (const id of segment.routes) expect(routeIds.has(id), id).toBe(true);
      for (let i = 1; i < segment.line.length; i++) {
        const [a, b] = [segment.line[i - 1].join(), segment.line[i].join()].sort();
        expect(edges.has(`${a}|${b}`), `${a}|${b}`).toBe(false);
        edges.add(`${a}|${b}`);
      }
    }
  });

  it('frames each service from its located places', () => {
    for (const service of RURAL_SERVICES) {
      const [[south, west], [north, east]] = ruralServiceBounds(service);
      expect(north).toBeGreaterThan(south);
      expect(east).toBeGreaterThan(west);
    }
  });
});
