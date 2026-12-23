import { describe, expect, it, vi } from 'vitest';
import worker, { type WorkerContext } from './index';
import {
  readAnomalies,
  readAppError,
  readAppGtfs,
  readBypassedStops,
  readDetours,
  readFleet,
  readGpsAlerts,
  readOfficialNotices,
  readSegments,
  readSpeeds,
  readStatus,
  readService,
  readTravelTimes,
  readXNotices,
  sourceIdFingerprint,
  speedRoutes,
  type OfficialNoticesBody,
  type ServiceBinding,
  xNoticeTitle,
} from './velocidad';

const NETWORK = '3e1a4837d13c';

/** Polilínea codificada de 5 decimales (como la del recolector). */
function encodePolyline(points: readonly [number, number][]): string {
  let out = '';
  let lat = 0;
  let lng = 0;
  const put = (delta: number) => {
    let v = delta < 0 ? ~(delta << 1) : delta << 1;
    while (v >= 0x20) {
      out += String.fromCharCode((0x20 | (v & 0x1f)) + 63);
      v >>= 5;
    }
    out += String.fromCharCode(v + 63);
  };
  for (const [a, b] of points) {
    const la = Math.round(a * 1e5);
    const ln = Math.round(b * 1e5);
    put(la - lat);
    put(ln - lng);
    lat = la;
    lng = ln;
  }
  return out;
}

function collector(routes: Record<string, unknown>, status = 200): ServiceBinding & { paths: string[] } {
  const paths: string[] = [];
  return {
    paths,
    async fetch(request) {
      const { pathname } = new URL(request.url);
      paths.push(pathname);
      if (!(pathname in routes)) return new Response('{"error":"not_found"}', { status: 404 });
      return new Response(JSON.stringify(routes[pathname]), { status, headers: { 'content-type': 'application/json' } });
    },
  };
}

function context(): WorkerContext {
  return { waitUntil: () => undefined };
}

const assets = { fetch: async () => new Response('') };

