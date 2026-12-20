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
  tacoMinutesLabel,
  tacosFor,
  tacosLead,
  tacosOnLeg,
  tacoSpans,
  tacosTitle,
  tacoSpeedLabel,
  trechoLabel,
  trechoPlace,
} from '@/lib/anomalies';
import { stopName } from '@/lib/gps-detours';
import { ANOMALIES_MAX_AGE_MS, currentAnomalies, parseAnomalies } from '@/realtime/anomalies';
import { anomaliesFixture, emptyAnomalies, outageAnomaliesFixture, replayAnomaliesFixture } from '@/realtime/anomalies.fixtures';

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
    // Paicaví se repite el lunes 14 y el jueves 10 (los días hábiles 1.º y 3.º antes del martes 15); 21 de Mayo, no.
    expect(parsed?.tacos.map((t) => t.repeats)).toEqual([['2026-12-14', '2026-12-10'], []]);
    // Lo que no es una fecha, fuera; una repetida, una vez.
    expect(parseAnomalies({ ...raw, tacos: [{ ...raw.tacos[0], repeats: ['2026-12-14', '2026-12-14', '14-12-2026', 3, null] }] })?.tacos[0].repeats).toEqual(['2026-12-14']);
    expect(parseAnomalies({ ...raw, tacos: [{ ...raw.tacos[0], repeats: '2026-12-14' }] })?.tacos[0].repeats).toEqual([]);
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

  it('lleva los tacos a paraderos y sentidos del visor que pasan por sus dos puntas, el que más minutos suma primero', () => {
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
    // Los días en que se repite, al mediodía de Chile, el más reciente primero.
    expect(paicavi.repeats).toEqual([Date.parse('2026-12-14T12:00:00-03:00'), Date.parse('2026-12-10T12:00:00-03:00')]);
    expect(veintiuno.repeats).toEqual([]);
  });

  it('un taco se repite solo en días antes del de la evaluación, del más reciente al más viejo', () => {
    const raw = anomaliesFixture(NOW);
    const parsed = parseAnomalies({ ...raw, tacos: [{ ...raw.tacos[0], repeats: ['2026-12-09', '2026-12-15', '2026-12-16', '2026-12-11'] }] })!;
    const [taco] = resolveAnomalies(parsed, routes.ROUTES).tacos;
    expect(taco.repeats).toEqual([Date.parse('2026-12-11T12:00:00-03:00'), Date.parse('2026-12-09T12:00:00-03:00')]);
  });

  it('con la punta de la tarde real del 11-12-2026, primero el que más minutos le suma a quien va en sus micros', () => {
    const resolved = resolveAnomalies(parseAnomalies(replayAnomaliesFixture(NOW))!, routes.ROUTES);
    // Gran Bretaña (1,4 km a 4 km/h: 21 min en vez de 1) antes que 160 m a 2 km/h (5 en vez de 1), aunque los dos van a 7 y 13 % de lo común.
    expect(resolved.tacos.map((t) => t.id)).toEqual([
      '49346>49348',
      '35783>31013',
      '35859>35665',
      '44897>40993',
      '42249>42250',
      '42210>42216',
      '8921285>38533',
      '35700>35701',
      '51099>51100',
      '42247>42248',
    ]);
    expect(resolved.tacos.every((t) => t.days === 2)).toBe(true);
    const [granBretana] = resolved.tacos;
    expect(tacoMinutesLabel(granBretana)).toBe('21 min en vez de 1');
    expect(trechoLabel(granBretana.stopIds.map(stopName))).toBe('Gran Bretaña, de Edyce a Bb');
    // La fuente escribe la Autopista de otra forma en cada punta: entre sus dos paraderos.
    const autopista = resolved.tacos.find((t) => t.id === '8921285>38533')!;
    expect(trechoLabel(autopista.stopIds.map(stopName))).toBe(
      'entre Autopista Concepción esq. Talcahuano 7100 y Autopista Concep Talcahuano esq. Río Colorado Oriente',
    );
    expect(tacosLead(resolved.tacos, stopName)).toBe('Gran Bretaña, Instituto Forestal y 8 más');
    expect(tacosLead(resolved.tacos.slice(0, 3), stopName)).toBe('Gran Bretaña, Instituto Forestal y Av. Diagonal Biobío');
  });

  it('nombra el trecho por su calle cuando los nombres de sus paraderos lo dicen', () => {
    expect(trechoPlace(['Gran Bretaña esq. Edyce Oriente', 'Gran Bretaña esq. Inchalam', 'Gran Bretaña esq. Bb Oriente'])).toEqual({
      street: 'Gran Bretaña',
      from: 'Edyce',
      to: 'Bb',
    });
    // Un paradero del medio sin esquina no lo impide si dos tercios la nombran.
    expect(trechoPlace(['21 de Mayo esq. Argomedo Oriente', 'Laguna Redonda 21 de Mayo', '21 de Mayo esq. Magallanes'])).toEqual({
      street: '21 de Mayo',
      from: 'Argomedo',
      to: 'Magallanes',
    });
    // El nombre a veces dice primero la calle que cruza.
    expect(trechoPlace(['Edyce esq. Gran Bretaña', 'Gran Bretaña esq. Bb'])).toEqual({ street: 'Gran Bretaña', from: 'Edyce', to: 'Bb' });
    // Una calle con número por nombre conserva su lado («1 Sur» no es «1»).
    expect(trechoPlace(['Colón esq. 1 Sur', 'Colón esq. Las Heras'])).toEqual({ street: 'Colón', from: '1 Sur', to: 'Las Heras' });
    // El trecho dobla, una punta no es esquina o la calle va escrita de otra forma: no se dice.
    expect(trechoPlace(['Juan Antonio Ríos esq. Gran Bretaña Poniente', 'Gran Bretaña 1200 Oriente'])).toBeNull();
    expect(trechoPlace(['Autopista Concepción esq. Talcahuano 7100', 'Autopista Concep Talcahuano esq. Río Colorado Oriente'])).toBeNull();
    expect(trechoPlace(['Paicaví esq. Paredes'])).toBeNull();
  });

  it('el planificador sabe qué tacos cruza una micro entre la subida y la bajada', () => {
    const resolved = resolveAnomalies(parseAnomalies(replayAnomaliesFixture(NOW))!, routes.ROUTES);
    const taco = resolved.tacos.find((t) => t.id === '49346>49348')!;
    const line = taco.lines[0];
    const route = routes.ROUTES_BY_ID.get(line.routeId)!;
    const direction = route.directions!.find((d) => d.directionId === line.directionId)!;
    const ids = direction.stops.map((s) => s.id);
    const from = ids.indexOf(taco.fromStopId);
    const to = ids.indexOf(taco.toStopId);
    expect(from).toBeGreaterThan(1);
    expect(to).toBeLessThan(ids.length - 2);
    const on = (board: number, alight: number, dir = direction) => tacosOnLeg(resolved.tacos, route.id, dir, ids[board], ids[alight]).map((t) => t.id);
    expect(on(from - 2, to + 2)).toContain('49346>49348');
    // Subir en medio del trecho también lo cruza; subir después o bajarse antes, no.
    expect(on(from + 1, to + 2)).toContain('49346>49348');
    expect(on(to, to + 2)).not.toContain('49346>49348');
    expect(on(from - 2, from)).not.toContain('49346>49348');
    // El otro sentido de la línea no lo cruza.
    const other = route.directions!.find((d) => d.directionId !== line.directionId);
    if (other) {
      const a = other.stops[0].id;
      const b = other.stops[other.stops.length - 1].id;
      expect(tacosOnLeg(resolved.tacos, route.id, other, a, b).map((t) => t.id)).not.toContain('49346>49348');
    }
  });

  it('la lista de paraderos de un sentido sabe dónde cae cada taco suyo, en el orden del recorrido', () => {
    const resolved = resolveAnomalies(parseAnomalies(replayAnomaliesFixture(NOW))!, routes.ROUTES);
    const taco = resolved.tacos.find((t) => t.id === '49346>49348')!;
    const line = taco.lines[0];
    const route = routes.ROUTES_BY_ID.get(line.routeId)!;
    const direction = route.directions!.find((d) => d.directionId === line.directionId)!;
    const spans = tacoSpans(resolved.tacos, route.id, direction);
    const span = spans.find((s) => s.taco.id === taco.id)!;
    expect(direction.stops[span.from].id).toBe(taco.fromStopId);
    expect(direction.stops[span.to].id).toBe(taco.toStopId);
    expect(spans.map((s) => s.from)).toEqual([...spans.map((s) => s.from)].sort((a, b) => a - b));
    // Solo los de ese sentido de esa línea.
    for (const s of spans) expect(s.taco.lines.some((l) => l.routeId === route.id && l.directionId === direction.directionId)).toBe(true);
    const other = route.directions!.find((d) => d.directionId !== line.directionId);
    if (other) expect(tacoSpans(resolved.tacos, route.id, other).map((s) => s.taco.id)).not.toContain(taco.id);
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
    expect(tacoMinutesLabel({ meters: 1375, kmh: 4, typicalKmh: 55.7 })).toBe('21 min en vez de 1');
    // En minutos enteros da lo mismo: no se dice.
    expect(tacoMinutesLabel({ meters: 100, kmh: 20, typicalKmh: 25 })).toBeNull();
    expect(tacosTitle(1)).toBe('Taco fuera de lo común');
    expect(tacosTitle(3)).toBe('3 tacos fuera de lo común');
    expect(noPassTitle([{ routeId: 'a' }, { routeId: 'a' }])).toBe('Una línea no pasa');
    expect(noPassTitle([{ routeId: 'a' }, { routeId: 'b' }])).toBe('2 líneas no pasan');
  });
});
