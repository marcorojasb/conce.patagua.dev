import { describe, expect, it } from 'vitest';
import { GTFS_BUS_ROUTES } from '@/data/gtfs-bus-routes.generated';
import { STOP_SERVICE_WINDOWS } from '@/data/gtfs-stop-services.generated';
import { GTFS_STOPS } from '@/data/gtfs-stops.generated';
import { STOP_LINE_ADDITIONS } from '@/data/stop-line-additions';

const stopIds = new Set(GTFS_STOPS.map((stop) => stop.id));
const directionOf = (ref: string, directionId: number) =>
  GTFS_BUS_ROUTES.find((route) => route.ref === ref)?.directions?.find((d) => d.directionId === directionId);

describe('líneas que paran donde el GTFS no las trae', () => {
  it('cada entrada nombra un paradero, un recorrido y un sentido del feed, sin repetir', () => {
    const seen = new Set<string>();
    for (const [stop, ref, directionId] of STOP_LINE_ADDITIONS) {
      expect(stopIds.has(`gtfs-stop-${stop}`), `paradero ${stop}`).toBe(true);
      expect(directionOf(ref, directionId), `${ref} sentido ${directionId}`).toBeDefined();
      const key = `${stop}|${ref}|${directionId}`;
      expect(seen.has(key), `repetida: ${key}`).toBe(false);
      seen.add(key);
    }
  });

  it('el sync las pone en la lista del sentido y las marca como sumadas', () => {
    for (const [stop, ref, directionId] of STOP_LINE_ADDITIONS) {
      const direction = directionOf(ref, directionId)!;
      const id = `gtfs-stop-${stop}`;
      expect(direction.stopIds, `${ref} sentido ${directionId}`).toContain(id);
      expect(direction.extraStopIds, `${ref} sentido ${directionId}`).toContain(id);
    }
  });

  it('solo marca como sumados los de la lista, y nunca un extremo del recorrido', () => {
    const listed = new Set(STOP_LINE_ADDITIONS.map(([stop, ref, d]) => `${stop}|${ref}|${d}`));
    for (const route of GTFS_BUS_ROUTES) {
      for (const direction of route.directions ?? []) {
        for (const id of direction.extraStopIds ?? []) {
          expect(listed.has(`${id.replace('gtfs-stop-', '')}|${route.ref}|${direction.directionId}`)).toBe(true);
          const at = direction.stopIds.indexOf(id);
          expect(at, `${id} en ${route.ref}`).toBeGreaterThan(0);
          expect(at, `${id} en ${route.ref}`).toBeLessThan(direction.stopIds.length - 1);
        }
      }
    }
  });

  it('les estima el horario entre el paradero anterior y el siguiente', () => {
    // Colón esq. Manuel Montt (02A hacia Mirador del Pacífico): entre Colón esq.
    // Iquique y el que sigue, a un minuto de cada uno.
    const route = GTFS_BUS_ROUTES.find((r) => r.ref === '02AD')!;
    const direction = route.directions!.find((d) => d.directionId === 0)!;
    const at = direction.stopIds.indexOf('gtfs-stop-38547');
    const monday = (id: string) =>
      (STOP_SERVICE_WINDOWS[id] ?? []).find(([r, headsign, day]) => r === route.id && headsign === direction.headsign && day === 0);
    const [before, here, after] = [-1, 0, 1].map((k) => monday(direction.stopIds[at + k]));
    expect(here).toBeDefined();
    expect(here![3]).toBeGreaterThanOrEqual(before![3]);
    expect(here![3]).toBeLessThanOrEqual(after![3]);
    expect(here![6]).toBe(before![6]);
  });
});
