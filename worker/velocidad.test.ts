import { describe, expect, it, vi } from 'vitest';
import worker, { type WorkerContext } from './index';
import {
  readSegments,
  readSpeeds,
  readStatus,
  readUnseen,
  sourceIdFingerprint,
  speedRoutes,
  type ServiceBinding,
} from './velocidad';

const NETWORK = '3e1a4837d13c';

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
    });
    expect(speeds).toEqual({ network: NETWORK, generatedAt: null, windowMinutes: 0, cycles: 0, segments: { 'a>b': [12, 3] } });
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

  it('sirve los paraderos donde el GPS no ve pasar una línea, con una hora de caché compartida', async () => {
    const body = {
      v: 1,
      network: NETWORK,
      generatedAt: '2026-12-07T16:30:00.000Z',
      days: 7,
      cycles: 120,
      from: '2026-12-06T17:15:16.000Z',
      to: '2026-12-07T16:15:16.000Z',
      stops: { '4950739': [['60YK', 1]], '16027103': [['60YK', 1]] },
    };
    const binding = collector({ '/unseen': body });
    const res = await speedRoutes(binding)['/api/gps-unseen'].GET!(new Request('https://x.test/api/gps-unseen'));
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('public, max-age=0, s-maxage=3600');
    const { v: _v, ...expected } = body;
    expect(await res.json()).toEqual(expected);
    expect(binding.paths).toEqual(['/unseen']);
  });

  it('de la lista del GPS solo pasan paraderos, líneas y sentidos bien formados', () => {
    const unseen = readUnseen({
      network: NETWORK,
      generatedAt: 'ayer',
      days: 7,
      cycles: 1.5,
      vehicles: ['ABCD12'],
      stops: {
        '4950739': [['60YK', 1], ['60YK', 2], ['<b>', 0], [60, 0], ['02C-Y', 0, 'ABCD12'], ['02C-Y', 0]],
        'paradero con espacios': [['60YK', 1]],
        '38562': 'no es lista',
        '38563': [],
      },
    });
    expect(unseen).toEqual({
      network: NETWORK,
      generatedAt: null,
      days: 7,
      cycles: 0,
      from: null,
      to: null,
      stops: { '4950739': [['60YK', 1], ['02C-Y', 0]] },
    });
    expect(readUnseen({ network: NETWORK })).toBeNull();
    expect(readUnseen({ network: 'x', stops: {} })).toBeNull();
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
