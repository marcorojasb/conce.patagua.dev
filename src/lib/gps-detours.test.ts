import { beforeAll, describe, expect, it, vi } from 'vitest';
import * as routes from '@/data/routes';
import {
  activeGpsDetours,
  GPS_ENDED_KEEP_MS,
  gpsAtLabel,
  gpsBackAt,
  gpsDetourRoutine,
  gpsPassingTenths,
  gpsHabitParts,
  gpsRepeatsLabel,
  gpsSinceLabel,
  isNewGpsDetour,
  resolveGpsDetours,
  stopGpsDetours,
  stopGpsSections,
  sumRecent,
} from '@/lib/gps-detours';
import { activeGpsDetourItems, parseGpsDetours } from '@/realtime/gps-detours';
import { gpsDetoursFixture, gpsPartialDetoursFixture, LIENTUR_STREET, withHabit } from '@/realtime/gps-detours.fixtures';
import { FERIA_SUNDAY, FERIAS_FIXTURE, gpsFeriaDetoursFixture } from '@/realtime/gps-detours-feria.fixtures';
import { parseOfficialNotices } from '@/realtime/official-notices';
import { gpsPodaDetoursFixture, officialNoticesFixture, PODA_NOTICE, PODA_SATURDAY } from '@/realtime/official-notices.fixtures';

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

  it('los que siguen van primero, los nuevos antes de los que se repiten y los de más líneas antes; el que terminó, al final y con su hora', () => {
    const sections = resolveGpsDetours(items(MAY), routes.ROUTES, MAY);
    expect(sections.map((s) => [s.kind, s.lines.length, s.endedAt, s.repeats.length])).toEqual([
      ['calle', 27, null, 0],
      ['calle', 13, null, 0],
      ['linea', 1, null, 0],
      ['calle', 6, null, 1],
      ['calle', 3, MAY - 20 * MIN, 0],
    ]);
    expect(activeGpsDetours(sections)).toHaveLength(47);
  });

  it('se repite: los días anteriores con aviso a la misma hora, y entonces no es novedad', () => {
    const sections = resolveGpsDetours(items(MAY), routes.ROUTES, MAY);
    const victorLamas = sections.find((s) => s.stopIds[0] === stop('39547'))!;
    expect(victorLamas).toMatchObject({ stopIds: [stop('39547'), stop('35224')], fromStopId: stop('35223'), toStopId: stop('35225'), micros: 21 });
    expect(victorLamas.repeats).toEqual([MAY - 1530 * MIN]);
    expect(sections.map(isNewGpsDetour)).toEqual([true, true, true, false, false]);
    // Del recolector llegan como horas ISO: sin las que no se leen, sin repetidas, solo de antes del tramo y la más reciente primero.
    const raw = gpsDetoursFixture(MAY);
    const since = Date.parse(raw.sections[0].since);
    const iso = (ms: number) => new Date(ms).toISOString();
    (raw.sections[0] as { repeats: unknown }).repeats = ['no', iso(since - 2 * 1440 * MIN), iso(since - 1440 * MIN), iso(since - 2 * 1440 * MIN), iso(since + MIN), 7];
    const resolved = resolveGpsDetours(parseGpsDetours(raw)!, routes.ROUTES, MAY);
    const lientur = resolved.find((s) => s.stopIds[0] === stop('39600'))!;
    expect(lientur.repeats).toEqual([since - 1440 * MIN, since - 2 * 1440 * MIN]);
    expect(isNewGpsDetour(lientur)).toBe(false);
    // Aunque tiene más líneas, va después de los nuevos.
    expect(resolved.map((s) => s.stopIds[0]).slice(0, 2)).toEqual([stop('39660'), stop('42521')]);
  });

  it('lo de siempre a esta hora, según lo normal por hora y tipo de día, manda sobre «se repite»', () => {
    const habitual = resolveGpsDetours(parseGpsDetours(withHabit(gpsDetoursFixture(MAY)))!, routes.ROUTES, MAY);
    const victorLamas = habitual.find((s) => s.stopIds[0] === stop('39547'))!;
    expect(victorLamas.habit).toEqual({ dayType: 0, hours: [7, 9] });
    expect(gpsDetourRoutine(victorLamas)).toBe('habitual');
    expect(isNewGpsDetour(victorLamas)).toBe(false);
    // Los demás no traen nada de lo normal por hora: siguen con «se repite» (o novedad).
    expect(habitual.filter((s) => s !== victorLamas).every((s) => s.habit === null)).toBe(true);
    expect(habitual.map(isNewGpsDetour)).toEqual([true, true, true, false, false]);

    // Novedad a esta hora: aunque se repita otros días, cuenta como nuevo y va con los nuevos.
    const novel = resolveGpsDetours(parseGpsDetours(withHabit(gpsDetoursFixture(MAY), null))!, routes.ROUTES, MAY);
    const now = novel.find((s) => s.stopIds[0] === stop('39547'))!;
    expect(now.repeats).toHaveLength(1);
    expect(gpsDetourRoutine(now)).toBeNull();
    expect(isNewGpsDetour(now)).toBe(true);
    expect(novel.map((s) => [s.lines.length, isNewGpsDetour(s)])).toEqual([
      [27, true],
      [13, true],
      [6, true],
      [1, true],
      [3, false],
    ]);
    // Lo que no calza no se lee: sin lo normal por hora.
    const raw = withHabit(gpsDetoursFixture(MAY));
    for (const bad of [{ dayType: 4, hours: [7, 9] }, { dayType: 0, hours: [9, 7] }, { dayType: 0, hours: [7, 25] }, { dayType: 0, hours: ['7', 9] }, 'hábil']) {
      const copy = structuredClone(raw);
      (copy.sections.find((s) => s.repeats?.length) as { habit: unknown }).habit = bad;
      const section = parseGpsDetours(copy)!.find((s) => s.stops[0] === '39547')!;
      expect(section.habit).toBeNull();
    }
  });

  it('dice los días y las horas de lo de siempre, para su etiqueta', () => {
    expect(gpsHabitParts({ dayType: 0, hours: [7, 9] })).toEqual({ days: 'días hábiles', hours: '07:00–09:00' });
    expect(gpsHabitParts({ dayType: 1, hours: [20, 24] })).toEqual({ days: 'sábados', hours: '20:00–00:00' });
    expect(gpsHabitParts({ dayType: 2, hours: [10, 14] })).toEqual({ days: 'domingos y festivos', hours: '10:00–14:00' });
    expect(gpsHabitParts({ dayType: 0, hours: null })).toBeNull();
    // Lo de siempre solo ese día de la semana (una feria de los martes).
    expect(gpsHabitParts({ dayType: 0, hours: [7, 17], weekday: 1 })).toEqual({ days: 'martes', hours: '07:00–17:00' });
    expect(gpsHabitParts({ dayType: 2, hours: [6, 18], weekday: 6 })).toEqual({ days: 'domingos', hours: '06:00–18:00' });
  });

  it('dice en qué días se repite, desde hoy y en la hora de Chile', () => {
    const day = (iso: string) => Date.parse(iso);
    const monday = day('2026-12-07T07:30:00-03:00');
    const sunday = day('2026-12-06T07:20:00-03:00');
    const saturday = day('2026-12-05T07:45:00-03:00');
    const friday = day('2026-12-04T07:10:00-03:00');
    expect(gpsRepeatsLabel([monday], VIRGEN)).toBe('ayer');
    expect(gpsRepeatsLabel([monday, day('2026-12-07T08:30:00-03:00'), sunday], VIRGEN)).toBe('ayer y el domingo 6');
    expect(gpsRepeatsLabel([monday, sunday, saturday], VIRGEN)).toBe('ayer, el domingo 6 y el sábado 5');
    expect(gpsRepeatsLabel([monday, sunday, saturday, friday], VIRGEN)).toBe('ayer y otros 3 días');
    // Pasada la medianoche, el día anterior al de hoy en Chile (las 01:00 UTC del 8 son las 22:00 del 7).
    expect(gpsRepeatsLabel([day('2026-12-08T01:00:00Z')], VIRGEN)).toBe('ayer');
  });

  it('un desvío que terminó se muestra una hora y después sale', () => {
    const later = MAY + GPS_ENDED_KEEP_MS - 20 * MIN + MIN;
    const sections = resolveGpsDetours(items(MAY), routes.ROUTES, later);
    expect(sections.some((s) => s.endedAt != null)).toBe(false);
    expect(sections).toHaveLength(4);
  });

  it('un sentido con aviso curado vigente no repite el desvío del GPS, y un tramo sin otras líneas no sale', () => {
    const sections = resolveGpsDetours(items(VIRGEN), routes.ROUTES, VIRGEN);
    // Las 27 líneas que bajan por Lientur ya están en el aviso del cerro La Virgen: el tramo entero sale.
    expect(sections.map((s) => s.stopIds[0])).toEqual([stop('39660'), stop('42521'), stop('39547'), stop('49137')]);
    // En Víctor Lamas, las cuatro que bajan por Lientur también: quedan la 40G y la 20A, con sus micros y desde la primera.
    expect(sections[2].lines.map((l) => l.code)).toEqual(['40G', '20A']);
    expect(sections[2]).toMatchObject({ micros: 4, since: VIRGEN - 114 * MIN });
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
    expect(old).toHaveLength(47);
    expect(old.every((s) => s.repeats.length === 0)).toBe(true);
    expect(old[0]).toMatchObject({ kind: 'linea', from: null, to: null, endedAt: null, lines: [expect.objectContaining({ route: '43JT' })] });
    expect(resolveGpsDetours(old, routes.ROUTES, MAY).every((s) => s.lines.length === 1)).toBe(true);
    expect(parseGpsDetours({ network })).toBeNull();
  });

  it('el planificador recibe solo los sentidos de los desvíos que siguen', () => {
    // También los de un tramo que se repite: esas micros igual no pasan.
    const active = activeGpsDetourItems(items(MAY));
    expect(active).toHaveLength(47);
    expect(active.some((d) => d.route === '20VA')).toBe(true);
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

describe('desvíos junto a una feria libre de hoy', () => {
  const SUNDAY = Date.parse(FERIA_SUNDAY);
  const resolve = (now = SUNDAY, ferias = FERIAS_FIXTURE, raw = gpsFeriaDetoursFixture()) => resolveGpsDetours(parseGpsDetours(raw)!, routes.ROUTES, now, [], ferias);
  const feriaOf = (sections: ReturnType<typeof resolve>) => sections.map((s) => [s.stopIds[0], s.feria?.id ?? null]);

  it('el domingo 13 a las 11:00, cuatro de los cinco tramos están junto a la feria de ese día: no son novedad', () => {
    const sections = resolve();
    expect(feriaOf(sections)).toEqual([
      [stop('50017'), null],
      [stop('49137'), 985],
      [stop('91143'), 948],
      [stop('35776'), 961],
      [stop('91066'), 961],
    ]);
    // La 30N en Penco va primero: es la única novedad. La feria de Penco es de los sábados.
    expect(sections.map((s) => gpsDetourRoutine(s))).toEqual([null, 'feria', 'feria', 'feria', 'feria']);
    expect(sections.map(isNewGpsDetour)).toEqual([true, false, false, false, false]);
  });

  it('sin ferias, otro día o cuando la feria ya no está en la calle, son novedad', () => {
    expect(resolve(SUNDAY, []).every((s) => s.feria === null && isNewGpsDetour(s))).toBe(true);
    // A las 20:01 la de San Pedro de la Costa (07:00–16:00) ya se limpió; la de Hualpén 3 (09:30–16:30), hasta las 20:30.
    const late = resolve(Date.parse('2026-12-13T20:01:00-03:00'));
    expect(feriaOf(late).filter(([, id]) => id != null)).toEqual([[stop('49137'), 985]]);
    // Los mismos tramos un día antes, el sábado: el de la 30N queda junto a la feria de Penco, que es de los sábados; los demás, de nada.
    const raw = gpsFeriaDetoursFixture();
    const dayBefore = (iso: string) => new Date(Date.parse(iso) - 1440 * MIN).toISOString();
    for (const s of raw.sections) {
      Object.assign(s, { since: dayBefore(s.since), detectedAt: dayBefore(s.detectedAt) });
      for (const l of s.lines) Object.assign(l, { since: dayBefore(l.since), lastJump: dayBefore(l.lastJump) });
    }
    expect(feriaOf(resolve(SUNDAY - 1440 * MIN, FERIAS_FIXTURE, raw)).filter(([, id]) => id != null)).toEqual([[stop('50017'), 956]]);
  });

  it('un desvío que terminó sigue junto a su feria hasta que volvieron a pasar', () => {
    const raw = gpsFeriaDetoursFixture();
    const hualpen = raw.sections.find((s) => s.stops[0] === '49137')!;
    Object.assign(hualpen, { endedAt: '2026-12-13T22:48:00.000Z', backAt: '2026-12-13T21:26:00.000Z' });
    // Volvieron a pasar a las 18:26 y se supo a las 19:48: a las 20:40 la feria ya no está en la calle, pero sí lo estaba al volver.
    const [ended] = resolve(Date.parse('2026-12-13T20:40:00-03:00'), FERIAS_FIXTURE, raw).filter((s) => s.endedAt != null);
    expect(ended.feria?.id).toBe(985);
    expect(isNewGpsDetour(ended)).toBe(false);
  });
});

describe('desvíos con aviso oficial de un corte o un evento', () => {
  const SATURDAY = Date.parse(PODA_SATURDAY);
  const official = parseOfficialNotices(officialNoticesFixture())!;
  const resolve = (now = SATURDAY, notices = official) => resolveGpsDetours(parseGpsDetours(gpsPodaDetoursFixture())!, routes.ROUTES, now, [], [], notices);
  const noticeOf = (sections: ReturnType<typeof resolve>) => sections.map((s) => [s.stopIds[0], s.notice?.id ?? null]);

  it('el sábado 12 a las 12:00, los dos tramos de Abdón Cifuentes son por la poda: siguen siendo novedad', () => {
    const sections = resolve();
    expect(noticeOf(sections)).toEqual([
      [stop('39537'), PODA_NOTICE.id],
      [stop('91033'), null],
      [stop('40193'), PODA_NOTICE.id],
      [stop('39763'), null],
      [stop('40947'), null],
    ]);
    // No es una rutina: el chip los cuenta, como a los otros dos que siguen.
    expect(sections.map((s) => gpsDetourRoutine(s))).toEqual([null, null, null, null, null]);
    expect(sections.map(isNewGpsDetour)).toEqual([true, true, true, true, false]);
  });

  it('sin avisos, o cuando el corte ya terminó hace más de dos horas, no hay aviso', () => {
    expect(resolve(SATURDAY, []).every((s) => s.notice === null)).toBe(true);
    // A las 18:01 el desvío de Sady Zañartu seguiría, pero la poda terminó a las 16:00.
    expect(noticeOf(resolve(Date.parse('2026-12-12T18:01:00-03:00'))).filter(([, id]) => id != null)).toEqual([]);
    expect(noticeOf(resolve(Date.parse('2026-12-12T17:59:00-03:00'))).filter(([, id]) => id != null)).toHaveLength(2);
  });
});

describe('cuántas de las últimas micros pasan y desde cuándo volvieron a pasar', () => {
  const partial = (now: number) => parseGpsDetours(gpsPartialDetoursFixture(now))!;

  it('trae lo de las últimas micros del tramo y de cada línea, y desde cuándo volvieron a pasar', () => {
    const [rios, reconquista] = resolveGpsDetours(partial(MAY), routes.ROUTES, MAY);
    expect(rios).toMatchObject({ endedAt: null, backAt: null, recent: { passed: 32, skipped: 118 } });
    expect(rios.lines).toHaveLength(7);
    expect(rios.lines.find((l) => l.code === '62N')).toMatchObject({ recent: { passed: 2, skipped: 28 }, backAt: null });
    // Volvieron a pasar 24 minutos antes de que se supiera: las fichas dicen esa hora.
    expect(reconquista).toMatchObject({ endedAt: MAY - 5 * MIN, backAt: MAY - 29 * MIN });
    expect(gpsBackAt(reconquista)).toBe(MAY - 29 * MIN);
    expect(reconquista.lines.every((l) => l.backAt === MAY - 29 * MIN)).toBe(true);
    // Sin la primera micro que volvió, la hora en que se supo.
    expect(gpsBackAt({ endedAt: MAY - 5 * MIN, backAt: null })).toBe(MAY - 5 * MIN);
    expect(gpsBackAt({ endedAt: null, backAt: null })).toBeNull();
  });

  it('cuántas de cada 10 pasan: 0 si ninguna, entre 1 y 9 si algunas, null si no se sabe', () => {
    expect(gpsPassingTenths(null)).toBeNull();
    expect(gpsPassingTenths({ passed: 0, skipped: 0 })).toBeNull();
    expect(gpsPassingTenths({ passed: 0, skipped: 12 })).toBe(0);
    // Juan Antonio Ríos: 32 de 150; La Reconquista: 2 de 30 redondea a 1, no a 0.
    expect(gpsPassingTenths({ passed: 32, skipped: 118 })).toBe(2);
    expect(gpsPassingTenths({ passed: 2, skipped: 28 })).toBe(1);
    expect(gpsPassingTenths({ passed: 1, skipped: 99 })).toBe(1);
    // Nunca «todas» si alguna no pasó.
    expect(gpsPassingTenths({ passed: 19, skipped: 1 })).toBe(9);
  });

  it('sin todas sus líneas, lo del tramo es lo de las que quedan', () => {
    const items = partial(MAY);
    // Una línea que el visor no tiene: sale del tramo, y lo suyo también.
    items[0].lines.push({ ...items[0].lines[0], route: 'NO-EXISTE', recent: { passed: 40, skipped: 0 } });
    const [rios] = resolveGpsDetours(items, routes.ROUTES, MAY);
    expect(rios.lines).toHaveLength(7);
    expect(rios.recent).toEqual({ passed: 18, skipped: 112 });
    expect(sumRecent(rios.lines)).toEqual({ passed: 18, skipped: 112 });
    expect(sumRecent([{ recent: null }, { recent: { passed: 1, skipped: 2 } }])).toEqual({ passed: 1, skipped: 2 });
    expect(sumRecent([{ recent: null }])).toBeNull();
  });

  it('deja fuera lo que no calza: conteos que no son enteros y la vuelta sin fin o después de él', () => {
    const raw = gpsPartialDetoursFixture(MAY);
    const [rios, reconquista] = raw.sections;
    const odd = parseGpsDetours({
      ...raw,
      sections: [
        { ...rios, recent: { passed: -1, skipped: 3 }, lines: rios.lines.map((l) => ({ ...l, recent: { passed: 1.5, skipped: 2 } })), backAt: reconquista.backAt },
        { ...reconquista, backAt: new Date(MAY + MIN).toISOString() },
      ],
    })!;
    expect(odd[0].recent).toBeNull();
    expect(odd[0].lines.every((l) => l.recent === null)).toBe(true);
    // Sigue: no tiene desde cuándo volvieron.
    expect(odd[0].backAt).toBeNull();
    // Volvieron después de que se supo: no calza.
    expect(odd[1].backAt).toBeNull();
    // La lista de antes no trae nada de esto.
    const { network, generatedAt, detours } = raw;
    expect(parseGpsDetours({ network, generatedAt, detours })!.every((s) => s.recent === null && s.backAt === null)).toBe(true);
  });
});
