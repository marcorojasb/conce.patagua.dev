import { describe, expect, it } from 'vitest';
import type { Anomalies, LineAnomalyItem } from '@/realtime/anomalies';
import type { MeasuredDirection, MeasuredFrequency } from '@/realtime/frequency';
import { directionKey, estimatesDirection, gpsCoverage, type GpsCoverageInput } from '@/realtime/gps-coverage';
import type { GpsVehicle, RouteVehiclesState, ServiceGps } from '@/realtime/route-vehicles';

const NOW = Date.parse('2026-12-11T21:43:00Z');
const HOUR = 18;

// Tres líneas consultadas: la 30Q/E (ida y regreso), la 421 (ida y regreso) y la 201, que suma los buses AU.
const ROUTE_BY_PAIR = new Map<string, { routeId: string; directionId: 0 | 1 }>([
  ['30Q:I', { routeId: 'r-30', directionId: 0 }],
  ['30E:R', { routeId: 'r-30', directionId: 1 }],
  ['421I:I', { routeId: 'r-421', directionId: 0 }],
  ['421R:R', { routeId: 'r-421', directionId: 1 }],
  ['201:I', { routeId: 'r-201', directionId: 0 }],
  ['201AUI:I', { routeId: 'r-201', directionId: 0 }],
]);
const CODES: Record<string, string> = { 'r-30': '30QE', 'r-421': '421', 'r-201': '201' };

function bus(plate: string, ageMs: number): GpsVehicle {
  return { service: '30Q', direction: 'I', plate, lat: -36.8, lng: -73.05, bearing: 0, reportedAt: NOW - ageMs, universalAccess: false, electric: false };
}
const ok = (...vehicles: GpsVehicle[]): ServiceGps => ({ status: 'ok', fetchedAt: NOW - 10_000, vehicles });

function hourly(values: Record<number, number>): number[] {
  return Array.from({ length: 24 }, (_, hour) => values[hour] ?? 0);
}
function measured(fields: Partial<MeasuredDirection> = {}): MeasuredDirection {
  return { h: hourly({ 7: 600, 18: 600 }), w: hourly({ 7: 300, 18: 300 }), m: hourly({ 7: 8, 18: 8 }), stops: null, ...fields };
}
function frequency(directions: Record<string, MeasuredDirection>, dayType: 0 | 1 | 2 = 0): MeasuredFrequency {
  return { generatedAt: '2026-12-11T20:30:00Z', dayType, window: 28, days: 2, source: 'service', directions: new Map(Object.entries(directions)) };
}

const NO_ANOMALIES: Pick<Anomalies, 'outage' | 'lines'> = { outage: false, lines: [] };

function input(overrides: Partial<GpsCoverageInput> & { byService?: Record<string, ServiceGps> } = {}): GpsCoverageInput {
  const { byService, ...rest } = overrides;
  const state: Pick<RouteVehiclesState, 'byService' | 'lastFailure'> = {
    byService: byService ?? {
      '30Q:I': ok(bus('AA11', 20_000)),
      '30E:R': ok(),
      '421I:I': ok(),
      '421R:R': ok(),
      '201:I': ok(),
      '201AUI:I': ok(bus('BB22', 60_000)),
    },
    lastFailure: null,
  };
  return {
    routeByPair: ROUTE_BY_PAIR,
    codeOf: (id) => CODES[id],
    state,
    now: NOW,
    frequency: frequency({ '30QE#0': measured(), '30QE#1': measured(), '201#0': measured() }),
    fallback: null,
    hour: HOUR,
    anomalies: NO_ANOMALIES,
    ...rest,
  };
}

const states = (i: GpsCoverageInput) => Object.fromEntries(gpsCoverage(i).byDirection);

