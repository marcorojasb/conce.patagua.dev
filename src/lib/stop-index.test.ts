import { beforeAll, describe, expect, it, vi } from 'vitest';
import { RETIRED_STOP_IDS } from '@/data/gtfs-stops';
import { GTFS_STOPS } from '@/data/gtfs-stops.generated';
import * as routes from '@/data/routes';
import { STOPS } from '@/data/routes';
import type { StopWithRoutes } from '@/types/transport';
import { findStop } from './stop-index';
import { searchStops } from './stop-search';

beforeAll(async () => {
  await vi.waitFor(() => expect(routes.microRoutesReady).toBe(true), { timeout: 10_000 });
});

describe('findStop', () => {
  it('ve los paraderos que se suman a STOPS después de la primera búsqueda (el chunk del GTFS)', () => {
    const id = 'prueba-paradero-tardio';
    expect(findStop(id)).toBeNull();
    const late: StopWithRoutes = { id, name: 'Paradero de prueba', lat: -36.82, lng: -73.04, routes: ['ruta-de-prueba'] };
    STOPS.push(late);
    try {
      expect(findStop(id)).toBe(late);
    } finally {
      STOPS.splice(STOPS.indexOf(late), 1);
    }
    expect(findStop(id)).toBeNull();
  });

  it('un paradero del GTFS sin recorridos trae nombre y posición; uno que no existe da null', () => {
    // Con el GTFS de hoy todos tienen recorrido: se saca uno de STOPS mientras dura la prueba.
    const paradero = GTFS_STOPS.find((p) => p.sourceId === '20307')!;
    const at = STOPS.findIndex((s) => s.id === paradero.id);
    expect(at).toBeGreaterThan(-1);
    const [onRoute] = STOPS.splice(at, 1);
    try {
      expect(findStop(paradero.id)).toMatchObject({ id: paradero.id, lat: paradero.lat, lng: paradero.lng, routes: [] });
      expect(findStop(paradero.id)?.name).toBe('Los Pinares');
    } finally {
      STOPS.splice(at, 0, onRoute);
    }
    expect(findStop('no-existe')).toBeNull();
  });

  it('todos los paraderos del GTFS tienen recorrido, también los que solo tiene la 201-AU (Los Pinares)', () => {
    // Menos los que ya no existen (gtfs-stops.ts los deja fuera).
    const missing = GTFS_STOPS.filter((p) => !RETIRED_STOP_IDS.has(p.id) && !STOPS.some((s) => s.id === p.id));
    expect(missing.map((p) => p.sourceId)).toEqual([]);
    expect(findStop('gtfs-stop-20307')?.routes).toEqual(['gtfs-route-949']);
    // El buscador (command-palette) busca en STOPS: antes «los pinares» no daba nada.
    expect(searchStops(STOPS, 'los pinares').map((s) => s.id)).toContain('gtfs-stop-20307');
  });
});
