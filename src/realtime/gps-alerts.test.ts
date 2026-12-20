import { beforeAll, describe, expect, it, vi } from 'vitest';
import { gpsAlertText } from '@/components/route-detail/gps-alert-note';
import * as routes from '@/data/routes';
import {
  directionsWithoutGps,
  GPS_ALERT_MIN_SHARE,
  GPS_ALERT_MIN_STOPS,
  GPS_ALERTS_MAX_AGE_MS,
  parseGpsAlerts,
  type GpsAlertLine,
} from '@/realtime/gps-alerts';
import { gpsAlertsFixture } from '@/realtime/gps-alerts.fixtures';
import { visorServiceName } from '@/realtime/source-names';

beforeAll(async () => {
  await vi.waitFor(() => expect(routes.microRoutesReady).toBe(true), { timeout: 10_000 });
});

const NOW = Date.parse('2026-12-10T01:30:00Z');
const line = (over: Partial<GpsAlertLine>): GpsAlertLine => ({
  route: '10BO',
  directionId: 0,
  universal: false,
  stops: 114,
  of: 114,
  gps: 0,
  ...over,
});
const alerts = (lines: GpsAlertLine[], ageMs = 5 * 60_000) => ({ at: NOW - ageMs, lines });

describe('sentidos sin GPS según la app', () => {
  it('lee lo que manda /api/gps-alerts y deja fuera lo que no entiende', () => {
    expect(
      parseGpsAlerts({
        network: 'x',
        at: '2026-12-10T01:25:00Z',
        answered: 2100,
        lines: [
          { route: '10BO', directionId: 0, universal: false, stops: 114, of: 114, gps: 0 },
          { route: '24MF', directionId: 1, universal: false, stops: 61, of: 61, gps: null },
          { route: '10BO', directionId: 2, stops: 3 },
          { route: '10BO', directionId: 1, stops: 0 },
        ],
      }),
    ).toEqual({
      at: Date.parse('2026-12-10T01:25:00Z'),
      lines: [line({}), line({ route: '24MF', directionId: 1, stops: 61, of: 61, gps: null })],
    });
    // Sin ronda reciente, ninguna; sin forma conocida, nada.
    expect(parseGpsAlerts({ network: 'x', at: null, answered: 0, lines: [] })).toEqual({ at: 0, lines: [] });
    expect(parseGpsAlerts({ network: 'x' })).toBeNull();
  });

  it('un sentido va sin GPS si la app lo dijo en casi todos sus paraderos y no anunció ninguna micro suya con GPS', () => {
    expect(directionsWithoutGps(alerts([line({}), line({ directionId: 1, stops: 98, of: 109 })]), '10BO', NOW)).toEqual([0, 1]);
    // Otra línea, o los buses con acceso universal de la 201 (aparte en la fuente), no cuentan.
    expect(directionsWithoutGps(alerts([line({})]), '10TK', NOW)).toEqual([]);
    expect(directionsWithoutGps(alerts([line({ route: '201', universal: true, stops: 45, of: 41 })]), '201', NOW)).toEqual([]);
    // La misma ronda anunció una micro suya con GPS (o no se sabe): no está sin GPS.
    expect(directionsWithoutGps(alerts([line({ gps: 1 })]), '10BO', NOW)).toEqual([]);
    expect(directionsWithoutGps(alerts([line({ gps: null })]), '10BO', NOW)).toEqual([]);
    // En una parte de los paraderos, sin saber por cuántos pasa o en muy pocos: no basta.
    expect(directionsWithoutGps(alerts([line({ stops: 16, of: 89 })]), '10BO', NOW)).toEqual([]);
    expect(directionsWithoutGps(alerts([line({ of: null })]), '10BO', NOW)).toEqual([]);
    expect(directionsWithoutGps(alerts([line({ stops: GPS_ALERT_MIN_STOPS - 1, of: GPS_ALERT_MIN_STOPS - 1 })]), '10BO', NOW)).toEqual([]);
    // Justo en el borde sí; y la app avisa también donde la red no lo hace pasar (más paraderos que los suyos).
    expect(directionsWithoutGps(alerts([line({ stops: 80, of: 80 / GPS_ALERT_MIN_SHARE })]), '10BO', NOW)).toEqual([0]);
    expect(directionsWithoutGps(alerts([line({ stops: 45, of: 41 })]), '10BO', NOW)).toEqual([0]);
  });

  it('una lista vieja o sin ronda no dice nada de ahora', () => {
    expect(directionsWithoutGps(alerts([line({})], GPS_ALERTS_MAX_AGE_MS + 1), '10BO', NOW)).toEqual([]);
    expect(directionsWithoutGps({ at: 0, lines: [line({})] }, '10BO', NOW)).toEqual([]);
    expect(directionsWithoutGps(null, '10BO', NOW)).toEqual([]);
  });

  it('la nota nombra el sentido, o ninguno si son todos', () => {
    const route = (code: string) => routes.ROUTES.find((r) => r.code === code)!;
    expect(gpsAlertText(route('24MF'), [1])).toBe('24F a Candelaria: ninguna micro con GPS ahora.');
    expect(gpsAlertText(route('421'), [1])).toBe('421 a Tomé (Av. Estadio): ninguna micro con GPS ahora.');
    expect(gpsAlertText(route('10BO'), [0, 1])).toBe('Ninguna micro con GPS ahora, en ningún sentido.');
    expect(gpsAlertText(route('70G'), [0])).toBe('Ninguna micro con GPS ahora.');
  });

  it('la lista de ejemplo es de líneas y sentidos que existen en el visor y que la fuente sigue', () => {
    const parsed = parseGpsAlerts(gpsAlertsFixture(NOW))!;
    expect(parsed.lines.length).toBeGreaterThan(0);
    for (const l of parsed.lines) {
      const direction = routes.ROUTES.find((r) => r.code === l.route)?.directions?.find((d) => d.directionId === l.directionId);
      expect(direction && visorServiceName(l.route, direction), `${l.route} ${l.directionId}`).toBeTruthy();
    }
    // Lo que se ve con esa lista: la 10BO en los dos sentidos, la 24F, la 421 a Tomé; no los parciales ni la 201.
    const without = (code: string) => directionsWithoutGps(parsed, code, NOW);
    expect([without('10BO'), without('24MF'), without('421'), without('17MC'), without('63KP'), without('201')]).toEqual([
      [0, 1],
      [1],
      [1],
      [],
      [],
      [],
    ]);
  });
});
