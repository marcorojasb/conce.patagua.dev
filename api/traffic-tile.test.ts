import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { trafficTileAllowed } from '../src/lib/traffic-tiles';

// Clave inventada: nunca se consulta TomTom de verdad (fetch simulado).
const KEY = 'clave-de-prueba';
// Concepción centro a z12 (MapLibre): -36.827, -73.050.
const TILE = { z: 12, x: 1216, y: 2499 };

// El módulo guarda el tope en memoria: cada prueba lo carga de nuevo.
async function load() {
  vi.resetModules();
  return import('./traffic-tile');
}

function get(query: string, headers: Record<string, string> = { 'sec-fetch-site': 'same-origin' }): Request {
  return new Request(`https://visor.test/api/traffic-tile?${query}`, { headers });
}

const tileQuery = ({ z, x, y } = TILE) => `z=${z}&x=${x}&y=${y}&v=123`;

function tomtomTile(headers: Record<string, string> = { 'cache-control': 'max-age=60' }, status = 200): Response {
  return new Response(status === 204 ? null : new Uint8Array([0x1a, 0x02, 0x08, 0x01]), {
    status,
    headers: { 'content-type': 'application/vnd.mapbox-vector-tile', ...headers },
  });
}

describe('api/traffic-tile', () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    vi.stubEnv('TOMTOM_API_KEY', KEY);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('pide la tesela a TomTom con la clave en una cabecera, nunca en la URL', async () => {
    fetchMock.mockResolvedValue(tomtomTile());
    const { GET } = await load();
    const res = await GET(get(tileQuery()));
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/vnd.mapbox-vector-tile');
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(new Uint8Array([0x1a, 0x02, 0x08, 0x01]));

    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0];
    const upstream = new URL(String(url));
    expect(upstream.origin + upstream.pathname).toBe('https://api.tomtom.com/maps/orbis/traffic/flow/vector/tile/12/1216/2499');
    expect(String(url)).not.toContain(KEY);
    expect(upstream.searchParams.get('attributes')).toBe('tags(road_category,relative_speed,road_closure,part_of_two_way_road)');
    const headers = new Headers(init?.headers);
    expect(headers.get('tomtom-api-key')).toBe(KEY);
    expect(headers.get('tomtom-api-version')).toBe('2');
    // Sin caché compartida en el camino (términos de TomTom, cl. 11.4).
    expect((init as { cache?: string } | undefined)?.cache).toBe('no-store');
  });

  it('solo el navegador que la pidió guarda la tesela, y no más que el max-age de TomTom', async () => {
    const { GET } = await load();
    fetchMock.mockResolvedValueOnce(tomtomTile({ 'cache-control': 'max-age=60' }));
    expect((await GET(get(tileQuery()))).headers.get('cache-control')).toBe('private, max-age=60');
    fetchMock.mockResolvedValueOnce(tomtomTile({ 'cache-control': 'public, max-age=86400' }));
    expect((await GET(get(tileQuery()))).headers.get('cache-control')).toBe('private, max-age=300');
    fetchMock.mockResolvedValueOnce(tomtomTile({}));
    expect((await GET(get(tileQuery()))).headers.get('cache-control')).toBe('private, no-cache');
  });

  it('una tesela sin tráfico (204) pasa vacía', async () => {
    fetchMock.mockResolvedValue(tomtomTile({ 'cache-control': 'max-age=60' }, 204));
    const { GET } = await load();
    const res = await GET(get(tileQuery()));
    expect(res.status).toBe(204);
    expect(await res.text()).toBe('');
  });

  it('sin clave responde 503 sin consultar', async () => {
    vi.stubEnv('TOMTOM_API_KEY', '');
    const { GET } = await load();
    const res = await GET(get(tileQuery()));
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: 'unconfigured' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('solo teselas del Gran Concepción de z10 a z14; lo demás es 400 sin consultar', async () => {
    const { GET } = await load();
    for (const query of [
      '',
      'z=12&x=1216',
      'z=12&x=-1&y=2499',
      'z=12.5&x=1216&y=2499',
      'z=12&x=1216&y=2499abc',
      // Concepción, fuera del rango de zoom.
      'z=9&x=152&y=312',
      'z=15&x=9734&y=19994',
      // Santiago a z12.
      'z=12&x=1244&y=2452',
      'z=12&x=1216&y=4096',
    ]) {
      expect((await GET(get(query))).status, query).toBe(400);
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('solo desde el propio visor', async () => {
    const { GET } = await load();
    expect((await GET(get(tileQuery(), { 'sec-fetch-site': 'cross-site' }))).status).toBe(403);
    expect((await GET(get(tileQuery(), { 'sec-fetch-site': 'same-site' }))).status).toBe(403);
    expect((await GET(get(tileQuery(), { origin: 'https://otro.test' }))).status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('una falla de TomTom es 502 con su código y sin su cuerpo ni la clave', async () => {
    const { GET } = await load();
    fetchMock.mockResolvedValueOnce(new Response(`Developer Inactive ${KEY}`, { status: 403 }));
    const res = await GET(get(tileQuery()));
    expect(res.status).toBe(502);
    expect(res.headers.get('x-upstream-status')).toBe('403');
    expect(res.headers.get('cache-control')).toBe('no-store');
    const body = await res.text();
    expect(body).toBe('{"error":"upstream"}');

    fetchMock.mockRejectedValueOnce(new Error(`timeout ${KEY}`));
    const failed = await GET(get(tileQuery()));
    expect(failed.status).toBe(502);
    expect(await failed.text()).not.toContain(KEY);
  });

  it('corta en el tope por minuto de la instancia', async () => {
    fetchMock.mockImplementation(async () => tomtomTile());
    const { GET } = await load();
    let limited: Response | null = null;
    for (let i = 0; i < 301 && !limited; i++) {
      const res = await GET(get(tileQuery()));
      if (res.status === 429) limited = res;
    }
    expect(limited?.headers.get('retry-after')).toBe('60');
    expect(fetchMock).toHaveBeenCalledTimes(300);
  });
});

describe('trafficTileAllowed', () => {
  it('cubre todo el Gran Concepción en cada zoom de la capa', () => {
    const lng2x = (lng: number, z: number) => Math.floor(((lng + 180) / 360) * 2 ** z);
    const lat2y = (lat: number, z: number) => {
      const r = (lat * Math.PI) / 180;
      return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z);
    };
    // Dichato, Lota, Santa Juana, Concepción.
    for (const [lat, lng] of [[-36.547, -72.932], [-37.088, -73.158], [-37.174, -72.937], [-36.827, -73.05]]) {
      for (let z = 10; z <= 14; z++) expect(trafficTileAllowed(z, lng2x(lng, z), lat2y(lat, z)), `${lat},${lng} z${z}`).toBe(true);
    }
    expect(trafficTileAllowed(TILE.z, TILE.x, TILE.y)).toBe(true);
  });
});
