import { beforeAll, describe, expect, it, vi } from 'vitest';
import * as routes from '@/data/routes';
import {
  activeGpsDetours,
  GPS_ENDED_KEEP_MS,
  gpsAtLabel,
  gpsSinceLabel,
  resolveGpsDetours,
  stopGpsDetours,
  stopGpsSections,
} from '@/lib/gps-detours';
import { activeGpsDetourItems, parseGpsDetours } from '@/realtime/gps-detours';
import { gpsDetoursFixture, LIENTUR_STREET } from '@/realtime/gps-detours.fixtures';

beforeAll(async () => {
  await vi.waitFor(() => expect(routes.microRoutesReady).toBe(true), { timeout: 10_000 });
});

// Un día sin avisos curados vigentes, y uno dentro del aviso del cerro La Virgen.
const MAY = Date.parse('2026-05-12T11:00:00-04:00');
const VIRGEN = Date.parse('2026-12-08T11:30:00-03:00');
const MIN = 60_000;
const items = (now: number) => parseGpsDetours(gpsDetoursFixture(now))!;
const stop = (id: string) => `gtfs-stop-${id}`;
const directionStops = (routeId: string, directionId: 0 | 1) =>
  new Set(routes.ROUTES.find((r) => r.id === routeId)!.directions!.find((d) => d.directionId === directionId)!.stops.map((s) => s.id));

