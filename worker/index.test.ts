import { describe, expect, it, vi } from 'vitest';
import worker, { API_ROUTES, handleApi, type EdgeCache, type WorkerContext } from './index';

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

  it('entrega al build estático lo que no es /api/', async () => {
    const assets = { fetch: vi.fn(async () => new Response('<!doctype html>')) };
    const res = await worker.fetch(new Request('https://conce.patagua.dev/wiki/biotren'), { ASSETS: assets }, context());
    expect(assets.fetch).toHaveBeenCalledOnce();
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