describe('gpsCoverage', () => {
  it('con micros con GPS, GPS; sin micros donde suele haber, pausa; nunca medido, sin GPS', () => {
    expect(states(input())).toEqual({
      'r-30#0': 'gps',
      // La 30E a esta hora suele tener 8 micros con GPS: todas en la cabecera, no se inventa nada.
      'r-30#1': 'pause',
      // La 421 no está en la medición: el GPS nunca la ve.
      'r-421#0': 'no-gps',
      'r-421#1': 'no-gps',
      // La 201 con un solo bus AU con GPS ya es «con GPS».
      'r-201#0': 'gps',
    });
  });

  it('una micro de hace más de 5 min no cuenta', () => {
    const i = input({ byService: { ...input().state.byService, '30Q:I': ok(bus('AA11', 6 * 60_000)) } });
    expect(states(i)['r-30#0']).toBe('pause');
  });

  it('a la hora en que suele no andar ninguna, fuera de servicio', () => {
    const i = input({ hour: 23 });
    expect(states(i)['r-30#1']).toBe('off');
  });

  it('a una hora en que la app casi siempre lo da sin GPS, sin GPS', () => {
    const a = hourly({ 18: 64 });
    const i = input({ frequency: frequency({ '30QE#0': measured(), '30QE#1': measured({ a }), '201#0': measured() }) });
    expect(states(i)['r-30#1']).toBe('no-gps');
    expect(states({ ...i, hour: 7 })['r-30#1']).toBe('pause');
  });

  it('el detector del recolector confirma «sin GPS» (pero no por los buses AU solos)', () => {
    const line = (route: string, directionId: 0 | 1, universal = false): LineAnomalyItem => ({
      route,
      directionId,
      universal,
      kind: 'sin-gps',
      since: NOW - 15 * 60_000,
      expectedMicros: 8,
      gpsNow: 0,
      minutes: null,
      typicalMinutes: null,
      days: null,
    });
    const i = input({ anomalies: { outage: false, lines: [line('30QE', 1)] } });
    expect(states(i)['r-30#1']).toBe('no-gps');
    const au = input({ byService: { ...input().state.byService, '201AUI:I': ok() }, anomalies: { outage: false, lines: [line('201', 0, true)] } });
    expect(states(au)['r-201#0']).toBe('pause');
  });

  it('una consulta que falló deja ese sentido sin GPS; mientras no llega, pendiente', () => {
    const i = input({ byService: { '30Q:I': { status: 'unavailable' }, '421I:I': ok() } });
    const s = states(i);
    expect(s['r-30#0']).toBe('no-gps');
    expect(s['r-30#1']).toBe('pending');
    expect(s['r-421#0']).toBe('no-gps');
  });

  it('con la fuente caída o el recolector diciendo outage, todo se estima menos lo que tiene GPS', () => {
    const caida = input({ byService: {}, state: { byService: {}, lastFailure: 'unavailable' } });
    const result = gpsCoverage(caida);
    expect(result.sourceDown).toBe(true);
    expect(new Set(result.byDirection.values())).toEqual(new Set(['no-gps']));
    const outage = gpsCoverage(input({ anomalies: { outage: true, lines: [] } }));
    expect(outage.sourceDown).toBe(true);
    expect(outage.byDirection.get('r-30#0')).toBe('gps');
    expect(outage.byDirection.get('r-30#1')).toBe('no-gps');
  });

  it('sin la medición de hoy usa la de días hábiles para saber si la línea suele tener GPS', () => {
    const habil = frequency({ '30QE#0': measured(), '30QE#1': measured(), '201#0': measured() });
    const s = states(input({ frequency: null, fallback: habil }));
    expect(s['r-30#1']).toBe('pause');
    expect(s['r-421#0']).toBe('no-gps');
    // Sin ninguna medición no se inventa nada.
    const ciega = states(input({ frequency: null, fallback: null }));
    expect(ciega['r-421#0']).toBe('pause');
  });

  it('un sentido medido solo por sus primeras y últimas pasadas no lo ve el GPS', () => {
    const solo = measured({ h: hourly({}), w: hourly({}), m: hourly({}) });
    const s = states(input({ frequency: frequency({ '30QE#0': measured(), '30QE#1': solo, '201#0': measured() }) }));
    expect(s['r-30#1']).toBe('no-gps');
  });

  it('fuera de su horario medido de hoy (con 15 min de holgura) no se estima nada, ni con la fuente caída', () => {
    // La 30E corre de 06:10 a 22:05; la 421 (que el GPS nunca midió por hora) pasa por sus paraderos de 07:00 a 20:00.
    const windows: Record<string, { firstSeen: number; lastSeen: number }> = {
      '30QE#1': { firstSeen: 6 * 60 + 10, lastSeen: 22 * 60 + 5 },
      '421#0': { firstSeen: 7 * 60, lastSeen: 20 * 60 },
    };
    const windowOf = (key: string) => (windows[key] ? { firstDeparture: null, lastDeparture: null, ...windows[key] } : null);
    const at = (minute: number, overrides: Partial<GpsCoverageInput> = {}) =>
      states(input({ hour: Math.floor(minute / 60) % 24, minute, windowOf, ...overrides }));
    // Con la fuente caída se estima todo lo que corre, hasta 15 min después de su última micro.
    const caida = { state: { byService: {}, lastFailure: 'unavailable' as const } };
    expect(at(22 * 60 + 15, caida)['r-30#1']).toBe('no-gps');
    expect(at(22 * 60 + 25, caida)['r-30#1']).toBe('off');
    expect(at(5 * 60 + 50, caida)['r-30#1']).toBe('off');
    expect(at(6 * 60, caida)['r-30#1']).toBe('no-gps');
    // La que el GPS nunca midió por hora, igual: solo dentro de lo que vio en sus paraderos.
    expect(at(19 * 60 + 50)['r-421#0']).toBe('no-gps');
    expect(at(20 * 60 + 30)['r-421#0']).toBe('off');
    // Sin horario medido, como antes.
    expect(at(20 * 60 + 30)['r-421#1']).toBe('no-gps');
    // Una micro con GPS manda siempre.
    expect(at(23 * 60)['r-30#0']).toBe('gps');
  });

  it('fuera de su horario medido pero con la app diciendo que corre sin GPS a esa hora, sin GPS', () => {
    const late = measured({ a: hourly({ 23: 80 }) });
    const windowOf = () => ({ firstDeparture: null, lastDeparture: null, firstSeen: 6 * 60, lastSeen: 22 * 60 });
    const s = states(
      input({ hour: 23, minute: 23 * 60 + 10, windowOf, frequency: frequency({ '30QE#0': measured(), '30QE#1': late, '201#0': measured() }) }),
    );
    expect(s['r-30#1']).toBe('no-gps');
  });
});

describe('estimatesDirection', () => {
  it('estima las líneas sin GPS en la fuente siempre y las consultadas solo sin GPS', () => {
    const coverage = gpsCoverage(input());
    expect(estimatesDirection(coverage, 'bt-l1#0', false)).toBe(true);
    expect(estimatesDirection(coverage, directionKey('r-421', 0), true)).toBe(true);
    expect(estimatesDirection(coverage, directionKey('r-30', 1), true)).toBe(false);
    expect(estimatesDirection(coverage, directionKey('r-30', 0), true)).toBe(false);
    // Un sentido no consultado: solo con la fuente caída.
    expect(estimatesDirection(coverage, 'r-99#0', true)).toBe(false);
    expect(estimatesDirection({ ...coverage, sourceDown: true }, 'r-99#0', true)).toBe(true);
    expect(estimatesDirection(null, 'r-421#0', true)).toBe(false);
  });
});
