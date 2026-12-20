import { describe, expect, it } from 'vitest';
import type { MeasuredFrequency } from '@/realtime/frequency';
import {
  directionEdges,
  EDGE_EXTEND_MIN,
  measuredDirectionEdges,
  measuredDirectionWindow,
  measuredRouteSpans,
  measuredStopEdges,
  type StopPlace,
} from './measured-edges';

// Paraderos cada 500 m hacia el norte: a 15 km/h, 2 min entre uno y otro.
const M_PER_DEG = 111_195;
const IDS = Array.from({ length: 12 }, (_, i) => `S${i}`);
const place: StopPlace = (id) => {
  const i = IDS.indexOf(id);
  return i < 0 ? null : [-36.8 + (i * 500) / M_PER_DEG, -73.05];
};
const every2 = (start: number) => IDS.map((_, i) => start + i * 2);

function line(first: (number | null)[], last: (number | null)[], days = first.map(() => 3), measuredDays = 3): MeasuredFrequency {
  const h = Array.from({ length: 24 }, () => 600);
  return {
    generatedAt: '2026-12-14T04:00:00Z',
    dayType: 0,
    window: 28,
    days: measuredDays,
    source: 'service',
    directions: new Map([['99X#0', { h, w: h, m: null, stops: { ids: IDS, first, last, days } }]]),
  };
}

describe('measuredStopEdges', () => {
  it('la primera y la última del paradero cuando son el viaje de una micro', () => {
    const frequency = line(every2(400), every2(1300));
    expect(measuredStopEdges(frequency, '99X#0', 'gtfs-stop-S5', place)).toEqual({ first: 410, last: 1310 });
    expect(measuredStopEdges(frequency, '99X#1', 'gtfs-stop-S5', place)).toBeNull();
    expect(measuredStopEdges(frequency, '99X#0', 'gtfs-stop-Z', place)).toBeNull();
    expect(measuredStopEdges(null, '99X#0', 'gtfs-stop-S5', place)).toBeNull();
  });

  it('también en las puntas: la cabecera y el último paradero', () => {
    const frequency = line(every2(400), every2(1300));
    expect(measuredStopEdges(frequency, '99X#0', 'gtfs-stop-S0', place)).toEqual({ first: 400, last: 1300 });
    expect(measuredStopEdges(frequency, '99X#0', 'gtfs-stop-S11', place)).toEqual({ first: 422, last: 1322 });
  });

  it('la primera micro que el GPS vio recién avanzado el viaje: en la cabecera, siguiendo su viaje hacia atrás', () => {
    // En S0 y S1 la primera que quedó es otra micro, 40 min después.
    const late = every2(400);
    late[0] = 440;
    late[1] = 442;
    const edges = measuredDirectionEdges(line(late, every2(1300)), '99X#0', place)!;
    expect(edges.first.slice(0, 4)).toEqual([400, 402, 404, 406]);
  });

  it('la última que se apagó antes del final: sigue hasta el último paradero', () => {
    // De S9 en adelante la última que quedó es la micro anterior, una hora antes.
    const off = every2(1300);
    off[9] = 1258;
    off[10] = 1260;
    off[11] = 1262;
    const edges = measuredDirectionEdges(line(every2(400), off), '99X#0', place)!;
    expect(edges.last.slice(8)).toEqual([1316, 1318, 1320, 1322]);
  });

  it(`hacia las puntas solo hasta ${EDGE_EXTEND_MIN} min de viaje: más lejos no hay dato`, () => {
    // El viaje se ve bien recién desde S5: S1 queda a 8 min, S0 a 10.
    const first = [500, 501, 502, 503, 504, ...every2(400).slice(5)];
    const edges = measuredDirectionEdges(line(first, every2(1300)), '99X#0', place)!;
    expect(edges.first.slice(0, 6)).toEqual([null, 402, 404, 406, 408, 410]);
  });

  it('un paradero raro en medio del viaje va con la hora de sus vecinos', () => {
    const odd = every2(400);
    odd[6] = 470;
    const edges = measuredDirectionEdges(line(odd, every2(1300)), '99X#0', place)!;
    expect(edges.first[6]).toBe(412);
  });

  it('pide al menos 2 días y la mitad de los medidos', () => {
    const days = IDS.map(() => 3);
    days[5] = 1;
    // S5 sin días suficientes: se interpola entre sus vecinos del mismo viaje.
    expect(measuredStopEdges(line(every2(400), every2(1300), days), '99X#0', 'gtfs-stop-S5', place)).toEqual({ first: 410, last: 1310 });
    expect(measuredStopEdges(line(every2(400), every2(1300), IDS.map(() => 3), 8), '99X#0', 'gtfs-stop-S5', place)).toBeNull();
    expect(measuredStopEdges(line(every2(400), every2(1300), IDS.map(() => 4), 8), '99X#0', 'gtfs-stop-S5', place)).toEqual({
      first: 410,
      last: 1310,
    });
  });

  it('si el sentido pasa dos veces por el paradero, la más temprana y la más tarde', () => {
    const ids = [...IDS];
    ids[8] = 'S2';
    const stops = { ids, first: every2(400), last: every2(1300), days: ids.map(() => 3) };
    const frequency: MeasuredFrequency = { ...line(every2(400), every2(1300)), directions: new Map([['99X#0', { h: [], w: [], m: null, stops }]]) };
    expect(measuredStopEdges(frequency, '99X#0', 'gtfs-stop-S2', place)).toEqual({ first: 404, last: 1316 });
  });
});

