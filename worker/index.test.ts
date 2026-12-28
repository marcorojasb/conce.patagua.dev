import { describe, expect, it, vi } from 'vitest';
import worker, {
  API_ROUTES,
  handleApi,
  recordUse,
  useRoute,
  type EdgeCache,
  type UsageDataset,
  type WorkerContext,
} from './index';

function memoryCache(): EdgeCache & { stored: Map<string, Response> } {
  const stored = new Map<string, Response>();
  return {
    stored,
    async match(request) {
      return stored.get(request.url)?.clone();
    },
    async put(request, response) {
      stored.set(request.url, response);
    },
  };
}

function context(): WorkerContext & { pending: Promise<unknown>[] } {
  const pending: Promise<unknown>[] = [];
  return { pending, waitUntil: (promise) => pending.push(promise) };
}

function json(body: unknown, cacheControl: string, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': cacheControl },
  });
}

describe('worker', () => {
  it('monta los cuatro handlers de api/', () => {
    expect(Object.keys(API_ROUTES).sort()).toEqual([
      '/api/card-balance',
      '/api/route-vehicles',
      '/api/stop-arrivals',
      '/api/traffic-tile',
    ]);
  });

  it('una ruta de la wiki recibe index.html', async () => {
    const assets = { fetch: vi.fn(async (_request: Request) => new Response('<!doctype html>')) };
    for (const path of ['/wiki', '/wiki/biotren', '/wiki/sistema-grafico/imprimir']) {
      const res = await worker.fetch(new Request(`https://conce.patagua.dev${path}`), { ASSETS: assets }, context());
      expect(res.status, path).toBe(200);
      expect(await res.text()).toBe('<!doctype html>');
    }
    expect(assets.fetch.mock.calls.map(([request]) => new URL(request.url).pathname)).toEqual(['/', '/', '/']);
  });

  it('un archivo que falta es un 404 que no se guarda, nunca la página', async () => {
    const assets = { fetch: vi.fn(async () => new Response('<!doctype html>')) };
    for (const path of ['/assets/App-Cl_-ymZx.js', '/assets/sin-extension', '/og/linea-999.png', '/data/nada.json']) {
      const res = await worker.fetch(new Request(`https://conce.patagua.dev${path}`), { ASSETS: assets }, context());
      expect(res.status, path).toBe(404);
      expect(res.headers.get('cache-control'), path).toBe('no-store');
      expect(await res.text()).toBe('');
    }
    expect(assets.fetch).not.toHaveBeenCalled();
  });

  it('en la portada con ?route= pone la vista previa de la línea (worker/link-preview.ts)', async () => {
    const index = {
      size: { width: 1200, height: 630 },
      aliases: { '201': '201' },
      lines: { '201': { title: 'Línea 201 · Concepción ↔ Santa Juana', description: 'd', image: '/og/linea-201.png?v=1', alt: 'a' } },
    };
    const assets = {
      fetch: vi.fn(async (request: Request) =>
        new URL(request.url).pathname === '/og/lineas.json'
          ? Response.json(index)
          : new Response('<html><head><title>conce.patagua.dev</title></head><body></body></html>', {
              headers: { 'content-type': 'text/html' },
            }),
      ),
    };
    const res = await worker.fetch(new Request('https://conce.patagua.dev/?route=201'), { ASSETS: assets }, context());
    const html = await res.text();
    expect(html).toContain('<title>Línea 201 · Concepción ↔ Santa Juana — conce.patagua.dev</title>');
    expect(html).toContain('<meta property="og:image" content="https://conce.patagua.dev/og/linea-201.png?v=1" />');
  });

  it('si la vista previa falla, entrega la portada', async () => {
    let calls = 0;
    const assets = {
      fetch: vi.fn(async () => {
        calls += 1;
        if (calls === 1) throw new Error('caído');
        return new Response('<!doctype html>');
      }),
    };
    const res = await worker.fetch(new Request('https://conce.patagua.dev/?route=201'), { ASSETS: assets }, context());
    expect(await res.text()).toBe('<!doctype html>');
  });

  it('responde 404 en JSON a una ruta de /api/ que no existe', async () => {
    const res = await handleApi(new Request('https://x.test/api/nada'), context(), {}, null);
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'not_found' });
  });

  it('responde 405 con los métodos que exporta el handler', async () => {
    const routes = { '/api/a': { GET: async () => json({}, 'no-store') } };
    const res = await handleApi(new Request('https://x.test/api/a', { method: 'POST', body: '{}' }), context(), routes, null);
    expect(res.status).toBe(405);
    expect(res.headers.get('allow')).toBe('GET');
  });

  it('pasa el POST con su cuerpo y no lo guarda en caché', async () => {
    const cache = memoryCache();
    const POST = vi.fn(async (request: Request) => json({ echo: await request.text() }, 'no-store'));
    const routes = { '/api/a': { POST } };
    const res = await handleApi(new Request('https://x.test/api/a', { method: 'POST', body: 'hola' }), context(), routes, cache);
    expect(await res.json()).toEqual({ echo: 'hola' });
    expect(cache.stored.size).toBe(0);
  });

  it('guarda un GET 200 con s-maxage y lo sirve sin volver a llamar al handler', async () => {
    const cache = memoryCache();
    const GET = vi.fn(async () => json({ n: 1 }, 'public, max-age=0, s-maxage=25'));
    const routes = { '/api/a': { GET } };
    const ctx = context();

    const first = await handleApi(new Request('https://x.test/api/a?stop=P123'), ctx, routes, cache);
    expect(first.headers.get('cache-control')).toBe('public, max-age=0, s-maxage=25');
    await Promise.all(ctx.pending);
    expect(cache.stored.get('https://x.test/api/a?stop=P123')?.headers.get('cache-control')).toBe('public, max-age=25');

    const second = await handleApi(new Request('https://x.test/api/a?stop=P123'), context(), routes, cache);
    expect(GET).toHaveBeenCalledOnce();
    expect(await second.json()).toEqual({ n: 1 });
    expect(second.headers.get('cache-control')).toBe('public, max-age=0');

    await handleApi(new Request('https://x.test/api/a?stop=P456'), context(), routes, cache);
    expect(GET).toHaveBeenCalledTimes(2);
  });

  it('no guarda errores ni respuestas sin s-maxage', async () => {
    const cache = memoryCache();
    const routes = {
      '/api/error': { GET: async () => json({ error: 'upstream' }, 'public, max-age=0, s-maxage=15', 502) },
      '/api/privado': { GET: async () => json({ enabled: false }, 'no-store') },
    };
    const ctx = context();
    await handleApi(new Request('https://x.test/api/error'), ctx, routes, cache);
    await handleApi(new Request('https://x.test/api/privado'), ctx, routes, cache);
    await Promise.all(ctx.pending);
    expect(cache.stored.size).toBe(0);
  });

  it('nunca guarda una tesela de tráfico en la caché compartida (términos de TomTom)', async () => {
    vi.stubEnv('TOMTOM_API_KEY', 'clave-de-prueba');
    const fetchMock = vi.fn<typeof fetch>(
      async () =>
        new Response(new Uint8Array([1, 2, 3]), {
          headers: { 'content-type': 'application/vnd.mapbox-vector-tile', 'cache-control': 'public, max-age=60, s-maxage=60' },
        }),
    );
    vi.stubGlobal('fetch', fetchMock);
    try {
      const cache = memoryCache();
      const ctx = context();
      const request = () =>
        new Request('https://x.test/api/traffic-tile?z=12&x=1216&y=2499', { headers: { 'sec-fetch-site': 'same-origin' } });
      const first = await handleApi(request(), ctx, API_ROUTES, cache);
      expect(first.status).toBe(200);
      expect(first.headers.get('cache-control')).toBe('private, max-age=60');
      await handleApi(request(), ctx, API_ROUTES, cache);
      await Promise.all(ctx.pending);
      expect(cache.stored.size).toBe(0);
      expect(fetchMock).toHaveBeenCalledTimes(2);
    } finally {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
    }
  });

    it('una falla inesperada del handler es un 500 sin detalles', async () => {
    const original = API_ROUTES['/api/stop-arrivals'];
    API_ROUTES['/api/stop-arrivals'] = {
      GET: async () => {
        throw new Error('secreto');
      },
    };
    const assets = { fetch: vi.fn() };
    const res = await worker
      .fetch(new Request('https://x.test/api/stop-arrivals?stop=P123'), { ASSETS: assets }, context())
      .finally(() => {
        API_ROUTES['/api/stop-arrivals'] = original;
      });
    expect(res.status).toBe(500);
    expect(await res.text()).not.toContain('secreto');
  });
});

