import { beforeAll, describe, expect, it, vi } from 'vitest';
import * as routes from '@/data/routes';
import {
  bypassDetoursToDraw,
  bypassedSkippedStops,
  bypassEvidenceFigures,
  evidenceAcrossLines,
  evidenceAcrossStops,
  resolveBypassedStops,
  stopBypasses,
} from '@/lib/bypassed-stops';
import { detourDrawings } from '@/lib/detour-map';
import { parseBypassedStops } from '@/realtime/bypassed-stops';
import { bypassedStopsFixture, emptyBypassedStops } from '@/realtime/bypassed-stops.fixtures';

beforeAll(async () => {
  await vi.waitFor(() => expect(routes.microRoutesReady).toBe(true), { timeout: 10_000 });
});

// Jueves 10-12-2026 a mediodía en Chile: la lista mira el 8 y el 9.
const NOW = Date.parse('2026-12-10T12:00:00-03:00');
const stop = (id: string) => `gtfs-stop-${id}`;
const list = () => parseBypassedStops(bypassedStopsFixture(NOW))!;
const routeOf = (code: string) => routes.ROUTES.find((r) => r.code === code)!;

describe('paraderos por donde las micros van por otra calle', () => {
  it('lee lo que manda /api/bypassed-stops y deja fuera lo que no entiende', () => {
    const parsed = list();
    expect(parsed.at).toBe(NOW - 3 * 3_600_000);
    expect(parsed.days).toEqual(['2026-12-08', '2026-12-09']);
    expect(parsed.lines[0]).toEqual({
      route: '401',
      directionId: 1,
      stops: ['1566281', '42315', '35223'].map((s) => ({ stop: s, days: 2, of: 2, micros: 37, passed: 0, last: '2026-12-09' })),
    });
    expect(parseBypassedStops(emptyBypassedStops())).toEqual({ at: 0, days: [], lines: [] });
    expect(
      parseBypassedStops({
        at: '2026-12-10T06:00:00Z',
        days: ['2026-12-09', 'ayer'],
        lines: [
          { route: '401', directionId: 1, stops: [{ stop: '42315', days: 2, of: 2, micros: 5, passed: 0, last: '2026-12-09' }] },
          // Más días de los mirados, sin micros o sin último día: fuera; una línea sin paraderos, fuera.
          { route: '72ZK', directionId: 1, stops: [{ stop: '90003', days: 3, of: 2, micros: 5, passed: 0, last: '2026-12-09' }] },
          { route: '72ZK', directionId: 1, stops: [{ stop: '90003', days: 2, of: 2, micros: 0, passed: 0, last: '2026-12-09' }] },
          { route: '72ZK', directionId: 1, stops: [{ stop: '90003', days: 2, of: 2, micros: 5, passed: 0 }] },
          { route: '72ZK', directionId: 2, stops: [{ stop: '90003', days: 2, of: 2, micros: 5, passed: 0, last: '2026-12-09' }] },
        ],
      }),
    ).toEqual({
      at: Date.parse('2026-12-10T06:00:00Z'),
      days: ['2026-12-09'],
      lines: [{ route: '401', directionId: 1, stops: [{ stop: '42315', days: 2, of: 2, micros: 5, passed: 0, last: '2026-12-09' }] }],
    });
    expect(parseBypassedStops({ at: '2026-12-10T06:00:00Z' })).toBeNull();
  });

  it('lleva cada sentido a las líneas y paraderos del visor, en el orden del recorrido', () => {
    const resolved = resolveBypassedStops(list().lines, routes.ROUTES);
    const line401 = resolved.find((d) => d.code === '401')!;
    expect(line401).toMatchObject({ routeId: routeOf('401').id, directionId: 1, color: routeOf('401').color });
    expect(line401.stops.map((s) => s.stopId)).toEqual(['1566281', '42315', '35223'].map(stop));
    // Cada sentido, con el código de su micro: la 17AW es la 17A a la ida y la 17W al regreso.
    expect(resolved.filter((d) => d.routeId === routeOf('17AW').id).map((d) => [d.directionId, d.code])).toEqual([
      [0, '17A'],
      [1, '17W'],
    ]);
    for (const d of resolved) {
      const order = routes.ROUTES.find((r) => r.id === d.routeId)!.directions!.find((x) => x.directionId === d.directionId)!.stops.map((s) => s.id);
      const at = d.stops.map((s) => order.indexOf(s.stopId));
      expect(at.every((i) => i >= 0)).toBe(true);
      expect(at).toEqual([...at].sort((a, b) => a - b));
    }
    // Todas las líneas de la lista de ejemplo están en el visor.
    expect(resolved).toHaveLength(list().lines.length);
  });

  it('un paradero que el sentido del visor no tiene no sale; dos de la lista con el mismo sentido van juntos', () => {
    const lines = [
      { route: '401', directionId: 1 as const, stops: [{ stop: '42315', days: 2, of: 2, micros: 5, passed: 0, last: '2026-12-09' }] },
      // La 201 AU va aparte en la fuente; aquí, otra vez la 401 con otro paradero y el mismo con más micros.
      {
        route: '401',
        directionId: 1 as const,
        stops: [
          { stop: '1566281', days: 2, of: 2, micros: 4, passed: 0, last: '2026-12-09' },
          { stop: '42315', days: 2, of: 3, micros: 9, passed: 1, last: '2026-12-09' },
          { stop: '49281', days: 2, of: 2, micros: 9, passed: 0, last: '2026-12-09' },
        ],
      },
      { route: 'NO', directionId: 0 as const, stops: [{ stop: '42315', days: 2, of: 2, micros: 5, passed: 0, last: '2026-12-09' }] },
    ];
    const [only] = resolveBypassedStops(lines, routes.ROUTES);
    expect(only.stops).toEqual([
      { stopId: stop('1566281'), days: 2, of: 2, micros: 4, passed: 0, last: '2026-12-09' },
      { stopId: stop('42315'), days: 2, of: 3, micros: 9, passed: 1, last: '2026-12-09' },
    ]);
    expect(resolveBypassedStops([], routes.ROUTES)).toEqual([]);
  });

  it('dice qué líneas no pasan por un paradero, y al planificador, qué paraderos evitar en cada sentido', () => {
    const resolved = resolveBypassedStops(list().lines, routes.ROUTES);
    expect(stopBypasses(stop('49281'), resolved).map(({ direction }) => direction.code).sort()).toEqual(
      ['11F', '12R', '14Z', '17A', '17M', '18P', '80L'].sort(),
    );
    expect(stopBypasses(stop('42315'), resolved).map(({ direction, stop: s }) => [direction.code, s.micros])).toEqual([
      ['401', 37],
      ['411', 6],
    ]);
    expect(stopBypasses(stop('37477'), resolved)).toEqual([]);
    expect(bypassedSkippedStops(list().lines)[0]).toEqual({ route: '401', directionId: 1, stops: ['1566281', '42315', '35223'] });
  });

  it('para el mapa, junta las líneas que se saltan los mismos paraderos y cada tramo va del primero al último', () => {
    const resolved = resolveBypassedStops(list().lines, routes.ROUTES);
    const toDraw = bypassDetoursToDraw(resolved, routes.ROUTES);
    const portal = toDraw.find((d) => d.lines.some((l) => l.stopIds.includes(stop('42315'))))!;
    expect(portal.lines.map((l) => [routes.ROUTES.find((r) => r.id === l.routeId)!.code, l.directionId, l.stopIds.length])).toEqual([
      ['401', 1, 3],
      ['411', 1, 3],
    ]);
    expect(portal).toMatchObject({ paths: [], endedAt: null });
    const diego = toDraw.find((d) => d.lines.some((l) => l.stopIds.includes(stop('49281'))))!;
    expect(diego.lines).toHaveLength(7);
    // Sin las puntas, el tramo dibujado es el recorrido oficial entre el primero y el último paradero saltado.
    const [drawing] = detourDrawings([portal], routes.ROUTES, { kind: 'stop', stopId: stop('42315') });
    expect(drawing.stops).toHaveLength(3);
    expect(drawing.skipped.length).toBeGreaterThan(0);
    expect(drawing.ends).toEqual([]);
    // Un paradero suelto: solo el paradero.
    const [single] = detourDrawings([diego], routes.ROUTES, { kind: 'stop', stopId: stop('49281') });
    expect(single.stops).toHaveLength(1);
    expect(single.skipped).toEqual([]);
  });

  it('un sentido con dos tramos separados por paraderos donde sí pasa los dibuja por separado', () => {
    const route = routeOf('401');
    const stops = route.directions!.find((d) => d.directionId === 1)!.stops;
    const [a, b, , d] = stops.slice(4, 8).map((s) => s.id.replace('gtfs-stop-', ''));
    const one = (s: string) => ({ stop: s, days: 2, of: 2, micros: 5, passed: 0, last: '2026-12-09' });
    const resolved = resolveBypassedStops([{ route: '401', directionId: 1, stops: [one(a), one(b), one(d)] }], routes.ROUTES);
    const groups = bypassDetoursToDraw(resolved, routes.ROUTES).map((x) => x.lines.map((l) => l.stopIds.map((id) => id.replace('gtfs-stop-', ''))));
    expect(groups).toEqual([[[a, b]], [[d]]]);
  });

  it('dice la evidencia en cifras: micros, días y cuántas pasaron', () => {
    const resolved = resolveBypassedStops(list().lines, routes.ROUTES);
    const at = (id: string) => stopBypasses(stop(id), resolved).map(({ stop: s }) => s);
    const read = (e: ReturnType<typeof bypassEvidenceFigures>) => [e.figures.map((f) => `${f.value} ${f.label}${f.tone ? '!' : ''}`), e.lastDay];
    expect(read(bypassEvidenceFigures(evidenceAcrossLines(at('42315')), 'aquí', NOW))).toEqual([
      ['43 micros por otra calle', '2 días', '0 pasaron por aquí!'],
      null,
    ]);
    expect(read(bypassEvidenceFigures(evidenceAcrossLines(at('49281')), 'aquí', NOW))).toEqual([
      ['68 micros por otra calle', '2 días', '3 pasaron por aquí'],
      null,
    ]);
    const line17W = resolved.find((d) => d.code === '17W')!;
    expect(read(bypassEvidenceFigures(evidenceAcrossStops(line17W.stops), 'esos paraderos', NOW))[0]).toEqual([
      '13 micros por otra calle',
      '2 días',
      '1 pasó por esos paraderos',
    ]);
    // Días distintos entre líneas, una sola micro y la última vez antes de ayer.
    const odd = [
      { stopId: stop('1'), days: 2, of: 2, micros: 1, passed: 0, last: '2026-12-07' },
      { stopId: stop('2'), days: 3, of: 4, micros: 0, passed: 0, last: '2026-12-06' },
    ];
    expect(read(bypassEvidenceFigures(evidenceAcrossLines(odd), 'aquí', NOW))).toEqual([
      ['1 micro por otra calle', '2–3 días', '0 pasaron por aquí!'],
      'el lunes 7',
    ]);
  });
});