describe('directionEdges', () => {
  it('sin ningún paradero con días suficientes, nada', () => {
    const stops = { ids: IDS, first: every2(400), last: every2(1300), days: IDS.map(() => 1) };
    const edges = directionEdges(stops, 3, place);
    expect(edges.first.every((value) => value == null)).toBe(true);
    expect(edges.last.every((value) => value == null)).toBe(true);
  });

  it('con un tramo más largo y otro suelto que no calza, se queda con el largo', () => {
    // S0–S3 son otra micro (20 min después) y no siguen el mismo viaje que S4–S11.
    const first = [...every2(420).slice(0, 4), ...every2(400).slice(4)];
    const edges = directionEdges({ ids: IDS, first, last: every2(1300), days: IDS.map(() => 3) }, 3, place);
    expect(edges.first).toEqual(every2(400));
  });
});

describe('measuredDirectionWindow y measuredRouteSpans', () => {
  it('salidas de la cabecera y de la primera a la última micro del sentido', () => {
    expect(measuredDirectionWindow(line(every2(400), every2(1300)), '99X#0', place)).toEqual({
      firstDeparture: 400,
      lastDeparture: 1300,
      firstSeen: 400,
      lastSeen: 1322,
    });
    expect(measuredDirectionWindow(line(every2(400), every2(1300)), '99X#1', place)).toBeNull();
  });

  it('sin la cabecera en el viaje, sin salidas pero con las horas en que corre', () => {
    const first = [500, 501, 502, 503, 504, ...every2(400).slice(5)];
    const window = measuredDirectionWindow(line(first, every2(1300)), '99X#0', place)!;
    expect(window.firstDeparture).toBeNull();
    expect(window.firstSeen).toBe(402);
  });

  it('junta los sentidos de cada línea si se tocan o los separa una hora o menos', () => {
    const h = Array.from({ length: 24 }, () => 600);
    const stops = (first: number, last: number) => ({ ids: IDS, first: every2(first), last: every2(last), days: IDS.map(() => 3) });
    const frequency: MeasuredFrequency = {
      ...line(every2(400), every2(1300)),
      directions: new Map([
        ['99X#0', { h, w: h, m: null, stops: stops(400, 700) }],
        ['99X#1', { h, w: h, m: null, stops: stops(760, 1300) }],
        ['98Y#0', { h, w: h, m: null, stops: stops(360, 600) }],
        ['98Y#1', { h, w: h, m: null, stops: stops(800, 1200) }],
      ]),
    };
    const spans = measuredRouteSpans(frequency, place, 60);
    expect(spans.get('99X')).toEqual([[400, 1322]]);
    expect(spans.get('98Y')).toEqual([
      [360, 622],
      [800, 1222],
    ]);
    expect(measuredRouteSpans(null, place, 60).size).toBe(0);
  });
});