describe('desvíos que ve el GPS', () => {
  it('lleva cada tramo a las líneas y paraderos del visor, con dónde dejan y retoman el recorrido', () => {
    const [lientur] = resolveGpsDetours(items(MAY), routes.ROUTES, MAY);
    expect(lientur).toMatchObject({
      kind: 'calle',
      stopIds: ['39600', '37496', '45064', '49496', '49497', '39602'].map(stop),
      fromStopId: stop('39599'),
      toStopId: stop('37506'),
      micros: 98,
      endedAt: null,
    });
    expect(lientur.lines).toHaveLength(27);
    const line14 = lientur.lines.find((l) => l.code === '14U')!;
    expect(line14).toMatchObject({ directionId: 1, micros: 4, stopIds: ['39600', '37496', '45064'].map(stop), fromStopId: stop('39599') });
    expect(routes.ROUTES.find((r) => r.id === line14.routeId)!.code).toBe('14ZU');
    // Una línea sin puntas conocidas (la 30R no tenía saltos con dónde dejó el recorrido) queda sin ellas.
    expect(lientur.lines.find((l) => l.code === '30R')).toMatchObject({ fromStopId: null, toStopId: null });
    for (const l of lientur.lines) {
      const stops = directionStops(l.routeId, l.directionId);
      expect(l.stopIds.every((id) => stops.has(id))).toBe(true);
    }
  });

  it('los que siguen van primero, los de más líneas antes; el que terminó, al final y con su hora', () => {
    const sections = resolveGpsDetours(items(MAY), routes.ROUTES, MAY);
    expect(sections.map((s) => [s.kind, s.lines.length, s.endedAt])).toEqual([
      ['calle', 27, null],
      ['calle', 13, null],
      ['linea', 1, null],
      ['calle', 3, MAY - 20 * MIN],
    ]);
    expect(activeGpsDetours(sections)).toHaveLength(41);
  });

  it('un desvío que terminó se muestra una hora y después sale', () => {
    const later = MAY + GPS_ENDED_KEEP_MS - 20 * MIN + MIN;
    const sections = resolveGpsDetours(items(MAY), routes.ROUTES, later);
    expect(sections.some((s) => s.endedAt != null)).toBe(false);
    expect(sections).toHaveLength(3);
  });

  it('un sentido con aviso curado vigente no repite el desvío del GPS, y un tramo sin otras líneas no sale', () => {
    const sections = resolveGpsDetours(items(VIRGEN), routes.ROUTES, VIRGEN);
    // Las 27 líneas que bajan por Lientur ya están en el aviso del cerro La Virgen: el tramo entero sale.
    expect(sections.map((s) => s.stopIds[0])).toEqual([stop('39660'), stop('42521'), stop('49137')]);
    // En Bulgaria, la 43T (que baja por Lientur) también: quedan las otras 12, con sus micros.
    expect(sections[0].lines.map((l) => l.code)).not.toContain('43T');
    expect(sections[0]).toMatchObject({ micros: 31 });
    expect(sections[0].lines).toHaveLength(12);
  });

  it('deja fuera líneas que el visor no tiene y paraderos y puntas que no son de ese sentido', () => {
    const raw = gpsDetoursFixture(MAY);
    const [lientur] = raw.sections;
    raw.sections = [
      {
        ...lientur,
        from: '99999999',
        lines: [
          { ...lientur.lines[0], route: 'NO-EXISTE' },
          { ...lientur.lines[1], stops: ['99999999'] },
          { ...lientur.lines[2], stops: ['99999999', '39600'], to: '99999999' },
        ],
      },
    ];
    const [section, ...rest] = resolveGpsDetours(parseGpsDetours(raw)!, routes.ROUTES, MAY);
    expect(rest).toEqual([]);
    expect(section.lines.map((l) => [l.code, l.stopIds, l.toStopId])).toEqual([['62N', [stop('39600')], null]]);
    expect(section).toMatchObject({ stopIds: [stop('39600')], fromStopId: null, toStopId: stop('37506') });
    // Sin todas sus líneas, las micros y desde cuándo son los de la que queda.
    expect(section.micros).toBe(7);
    expect(section.since).toBe(Date.parse(raw.sections[0].lines[2].since));
  });

  it('trae por dónde van, por las calles, solo con las líneas que quedan en el tramo', () => {
    const [lientur, hualpencillo] = resolveGpsDetours(items(MAY), routes.ROUTES, MAY);
    expect(hualpencillo.paths).toEqual([]);
    expect(lientur.paths).toHaveLength(1);
    const [path] = lientur.paths;
    expect(path.lines.map((l) => routes.ROUTES.find((r) => r.id === l.routeId)!.code)).toEqual(['90YX', '24MF', '30QE', '14ZU', '32EG', '72JW']);
    expect(path.points).toHaveLength(39);
    expect(path.points[0]).toEqual([-36.81951, -73.03669]);
    // Una línea que el visor no tiene sale del camino; un camino sin líneas del tramo, o que no se puede leer, no sale.
    const raw = gpsDetoursFixture(MAY);
    raw.sections[0].paths = [
      { lines: [{ route: 'NO-EXISTE', directionId: 1 }, { route: '14ZU', directionId: 1 }], points: LIENTUR_STREET },
      { lines: [{ route: '14ZU', directionId: 0 }], points: LIENTUR_STREET },
      { lines: [{ route: '24MF', directionId: 1 }], points: '??' },
    ];
    const [section] = resolveGpsDetours(parseGpsDetours(raw)!, routes.ROUTES, MAY);
    expect(section.paths.map((p) => p.lines.map((l) => routes.ROUTES.find((r) => r.id === l.routeId)!.code))).toEqual([['14ZU']]);
  });

  it('el paradero sabe qué desvíos pasan por él y qué líneas se lo saltan', () => {
    const sections = resolveGpsDetours(items(MAY), routes.ROUTES, MAY);
    // O'Higgins esq. Galvarino: todas las de Lientur menos la 63H y la 63B, que van por Liceo Brasil.
    const [{ section, lines }] = stopGpsSections(stop('37496'), sections);
    expect(section.kind).toBe('calle');
    expect(lines).toHaveLength(25);
    expect(lines.map((l) => l.code)).not.toContain('63H');
    expect(stopGpsDetours(stop('37496'), activeGpsDetours(sections))).toHaveLength(25);
    // La Reconquista esq. Quileco: el desvío terminó, pero la ficha dice a qué hora volvieron a pasar.
    expect(stopGpsSections(stop('49137'), sections)[0].section.endedAt).toBe(MAY - 20 * MIN);
    expect(stopGpsDetours(stop('49137'), activeGpsDetours(sections))).toEqual([]);
    expect(stopGpsSections(stop('45011'), sections)).toEqual([]);
  });

  it('lee la lista de antes, sin tramos, como un tramo por línea y sentido', () => {
    const { network, generatedAt, detours } = gpsDetoursFixture(MAY);
    const old = parseGpsDetours({ network, generatedAt, detours })!;
    expect(old).toHaveLength(41);
    expect(old[0]).toMatchObject({ kind: 'linea', from: null, to: null, endedAt: null, lines: [expect.objectContaining({ route: '43JT' })] });
    expect(resolveGpsDetours(old, routes.ROUTES, MAY).every((s) => s.lines.length === 1)).toBe(true);
    expect(parseGpsDetours({ network })).toBeNull();
  });

  it('el planificador recibe solo los sentidos de los desvíos que siguen', () => {
    const active = activeGpsDetourItems(items(MAY));
    expect(active).toHaveLength(41);
    expect(active.some((d) => d.route === '44AB')).toBe(false);
    expect(active[0]).toEqual({ route: '43JT', directionId: 1, stops: ['39600', '37496', '45064', '49496', '49497'], micros: 9, since: expect.any(String) });
  });

  it('dice desde cuándo y a qué hora terminó, en la hora de Chile', () => {
    expect(gpsSinceLabel(Date.parse('2026-12-08T08:30:00-03:00'), VIRGEN)).toBe('desde las 08:30');
    expect(gpsSinceLabel(Date.parse('2026-12-07T22:10:00-03:00'), VIRGEN)).toBe('desde ayer a las 22:10');
    expect(gpsAtLabel(Date.parse('2026-12-08T10:45:00-03:00'), VIRGEN)).toBe('a las 10:45');
    expect(gpsAtLabel(Date.parse('2026-12-07T23:50:00-03:00'), VIRGEN)).toBe('ayer a las 23:50');
  });
});
