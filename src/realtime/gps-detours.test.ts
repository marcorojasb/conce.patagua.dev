import { describe, expect, it } from 'vitest';
import { activeGpsDetourItems, GPS_DETOURS_ACTIVE_REFRESH_MS, GPS_DETOURS_REFRESH_MS, gpsDetoursRefreshMs, parseGpsDetours } from '@/realtime/gps-detours';
import { gpsDetoursFixture } from '@/realtime/gps-detours.fixtures';

const NOW = Date.parse('2026-05-12T11:00:00-04:00');

describe('cada cuánto se releen los desvíos del GPS', () => {
  it('sin desvíos que sigan, cada 15 min; con alguno, cada 5', () => {
    expect(gpsDetoursRefreshMs([])).toBe(GPS_DETOURS_REFRESH_MS);
    const active = activeGpsDetourItems(parseGpsDetours(gpsDetoursFixture(NOW))!);
    expect(active.length).toBeGreaterThan(0);
    expect(gpsDetoursRefreshMs(active)).toBe(GPS_DETOURS_ACTIVE_REFRESH_MS);
  });
});
