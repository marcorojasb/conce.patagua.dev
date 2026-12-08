import { beforeAll, describe, expect, it, vi } from 'vitest';
import { AIRPORT } from '@/data/airport';
import { GTFS_STOPS } from '@/data/gtfs-stops';
import * as routes from '@/data/routes';
import { distanceMeters } from '@/lib/geo';
import { indexLiveServices } from '@/realtime/live-arrivals';

beforeAll(async () => {
  await vi.waitFor(() => expect(routes.microRoutesReady).toBe(true), { timeout: 10_000 });
});

describe('aeropuerto Carriel Sur', () => {
  it('su paradero de micros existe en el GTFS y queda a pie del terminal', () => {
    const stop = GTFS_STOPS.find((s) => s.id === AIRPORT.stopId);
    expect(stop).toBeTruthy();
    expect(distanceMeters([AIRPORT.lat, AIRPORT.lng], [stop!.lat, stop!.lng])).toBeLessThan(700);
  });

  it('cada línea que pasa calza con una línea del visor', () => {
    const services = indexLiveServices(routes.ROUTES);
    const unmatched = AIRPORT.lines.filter((l) => !services.has(l.service)).map((l) => l.service);
    expect(unmatched).toEqual([]);
    expect(new Set(AIRPORT.lines.map((l) => l.service)).size).toBe(AIRPORT.lines.length);
  });

  it('el GTFS de Transapp para en su paradero las mismas líneas que la lista comprobada con el GPS', () => {
    const services = indexLiveServices(routes.ROUTES);
    const lines = AIRPORT.lines.map((l) => {
      const match = services.get(l.service)!;
      return match.direction.stops.some((stop) => stop.id === AIRPORT.stopId);
    });
    expect(lines).toEqual(AIRPORT.lines.map(() => true));
    const gtfs = routes.ROUTES.flatMap((route) =>
      (route.directions ?? []).filter((d) => d.stops.some((stop) => stop.id === AIRPORT.stopId)),
    );
    expect(gtfs).toHaveLength(AIRPORT.lines.length);
  });

  it('no lista la 60K: el GTFS de la DTPR la hacía parar ahí, pero el GPS no la ve pasar', () => {
    expect(AIRPORT.lines.some((l) => l.service.startsWith('60K'))).toBe(false);
  });
});