describe('worker/velocidad', () => {
  it('sirve las velocidades de la última hora del recolector, con 60 s de caché compartida', async () => {
    const binding = collector({
      '/speeds': {
        v: 1,
        network: NETWORK,
        generatedAt: '2026-12-05T19:04:00.000Z',
        windowMinutes: 60,
        cycles: 4,
        segments: { '10217>20118': [18.4, 6], '20118>20120': [9.1, 2] },
        stops: { '37506': [46, 180], '20118': [7, 12] },
        dwell: [11, 9500],
      },
    });
    const res = await speedRoutes(binding)['/api/speeds'].GET!(new Request('https://x.test/api/speeds'));
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('public, max-age=0, s-maxage=60');
    expect(await res.json()).toEqual({
      network: NETWORK,
      generatedAt: '2026-12-05T19:04:00.000Z',
      windowMinutes: 60,
      cycles: 4,
      segments: { '10217>20118': [18.4, 6], '20118>20120': [9.1, 2] },
      stops: { '37506': [46, 180], '20118': [7, 12] },
      dwell: [11, 9500],
    });
    expect(binding.paths).toEqual(['/speeds']);
  });

  it('sirve el trazado de los tramos con un día de caché compartida', async () => {
    const binding = collector({ '/segments': { version: NETWORK, segments: { '10217>20118': 'ta{aF|jg|LhAqH' } } });
    const res = await speedRoutes(binding)['/api/speed-segments'].GET!(new Request('https://x.test/api/speed-segments'));
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('public, max-age=0, s-maxage=86400');
    expect(await res.json()).toEqual({ version: NETWORK, segments: { '10217>20118': 'ta{aF|jg|LhAqH' } });
  });

  it('sirve los desvíos de hoy con 5 min de caché compartida, sin servicios internos ni metros', async () => {
    const now = Date.now();
    const iso = (minutesAgo: number) => new Date(now - minutesAgo * 60_000).toISOString();
    const binding = collector({
      '/detours': {
        v: 1,
        network: NETWORK,
        generatedAt: iso(10),
        dataAt: iso(12),
        lookbackMinutes: 180,
        minMicros: 3,
        detours: [
          {
            route: '14ZU',
            directionId: 1,
            headsign: 'Chiguayante Sur 14U - Los Altos',
            services: ['14U:R'],
            stops: ['39600', '37496', '45064'],
            fromM: 5400,
            toM: 5900,
            micros: 4,
            since: iso(150),
            lastJump: iso(40),
          },
          { route: '24MF', directionId: 2, stops: ['50035'], micros: 3, since: iso(60), lastJump: iso(30) },
          { route: '30MB', directionId: 1, stops: ['<script>'], micros: 3, since: iso(60), lastJump: iso(30) },
          { route: '30NC', directionId: 1, stops: ['45092'], micros: 0, since: iso(60), lastJump: iso(30) },
        ],
      },
    });
    const res = await speedRoutes(binding)['/api/detours'].GET!(new Request('https://x.test/api/detours'));
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('public, max-age=0, s-maxage=300');
    expect(await res.json()).toEqual({
      network: NETWORK,
      generatedAt: iso(10),
      sections: [],
      detours: [{ route: '14ZU', directionId: 1, stops: ['39600', '37496', '45064'], micros: 4, since: iso(150), lastJump: iso(40) }],
    });
  });

  it('pasa los tramos del recolector (v2): paraderos, dónde dejan y retoman el recorrido, líneas y hora de término', () => {
    const now = Date.parse('2026-12-08T13:30:00Z');
    const line = {
      route: '14ZU',
      directionId: 1,
      headsign: 'Chiguayante Sur 14U - Los Altos',
      stops: ['39600', '37496', '45064'],
      from: '39599',
      to: '37506',
      micros: 4,
      since: '2026-12-07T23:04:00.000Z',
      lastJump: '2026-12-08T13:10:00.000Z',
    };
    const section = {
      id: '39600@2026-12-07T23:04:00.000Z',
      kind: 'calle',
      stops: ['39600', '37496', '45064'],
      from: '39599',
      to: '37506',
      lines: [line, { ...line, route: '24MF', micros: 5 }, { ...line, route: '<b>' }, { ...line, stops: ['<script>'] }],
      micros: 9,
      since: '2026-12-07T23:10:00.000Z',
      detectedAt: '2026-12-07T23:15:00.000Z',
      lastJump: '2026-12-08T13:10:00.000Z',
      endedAt: null,
    };
    const raw = {
      v: 2,
      network: NETWORK,
      generatedAt: '2026-12-08T13:28:00.000Z',
      dataAt: '2026-12-08T13:15:00.000Z',
      usual: { day: '2026-12-08', days: 7, cycles: 400, today: false },
      sections: [
        section,
        { ...section, id: '45092@2026-12-08T11:00:00.000Z', kind: 'linea', from: 'Penco <b>', endedAt: '2026-12-08T12:50:00.000Z' },
        { ...section, id: 'no es un id' },
        { ...section, kind: 'otra' },
        { ...section, endedAt: 'ayer' },
        { ...section, lines: [{ ...line, micros: 0 }] },
      ],
      detours: [],
    };
    const body = readDetours(raw, now)!;
    const visible = { route: '14ZU', directionId: 1, stops: line.stops, from: '39599', to: '37506', micros: 4, since: line.since, lastJump: line.lastJump };
    expect(body.sections).toEqual([
      {
        id: section.id,
        kind: 'calle',
        stops: section.stops,
        from: '39599',
        to: '37506',
        lines: [visible, { ...visible, route: '24MF', micros: 5 }],
        micros: 9,
        since: section.since,
        detectedAt: section.detectedAt,
        endedAt: null,
      },
      expect.objectContaining({ id: '45092@2026-12-08T11:00:00.000Z', kind: 'linea', from: null, endedAt: '2026-12-08T12:50:00.000Z' }),
    ]);
    expect(JSON.stringify(body)).not.toContain('headsign');
    // Una lista vieja sale sin tramos ni desvíos.
    expect(readDetours(raw, now + 4 * 3_600_000)).toEqual({ network: NETWORK, generatedAt: raw.generatedAt, sections: [], detours: [] });
  });

  it('los caminos por las calles de un tramo pasan solo con líneas del tramo y puntos del Biobío', () => {
    const now = Date.parse('2026-12-08T13:30:00Z');
    const line = { route: '14ZU', directionId: 1, stops: ['39600'], from: '39599', to: '37506', micros: 4, since: '2026-12-08T10:00:00.000Z', lastJump: '2026-12-08T13:10:00.000Z' };
    // Lientur esq. Freire → Freire → Paicaví (tres puntos de Concepción) y uno en Santiago.
    const street = encodePolyline([
      [-36.8231, -73.0442],
      [-36.8236, -73.0459],
      [-36.8262, -73.0471],
    ]);
    const santiago = encodePolyline([
      [-33.45, -70.66],
      [-33.46, -70.67],
    ]);
    const section = {
      id: '39600@2026-12-08T10:00:00.000Z',
      kind: 'calle',
      stops: ['39600'],
      from: '39599',
      to: '37506',
      lines: [line, { ...line, route: '24MF' }],
      micros: 8,
      since: '2026-12-08T10:00:00.000Z',
      detectedAt: '2026-12-08T10:15:00.000Z',
      endedAt: null,
      paths: [
        { lines: [{ route: '14ZU', directionId: 1 }, { route: '99ZZ', directionId: 0 }, { route: '24MF', directionId: 1 }, { route: '14ZU', directionId: 1 }], points: street },
        { lines: [{ route: '14ZU', directionId: 1 }], points: santiago },
        { lines: [{ route: '14ZU', directionId: 1 }], points: '<script>' },
        { lines: [{ route: '99ZZ', directionId: 0 }], points: street },
        { lines: [{ route: '14ZU', directionId: 1 }], points: street, gps: [[-36.82, -73.04]] },
      ],
    };
    const raw = { v: 2, network: NETWORK, generatedAt: '2026-12-08T13:28:00.000Z', sections: [section, { ...section, id: '45092@2026-12-08T11:00:00.000Z', paths: 'no' }], detours: [] };
    const body = readDetours(raw, now)!;
    expect(body.sections[0].paths).toEqual([
      {
        lines: [
          { route: '14ZU', directionId: 1 },
          { route: '24MF', directionId: 1 },
        ],
        points: street,
      },
      { lines: [{ route: '14ZU', directionId: 1 }], points: street },
    ]);
    expect(JSON.stringify(body)).not.toContain('gps');
    expect(body.sections[1]).not.toHaveProperty('paths');
  });

  it('los días en que se repite pasan si son horas de antes del tramo, sin repetir y la más reciente primero', () => {
    const now = Date.parse('2026-12-10T10:30:00Z');
    const line = { route: '24MF', directionId: 1, stops: ['39547'], from: '35223', to: '35225', micros: 8, since: '2026-12-10T10:06:00.000Z', lastJump: '2026-12-10T10:25:00.000Z' };
    const section = {
      id: '39547@2026-12-10T10:06:00.000Z',
      kind: 'calle',
      stops: ['39547', '35224'],
      from: '35223',
      to: '35225',
      lines: [line],
      micros: 8,
      since: '2026-12-10T10:06:00.000Z',
      detectedAt: '2026-12-10T10:30:00.000Z',
      endedAt: null,
      // La misma hora con otro huso (07:30 de Chile) cuenta una vez: salen en UTC.
      repeats: ['2026-12-08T10:45:00.000Z', '2026-12-09T10:30:00.000Z', 'ayer', '2026-12-10T11:00:00.000Z', '2026-12-09T07:30:00-03:00', 7],
    };
    const raw = {
      v: 2,
      network: NETWORK,
      generatedAt: '2026-12-10T10:30:00.000Z',
      sections: [section, { ...section, id: '35224@2026-12-10T10:06:00.000Z', repeats: 'no' }, { ...section, id: '35225@2026-12-10T10:06:00.000Z', repeats: [] }],
      detours: [],
    };
    const body = readDetours(raw, now)!;
    expect(body.sections[0].repeats).toEqual(['2026-12-09T10:30:00.000Z', '2026-12-08T10:45:00.000Z']);
    expect(body.sections[1]).not.toHaveProperty('repeats');
    expect(body.sections[2]).not.toHaveProperty('repeats');
  });

  it('si a esta hora es lo de siempre pasa con un tipo de día y horas enteras en orden; si no calza, no va', () => {
    const now = Date.parse('2026-12-15T10:30:00Z');
    const line = { route: '24MF', directionId: 1, stops: ['39547'], from: '35223', to: '35225', micros: 8, since: '2026-12-15T10:06:00.000Z', lastJump: '2026-12-15T10:25:00.000Z' };
    const base = {
      kind: 'calle',
      stops: ['39547', '35224'],
      from: '35223',
      to: '35225',
      lines: [line],
      micros: 8,
      since: '2026-12-15T10:06:00.000Z',
      detectedAt: '2026-12-15T10:30:00.000Z',
      endedAt: null,
    };
    const habits: unknown[] = [
      { dayType: 0, hours: [7, 9] },
      { dayType: 2, hours: null },
      { dayType: 1, hours: [20, 24], extra: 'no pasa' },
      { dayType: 2, hours: [7, 17], weekday: 6 },
      { dayType: 0, hours: [7, 9], weekday: 7 },
      { dayType: 0, hours: [7, 9], weekday: 1.5 },
      { dayType: 3, hours: [7, 9] },
      { dayType: 0, hours: [9, 7] },
      { dayType: 0, hours: [7.5, 9] },
      { dayType: 0, hours: [-1, 9] },
      { dayType: 0, hours: [7, 25] },
      { dayType: 0, hours: [7] },
      { dayType: 0 },
      'hábil',
    ];
    const raw = {
      v: 2,
      network: NETWORK,
      generatedAt: '2026-12-15T10:30:00.000Z',
      sections: habits.map((habit, i) => ({ ...base, id: `${39540 + i}@2026-12-15T10:06:00.000Z`, habit })),
      detours: [],
    };
    const body = readDetours(raw, now)!;
    expect(body.sections.map((s) => s.habit ?? null)).toEqual([
      { dayType: 0, hours: [7, 9] },
      { dayType: 2, hours: null },
      { dayType: 1, hours: [20, 24] },
      { dayType: 2, hours: [7, 17], weekday: 6 },
      { dayType: 0, hours: [7, 9] },
      { dayType: 0, hours: [7, 9] },
      ...Array.from({ length: habits.length - 6 }, () => null),
    ]);
  });

  it('cuántas de las últimas micros pasaron y desde cuándo volvieron a pasar, si calzan', () => {
    const now = Date.parse('2026-12-11T21:30:00Z');
    const line = { route: '62ON', directionId: 1, stops: ['49349'], from: '38630', to: '38566', micros: 7, since: '2026-12-11T19:05:00.000Z', lastJump: '2026-12-11T20:56:00.000Z' };
    const base = {
      kind: 'calle',
      stops: ['49349', '49350'],
      from: '38630',
      to: '38566',
      lines: [
        { ...line, recent: { passed: 2, skipped: 28 } },
        { ...line, route: '11FR', recent: { passed: -1, skipped: 3 } },
        { ...line, route: '12QA', recent: { passed: 0, skipped: 0 } },
      ],
      micros: 7,
      since: '2026-12-11T19:05:00.000Z',
      detectedAt: '2026-12-11T19:15:00.000Z',
      endedAt: null,
    };
    const ended = { ...base, endedAt: '2026-12-11T20:10:00.000Z' };
    const raw = {
      v: 2,
      network: NETWORK,
      generatedAt: '2026-12-11T21:28:00.000Z',
      sections: [
        { ...base, id: '49349@2026-12-11T19:05:00.000Z', recent: { passed: 32, skipped: 118 } },
        { ...base, id: '49350@2026-12-11T19:05:00.000Z', recent: { passed: 1.5, skipped: 3 }, backAt: '2026-12-11T19:45:00.000Z' },
        { ...ended, id: '49351@2026-12-11T19:05:00.000Z', backAt: '2026-12-11T19:45:00.000Z' },
        { ...ended, id: '49352@2026-12-11T19:05:00.000Z', backAt: '2026-12-11T20:30:00.000Z' },
        { ...ended, id: '49353@2026-12-11T19:05:00.000Z', backAt: '2026-12-11T18:00:00.000Z' },
        { ...ended, id: '49354@2026-12-11T19:05:00.000Z', backAt: 'antes' },
      ],
      detours: [],
    };
    const body = readDetours(raw, now)!;
    expect(body.sections.map((s) => [s.recent ?? null, s.backAt ?? null])).toEqual([
      [{ passed: 32, skipped: 118 }, null],
      // Sin terminar no hay desde cuándo volvieron a pasar.
      [null, null],
      [null, '2026-12-11T19:45:00.000Z'],
      // Después de que se supo, o antes de que empezara: no calza.
      [null, null],
      [null, null],
      [null, null],
    ]);
    expect(body.sections[0].lines.map((l) => l.recent ?? null)).toEqual([{ passed: 2, skipped: 28 }, null, null]);
  });

  it('una lista de desvíos vieja (el recolector dejó de guardar) sale vacía', () => {
    const now = Date.parse('2026-12-08T15:00:00Z');
    const raw = {
      network: NETWORK,
      generatedAt: '2026-12-08T11:00:00Z',
      detours: [{ route: '14ZU', directionId: 1, stops: ['39600'], micros: 4, since: '2026-12-08T10:00:00Z', lastJump: '2026-12-08T10:30:00Z' }],
    };
    expect(readDetours(raw, now)?.detours).toEqual([]);
    expect(readDetours({ ...raw, generatedAt: '2026-12-08T14:00:00Z' }, now)?.detours).toHaveLength(1);
    expect(readDetours({ network: NETWORK, generatedAt: null, detours: [] }, now)).toEqual({
      network: NETWORK,
      generatedAt: null,
      sections: [],
      detours: [],
    });
    expect(readDetours({ network: NETWORK })).toBeNull();
  });

  it('sirve la cuenta de la flota por línea y recorrido, sin ids de micros ni servicios; sin la lista de eléctricas, con 5 min de caché', async () => {
    const generatedAt = new Date(Date.now() - 3_600_000).toISOString();
    const binding = collector({
      '/fleet': {
        v: 1,
        network: NETWORK,
        generatedAt,
        days: 14,
        vehicles: 1588,
        universal: 60,
        electric: null,
        lines: [
          { line: '22', operator: 'San Pedro', vehicles: 50, universal: 14, electric: null, universalByService: { '22E': 9 } },
          { line: '30', operator: 'Ruta Las Playas ', vehicles: 94, universal: 11, electric: 0 },
          { line: '<b>', operator: 'x', vehicles: 3, universal: 1, electric: null },
          { line: '42', operator: '<script>', vehicles: 34, universal: 10, electric: null },
          { line: '50', operator: 'Campanil', vehicles: 2, universal: 5, electric: null },
          { line: '52', operator: 'Pedro de Valdivia', vehicles: 0, universal: 0, electric: null },
        ],
        routes: { '22XE': [20, 6], '30ZH': [40, 5], 'no vale': [3, 1], '42A': [3, 4], '42B': [3, 1.5], '42C': [3, 1, 'ABCD12'] },
        access: { '22XE': [[10, 10, 700, 700], [2, 2, 120, 120], [2, 2, 100, 100]], '42A': [[10, 10, 700, 700], [2, 2, 120, 120], ['ABCD12', 0, 0, 0]] },
        plates: ['ABCD12'],
      },
    });
    const res = await speedRoutes(binding)['/api/fleet'].GET!(new Request('https://x.test/api/fleet'));
    expect(res.status).toBe(200);
    // El recolector de antes (o recién partido) no trae la lista de eléctricas: se vuelve a pedir pronto.
    expect(res.headers.get('cache-control')).toBe('public, max-age=0, s-maxage=300');
    expect(await res.json()).toEqual({
      network: NETWORK,
      generatedAt,
      days: 14,
      vehicles: 1588,
      universal: 60,
      electric: null,
      lines: [
        { line: '22', operator: 'San Pedro', vehicles: 50, universal: 14, electric: null },
        { line: '30', operator: 'Ruta Las Playas', vehicles: 94, universal: 11, electric: 0 },
        { line: '42', operator: '', vehicles: 34, universal: 10, electric: null },
      ],
      routes: { '22XE': [20, 6], '30ZH': [40, 5] },
      access: { '22XE': [[10, 10, 700, 700], [2, 2, 120, 120], [2, 2, 100, 100]] },
      power: {},
      electricPlates: null,
    });
    expect(binding.paths).toEqual(['/fleet']);
  });

  it('sirve las eléctricas: días por recorrido (`power`) y las patentes de las que andan, con una hora de caché', async () => {
    const generatedAt = new Date(Date.now() - 3_600_000).toISOString();
    const fleet = {
      v: 1,
      network: NETWORK,
      generatedAt,
      days: 14,
      vehicles: 1588,
      universal: 60,
      electric: 21,
      lines: [{ line: '30', operator: 'Ruta Las Playas', vehicles: 94, universal: 11, electric: 20 }],
      routes: { '30ZH': [40, 5] },
      access: {},
      power: { '30ZH': [[10, 9, 700, 650], [2, 2, 120, 110], [2, 2, 100, 90]], '10JL': [[10, 11, 700, 0], [2, 0, 120, 0], [2, 0, 100, 0]] },
      // Solo patentes: ni las de vocales (no se usan desde 2007), ni modelos, ni repetidas.
      electricPlates: ['VPRL54', 'KXFT12', 'VPRL54', 'PRUE10', 'LCK6850', 'kxft13', 7],
    };
    const res = await speedRoutes(collector({ '/fleet': fleet }))['/api/fleet'].GET!(new Request('https://x.test/api/fleet'));
    expect(res.headers.get('cache-control')).toBe('public, max-age=0, s-maxage=3600');
    const body = (await res.json()) as { power: unknown; electricPlates: unknown; lines: unknown };
    expect(body.power).toEqual({ '30ZH': [[10, 9, 700, 650], [2, 2, 120, 110], [2, 2, 100, 90]] });
    expect(body.electricPlates).toEqual(['KXFT12', 'VPRL54']);
    expect(body.lines).toEqual([{ line: '30', operator: 'Ruta Las Playas', vehicles: 94, universal: 11, electric: 20 }]);
    // Con la cuenta vencida, las que andan siguen sirviendo para marcar cada micro.
    const stale = readFleet({ ...fleet, generatedAt: new Date(Date.now() - 4 * 86_400_000).toISOString() });
    expect(stale).toMatchObject({ lines: [], routes: {}, power: {}, electricPlates: ['KXFT12', 'VPRL54'] });
  });

  it('sirve la foto de toda la red con la forma de /api/route-vehicles y 10 s de caché; una foto vieja es una falla', async () => {
    const at = Date.now();
    const binding = collector({
      '/vehicles': {
        at,
        services: {
          '24F:R': {
            at: at - 10_000,
            vehicles: [{ plate: 'PRUE10', lat: -36.8298, lng: -73.055, bearing: 239, reportedAt: at - 30_000, electric: true, universal: false }],
          },
        },
      },
    });
    const res = await speedRoutes(binding)['/api/network-vehicles'].GET!(new Request('https://x.test/api/network-vehicles'));
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('public, max-age=0, s-maxage=10');
    expect(await res.json()).toEqual({
      fetchedAt: at,
      services: {
        '24F:R': {
          status: 'ok',
          fetchedAt: at - 10_000,
          vehicles: [{ plate: 'PRUE10', lat: -36.8298, lng: -73.055, bearing: 239, reportedAt: at - 30_000, resourceId: null, isElectric: true }],
        },
      },
    });
    expect(binding.paths).toEqual(['/vehicles']);
    // El recolector parado: el visor consulta él todos los sentidos.
    const stale = collector({ '/vehicles': { at: at - 10 * 60_000, services: {} } });
    expect((await speedRoutes(stale)['/api/network-vehicles'].GET!(new Request('https://x.test/api/network-vehicles'))).status).toBe(502);
  });

  it('sirve los sentidos sin GPS según la app: líneas, sentidos y cuántos paraderos y micros, con 60 s de caché', async () => {
    const at = new Date(Date.now() - 4 * 60_000).toISOString();
    const binding = collector({
      '/gps-alerts': {
        at,
        network: NETWORK,
        asked: 2110,
        failed: 10,
        skipped: 0,
        services: [
          { service: '10B:I', lines: [{ route: '10BO', directionId: 0 }], stops: 114, of: 114, gps: 0, extra: 'x' },
          // Los buses con acceso universal de la 201 van aparte en la fuente; la app avisa también donde la red no los hace pasar.
          { service: '201AUR:R', lines: [{ route: '201', directionId: 1 }], stops: 45, of: 41, gps: 1 },
          { service: '201R:R', lines: [{ route: '201', directionId: 1 }], stops: 42, of: 41, gps: 2 },
          // Antes del 10-12-2026 no traía las micros de la ronda.
          { service: '24F:R', lines: [{ route: '24MF', directionId: 1 }], stops: 61, of: 61 },
          // Sin líneas del GTFS, con un nombre que no es de la fuente o sin paraderos: fuera; un sentido repetido, una vez.
          { service: '99Z:I', lines: [], stops: 3, of: 3, gps: 0 },
          { service: 'nada', lines: [{ route: '10BO', directionId: 1 }], stops: 3, of: 3, gps: 0 },
          { service: '22K:I', lines: [{ route: '22KR', directionId: 0 }], stops: 0, of: 59, gps: 0 },
          { service: '10B:I', lines: [{ route: '10BO', directionId: 0 }], stops: 1, of: 114, gps: 0 },
        ],
      },
    });
    const res = await speedRoutes(binding)['/api/gps-alerts'].GET!(new Request('https://x.test/api/gps-alerts'));
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('public, max-age=0, s-maxage=60');
    expect(await res.json()).toEqual({
      network: NETWORK,
      at,
      answered: 2100,
      lines: [
        { route: '10BO', directionId: 0, universal: false, stops: 114, of: 114, gps: 0 },
        { route: '201', directionId: 1, universal: true, stops: 45, of: 41, gps: 1 },
        { route: '201', directionId: 1, universal: false, stops: 42, of: 41, gps: 2 },
        { route: '24MF', directionId: 1, universal: false, stops: 61, of: 61, gps: null },
      ],
    });
    expect(binding.paths).toEqual(['/gps-alerts']);
  });

  it('una lista sin GPS de una ronda de hace más de 15 min (o sin ronda) sale vacía', () => {
    const now = Date.parse('2026-12-10T01:30:00Z');
    const raw = {
      at: '2026-12-10T01:10:00Z',
      network: NETWORK,
      asked: 10,
      failed: 0,
      skipped: 0,
      services: [{ service: '10B:I', lines: [{ route: '10BO', directionId: 0 }], stops: 10, of: 10, gps: 0 }],
    };
    expect(readGpsAlerts(raw, now)).toEqual({ network: NETWORK, at: null, answered: 0, lines: [] });
    expect(readGpsAlerts({ ...raw, at: '2026-12-10T01:20:00Z' }, now)?.lines).toHaveLength(1);
    expect(readGpsAlerts({ ...raw, at: null }, now)?.lines).toEqual([]);
    expect(readGpsAlerts({ network: NETWORK }, now)).toBeNull();
  });

  it('sirve lo que no anda como lo común: trechos con taco y líneas por código y sentido, sin el nombre del servicio, con 60 s de caché', async () => {
    const at = new Date(Date.now() - 3 * 60_000).toISOString();
    const since = new Date(Date.now() - 20 * 60_000).toISOString();
    const binding = collector({
      '/anomalies': {
        v: 1,
        at,
        network: NETWORK,
        date: '2026-12-15',
        dayType: 0,
        slot: 72,
        outage: false,
        tacos: [
          // Entre el primero y el segundo tramo falta uno de menos de 5 m: el trecho igual va de punta a punta.
          {
            segments: ['39615>39616', '39617>39618'],
            from: '39615',
            to: '39618',
            meters: 815.4,
            kmh: 6.84,
            typicalKmh: 18.63,
            ratio: 0.37,
            z: -4.2,
            micros: 5,
            of: 6,
            since,
            routes: ['10AN', '40GN', '40GN', 'no vale'],
          },
          // Con los días de lo normal (desde el 13-12-2026): pasan si son un entero razonable.
          { segments: ['49317>49318'], from: '49317', to: '49318', meters: 240, kmh: 6, typicalKmh: 22, micros: 3, of: 4, since, routes: ['62HM'], days: 1 },
          { segments: ['49320>49321'], from: '49320', to: '49321', meters: 240, kmh: 6, typicalKmh: 22, micros: 3, of: 4, since, routes: ['62HM'], days: 1.5 },
          // Más rápido que lo común, puntas que no calzan o un tramo roto: fuera.
          { segments: ['1>2'], from: '1', to: '2', meters: 300, kmh: 20, typicalKmh: 18, micros: 3, of: 3, since, routes: ['10AN'] },
          { segments: ['1>2'], from: '1', to: '3', meters: 300, kmh: 5, typicalKmh: 18, micros: 3, of: 3, since, routes: ['10AN'] },
          { segments: ['1>2', 'roto'], from: '1', to: '2', meters: 300, kmh: 5, typicalKmh: 18, micros: 3, of: 3, since, routes: ['10AN'] },
        ],
        lines: [
          { service: '24F:R', lines: [{ route: '24MF', directionId: 1 }], kind: 'sin-gps', since, expectedMicros: 4.237, share: 96, gpsNow: 0, app: { stops: 61, of: 61 } },
          {
            service: '62M:R',
            lines: [{ route: '62HM', directionId: 1 }],
            kind: 'no-pasa',
            since,
            expectedMicros: 6.4,
            share: 100,
            gpsNow: 3,
            minutes: 38,
            typicalMinutes: 9.2,
            days: 2,
          },
          // Los buses con acceso universal de la 201 van aparte en la fuente.
          { service: '201AUR:R', lines: [{ route: '201', directionId: 1 }], kind: 'no-pasa', since, expectedMicros: 1, share: 92, gpsNow: 1, minutes: 74, typicalMinutes: 21 },
          // Sin minutos, con un nombre que no es de la fuente o de otro tipo: fuera; un sentido repetido, una vez.
          { service: '40G:I', lines: [{ route: '40GN', directionId: 0 }], kind: 'no-pasa', since, expectedMicros: 5, share: 100, gpsNow: 4 },
          { service: 'nada', lines: [{ route: '10BO', directionId: 1 }], kind: 'sin-gps', since, expectedMicros: 3, share: 100, gpsNow: 0 },
          { service: '10B:I', lines: [{ route: '10BO', directionId: 0 }], kind: 'lento', since, expectedMicros: 3, share: 100, gpsNow: 0 },
          { service: '24F:R', lines: [{ route: '24MF', directionId: 1 }], kind: 'sin-gps', since, expectedMicros: 4, share: 96, gpsNow: 0 },
        ],
      },
    });
    const res = await speedRoutes(binding)['/api/anomalies'].GET!(new Request('https://x.test/api/anomalies'));
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('public, max-age=0, s-maxage=60');
    expect(await res.json()).toEqual({
      network: NETWORK,
      at,
      outage: false,
      tacos: [
        {
          segments: ['39615>39616', '39617>39618'],
          from: '39615',
          to: '39618',
          meters: 815,
          kmh: 6.8,
          typicalKmh: 18.6,
          micros: 5,
          of: 6,
          since,
          routes: ['10AN', '40GN'],
          days: null,
          repeats: [],
        },
        { segments: ['49317>49318'], from: '49317', to: '49318', meters: 240, kmh: 6, typicalKmh: 22, micros: 3, of: 4, since, routes: ['62HM'], days: 1, repeats: [] },
        { segments: ['49320>49321'], from: '49320', to: '49321', meters: 240, kmh: 6, typicalKmh: 22, micros: 3, of: 4, since, routes: ['62HM'], days: null, repeats: [] },
      ],
      lines: [
        { route: '24MF', directionId: 1, universal: false, kind: 'sin-gps', since, expectedMicros: 4.2, gpsNow: 0, minutes: null, typicalMinutes: null, days: null },
        { route: '62HM', directionId: 1, universal: false, kind: 'no-pasa', since, expectedMicros: 6.4, gpsNow: 3, minutes: 38, typicalMinutes: 9.2, days: 2 },
        { route: '201', directionId: 1, universal: true, kind: 'no-pasa', since, expectedMicros: 1, gpsNow: 1, minutes: 74, typicalMinutes: 21, days: null },
      ],
    });
    expect(binding.paths).toEqual(['/anomalies']);
  });

  it('un taco dice qué días anteriores se repitió: fechas de Chile antes de la evaluación, sin repetir, la más reciente primero, a lo más 7', () => {
    // Jueves 17 a las 18:30 de Chile; a las 00:30 UTC del 18 todavía es el 17 en Chile.
    const taco = (repeats: unknown) => ({ segments: ['38506>38635'], from: '38506', to: '38635', meters: 900, kmh: 6.5, typicalKmh: 29, micros: 12, of: 14, since: '2026-12-17T19:10:00Z', routes: ['10AN'], repeats });
    const read = (repeats: unknown, at = '2026-12-17T21:30:00Z') =>
      readAnomalies({ v: 1, at, network: NETWORK, outage: false, tacos: [taco(repeats)], lines: [] }, Date.parse(at) + 60_000)?.tacos[0]?.repeats;
    expect(read(['2026-12-14', '2026-12-16', '2026-12-14', '2026-12-11'])).toEqual(['2026-12-16', '2026-12-14', '2026-12-11']);
    // El mismo día o después, una fecha que no existe, de hace más de un mes o que no es fecha: fuera.
    expect(read(['2026-12-17', '2026-12-18', '2026-02-30', '2026-11-10', '16-12-2026', 20261216, null, '2026-12-16'])).toEqual(['2026-12-16']);
    expect(read(['2026-12-17', '2026-12-16'], '2026-12-18T00:30:00Z')).toEqual(['2026-12-16']);
    expect(read(['2026-12-17'], '2026-12-18T03:30:00Z')).toEqual(['2026-12-17']);
    expect(read(['2026-12-16', '2026-12-15', '2026-12-14', '2026-12-11', '2026-12-10', '2026-12-09', '2026-12-07', '2026-12-04', '2026-12-03'])).toEqual([
      '2026-12-16', '2026-12-15', '2026-12-14', '2026-12-11', '2026-12-10', '2026-12-09', '2026-12-07',
    ]);
    expect(read('2026-12-16')).toEqual([]);
    expect(read(undefined)).toEqual([]);
  });

  it('una evaluación de hace más de 15 min (o sin evaluación) sale vacía; la fuente sin GPS se dice', () => {
    const now = Date.parse('2026-12-15T21:30:00Z');
    const raw = {
      v: 1,
      at: '2026-12-15T21:10:00Z',
      network: NETWORK,
      outage: true,
      tacos: [],
      lines: [],
    };
    expect(readAnomalies(raw, now)).toEqual({ network: NETWORK, at: null, outage: false, tacos: [], lines: [] });
    expect(readAnomalies({ ...raw, at: '2026-12-15T21:20:00Z' }, now)).toEqual({
      network: NETWORK,
      at: '2026-12-15T21:20:00Z',
      outage: true,
      tacos: [],
      lines: [],
    });
    expect(readAnomalies({ ...raw, at: null }, now)?.at).toBeNull();
    expect(readAnomalies({ ...raw, v: 2 }, now)).toBeNull();
    expect(readAnomalies({ v: 1, network: NETWORK }, now)).toBeNull();
  });

  it('sirve los paraderos por donde las micros van por otra calle: línea, sentido, paradero y cuántos días y micros, con una hora de caché', async () => {
    const at = new Date().toISOString();
    const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
    const before = new Date(Date.now() - 2 * 86_400_000).toISOString().slice(0, 10);
    const binding = collector({
      '/bypass': {
        network: NETWORK,
        at,
        date: '2026-12-12',
        days: [before, yesterday],
        pending: 0,
        lines: [
          {
            route: '401',
            directionId: 1,
            service: '401R:R',
            stops: ['1566281', '42315', '35223'],
            evidence: [
              [2, 2, 37, 0, yesterday],
              [2, 2, 37, 0, yesterday],
              [2, 3, 30, 2, yesterday],
            ],
            extra: 'x',
          },
          // La 201 AU va aparte en la fuente: el mismo sentido del visor, junto con la 201 (sin repetir el paradero: el de más micros).
          { route: '201', directionId: 0, service: '201I:I', stops: ['20306', '20307'], evidence: [[2, 2, 5, 0, yesterday], [2, 2, 4, 0, yesterday]] },
          { route: '201', directionId: 0, service: '201AUI:I', stops: ['20307', '20308'], evidence: [[2, 2, 6, 1, yesterday], [3, 3, 3, 0, yesterday]] },
          // Mal formados: fuera el paradero (evidencia que no calza, más días de los mirados, sin micros, día raro) o la línea entera.
          {
            route: '72ZK',
            directionId: 1,
            service: '72K:R',
            stops: ['90003', '90004', '90005', '90006', 'x y'],
            evidence: [[3, 2, 5, 0, yesterday], [2, 2, 0, 0, yesterday], [2, 2, 5, 0, 'ayer'], [2, 2, 5], [2, 2, 5, 0, yesterday]],
          },
          { route: '14zu', directionId: 0, service: '14Z:I', stops: ['49281'], evidence: [[2, 2, 13, 0, yesterday]] },
          { route: '14ZU', directionId: 2, service: '14Z:I', stops: ['49281'], evidence: [[2, 2, 13, 0, yesterday]] },
          { route: '14ZU', directionId: 0, service: '14Z:I', stops: ['49281'], evidence: [] },
        ],
      },
    });
    const res = await speedRoutes(binding)['/api/bypassed-stops'].GET!(new Request('https://x.test/api/bypassed-stops'));
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('public, max-age=0, s-maxage=3600');
    expect(await res.json()).toEqual({
      network: NETWORK,
      at,
      days: [before, yesterday],
      lines: [
        {
          route: '401',
          directionId: 1,
          stops: [
            { stop: '1566281', days: 2, of: 2, micros: 37, passed: 0, last: yesterday },
            { stop: '42315', days: 2, of: 2, micros: 37, passed: 0, last: yesterday },
            { stop: '35223', days: 2, of: 3, micros: 30, passed: 2, last: yesterday },
          ],
        },
        {
          route: '201',
          directionId: 0,
          stops: [
            { stop: '20306', days: 2, of: 2, micros: 5, passed: 0, last: yesterday },
            { stop: '20307', days: 2, of: 2, micros: 6, passed: 1, last: yesterday },
            { stop: '20308', days: 3, of: 3, micros: 3, passed: 0, last: yesterday },
          ],
        },
      ],
    });
    expect(binding.paths).toEqual(['/bypass']);
  });

  it('una lista de paraderos por donde no pasan sin días recientes (o sin lista) sale vacía', () => {
    const now = Date.parse('2026-12-20T15:00:00Z');
    const raw = {
      network: NETWORK,
      at: '2026-12-20T05:30:00Z',
      date: '2026-12-20',
      days: ['2026-12-18', '2026-12-19'],
      pending: 0,
      lines: [{ route: '401', directionId: 1, service: '401R:R', stops: ['42315'], evidence: [[2, 2, 9, 0, '2026-12-19']] }],
    };
    expect(readBypassedStops(raw, now)?.lines).toHaveLength(1);
    // El recolector falla y guarda la lista de antes con la hora nueva: manda el último día mirado.
    const old = { ...raw, days: ['2026-12-14', '2026-12-15'] };
    expect(readBypassedStops(old, now)).toEqual({ network: NETWORK, at: null, days: [], lines: [] });
    expect(readBypassedStops({ ...raw, at: new Date(0).toISOString() }, now)?.lines).toEqual([]);
    expect(readBypassedStops({ ...raw, days: [] }, now)?.lines).toEqual([]);
    expect(readBypassedStops({ network: NETWORK, at: raw.at }, now)).toBeNull();
    expect(readBypassedStops({ ...raw, network: 'red' }, now)).toBeNull();
  });

  /** Por tipo de día, bloque de horas y plazo, como lo manda el recolector (3 × 7 × 5). */
  const appGrid = (value: (t: number, h: number, b: number) => unknown) =>
    Array.from({ length: 3 }, (_, t) => Array.from({ length: 7 }, (_, h) => Array.from({ length: 5 }, (_, b) => value(t, h, b))));

  const appErrorRaw = (days: string[]) => ({
    network: NETWORK,
    at: '2026-12-11T05:00:00.000Z',
    days,
    bands: [2, 5, 10, 20],
    hours: [6, 9, 12, 15, 17, 20],
    bias: appGrid((_t, h, b) => (h === 5 ? 0.4 * b : -0.1 * b)),
    typical: appGrid((_t, _h, b) => 0.8 + 0.7 * b),
    p90: appGrid((_t, _h, b) => 2.9 + 1.8 * b),
    n: appGrid((t, h) => (t === 1 ? 0 : 400 * h)),
    services: [
      { service: '201AUI:I', route: '201', directionId: 0, bias: [-0.2, -0.6, -0.3, -4.3, -5.9] },
      { service: '201I:I', route: '201', directionId: 0, bias: [-0.2, -0.5, -1.3, -4.5, -6.5] },
      { service: '30Q:I', route: '30QE', directionId: 0, bias: [0.44, 0.6, -0.4, -1.8, -2.4], vehicles: ['ABCD12'] },
      // Mal formados: fuera la línea entera.
      { service: '30Q:R', route: '30QE', directionId: 1, bias: [0.1, 0.2] },
      { service: '62H:I', route: '62HM', directionId: 0, bias: [0, 0, 0, 0, 31] },
      { service: '62H:I', route: '62HM', directionId: 2, bias: [0, 0, 0, 0, 1] },
      { service: '62H', route: '62HM', directionId: 0, bias: [0, 0, 0, 0, 1] },
      { service: '11Q:I', route: '<b>', directionId: 0, bias: [0, 0, 0, 0, 1] },
      { service: '90X:I', route: '90X', directionId: 0, bias: [0, 0, 0, 0, 0] },
    ],
    stops: { '39615': [0.3, 0.4, 0.2, 0, -0.1], '42315': [0, 0, 0, 0, 0], 'x y': [1, 1, 1, 1, 1], '49281': [1, 'a', 1, 1, 1] },
    // Los minutos del visor en las mismas micros (desde el 11-12-2026); las cifras de la app ahí son para los informes.
    visor: {
      n: appGrid((t, h) => (t === 0 && h >= 5 ? 20_000 : 0)),
      bias: appGrid((_t, _h, b) => [-0.02, -0.07, -0.17, -0.43, -0.82][b]),
      typical: appGrid((_t, _h, b) => [0.42, 0.72, 1.12, 1.73, 2.45][b]),
      p90: appGrid((_t, _h, b) => [1.6, 2.55, 3.5, 5.05, 6.68][b]),
      days: appGrid((t, h) => (t === 0 && h >= 5 ? 2 : 0)),
      appBias: appGrid(() => 1),
      appTypical: appGrid(() => 1),
      appP90: appGrid(() => 1),
      fixedBias: appGrid(() => 1),
      fixedTypical: appGrid(() => 1),
      fixedP90: appGrid(() => 1),
    },
  });

  it('sirve el error de los minutos de la app por línea y sentido, sin el nombre del servicio, con una hora de caché', async () => {
    const binding = collector({ '/app-error': appErrorRaw(['2026-12-09', '2026-12-10']) });
    // Con el reloj del día siguiente: pasada una semana del último día, sale vacío (APP_ERROR_STALE_MS).
    vi.useFakeTimers({ now: Date.parse('2026-12-11T15:00:00Z'), toFake: ['Date'] });
    let res: Response;
    try {
      res = await speedRoutes(binding)['/api/app-error'].GET!(new Request('https://x.test/api/app-error'));
    } finally {
      vi.useRealTimers();
    }
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('public, max-age=0, s-maxage=3600');
    const body = (await res.json()) as Record<string, unknown>;
    expect(body).toMatchObject({ network: NETWORK, at: '2026-12-11T05:00:00.000Z', days: ['2026-12-09', '2026-12-10'], bands: [2, 5, 10, 20], hours: [6, 9, 12, 15, 17, 20] });
    expect((body.bias as number[][][])[0][5]).toEqual([0, 0.4, 0.8, 1.2, 1.6]);
    expect((body.typical as number[][][])[2][0]).toEqual([0.8, 1.5, 2.2, 2.9, 3.6]);
    expect((body.n as number[][][])[1][3]).toEqual([0, 0, 0, 0, 0]);
    // La 201 AU va aparte de la 201 en el mismo sentido; de la fuente solo queda si es la de acceso universal.
    expect(body.lines).toEqual([
      { route: '201', directionId: 0, universal: true, bias: [-0.2, -0.6, -0.3, -4.3, -5.9] },
      { route: '201', directionId: 0, universal: false, bias: [-0.2, -0.5, -1.3, -4.5, -6.5] },
      { route: '30QE', directionId: 0, universal: false, bias: [0.4, 0.6, -0.4, -1.8, -2.4] },
    ]);
    expect(body.stops).toEqual({ '39615': [0.3, 0.4, 0.2, 0, -0.1] });
    // Del visor pasan sus tablas, con un decimal; nada de la app en esas micros.
    const visor = body.visor as Record<string, number[][][]>;
    expect(Object.keys(visor).sort()).toEqual(['bias', 'days', 'n', 'p90', 'typical']);
    expect(visor.days[0][6]).toEqual([2, 2, 2, 2, 2]);
    expect(visor.bias[0][5]).toEqual([0, -0.1, -0.2, -0.4, -0.8]);
    expect(visor.typical[0][6]).toEqual([0.4, 0.7, 1.1, 1.7, 2.5]);
    expect(visor.n[0][5]).toEqual([20_000, 20_000, 20_000, 20_000, 20_000]);
    expect(visor.n[1][5]).toEqual([0, 0, 0, 0, 0]);
    expect(JSON.stringify(body)).not.toMatch(/30Q:I|201AUI|ABCD12|vehicles|services|appBias|fixed/);
    expect(binding.paths).toEqual(['/app-error']);
  });

  it('el error de la app con una cifra fuera de rango deja esa celda sin dato; con otra forma o sin días recientes sale vacío', () => {
    const now = Date.parse('2026-12-11T15:00:00Z');
    const raw = appErrorRaw(['2026-12-09', '2026-12-10']);
    const empty = { network: NETWORK, at: null, days: [], bands: [], hours: [], bias: [], typical: [], p90: [], n: [], lines: [], stops: {}, visor: null };
    const broken = readAppError({ ...raw, typical: appGrid((t, h, b) => (t === 0 && h === 2 && b === 4 ? 61 : 1)), n: appGrid(() => 5) }, now)!;
    expect(broken.n[0][2]).toEqual([5, 5, 5, 5, 0]);
    expect(broken.bias[0][2][4]).toBe(0);
    expect(broken.typical[0][2][3]).toBe(1);
    expect(readAppError({ ...raw, n: appGrid(() => -1) }, now)!.n.flat(2).every((n) => n === 0)).toBe(true);
    // Los minutos del visor: igual celda por celda; sin ellos o con otra forma, null (lo de la app sigue).
    const visorBroken = readAppError({ ...raw, visor: { ...raw.visor, bias: appGrid((t, h, b) => (t === 0 && h === 5 && b === 4 ? -31 : -0.1)) } }, now)!;
    expect(visorBroken.visor!.n[0][5]).toEqual([20_000, 20_000, 20_000, 20_000, 0]);
    expect(readAppError({ ...raw, visor: undefined }, now)!.visor).toBeNull();
    // Sin `days` (el recolector de antes rellenaba un tipo de día con los otros): no sirve para correr.
    expect(readAppError({ ...raw, visor: { ...raw.visor, days: undefined } }, now)!.visor).toBeNull();
    expect(readAppError({ ...raw, visor: { ...raw.visor, days: appGrid((_t, _h, b) => (b === 0 ? 2.5 : 40)) } }, now)!.visor!.days[0][5]).toEqual([0, 0, 0, 0, 0]);
    expect(readAppError({ ...raw, visor: null }, now)!.visor).toBeNull();
    const visorShapeless = readAppError({ ...raw, visor: { ...raw.visor, p90: appGrid(() => 1).slice(0, 2) } }, now)!;
    expect(visorShapeless.visor).toBeNull();
    expect(visorShapeless.n[0][5]).toEqual([2000, 2000, 2000, 2000, 2000]);
    // El recolector dejó de procesar días: lo de hace más de una semana no corrige nada.
    expect(readAppError({ ...raw, days: ['2026-12-01', '2026-12-03'] }, now)).toEqual(empty);
    expect(readAppError({ ...raw, days: [] }, now)).toEqual(empty);
    expect(readAppError({ ...raw, at: null }, now)).toEqual(empty);
    expect(readAppError({ ...raw, at: new Date(0).toISOString() }, now)).toEqual(empty);
    // Plazos o bloques que no calzan con las tablas.
    expect(readAppError({ ...raw, bands: [2, 5, 10] }, now)).toEqual(empty);
    expect(readAppError({ ...raw, bands: [5, 2, 10, 20] }, now)).toEqual(empty);
    expect(readAppError({ ...raw, hours: [6, 9, 12, 15, 17, 24] }, now)).toEqual(empty);
    expect(readAppError({ ...raw, p90: appGrid(() => 1).slice(0, 2) }, now)).toEqual(empty);
    expect(readAppError({ ...raw, services: null }, now)).toBeNull();
    expect(readAppError({ ...raw, network: 'red' }, now)).toBeNull();
  });

  it('una cuenta de la flota vieja (el recolector dejó de rehacerla) sale sin líneas', () => {
    const now = Date.parse('2026-12-08T15:00:00Z');
    const raw = {
      network: NETWORK,
      generatedAt: '2026-12-04T15:00:00Z',
      days: 14,
      vehicles: 10,
      universal: 2,
      electric: null,
      lines: [{ line: '22', operator: 'San Pedro', vehicles: 10, universal: 2, electric: null }],
      routes: { '22XE': [10, 2] },
    };
    expect(readFleet(raw, now)).toMatchObject({ vehicles: 0, universal: 0, lines: [], routes: {}, access: {} });
    expect(readFleet({ ...raw, generatedAt: '2026-12-07T15:00:00Z' }, now)?.routes).toEqual({ '22XE': [10, 2] });
    // Sin `access` (el recolector de antes): vacío.
    expect(readFleet({ ...raw, generatedAt: '2026-12-07T15:00:00Z' }, now)?.access).toEqual({});
    expect(readFleet({ network: NETWORK, generatedAt: null, days: 14, lines: [] }, now)?.lines).toEqual([]);
    expect(readFleet({ network: NETWORK })).toBeNull();
  });

  it('pasa los días con acceso universal por recorrido y tipo de día, y bota los que no calzan', () => {
    const now = Date.parse('2026-12-14T15:00:00Z');
    const raw = {
      network: NETWORK,
      generatedAt: '2026-12-14T13:45:00Z',
      days: 14,
      vehicles: 10,
      universal: 2,
      electric: null,
      lines: [],
      routes: {},
      access: {
        '22XE': [[4, 4, 280, 280], [1, 1, 60, 60], [3, 3, 150, 150]],
        '18PY': [[4, 4, 300, 130], [1, 0, 60, 0], [3, 0, 120, 0]],
        // Más días con acceso universal que con GPS, un tipo de día de menos, días sin bloques o algo que no es cifra.
        '10AN': [[4, 5, 280, 20], [1, 0, 60, 0], [3, 0, 150, 0]],
        '10BO': [[4, 1, 280, 5], [1, 0, 60, 0]],
        '10JL': [[4, 1, 0, 0], [1, 0, 60, 0], [3, 0, 150, 0]],
        '10DM': [[4, 1, 280, 'x'], [1, 0, 60, 0], [3, 0, 150, 0]],
        'no es un código!': [[4, 4, 280, 280], [1, 1, 60, 60], [3, 3, 150, 150]],
      },
    };
    expect(readFleet(raw, now)?.access).toEqual({
      '22XE': [[4, 4, 280, 280], [1, 1, 60, 60], [3, 3, 150, 150]],
      '18PY': [[4, 4, 300, 130], [1, 0, 60, 0], [3, 0, 120, 0]],
    });
  });

  it('sirve los tiempos de viaje del tipo de día pedido, solo tramos y esperas por sentido, con una hora de caché', async () => {
    const generatedAt = new Date(Date.now() - 3_600_000).toISOString();
    const bands = [
      [0, 12],
      [12, 24],
    ];
    const good = { s: ['51075', '51074', '51073'], t: [[60, 75], [70, 0]], src: ['11', '20'], r: [120, 135], w: [240, 0], h: [420, 0] };
    const binding = collector({
      '/travel-times': {
        v: 1,
        network: NETWORK,
        generatedAt,
        dayType: 1,
        days: 21,
        serviceDays: 2,
        bands,
        directions: {
          '401#0': { ...good, vehicles: ['ABCD12'], services: ['401:I'] },
          '401#2': good,
          'no vale': good,
          '10AN#0': { ...good, s: ['51075', '<script>', '51073'] },
          '10AN#1': { ...good, t: [[60], [70]] },
          '11EQ#0': { ...good, t: [[60, 99_999], [70, 0]] },
          '11EQ#1': { ...good, src: ['19', '20'] },
          '30ZH#0': { ...good, r: [50, 135] },
        },
      },
    });
    const res = await speedRoutes(binding)['/api/travel-times'].GET!(new Request('https://x.test/api/travel-times?day=1'));
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('public, max-age=0, s-maxage=3600');
    expect(await res.json()).toEqual({ network: NETWORK, generatedAt, dayType: 1, days: 21, serviceDays: 2, bands, directions: { '401#0': good } });
    expect(binding.paths).toEqual(['/travel-times']);
    const bad = await speedRoutes(binding)['/api/travel-times'].GET!(new Request('https://x.test/api/travel-times?day=3'));
    expect(bad.status).toBe(400);
    expect(binding.paths).toHaveLength(1);
  });

  it('/api/frequency: con /service medido sale de él, por hora y con la primera y última pasada por paradero', async () => {
    const generatedAt = new Date(Date.now() - 3_600_000).toISOString();
    const h = Array.from({ length: 24 }, (_, hour) => (hour >= 6 && hour < 22 ? 600 : 0));
    const w = h.map((v) => v / 2);
    const m = h.map((v) => (v ? 8.46 : 0));
    const n = h.map((v) => (v ? 30 : 0));
    const t = h.map((v, hour) => (v ? 3_600 + hour * 60 : 0));
    const r = h.map((v) => (v ? 2.456 : 0));
    // Como lo manda el recolector: 0 es «sin dato» en la primera y la última pasada.
    const stops = { s: ['51075', '51074', '51073'], f: [362, 365, 371], l: [1322, 1325, 0], d: [5, 5, 0] };
    const binding = collector({
      '/service': {
        v: 1,
        network: NETWORK,
        generatedAt,
        dayType: 0,
        window: 28,
        days: 5,
        pending: 0,
        directions: {
          '401#0': { h, w, m, n, a: h.map((_, hour) => (hour === 7 ? 62 : 0)), t, r, ...stops, vehicles: ['ABCD12'] },
          '401#1': { h, w, m, n, a: h.map(() => 0), t: h.map(() => 0), r: h.map(() => 0), ...stops, f: [362, 365] },
          '402#0': { h, w, t: t.map((v) => (v ? 5 * 3_600 : 0)), r: r.map((v) => (v ? -1 : 0)) },
          '10TK#1': { h, w, m, n, a: h.map(() => 101) },
          '10AN#0': { h: h.slice(1), w, m },
          '11EQ#0': { h: h.map(() => 0), w: h.map(() => 0) },
          '30ZH#0': { h, w: w.map(() => 99_999) },
          'no vale': { h, w },
        },
      },
    });
    const res = await speedRoutes(binding)['/api/frequency'].GET!(new Request('https://x.test/api/frequency?day=0'));
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('public, max-age=0, s-maxage=3600');
    expect(await res.json()).toEqual({
      network: NETWORK,
      generatedAt,
      dayType: 0,
      window: 28,
      days: 5,
      source: 'service',
      directions: {
        // Micros en ruta con centésimas.
        '401#0': { h, w, m: m.map((v) => (v ? 8.5 : 0)), n, a: h.map((_, hour) => (hour === 7 ? 62 : 0)), t, r: r.map((v) => (v ? 2.46 : 0)), ...stops, l: [1322, 1325, null] },
        '401#1': { h, w, m: m.map((v) => (v ? 8.5 : 0)), n },
        // Un viaje de más de 4 h no es un viaje, ni menos de 0 micros en ruta: el sentido queda con su frecuencia.
        '402#0': { h, w },
        '10TK#1': { h, w, m: m.map((v) => (v ? 8.5 : 0)), n },
      },
    });
    expect(binding.paths).toEqual(['/service']);
    expect((await speedRoutes(binding)['/api/frequency'].GET!(new Request('https://x.test/api/frequency?day=7'))).status).toBe(400);
  });

  it('/api/frequency: sin /service (o sin días) repite en cada hora las franjas de /travel-times', async () => {
    const generatedAt = new Date(Date.now() - 3_600_000).toISOString();
    const good = { s: ['51075', '51074'], t: [[60], [70], [80]], src: ['1', '1', '1'], r: [120, 120, 120], w: [300, 240, 0], h: [600, 480, 0] };
    const travel = { v: 1, network: NETWORK, generatedAt, dayType: 2, days: 21, serviceDays: 2, bands: [[6, 7], [7, 9], [9, 12]], directions: { '401#0': good, '401#1': { ...good, h: [0, 0, 0], w: [0, 0, 0] } } };
    const hours = (values: Record<number, number>) => Array.from({ length: 24 }, (_, hour) => values[hour] ?? 0);
    const expected = {
      network: NETWORK,
      generatedAt,
      dayType: 2,
      window: 21,
      days: 2,
      source: 'travel-times',
      directions: { '401#0': { h: hours({ 6: 600, 7: 480, 8: 480 }), w: hours({ 6: 300, 7: 240, 8: 240 }) } },
    };
    const sinService = collector({ '/travel-times': travel });
    expect(await (await speedRoutes(sinService)['/api/frequency'].GET!(new Request('https://x.test/api/frequency?day=2'))).json()).toEqual(expected);
    expect(sinService.paths).toEqual(['/service', '/travel-times']);
    const vacio = collector({ '/service': { v: 1, network: NETWORK, generatedAt, dayType: 2, days: 0, directions: {} }, '/travel-times': travel });
    expect(await (await speedRoutes(vacio)['/api/frequency'].GET!(new Request('https://x.test/api/frequency?day=2'))).json()).toEqual(expected);
    // Con un solo día del tipo, /service deja las horas en 0 pero trae la primera y la última pasada: van con las franjas.
    const zeros = Array.from({ length: 24 }, () => 0);
    const unDia = collector({
      '/service': {
        v: 1,
        network: NETWORK,
        generatedAt,
        dayType: 2,
        days: 1,
        directions: { '401#0': { s: ['51075', '51074'], h: zeros, w: zeros, m: zeros, n: zeros, f: [430, 0], l: [1290, 0], d: [1, 0] } },
      },
      '/travel-times': travel,
    });
    expect(await (await speedRoutes(unDia)['/api/frequency'].GET!(new Request('https://x.test/api/frequency?day=2'))).json()).toEqual({
      ...expected,
      directions: { '401#0': { ...expected.directions['401#0'], s: ['51075', '51074'], f: [430, null], l: [1290, null], d: [1, 0] } },
    });
    const nada = collector({});
    expect((await speedRoutes(nada)['/api/frequency'].GET!(new Request('https://x.test/api/frequency?day=2'))).status).toBe(502);
    expect((await speedRoutes(undefined)['/api/frequency'].GET!(new Request('https://x.test/api/frequency?day=2'))).status).toBe(503);
  });

  it('una frecuencia vieja sale sin sentidos; mal formada, nada', () => {
    const now = Date.parse('2026-12-12T12:00:00Z');
    const h = Array.from({ length: 24 }, () => 600);
    const raw = { network: NETWORK, generatedAt: '2026-12-08T12:00:00Z', dayType: 1, days: 3, directions: { '401#0': { h, w: h } } };
    expect(readService(raw, now)?.directions).toEqual({});
    expect(readService({ ...raw, generatedAt: '2026-12-12T04:00:00Z' }, now)?.directions).toEqual({ '401#0': { h, w: h } });
    expect(readService({ ...raw, dayType: 3 }, now)).toBeNull();
    expect(readService({ ...raw, network: 'x' }, now)).toBeNull();
  });

  it('unos tiempos de viaje viejos o sin rehacer salen sin sentidos; mal formados, nada', () => {
    const now = Date.parse('2026-12-09T12:00:00Z');
    const good = { s: ['1', '2'], t: [[60]], src: ['1'], r: [120], w: [240], h: [420] };
    const raw = { network: NETWORK, generatedAt: '2026-12-05T12:00:00Z', dayType: 0, days: 21, serviceDays: 5, bands: [[0, 24]], directions: { '401#0': good } };
    expect(readTravelTimes(raw, now)?.directions).toEqual({});
    expect(readTravelTimes({ ...raw, generatedAt: '2026-12-09T05:00:00Z' }, now)?.directions).toEqual({ '401#0': good });
    expect(readTravelTimes({ ...raw, generatedAt: null }, now)?.directions).toEqual({});
    expect(readTravelTimes({ ...raw, dayType: 3 }, now)).toBeNull();
    expect(readTravelTimes({ ...raw, bands: [[12, 6]] }, now)).toBeNull();
    expect(readTravelTimes({ ...raw, network: 'x' }, now)).toBeNull();
  });

  it('solo deja pasar tramos y cifras bien formados, nunca otros campos', () => {
    const speeds = readSpeeds({
      v: 1,
      network: NETWORK,
      generatedAt: 'ayer',
      cycles: -2,
      plates: ['ABCD12'],
      segments: {
        'a>b': [12, 3],
        'sin-flecha': [12, 3],
        'c>d': [-1, 3],
        'e>f': [200, 3],
        'g>h': [10, 0],
        'i>j': [10, 1.5],
        'k>l': ['10', 2],
        'm>n': [10, 2, 'ABCD12'],
      },
      stops: {
        '37506': [46, 180],
        'a>b': [10, 5],
        'P 1': [10, 5],
        '1': [-1, 5],
        '2': [901, 5],
        '3': [10, 0],
        '4': [10, 2.5],
        '5': ['10', 5],
        '6': [10, 5, 'ABCD12'],
      },
      dwell: [11],
    });
    expect(speeds).toEqual({
      network: NETWORK,
      generatedAt: null,
      windowMinutes: 0,
      cycles: 0,
      segments: { 'a>b': [12, 3] },
      stops: { '37506': [46, 180] },
      dwell: null,
    });
    // Una foto de un recolector de antes del 10-12-2026, sin paradas.
    expect(readSpeeds({ network: NETWORK, segments: {} })).toMatchObject({ stops: {}, dwell: null });
    expect(readSpeeds({ network: 'no-es-version', segments: {} })).toBeNull();
    expect(readSpeeds([])).toBeNull();
    expect(readSegments({ version: NETWORK, segments: { 'a>b': 'xyz', 'c>d': 5, 'e>f': '' } })).toEqual({
      version: NETWORK,
      segments: { 'a>b': 'xyz' },
    });
  });

  it('el estado del último ciclo sale solo con cifras, sin la configuración del recolector ni el texto de los errores', async () => {
    const binding = collector({
      '/status': {
        network: NETWORK,
        lastCycle: '2026-12-05T19:00:00.000Z',
        lastSummary: {
          startedAt: '2026-12-05T19:00:00.000Z',
          services: 150,
          servicesFailed: 2,
          vehicles: 310,
          traversals: 240,
          segments: 900,
          errors: { http_403: 1, timeout: 1, 'https://fuente/x': 3, network: -1 },
        },
        pendingCycles: 1,
        windowCycles: 1,
        cycleRunning: false,
        databaseConfigured: true,
        historySaved: false,
        lastFlush: { at: '2026-12-05T19:01:00.000Z', error: 'auth', message: 'password authentication failed' },
        colo: 'IAD',
      },
    });
    const res = await speedRoutes(binding)['/api/speed-status'].GET!(new Request('https://x.test/api/speed-status'));
    expect(res.headers.get('cache-control')).toBe('public, max-age=0, s-maxage=60');
    expect(await res.json()).toEqual({
      network: NETWORK,
      lastCycle: '2026-12-05T19:00:00.000Z',
      lastSummary: {
        startedAt: '2026-12-05T19:00:00.000Z',
        services: 150,
        servicesFailed: 2,
        vehicles: 310,
        traversals: 240,
        segments: 900,
        errors: { http_403: 1, timeout: 1 },
      },
      windowCycles: 1,
      cycleRunning: false,
      colo: 'IAD',
      sourceIdMatches: null,
      history: {
        configured: true,
        saved: false,
        pendingCycles: 1,
        lastFlushAt: '2026-12-05T19:01:00.000Z',
        lastFlushError: 'auth',
      },
    });
    expect(readStatus({ network: NETWORK, lastCycle: null, lastSummary: null })).toEqual({
      network: NETWORK,
      lastCycle: null,
      lastSummary: null,
      windowCycles: 0,
      cycleRunning: false,
      colo: null,
      sourceIdMatches: null,
      history: { configured: false, saved: false, pendingCycles: 0, lastFlushAt: null, lastFlushError: null },
    });
    expect(
      readStatus({
        network: NETWORK,
        lastSummary: null,
        lastFlush: { at: 'ayer', error: 'postgres://u:p@host/db' },
      })?.history,
    ).toEqual({ configured: false, saved: false, pendingCycles: 0, lastFlushAt: null, lastFlushError: null });
    expect(
      readStatus({ network: NETWORK, lastSummary: null, lastFlush: { at: '2026-12-05T19:01:00.000Z', error: 'permission' } })
        ?.history.lastFlushError,
    ).toBe('permission');
  });

  it('dice si el identificador del recolector es el mismo del visor, sin publicar la huella', async () => {
    vi.stubEnv('TRANSAPP_PHONE_ID', ' id-de-prueba ');
    try {
      const same = await sourceIdFingerprint('id-de-prueba');
      expect(same).toMatch(/^[0-9a-f]{16}$/);
      const other = await sourceIdFingerprint('otro-id');
      const status = (sourceIdHash: unknown) =>
        collector({ '/status': { network: NETWORK, lastCycle: null, lastSummary: null, sourceIdHash } });
      const read = async (sourceIdHash: unknown) => {
        const res = await speedRoutes(status(sourceIdHash))['/api/speed-status'].GET!(
          new Request('https://x.test/api/speed-status'),
        );
        return res.text();
      };

      const match = await read(same);
      expect(JSON.parse(match).sourceIdMatches).toBe(true);
      expect(match).not.toContain(same!);
      expect(match).not.toContain('id-de-prueba');

      const differ = await read(other);
      expect(JSON.parse(differ).sourceIdMatches).toBe(false);
      expect(differ).not.toContain(other!);

      expect(JSON.parse(await read('no-es-huella')).sourceIdMatches).toBeNull();
      expect(JSON.parse(await read(undefined)).sourceIdMatches).toBeNull();

      vi.stubEnv('TRANSAPP_PHONE_ID', '');
      expect(JSON.parse(await read(same)).sourceIdMatches).toBeNull();
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('sirve los avisos oficiales de cortes y eventos validados, con la dirección de su ficha armada con su id', async () => {
    const slug = 'este-sabado-12-12-se-restringe-el-transito-vehicular-por-la-calle-abdon-cifuentes-por-trabajos-de-poda';
    const poda = {
      id: slug,
      url: `https://biobio.transporteinforma.cl/estado-de-la-movilidad/${slug}/`,
      title: 'Este sábado 12/12 se restringe el tránsito vehicular por la calle Abdón Cifuentes,\n por trabajos de poda',
      kind: 'Trabajos',
      comuna: 'Concepción',
      streets: ['Abdón Cifuentes', 'Jerónimo de Quiroga'],
      level: 'Alto',
      publishedAt: '2026-12-11T22:09:05.000Z',
      modifiedAt: '2026-12-11T22:09:05.000Z',
      closes: true,
      from: '2026-12-12T12:00:00.000Z',
      to: '2026-12-12T19:00:00.000Z',
      points: [
        [-36.7908839208851, -73.04583191871643],
        [-36.79030248612166, -73.04528474807739],
        [-33.45, -70.66], // Santiago: fuera del Biobío
      ],
      lines: [],
    };
    const now = Date.parse('2026-12-12T15:00:00Z');
    const binding = collector({
      '/official-notices': {
        fetchedAt: '2026-12-12T14:45:00.000Z',
        notices: [
          poda,
          // Sin mapa, ubicado por sus calles; desde y hasta al revés: sin ellos.
          {
            ...poda,
            id: 'corrida-familiar',
            url: 'https://otro.example/phishing',
            title: 'Corrida familiar',
            kind: 'Evento',
            from: '2026-12-13T14:00:00.000Z',
            to: '2026-12-13T11:00:00.000Z',
            points: [[-36.82, -73.05]],
            lines: [
              [
                [-36.82, -73.05],
                [-36.821, -73.051],
              ],
              [[-36.82, -73.05]],
            ],
            placed: 'calles',
          },
          // Sin dónde: va igual, sin `placed`.
          { ...poda, id: 'retorna-el-transito', closes: false, from: null, to: null, points: [], placed: 'mapa' },
          // Repetido, con un id que no es el final de una dirección, sin título o terminado hace días: fuera.
          { ...poda, title: 'otra vez' },
          { ...poda, id: '../../admin' },
          { ...poda, id: 'sin-titulo', title: '   ' },
          { ...poda, id: 'vieja', from: '2026-12-01T12:00:00.000Z', to: '2026-12-01T19:00:00.000Z' },
        ],
      },
    });
    vi.useFakeTimers({ now, toFake: ['Date'] });
    let res: Response;
    try {
      res = await speedRoutes(binding)['/api/official-notices'].GET!(new Request('https://x.test/api/official-notices'));
    } finally {
      vi.useRealTimers();
    }
    expect(res.status).toBe(200);
    const body = (await res.json()) as OfficialNoticesBody;
    expect(body.fetchedAt).toBe('2026-12-12T14:45:00.000Z');
    expect(body.notices.map((n) => n.id)).toEqual([slug, 'corrida-familiar', 'retorna-el-transito']);
    expect(body.notices[0]).toEqual({
      id: slug,
      source: 'transporte-informa',
      author: null,
      url: poda.url,
      title: 'Este sábado 12/12 se restringe el tránsito vehicular por la calle Abdón Cifuentes, por trabajos de poda',
      kind: 'Trabajos',
      comuna: 'Concepción',
      streets: ['Abdón Cifuentes', 'Jerónimo de Quiroga'],
      publishedAt: '2026-12-11T22:09:05.000Z',
      modifiedAt: '2026-12-11T22:09:05.000Z',
      closes: true,
      blocks: true,
      from: '2026-12-12T12:00:00.000Z',
      to: '2026-12-12T19:00:00.000Z',
      estimatedEnd: false,
      points: poda.points.slice(0, 2),
      lines: [],
      placed: 'mapa',
    });
    expect(body.notices[1]).toMatchObject({
      url: 'https://biobio.transporteinforma.cl/estado-de-la-movilidad/corrida-familiar/',
      from: null,
      to: null,
      lines: [
        [
          [-36.82, -73.05],
          [-36.821, -73.051],
        ],
      ],
      placed: 'calles',
    });
    expect(body.notices[2]).toMatchObject({ closes: false, blocks: false, points: [], lines: [], placed: null });
    // Sin X (el recolector no lo sirve): los de Transporte Informa, por menos tiempo.
    expect(body.xFetchedAt).toBeNull();
    expect(binding.paths.sort()).toEqual(['/official-notices', '/x-posts']);
    expect(res.headers.get('cache-control')).toBe('public, max-age=0, s-maxage=60');
    // Uno que terminó sigue en la lista hasta un día después.
    const end = Date.parse(poda.to);
    expect(readOfficialNotices({ fetchedAt: null, notices: [poda] }, end + 86_400_000)?.notices).toHaveLength(1);
    expect(readOfficialNotices({ fetchedAt: null, notices: [poda] }, end + 86_400_000 + 60_000)?.notices).toEqual([]);
    expect(readOfficialNotices({ fetchedAt: 'ayer', notices: [] }, now)).toEqual({ fetchedAt: null, notices: [] });
    expect(readOfficialNotices({ fetchedAt: null }, now)).toBeNull();
  });

  it('suma los avisos de @TTIBiobio y @MTTBiobio en X: un aviso por evento ubicado, con la dirección del post armada con la cuenta y el id', async () => {
    // El incendio de Chiguayante del lunes 21-12-2026, como lo dio GET /x-posts del recolector a las 12:30:
    // su post de las 10:58 y el de las 12:28 que dice que volvió el tránsito.
    const fire = {
      id: '2135011983346880786',
      account: 'TTIBiobio',
      author: 'TTIBiobio',
      postedAt: '2026-12-21T13:58:18.000Z',
      text: 'PRECAUCIÓN (10:58) Atención de incendio estructural en local comercial de #Chiguayante suspende el tránsito en ambas vías de la Av. Manuel Rodríguez con calle Guacolda y en dirección a 8 Oriente.  Transporte particular es desviado por el corredor de #TransportePúblico hacia el cruce Santa Sofía.',
      url: 'https://evil.example/',
      kind: 'emergencia',
      cuts: true,
      comuna: 'Chiguayante',
      streets: ['Manuel Rodríguez', 'Guacolda'],
      placed: 'calles',
    };
    const back = { ...fire, id: '2135034835773141479', postedAt: '2026-12-21T15:29:06.000Z', text: 'ACTUALIZACIÓN (12:28) Retorna el tránsito vehicular.', kind: 'otro', cuts: false };
    const place = { points: [[-36.9195, -73.0274], [-36.9182, -73.0279]], lines: [[[-36.9195, -73.0274], [-36.9187, -73.0279], [-36.9182, -73.0279]]] };
    const event = {
      id: fire.id,
      posts: [fire.id, back.id],
      kind: 'emergencia',
      label: 'precaucion',
      cuts: true,
      buses: false,
      from: '2026-12-21T13:58:00.000Z',
      to: '2026-12-21T15:28:00.000Z',
      until: 'terminado',
      comuna: 'Chiguayante',
      placed: 'calles',
      ...place,
    };
    const crash = { ...fire, id: '2135100529844084902', postedAt: '2026-12-21T19:50:00.000Z', text: 'PRECAUCIÓN (16:50) Colisión en el Puente Juan Pablo II.', kind: 'choque', cuts: false, streets: ['Puente Juan Pablo II'], placed: 'puente' };
    const xPosts = {
      fetchedAt: { TTIBiobio: '2026-12-21T15:30:00.000Z', MTTBiobio: '2026-12-21T15:25:00.000Z' },
      posts: [fire, back, crash, { ...fire, id: '2135324817830400059', kind: 'fluido' }, { ...fire, id: '2135000000000000001', author: 'no es una cuenta' }],
      events: [
        event,
        // Un choque en un puente, sin hora de fin: no corta la calle y su fin es el estimado.
        { ...event, id: crash.id, posts: [crash.id], kind: 'choque', cuts: false, from: '2026-12-21T19:50:00.000Z', to: '2026-12-21T21:50:00.000Z', until: 'estimado', placed: 'puente', points: [[-36.8317, -73.0995]], lines: [] },
        // Tránsito fluido, sin dónde, de una cuenta que no es una cuenta, sin su post o un id que no es de X: fuera.
        { ...event, id: '2135324817830400059', posts: ['2135324817830400059'], kind: 'fluido' },
        { ...event, id: '2135011983346880787', posts: [] },
        { ...event, id: '2135000000000000001', posts: ['2135000000000000001'] },
        { ...event, points: [], lines: [] },
        { ...event, id: '../../admin' },
      ],
    };
    const binding = collector({ '/official-notices': { fetchedAt: '2026-12-21T15:00:00.000Z', notices: [] }, '/x-posts': xPosts });
    const now = Date.parse('2026-12-21T20:00:00Z');
    vi.useFakeTimers({ now, toFake: ['Date'] });
    let res: Response;
    try {
      res = await speedRoutes(binding)['/api/official-notices'].GET!(new Request('https://x.test/api/official-notices'));
    } finally {
      vi.useRealTimers();
    }
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('public, max-age=0, s-maxage=300');
    const body = (await res.json()) as OfficialNoticesBody;
    expect(body.fetchedAt).toBe('2026-12-21T15:00:00.000Z');
    expect(body.xFetchedAt).toBe('2026-12-21T15:30:00.000Z');
    expect(body.notices.map((n) => n.id)).toEqual([`x-${fire.id}`, `x-${crash.id}`]);
    expect(body.notices[0]).toEqual({
      id: 'x-2135011983346880786',
      source: 'x',
      author: 'TTIBiobio',
      url: 'https://x.com/TTIBiobio/status/2135011983346880786',
      title:
        'Atención de incendio estructural en local comercial de Chiguayante suspende el tránsito en ambas vías de la Av. Manuel Rodríguez con calle Guacolda y en dirección a 8 Oriente.',
      kind: 'Emergencia',
      comuna: 'Chiguayante',
      streets: ['Manuel Rodríguez', 'Guacolda'],
      publishedAt: fire.postedAt,
      modifiedAt: back.postedAt,
      closes: true,
      blocks: true,
      from: '2026-12-21T13:58:00.000Z',
      to: '2026-12-21T15:28:00.000Z',
      estimatedEnd: false,
      ...place,
      placed: 'calles',
    });
    expect(body.notices[1]).toMatchObject({ kind: 'Choque', streets: ['Puente Juan Pablo II'], blocks: false, estimatedEnd: true, lines: [] });
    // Un día después de terminar, fuera; sin la lista de eventos, nada.
    expect(readXNotices(xPosts, Date.parse(event.to) + 86_400_000 + 60_000)?.notices.map((n) => n.id)).toEqual([`x-${crash.id}`]);
    expect(readXNotices({ posts: [] }, now)).toBeNull();
    // Si el sitio no responde, van los de X; si ninguno, 502.
    const onlyX = await speedRoutes(collector({ '/x-posts': xPosts }))['/api/official-notices'].GET!(new Request('https://x.test/api/official-notices'));
    expect(onlyX.status).toBe(200);
    expect(onlyX.headers.get('cache-control')).toBe('public, max-age=0, s-maxage=60');
    expect(((await onlyX.json()) as OfficialNoticesBody).fetchedAt).toBeNull();
    const none = await speedRoutes(collector({}))['/api/official-notices'].GET!(new Request('https://x.test/api/official-notices'));
    expect(none.status).toBe(502);
  });

  it('el título de un post de X: sin su rótulo, enlaces ni «#», hasta su primer punto que no sea de «Av.»', () => {
    expect(xNoticeTitle('18:10 #Precaución Semáforos apagados en Av. Bernardo O\'Higgins con calle Colo Colo en #Concepción. ⚠️ Transite con atención.')).toBe(
      "Semáforos apagados en Av. Bernardo O'Higgins con calle Colo Colo en Concepción.",
    );
    expect(xNoticeTitle('🚍 ¡ATENCIÓN! Cambio de recorrido https://t.co/abc')).toBe('Cambio de recorrido');
    expect(xNoticeTitle('AHORA (07:36) Tránsito lento en la Av. Blanco Encalada')).toBe('Tránsito lento en la Av. Blanco Encalada');
    const long = xNoticeTitle(`ATENCIÓN ${'palabra '.repeat(60)}`)!;
    expect(long.length).toBeLessThanOrEqual(201);
    expect(long.endsWith('palabra…')).toBe(true);
    expect(xNoticeTitle('ATENCIÓN (09:00)')).toBeNull();
  });

  it('sin el binding responde 503 y si el recolector falla, 502 sin guardar', async () => {
    const off = await speedRoutes(undefined)['/api/speeds'].GET!(new Request('https://x.test/api/speeds'));
    expect(off.status).toBe(503);
    expect(await off.json()).toEqual({ error: 'unconfigured' });

    const broken = await speedRoutes(collector({}, 500))['/api/speeds'].GET!(new Request('https://x.test/api/speeds'));
    expect(broken.status).toBe(502);
    expect(broken.headers.get('cache-control')).toBe('no-store');

    const throwing: ServiceBinding = { fetch: async () => Promise.reject(new Error('caído')) };
    const failed = await speedRoutes(throwing)['/api/speed-segments'].GET!(new Request('https://x.test/api/speed-segments'));
    expect(failed.status).toBe(502);
    expect(await failed.json()).toEqual({ error: 'upstream' });
  });

  it('el Worker monta las rutas con el binding de su env', async () => {
    const binding = collector({ '/speeds': { v: 1, network: NETWORK, generatedAt: null, segments: {} } });
    const fetchSpy = vi.spyOn(binding, 'fetch');
    const res = await worker.fetch(new Request('https://conce.patagua.dev/api/speeds'), { ASSETS: assets, VELOCIDAD: binding }, context());
    expect(res.status).toBe(200);
    expect(fetchSpy).toHaveBeenCalledOnce();
    const without = await worker.fetch(new Request('https://conce.patagua.dev/api/speeds'), { ASSETS: assets }, context());
    expect(without.status).toBe(503);
  });
});

describe('GTFS de la app para el sync de la copia (/api/app-gtfs)', () => {
  const shape = encodePolyline([
    [-36.86, -73.0],
    [-36.83, -73.05],
  ]);
  const body = {
    v: 1,
    version: 'e2d8b1f2',
    fetchedAt: '2026-12-08T13:30:15.909Z',
    calendar: [{ service_id: 'L', monday: '1', start_date: '20260901', end_date: '20280101' }],
    calendarDates: [{ date: '20260918', service_id: 'L', exception_type: '2' }],
    routes: [
      { name: '80T', direction: 'I', variant: '-', dayType: 'L', headsign: 'San Guillermo', shape: '80T_I', schedule: '05:30:00-20:30:00', stops: ['P1', 'P2'], extra: 'x' },
    ],
    stops: [
      { code: 'P1', name: 'Valle La Piedra', lat: -36.86, lon: -73.0, wheelchair: '1', resource_id: 'no' },
      { code: 'P2', name: null, lat: -36.83, lon: -73.05, wheelchair: null },
    ],
    shapes: { '80T_I': shape },
  };

  it('deja pasar solo los campos de la copia, con una hora de caché compartida', async () => {
    const binding = collector({ '/app-gtfs': body });
    const res = await speedRoutes(binding)['/api/app-gtfs'].GET!(new Request('https://x.test/api/app-gtfs'));
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('public, max-age=0, s-maxage=3600');
    expect(await res.json()).toEqual({
      v: 1,
      version: 'e2d8b1f2',
      fetchedAt: '2026-12-08T13:30:15.909Z',
      calendar: body.calendar,
      calendarDates: body.calendarDates,
      routes: [{ name: '80T', direction: 'I', dayType: 'L', headsign: 'San Guillermo', shape: '80T_I', schedule: '05:30:00-20:30:00', stops: ['P1', 'P2'] }],
      stops: [
        { code: 'P1', name: 'Valle La Piedra', lat: -36.86, lon: -73.0, wheelchair: '1' },
        { code: 'P2', name: null, lat: -36.83, lon: -73.05, wheelchair: null },
      ],
      shapes: { '80T_I': shape },
      dropped: 0,
    });
    expect(binding.paths).toEqual(['/app-gtfs']);
  });

  it('una fila que no calza queda fuera y se cuenta', () => {
    const read = readAppGtfs({
      ...body,
      calendar: [...body.calendar, { service_id: '<script>' }],
      routes: [...body.routes, { name: '80T', direction: 'X', stops: [] }, { name: '80C', direction: 'R', stops: ['P1 P2'] }],
      stops: [...body.stops, { code: 'P3', lat: null, lon: -73 }],
      shapes: { ...body.shapes, 'mal id': shape, '80C_R': 'con espacios' },
    })!;
    expect(read.routes.map((r) => r.name)).toEqual(['80T']);
    expect(read.stops.map((s) => s.code)).toEqual(['P1', 'P2']);
    expect(Object.keys(read.shapes)).toEqual(['80T_I']);
    expect(read.calendar).toHaveLength(1);
    expect(read.dropped).toBe(6);
  });

  it('sin versión, fecha o listas no hay nada que entregar', async () => {
    expect(readAppGtfs({ ...body, v: 2 })).toBeNull();
    expect(readAppGtfs({ ...body, version: 'no es/una versión' })).toBeNull();
    expect(readAppGtfs({ ...body, fetchedAt: 'ayer' })).toBeNull();
    expect(readAppGtfs({ ...body, shapes: [] })).toBeNull();
    const res = await speedRoutes(collector({ '/app-gtfs': { error: 'empty' } }, 404))['/api/app-gtfs'].GET!(new Request('https://x.test/api/app-gtfs'));
    expect(res.status).toBe(502);
  });
});
