import { describe, expect, it } from 'vitest';
import { GTFS_BUS_ROUTES } from '@/data/gtfs-bus-routes.generated';
import { gpsHeadline, gpsViewKey, linesByMicros, noGpsText, queriedLines, selectedLineToName, summarizeGpsLines } from '@/realtime/gps-mode-summary';
import {
  INITIAL_ROUTE_VEHICLES_STATE,
  applyRouteVehicles,
  applyRouteVehiclesFailure,
  gpsServicesFor,
  gpsStatusByRoute,
  parseRouteVehiclesResponse,
  type RouteVehiclesState,
} from '@/realtime/route-vehicles';
import { routeVehiclesFixtures } from '@/realtime/route-vehicles.fixtures';
import type { Route } from '@/types/transport';
import type { GpsLineStatus, GpsModeView } from '@/types/ui-contracts';

const NOW = Date.UTC(2026, 10, 24, 15, 56, 0);

const ROUTES: Route[] = GTFS_BUS_ROUTES.map(
  (r) =>
    ({
      id: r.id,
      code: r.ref,
      color: r.colour ?? '#334155',
      network: r.network,
      directions: r.directions ?? [],
    }) as unknown as Route,
);
const BIOTREN = ['L1', 'L2'].map(
  (code) => ({ id: `bt-${code.toLowerCase()}`, code, color: '#e30613', type: 'biotren' }) as unknown as Route,
);
const ALL = [...BIOTREN, ...ROUTES];
const BY_ID = new Map(ALL.map((r) => [r.id, r]));
const byCode = (code: string): Route => {
  const route = ALL.find((r) => r.code === code);
  if (!route) throw new Error(`sin ${code}`);
  return route;
};

function summary(routes: Route[], state: RouteVehiclesState, now = NOW) {
  const selection = gpsServicesFor(routes);
  return summarizeGpsLines(selection, BY_ID, gpsStatusByRoute(selection.routeByPair, state, now));
}

function stateFor(routes: Route[]): RouteVehiclesState {
  const { pairs } = gpsServicesFor(routes);
  const parsed = parseRouteVehiclesResponse(routeVehiclesFixtures(NOW).responseFor(pairs), NOW);
  if (!parsed.ok) throw new Error(parsed.error);
  return applyRouteVehicles(INITIAL_ROUTE_VEHICLES_STATE, parsed, pairs);
}

const statuses = (rows: ReturnType<typeof summary>) => Object.fromEntries(rows.map((r) => [r.code, r.status]));

