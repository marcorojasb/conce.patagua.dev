import { beforeAll, describe, expect, it, vi } from 'vitest';
import * as routes from '@/data/routes';
import { gpsDetourPlaces, gpsSinceLabel, resolveGpsDetours, stopGpsDetours } from '@/lib/gps-detours';
import { parseGpsDetours } from '@/realtime/gps-detours';
import { gpsDetoursFixture } from '@/realtime/gps-detours.fixtures';

beforeAll(async () => {
  await vi.waitFor(() => expect(routes.microRoutesReady).toBe(true), { timeout: 10_000 });
});

// Un día sin avisos curados vigentes, y uno dentro del aviso del cerro La Virgen.
const MAY = Date.parse('2026-05-12T11:00:00-04:00');
const VIRGEN = Date.parse('2026-12-08T11:30:00-03:00');
const MIN = 60_000;
const items = (now: number) => parseGpsDetours(gpsDetoursFixture(now))!;
const directionStops = (routeId: string, directionId: 0 | 1) =>
  new Set(routes.ROUTES.find((r) => r.id === routeId)!.directions!.find((d) => d.directionId === directionId)!.stops.map((s) => s.id));

// El detector del recolector armó su red con el GTFS de la DTPR: en Penco
// (Las Magnolias) la 30B y la 50Y, y la 30E en dos paraderos de Bulgaria, se
// «saltaban» paraderos que el GTFS de Transapp ya no les pone. El visor los
// deja fuera porque no son de ese sentido.
describe('desvíos que ve el GPS', () => {
  it('lleva cada sentido a su línea del visor, con los paraderos de ese sentido', () => {
    const detours = resolveGpsDetours(items(MAY), routes.ROUTES, MAY);
    expect(detours.map((d) => d.code)).toEqual(['14U', '24F', '71Z', '30E']);
    expect(detours.find((d) => d.code === '30E')!.stopIds).toEqual(['gtfs-stop-37581']);
    expect(detours[0]).toMatchObject({ directionId: 1, micros: 4, stopIds: ['gtfs-stop-39600', 'gtfs-stop-37496', 'gtfs-stop-45064'] });
    expect(routes.ROUTES.find((r) => r.id === detours[0].routeId)!.code).toBe('14ZU');
    for (const d of detours) {
      const stops = directionStops(d.routeId, d.directionId);
      expect(d.stopIds.every((id) => stops.has(id))).toBe(true);
    }
  });

  it('un sentido con aviso curado vigente no repite el desvío del GPS', () => {
    // 14U y 24F bajan por Lientur: ya están en el aviso del cerro La Virgen.
    expect(resolveGpsDetours(items(VIRGEN), routes.ROUTES, VIRGEN).map((d) => d.code)).toEqual(['71Z', '30E']);
  });

  it('deja fuera líneas que el visor no tiene y paraderos que no son de ese sentido', () => {
    const raw = gpsDetoursFixture(MAY);
    raw.detours = [
      { ...raw.detours[0], route: 'NO-EXISTE' },
      { ...raw.detours[0], stops: ['99999999'] },
      { ...raw.detours[0], stops: ['99999999', '39600'] },
    ];
    expect(resolveGpsDetours(parseGpsDetours(raw)!, routes.ROUTES, MAY).map((d) => d.stopIds)).toEqual([['gtfs-stop-39600']]);
  });

  it('dos tramos del mismo sentido van en una sola nota', () => {
    const raw = gpsDetoursFixture(MAY);
    raw.detours = [
      { ...raw.detours[0], stops: ['39600'], since: new Date(MAY - 30 * MIN).toISOString(), micros: 3 },
      { ...raw.detours[0], stops: ['45064'], since: new Date(MAY - 90 * MIN).toISOString(), micros: 5 },
    ];
    const [one, ...rest] = resolveGpsDetours(parseGpsDetours(raw)!, routes.ROUTES, MAY);
    expect(rest).toEqual([]);
    expect(one).toMatchObject({ stopIds: ['gtfs-stop-39600', 'gtfs-stop-45064'], micros: 5, since: MAY - 90 * MIN });
  });

  it('junta en un lugar las líneas que se saltan los mismos paraderos', () => {
    const places = gpsDetourPlaces(resolveGpsDetours(items(MAY), routes.ROUTES, MAY));
    expect(places.map((p) => p.lines.map((l) => l.code))).toEqual([['14U', '24F'], ['30E'], ['71Z']]);
    expect(places[0].stopIds).toEqual(['gtfs-stop-39600', 'gtfs-stop-37496', 'gtfs-stop-45064']);
    expect(places[0].since).toBe(MAY - 170 * MIN);
  });

  it('el paradero sabe qué líneas se lo saltan', () => {
    const detours = resolveGpsDetours(items(MAY), routes.ROUTES, MAY);
    expect(stopGpsDetours('gtfs-stop-37496', detours).map((d) => d.code)).toEqual(['14U', '24F']);
    // Las Magnolias, en Penco: ninguna línea de Transapp para ahí.
    expect(stopGpsDetours('gtfs-stop-45092', detours)).toEqual([]);
    expect(stopGpsDetours('gtfs-stop-45011', detours)).toEqual([]);
  });

  it('dice desde cuándo, en la hora de Chile', () => {
    expect(gpsSinceLabel(Date.parse('2026-12-08T08:30:00-03:00'), VIRGEN)).toBe('desde las 08:30');
    expect(gpsSinceLabel(Date.parse('2026-12-07T22:10:00-03:00'), VIRGEN)).toBe('desde ayer a las 22:10');
  });

  it('lo que llega mal formado se deja fuera', () => {
    expect(parseGpsDetours({ error: 'upstream' })).toBeNull();
    const ok = { route: '14ZU', directionId: 1, stops: ['39600'], micros: 3, since: '2026-12-08T11:00:00Z', lastJump: '2026-12-08T12:00:00Z' };
    const raw = { detours: [ok, { ...ok, directionId: 2 }, { ...ok, stops: [] }, { ...ok, since: 'ayer' }, null, { ...ok, stops: [3, '45064'] }] };
    expect(parseGpsDetours(raw)).toEqual([ok, { ...ok, stops: ['45064'] }]);
  });
});
