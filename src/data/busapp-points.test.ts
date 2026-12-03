import { describe, expect, it } from 'vitest';
import { BUSAPP_RECHARGE_POINTS, BUSAPP_SERVICE_CENTERS } from './busapp-points.generated';

const REGION = { minLat: -37.6, maxLat: -36.3, minLng: -73.6, maxLng: -72.5 };

describe('busapp-points.generated', () => {
  it('trae centros de atención y puntos de recarga dentro del Gran Concepción', () => {
    expect(BUSAPP_SERVICE_CENTERS.length).toBeGreaterThan(0);
    expect(BUSAPP_RECHARGE_POINTS.length).toBeGreaterThan(100);
    for (const p of [...BUSAPP_SERVICE_CENTERS, ...BUSAPP_RECHARGE_POINTS]) {
      expect(p.lat).toBeGreaterThanOrEqual(REGION.minLat);
      expect(p.lat).toBeLessThanOrEqual(REGION.maxLat);
      expect(p.lng).toBeGreaterThanOrEqual(REGION.minLng);
      expect(p.lng).toBeLessThanOrEqual(REGION.maxLng);
    }
  });

  it('no repite ids ni guarda el nombre de los comercios', () => {
    const ids = BUSAPP_RECHARGE_POINTS.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const p of BUSAPP_RECHARGE_POINTS) {
      expect(Object.keys(p).sort()).toEqual(['address', 'id', 'lat', 'lng', 'sellsCard']);
    }
  });
});