describe('summarizeGpsLines', () => {
  it('una fila por línea: con GPS, sin GPS ahora, sin poder consultar y no seguida por la fuente', () => {
    const routes = [byCode('24MF'), byCode('401'), byCode('411'), byCode('421'), byCode('L1'), byCode('302')];
    const rows = summary(routes, stateFor(routes));
    expect(rows.map((r) => r.code)).toEqual(['24MF', '401', '411', '421', 'L1', '302']);
    expect(statuses(rows)).toEqual({
      '24MF': 'live',
      // Responde sin micros por los dos sentidos.
      '401': 'no-gps',
      // Su única posición tiene 7 min: no cuenta.
      '411': 'no-gps',
      // 421I:I no se pudo consultar y 421R:R topó el límite de la intermediaria.
      '421': 'unavailable',
      L1: 'untracked',
      '302': 'untracked',
    });
    expect(rows.find((r) => r.code === '24MF')).toMatchObject({ vehicles: 5, color: byCode('24MF').color });
    expect(rows.filter((r) => r.code !== '24MF').every((r) => r.vehicles === 0)).toBe(true);
    expect(queriedLines(rows).map((r) => r.code)).toEqual(['24MF', '401', '411', '421']);
  });

  it('antes de la primera respuesta las consultadas están "pending"; si la consulta falla, "unavailable"', () => {
    const routes = [byCode('24MF'), byCode('L1')];
    expect(statuses(summary(routes, INITIAL_ROUTE_VEHICLES_STATE))).toEqual({ '24MF': 'pending', L1: 'untracked' });
    const failed = applyRouteVehiclesFailure(INITIAL_ROUTE_VEHICLES_STATE, 'unavailable', NOW);
    expect(statuses(summary(routes, failed))).toEqual({ '24MF': 'unavailable', L1: 'untracked' });
  });

  it('con 30 líneas se consultan las 30: no hay líneas fuera de un tope', () => {
    const urban = ROUTES.filter((r) => /^\d{2}[A-Z]{2}$/.test(r.code)).slice(0, 30);
    expect(urban).toHaveLength(30);
    expect(gpsServicesFor(urban).pairs).toHaveLength(60);
    const rows = summary(urban, INITIAL_ROUTE_VEHICLES_STATE);
    expect(rows).toHaveLength(30);
    expect(queriedLines(rows)).toHaveLength(30);
    expect(rows.every((r) => r.status === 'pending')).toBe(true);
  });

  it('con la cobertura por sentido: estimadas donde no hay GPS, pausa, fuera de servicio y cuántas estimadas dibuja', () => {
    const routes = [byCode('24MF'), byCode('401'), byCode('411'), byCode('421'), byCode('L1')];
    const state = stateFor(routes);
    const selection = gpsServicesFor(routes);
    const key = (code: string, dir: 0 | 1) => `${byCode(code).id}#${dir}`;
    const coverage = {
      sourceDown: false,
      byDirection: new Map([
        [key('24MF', 0), 'gps' as const],
        [key('24MF', 1), 'no-gps' as const],
        [key('401', 0), 'pause' as const],
        [key('401', 1), 'off' as const],
        [key('411', 0), 'off' as const],
        [key('411', 1), 'off' as const],
        [key('421', 0), 'no-gps' as const],
        [key('421', 1), 'no-gps' as const],
      ]),
    };
    const estimated = new Map([
      [byCode('24MF').id, 2],
      [byCode('421').id, 4],
      [byCode('L1').id, 3],
    ]);
    // Sin medición propia: una de la 421 y las tres del Biotrén.
    const unmeasured = new Map([
      [byCode('421').id, 1],
      [byCode('L1').id, 3],
    ]);
    const rows = summarizeGpsLines(selection, BY_ID, gpsStatusByRoute(selection.routeByPair, state, NOW), coverage, estimated, unmeasured);
    expect(rows.map((r) => [r.code, r.status, r.vehicles, r.estimated, r.unmeasured ?? 0])).toEqual([
      ['24MF', 'live', 5, 2, 0],
      ['401', 'no-gps', 0, 0, 0],
      ['411', 'off', 0, 0, 0],
      // La consulta falló: se estima y se dice por qué.
      ['421', 'unavailable', 0, 4, 1],
      ['L1', 'untracked', 0, 3, 3],
    ]);
  });

  it('la línea seleccionada va primero', () => {
    const routes = [byCode('401'), byCode('24MF')];
    const selection = gpsServicesFor(routes, { selectedRouteId: byCode('24MF').id });
    const rows = summarizeGpsLines(selection, BY_ID, new Map());
    expect(rows.map((r) => [r.code, r.status])).toEqual([
      ['24MF', 'pending'],
      ['401', 'pending'],
    ]);
  });
});

describe('linesByMicros: el orden del detalle por línea', () => {
  it('primero las con GPS, después las con solo estimadas y al final las sin micros, cada grupo en su orden', () => {
    const rows = [
      { code: '421', vehicles: 0, estimated: 0 },
      { code: '401', vehicles: 0 },
      { code: '24MF', vehicles: 5, estimated: 0 },
      { code: '302', vehicles: 0, estimated: 36 },
      { code: '10T', vehicles: 2, estimated: 4 },
      { code: 'L1', vehicles: 0, estimated: 3 },
    ];
    expect(linesByMicros(rows).map((r) => r.code)).toEqual(['24MF', '10T', '302', 'L1', '421', '401']);
    // No cambia la lista que recibe.
    expect(rows[0].code).toBe('421');
  });
});

describe('gpsViewKey', () => {
  const base: GpsModeView = {
    active: true,
    loading: false,
    failure: null,
    fetchedAt: NOW,
    lines: [{ routeId: 'r', code: '24MF', color: '#000', status: 'live', vehicles: 2, estimated: 0 }],
    vehicles: 2,
    estimated: 0,
    unmeasured: 0,
    stale: 0,
    sourceDown: false,
  };

  it('cambia con lo que se muestra y no con objetos nuevos de igual contenido', () => {
    expect(gpsViewKey({ ...base, lines: [...base.lines.map((l) => ({ ...l }))] })).toBe(gpsViewKey(base));
    for (const changed of [
      { ...base, loading: true },
      { ...base, failure: 'unavailable' as const },
      { ...base, fetchedAt: NOW + 30_000 },
      { ...base, stale: 1 },
      { ...base, estimated: 4 },
      { ...base, estimated: 4, unmeasured: 4 },
      { ...base, sourceDown: true },
      { ...base, lines: [{ ...base.lines[0], status: 'no-gps' as const, vehicles: 0 }] },
      { ...base, lines: [{ ...base.lines[0], estimated: 3 }] },
      { ...base, lines: [{ ...base.lines[0], estimated: 3, unmeasured: 1 }] },
    ]) {
      expect(gpsViewKey(changed)).not.toBe(gpsViewKey(base));
    }
  });
});

