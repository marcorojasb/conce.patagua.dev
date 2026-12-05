// Teselas de tráfico de TomTom (Orbis Traffic Flow, vectoriales) para la capa
// Tráfico del mapa: GET /api/traffic-tile?z=12&x=1234&y=2468
//
// - La clave sale de TOMTOM_API_KEY (secret del Worker) y va en una cabecera,
//   nunca en la URL, en respuestas, errores ni registros. Sin ella: 503.
// - Solo teselas del Gran Concepción de z10 a z14 (src/lib/traffic-tiles.ts);
//   cualquier otra cosa es 400 sin consultar. `v` y otros parámetros se ignoran.
// - Sin caché compartida: los términos de TomTom (cl. 11.4) permiten guardar
//   una tesela solo en el cliente que la pidió y no más que su `max-age`, y no
//   para servirla a otros usuarios. El Worker pide con `cache: 'no-store'`,
//   responde `private` (ni la Cache API del Worker ni la CDN la guardan) y le
//   pasa al navegador el `max-age` de TomTom.
// - Solo desde el propio visor (como api/card-balance.ts): un pedido de otro
//   sitio es 403. La cuota gratis (200.000 teselas al mes) es solo del visor.
// - Tope de MAX_TILES_PER_MINUTE por instancia: corta un bucle, no reemplaza
//   la cuota de TomTom, que al agotarse responde error y la capa queda vacía.
// - Nunca se guarda nada de TomTom (cl. 11.6): ni en el Worker ni en Neon.

import { fromOwnSite, minuteBudget } from './_transapp.js';
import { trafficTileAllowed } from '../src/lib/traffic-tiles.js';

const UPSTREAM = 'https://api.tomtom.com/maps/orbis/traffic/flow/vector/tile';
// Solo las etiquetas que dibuja el estilo: menos etiquetas, teselas más chicas.
const ATTRIBUTES = 'tags(road_category,relative_speed,road_closure,part_of_two_way_road)';
const TIMEOUT_MS = 8_000;
const MAX_TILES_PER_MINUTE = 300;
const MAX_BROWSER_SECONDS = 300;
const CONTENT_TYPE = 'application/vnd.mapbox-vector-tile';
const COORD = /^\d{1,5}$/;

export type TrafficTileError = 'bad_request' | 'forbidden' | 'unconfigured' | 'rate_limited' | 'upstream';

const budget = minuteBudget(MAX_TILES_PER_MINUTE);

function apiKey(): string | null {
  const key = process.env.TOMTOM_API_KEY?.trim();
  return key ? key : null;
}

function errorResponse(error: TrafficTileError, status: number, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify({ error }), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extra },
  });
}

/** El `max-age` de TomTom, acotado; 0 si no viene. */
function browserSeconds(cacheControl: string | null): number {
  const match = /(?:^|,)\s*max-age=(\d+)/.exec(cacheControl ?? '');
  return match ? Math.min(Number(match[1]), MAX_BROWSER_SECONDS) : 0;
}

function parseTile(url: URL): [number, number, number] | null {
  const raw = ['z', 'x', 'y'].map((name) => url.searchParams.get(name) ?? '');
  if (!raw.every((value) => COORD.test(value))) return null;
  const [z, x, y] = raw.map(Number);
  return trafficTileAllowed(z, x, y) ? [z, x, y] : null;
}

export async function GET(request: Request): Promise<Response> {
  if (!fromOwnSite(request)) return errorResponse('forbidden', 403);
  const tile = parseTile(new URL(request.url));
  if (!tile) return errorResponse('bad_request', 400);
  const key = apiKey();
  if (!key) return errorResponse('unconfigured', 503);
  if (!budget.take(Date.now())) return errorResponse('rate_limited', 429, { 'retry-after': '60' });

  const [z, x, y] = tile;
  // `cache` existe en el fetch del Worker y de Node, pero no en los tipos de Node.
  const init: RequestInit & { cache: 'no-store' } = {
    headers: { 'TomTom-Api-Key': key, 'TomTom-Api-Version': '2', accept: CONTENT_TYPE },
    cache: 'no-store',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  };
  let upstream: Response;
  try {
    upstream = await fetch(`${UPSTREAM}/${z}/${x}/${y}?attributes=${encodeURIComponent(ATTRIBUTES)}`, init);
  } catch {
    return errorResponse('upstream', 502);
  }
  if (upstream.status !== 200 && upstream.status !== 204) {
    // Solo el código (403 = clave o cuota, 429 = demasiados pedidos): nunca el cuerpo.
    await upstream.body?.cancel();
    return errorResponse('upstream', 502, { 'x-upstream-status': String(upstream.status) });
  }
  const seconds = browserSeconds(upstream.headers.get('cache-control'));
  return new Response(upstream.status === 204 ? null : upstream.body, {
    status: upstream.status,
    headers: {
      'content-type': CONTENT_TYPE,
      'cache-control': seconds > 0 ? `private, max-age=${seconds}` : 'private, no-cache',
      'x-content-type-options': 'nosniff',
    },
  });
}