function dataset(): UsageDataset & { points: Parameters<UsageDataset['writeDataPoint']>[0][] } {
  const points: Parameters<UsageDataset['writeDataPoint']>[0][] = [];
  return { points, writeDataPoint: (point) => points.push(point) };
}

describe('contador de llamadas (Analytics Engine)', () => {
  it('guarda la ruta sin la consulta y solo de la lista conocida', () => {
    const url = (path: string) => new URL(`https://conce.patagua.dev${path}`);
    expect(useRoute(url('/api/stop-arrivals?stop=P38520'), API_ROUTES)).toBe('/api/stop-arrivals');
    expect(useRoute(url('/'), API_ROUTES)).toBe('/');
    expect(useRoute(url('/?route=201&stop=gtfs-stop-1'), API_ROUTES)).toBe('/?route=');
    expect(useRoute(url('/api/hola-soy-un-texto'), API_ROUTES)).toBe('/api/otra');
    expect(useRoute(url('/api/__proto__'), API_ROUTES)).toBe('/api/otra');
    expect(useRoute(url('/wiki/biotren'), API_ROUTES)).toBe('/wiki');
    expect(useRoute(url('/assets/hola-soy-un-texto.js'), API_ROUTES)).toBe('/otra');
  });

  it('un punto por llamada: ruta, caché, código y milisegundos, sin IP ni navegador', async () => {
    const uso = dataset();
    const original = API_ROUTES['/api/stop-arrivals'];
    API_ROUTES['/api/stop-arrivals'] = { GET: async () => json({ ok: true }, 'public, max-age=0, s-maxage=15') };
    try {
      const request = new Request('https://conce.patagua.dev/api/stop-arrivals?stop=P38520', {
        headers: { 'cf-connecting-ip': '200.1.2.3', 'user-agent': 'Prueba/1.0', cookie: 'a=b' },
      });
      await worker.fetch(request, { ASSETS: { fetch: vi.fn() }, USO: uso }, context());
    } finally {
      API_ROUTES['/api/stop-arrivals'] = original;
    }
    expect(uso.points).toHaveLength(1);
    const [point] = uso.points;
    expect(point.blobs).toEqual(['/api/stop-arrivals', 'none', '200']);
    expect(point.indexes).toEqual(['/api/stop-arrivals']);
    expect(point.doubles).toHaveLength(1);
    expect(JSON.stringify(point)).not.toMatch(/38520|200\.1\.2\.3|Prueba|a=b/);
  });

  it('cuenta la portada, la wiki y los 404', async () => {
    const uso = dataset();
    const assets = { fetch: vi.fn(async () => new Response('<!doctype html>')) };
    await worker.fetch(new Request('https://conce.patagua.dev/'), { ASSETS: assets, USO: uso }, context());
    await worker.fetch(new Request('https://conce.patagua.dev/api/nada'), { ASSETS: assets, USO: uso }, context());
    await worker.fetch(new Request('https://conce.patagua.dev/wiki/biotren'), { ASSETS: assets, USO: uso }, context());
    expect(uso.points.map((p) => p.blobs)).toEqual([
      ['/', 'none', '200'],
      ['/api/otra', 'none', '404'],
      ['/wiki', 'none', '200'],
    ]);
  });

  it('dice si salió de la caché del centro de datos', async () => {
    const cache = memoryCache();
    const ctx = context();
    const routes = { '/api/a': { GET: async () => json({ n: 1 }, 'public, max-age=0, s-maxage=30') } };
    const first = { cache: 'none' as const } as { cache: 'none' | 'hit' | 'miss' };
    await handleApi(new Request('https://x.test/api/a?stop=P1'), ctx, routes, cache, first);
    await Promise.all(ctx.pending);
    const second = { cache: 'none' } as { cache: 'none' | 'hit' | 'miss' };
    await handleApi(new Request('https://x.test/api/a?stop=P1'), ctx, routes, cache, second);
    expect([first.cache, second.cache]).toEqual(['miss', 'hit']);
  });

  it('si el dataset falla, la llamada sigue y sin binding no hace nada', () => {
    expect(() =>
      recordUse({ writeDataPoint: () => { throw new Error('lleno'); } }, { route: '/', cache: 'none', status: 200, ms: 1 }),
    ).not.toThrow();
    expect(() => recordUse(undefined, { route: '/', cache: 'none', status: 200, ms: 1 })).not.toThrow();
  });
});