describe('gpsHeadline y la línea elegida en la barra', () => {
  const line = (code: string, status: GpsLineStatus['status'], vehicles = 0, estimated = 0): GpsLineStatus => ({
    routeId: `id-${code}`,
    code,
    color: '#000',
    status,
    vehicles,
    estimated,
  });
  const view = (
    lines: GpsLineStatus[],
    vehicles = 0,
    { failure = null, estimated = 0, sourceDown = false }: { failure?: GpsModeView['failure']; estimated?: number; sourceDown?: boolean } = {},
  ) => ({ lines, vehicles, failure, estimated, sourceDown });
  const named = (v: ReturnType<typeof view>, routeId: string | null) => selectedLineToName(v, routeId)?.code ?? null;

  it('sin líneas en el mapa: lo dice la barra, sin fila de línea', () => {
    expect(gpsHeadline(view([])).state).toBe('no-lines');
    expect(named(view([]), null)).toBeNull();
    expect(named(view([]), 'id-401')).toBeNull();
  });

  it('el GPS caído para todos: todo estimado, salvo que alguna micro con GPS esté a la vista', () => {
    const lines = [line('401', 'estimated', 0, 6), line('L1', 'untracked', 0, 2)];
    expect(gpsHeadline(view(lines, 0, { sourceDown: true, estimated: 8 })).state).toBe('down');
    expect(gpsHeadline(view([line('401', 'pending')], 0, { failure: 'unconfigured' })).state).toBe('down');
    // «Sin GPS ahora» ya vale para la línea abierta.
    expect(named(view(lines, 0, { sourceDown: true, estimated: 8 }), 'id-401')).toBeNull();
    expect(named(view(lines, 0, { sourceDown: true, estimated: 8 }), null)).toBeNull();
    expect(gpsHeadline(view([line('24MF', 'live', 3)], 3, { sourceDown: true })).state).toBe('live');
  });

  it('solo líneas que la fuente no sigue: sus estimadas a la vista y la abierta se nombra', () => {
    const lines = [line('L1', 'untracked', 0, 3), line('302', 'untracked', 0, 2)];
    expect(gpsHeadline(view(lines, 0, { estimated: 5 }))).toMatchObject({ state: 'live', liveLines: 0, queried: 0 });
    expect(named(view(lines, 0, { estimated: 5 }), null)).toBeNull();
    expect(named(view(lines, 0, { estimated: 5 }), 'id-L1')).toBe('L1');
  });

  it('cuántas líneas se consultan acompaña a todos los estados', () => {
    expect(gpsHeadline(view([line('10AN', 'live', 3), line('20VA', 'no-gps')], 3))).toMatchObject({
      state: 'live',
      liveLines: 1,
      queried: 2,
    });
    expect(gpsHeadline(view([line('10AN', 'pending')]))).toMatchObject({ state: 'loading', queried: 1 });
    expect(named(view([line('10AN', 'pending')]), 'id-10AN')).toBeNull();
  });

  it('sin micros: la barra lo dice; la abierta solo si su razón es otra', () => {
    expect(gpsHeadline(view([line('10AN', 'no-gps'), line('20VA', 'off')]))).toMatchObject({ state: 'empty', paused: true, queried: 2 });
    expect(gpsHeadline(view([line('10AN', 'off')]))).toMatchObject({ state: 'empty', paused: false });
    // «Ninguna micro con GPS ahora» ya dice lo de la 10AN; la 20VA no anda a esta hora.
    expect(named(view([line('10AN', 'no-gps'), line('20VA', 'off')]), 'id-10AN')).toBeNull();
    expect(named(view([line('10AN', 'no-gps'), line('20VA', 'off')]), 'id-20VA')).toBe('20VA');
    expect(named(view([line('10AN', 'off')]), 'id-10AN')).toBeNull();
    expect(named(view([line('10AN', 'off'), line('421', 'unavailable')]), 'id-421')).toBe('421');
  });

  it('con micros con GPS: la abierta sin GPS se nombra, en vivo no', () => {
    const lines = [line('401', 'no-gps'), line('24MF', 'live', 5), line('421', 'unavailable', 0, 3), line('30QE', 'estimated', 0, 4), line('10T', 'off')];
    const v = view(lines, 5, { estimated: 7 });
    expect(named(v, 'id-401')).toBe('401');
    expect(named(v, 'id-421')).toBe('421');
    expect(named(v, 'id-30QE')).toBe('30QE');
    expect(named(v, 'id-10T')).toBe('10T');
    expect(named(v, 'id-24MF')).toBeNull();
    expect(named(v, null)).toBeNull();
    expect(named(v, 'id-otra')).toBeNull();
  });
});

describe('noGpsText', () => {
  it('dice la última señal cuando la fuente lista micros con GPS viejo', () => {
    expect(noGpsText({})).toBe('sin GPS ahora');
    expect(noGpsText({ lastSignalAgeMs: 22 * 60_000 + 30_000 })).toBe('sin GPS ahora · última señal hace 22 min');
    expect(noGpsText({ lastSignalAgeMs: 3 * 60 * 60_000 })).toBe('sin GPS ahora · última señal hace 3 h');
  });
});
