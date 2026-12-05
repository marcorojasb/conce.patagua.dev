import { describe, expect, it } from 'vitest';
import { GTFS_STOPS } from '@/data/gtfs-stops.generated';
import { STOPS } from '@/data/routes';
import type { StopWithRoutes } from '@/types/transport';
import { findStop } from './stop-index';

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
    const loose = GTFS_STOPS.find((p) => !STOPS.some((s) => s.id === p.id))!;
    expect(findStop(loose.id)).toMatchObject({ id: loose.id, lat: loose.lat, lng: loose.lng, routes: [] });
    expect(findStop(loose.id)?.name).toBeTruthy();
    expect(findStop('no-existe')).toBeNull();
  });
});
