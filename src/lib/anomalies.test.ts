import { beforeAll, describe, expect, it, vi } from 'vitest';
import * as routes from '@/data/routes';
import {
  fewDays,
  kmhLabel,
  noPassDetail,
  noPassFor,
  noPassLabel,
  noPassTitle,
  resolveAnomalies,
  tacoDrawings,
  tacosFor,
  tacosTitle,
  tacoSpeedLabel,
} from '@/lib/anomalies';
import { ANOMALIES_MAX_AGE_MS, currentAnomalies, parseAnomalies } from '@/realtime/anomalies';
import { anomaliesFixture, emptyAnomalies, outageAnomaliesFixture } from '@/realtime/anomalies.fixtures';

beforeAll(async () => {
  await vi.waitFor(() => expect(routes.microRoutesReady).toBe(true), { timeout: 10_000 });
});

const NOW = Date.parse('2026-12-15T21:30:00Z');
const MIN = 60_000;
const route = (code: string) => routes.ROUTES.find((r) => r.code === code)!;

describe('lo que no anda como lo común', () => {
  it('lee lo que manda /api/anomalies y deja fuera lo que no entiende', () => {
    const raw = anomaliesFixture(NOW);
    const parsed = parseAnomalies({
      ...raw,
      tacos: [
        ...raw.tacos,
        { ...raw.tacos[0], kmh: 30 },
        { ...raw.tacos[0], to: '1' },
        { ...raw.tacos[0], segments: ['x y'] },
        { ...raw.tacos[0], since: 'ayer' },
      ],
      lines: [...raw.lines, { ...raw.lines[1], minutes: null }, { ...raw.lines[0], kind: 'lento' }, { ...raw.lines[0], directionId: 2 }],
    });
    expect(parsed?.at).toBe(NOW - 2 * MIN);
    expect(parsed?.tacos).toHaveLength(2);
    expect(parsed?.tacos[0]).toMatchObject({ from: '39615', to: '39618', kmh: 6.8, typicalKmh: 18.6, micros: 5, of: 6, since: NOW - 24 * MIN, days: 4 });
    expect(parsed?.lines.map((l) => l.days)).toEqual([4, 5, 2, 5]);
    // Sin los días de lo normal (antes del 13-12-2026) o con algo que no es un entero: null.
    const { days: _days, ...older } = raw.tacos[0];
    expect(parseAnomalies({ ...raw, tacos: [older, { ...raw.tacos[1], days: 1.5 }] })?.tacos.map((t) => t.days)).toEqual([null, null]);
    expect(parsed?.lines.map((l) => `${l.kind} ${l.route} ${l.directionId}`)).toEqual([
      'sin-gps 24MF 1',
      'no-pasa 62HM 1',
      'no-pasa 11EQ 1',
      'no-pasa 201 1',
    ]);
    expect(parseAnomalies({ at: null, tacos: [], lines: [] })).toEqual({ at: 0, outage: false, tacos: [], lines: [] });
    expect(parseAnomalies(emptyAnomalies())?.at).toBe(0);
    expect(parseAnomalies({ at: raw.at })).toBeNull();
    expect(parseAnomalies('nada')).toBeNull();
  });

  it('una evaluación de hace más de 20 min no dice nada', () => {
    const parsed = parseAnomalies(anomaliesFixture(NOW))!;
    expect(currentAnomalies(parsed, NOW).tacos).toHaveLength(2);
    expect(currentAnomalies(parsed, parsed.at + ANOMALIES_MAX_AGE_MS + 1).tacos).toEqual([]);
    expect(currentAnomalies(null, NOW).lines).toEqual([]);
  });

  it('lleva los tacos a paraderos y sentidos del visor que pasan por sus dos puntas, el más lento respecto de lo común primero', () => {
    const resolved = resolveAnomalies(parseAnomalies(anomaliesFixture(NOW))!, routes.ROUTES);
    expect(resolved.tacos.map((t) => t.id)).toEqual(['39615>39618', '39637>49318']);
    const [paicavi, veintiuno] = resolved.tacos;
    expect(paicavi.stopIds).toEqual(['gtfs-stop-39615', 'gtfs-stop-39616', 'gtfs-stop-39617', 'gtfs-stop-39618']);
    expect(paicavi.fromStopId).toBe('gtfs-stop-39615');
    expect(paicavi.toStopId).toBe('gtfs-stop-39618');
    // Cada línea, en el sentido que va de Paredes a General Cruz: la 11E/Q en el 1 (11Q), la 40G/N en el 0 (40G).
    const lines = new Map(paicavi.lines.map((l) => [routes.ROUTES_BY_ID.get(l.routeId)!.code, l]));
    expect(lines.get('11EQ')).toMatchObject({ directionId: 1, code: '11Q' });
    expect(lines.get('40GN')).toMatchObject({ directionId: 0, code: '40G' });
    expect(paicavi.lines.length).toBeGreaterThanOrEqual(30);
    expect(veintiuno.lines.some((l) => l.code === '62M')).toBe(true);
  });

  it('un trecho sin ninguna línea del visor que pase por sus dos puntas no sale', () => {
    const raw = anomaliesFixture(NOW);
    const parsed = parseAnomalies({ ...raw, tacos: [{ ...raw.tacos[0], routes: ['NO-EXISTE'] }, { ...raw.tacos[0], from: '39618', to: '39615', segments: ['39618>39615'] }] })!;
    expect(resolveAnomalies(parsed, routes.ROUTES).tacos).toEqual([]);
  });

  it('las líneas, en sentidos del visor y sin los buses con acceso universal de la 201; la que lleva más rato sin pasar primero', () => {
    const resolved = resolveAnomalies(parseAnomalies(anomaliesFixture(NOW))!, routes.ROUTES);
    expect(resolved.lines.map((l) => `${l.kind} ${l.code}`)).toEqual(['no-pasa 62M', 'no-pasa 11Q', 'sin-gps 24F']);
    expect(resolved.lines[0]).toMatchObject({ destination: 'San Vicente', minutes: 38, typicalMinutes: 9.2, gpsNow: 3 });
    expect(resolveAnomalies(parseAnomalies(outageAnomaliesFixture(NOW))!, routes.ROUTES)).toMatchObject({ outage: true, tacos: [], lines: [] });
    expect(resolveAnomalies(parseAnomalies(emptyAnomalies())!, routes.ROUTES).at).toBe(0);
  });

  it('qué tacos y líneas que no pasan van con lo que se mira', () => {
    const resolved = resolveAnomalies(parseAnomalies(anomaliesFixture(NOW))!, routes.ROUTES);
    const fortyG = route('40GN');
    expect(tacosFor(resolved.tacos, { kind: 'all' })).toHaveLength(2);
    expect(tacosFor(resolved.tacos, { kind: 'route', routeId: fortyG.id, directionId: 0 }).map((t) => t.id)).toEqual(['39615>39618']);
    expect(tacosFor(resolved.tacos, { kind: 'route', routeId: fortyG.id, directionId: 1 })).toEqual([]);
    expect(tacosFor(resolved.tacos, { kind: 'route', routeId: fortyG.id, directionId: null })).toHaveLength(1);
    // Un paradero del medio del trecho y sus dos puntas.
    for (const stopId of ['gtfs-stop-39615', 'gtfs-stop-39617', 'gtfs-stop-39618']) {
      expect(tacosFor(resolved.tacos, { kind: 'stop', stopId }).map((t) => t.id)).toEqual(['39615>39618']);
    }
    expect(tacosFor(resolved.tacos, { kind: 'stop', stopId: 'gtfs-stop-39620' })).toEqual([]);

    expect(noPassFor(resolved.lines, { kind: 'all' }, routes.ROUTES).map((l) => l.code)).toEqual(['62M', '11Q']);
    const elevenQ = route('11EQ');
    expect(noPassFor(resolved.lines, { kind: 'route', routeId: elevenQ.id, directionId: null }, routes.ROUTES).map((l) => l.code)).toEqual(['11Q']);
    expect(noPassFor(resolved.lines, { kind: 'route', routeId: elevenQ.id, directionId: 0 }, routes.ROUTES)).toEqual([]);
    expect(noPassFor(resolved.lines, { kind: 'route', routeId: fortyG.id, directionId: null }, routes.ROUTES)).toEqual([]);
    expect(noPassFor(resolved.lines, { kind: 'stop', stopId: 'gtfs-stop-49317' }, routes.ROUTES).map((l) => l.code)).toEqual(['62M']);
    expect(noPassFor(resolved.lines, { kind: 'stop', stopId: 'gtfs-stop-39617' }, routes.ROUTES).map((l) => l.code)).toEqual(['11Q']);
  });

  it('dibuja cada taco sobre el recorrido, de punta a punta; en la ficha de una línea, sobre el de esa línea', () => {
    const resolved = resolveAnomalies(parseAnomalies(anomaliesFixture(NOW))!, routes.ROUTES);
    const all = tacoDrawings(resolved.tacos, routes.ROUTES, { kind: 'all' });
    expect(all.map((d) => d.id)).toEqual(['39615>39618', '39637>49318']);
    const from = routes.STOPS.find((s) => s.id === 'gtfs-stop-39615')!;
    const to = routes.STOPS.find((s) => s.id === 'gtfs-stop-39618')!;
    const [first] = all[0].path;
    const last = all[0].path[all[0].path.length - 1];
    // Cortado donde caen las puntas sobre el trazado: a pocos metros de cada paradero.
    expect(Math.abs(first[0] - from.lat) + Math.abs(first[1] - from.lng)).toBeLessThan(0.0006);
    expect(Math.abs(last[0] - to.lat) + Math.abs(last[1] - to.lng)).toBeLessThan(0.0006);
    const fortyG = route('40GN');
    expect(tacoDrawings(resolved.tacos, routes.ROUTES, { kind: 'route', routeId: fortyG.id, directionId: 0 })).toHaveLength(1);
    expect(tacoDrawings(resolved.tacos, routes.ROUTES, { kind: 'route', routeId: fortyG.id, directionId: 1 })).toEqual([]);
  });

  it('nombra con datos: km/h, minutos y cuántos', () => {
    expect(tacoSpeedLabel({ kmh: 6.8, typicalKmh: 18.6 })).toBe('7 km/h, lo común 19');
    expect(kmhLabel(0.3)).toBe('1 km/h');
    expect(noPassLabel({ minutes: 38, typicalMinutes: 9.2 })).toBe('no pasa hace 38 min · suele pasar cada 9');
    expect(noPassLabel({ minutes: 38, typicalMinutes: null })).toBe('no pasa hace 38 min');
    // Con lo normal de pocos días de su tipo, se dice; sin el dato, nada.
    expect(noPassDetail({ minutes: 27, typicalMinutes: 7.5, days: 2 })).toBe('no pasa hace 27 min · suele pasar cada 8 · pocos días medidos');
    expect(noPassDetail({ minutes: 27, typicalMinutes: 7.5, days: 3 })).toBe('no pasa hace 27 min · suele pasar cada 8');
    expect(noPassDetail({ minutes: 27, typicalMinutes: 7.5, days: null })).toBe('no pasa hace 27 min · suele pasar cada 8');
    expect([0, 1, 2, 3, null].map((days) => fewDays({ days }))).toEqual([true, true, true, false, false]);
    expect(tacosTitle(1)).toBe('Taco fuera de lo común');
    expect(tacosTitle(3)).toBe('3 tacos fuera de lo común');
    expect(noPassTitle([{ routeId: 'a' }, { routeId: 'a' }])).toBe('Una línea no pasa');
    expect(noPassTitle([{ routeId: 'a' }, { routeId: 'b' }])).toBe('2 líneas no pasan');
  });
});
