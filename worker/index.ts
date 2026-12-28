// Entrada del Worker de Cloudflare (wrangler.jsonc). Cloudflare sirve directo
// el build de Vite (`dist/`, sin pasar por aquí y sin contar como consulta) y
// solo llama a este archivo para `/api/*` y para `/` (`assets.run_worker_first`)
// y para lo que no es un archivo del build (`not_found_handling: none`). En
// `/?route=…` pone en el HTML la vista previa del enlace de esa línea
// (worker/link-preview.ts); las rutas del visor, como `/wiki/...`, reciben
// `index.html`, y un archivo que falta, un 404 (`handleMissing`).
//
// Los handlers de api/ son los mismos que corren en `npm run dev`
// (vite.config.ts): reciben un Request web estándar y leen TRANSAPP_PHONE_ID y
// BUSAPP_BALANCE_LOOKUP (y TOMTOM_API_KEY, api/traffic-tile.ts) de
// `process.env`, que Cloudflare llena con las variables y secretos del Worker
// gracias a `nodejs_compat`.
//
// Cloudflare no guarda en su CDN lo que responde un Worker aunque traiga
// `s-maxage`. Para que la fuente en vivo reciba pocas consultas, las
// respuestas GET 200 con `s-maxage` se guardan en la caché del
// centro de datos (Cache API) por esos segundos, con la URL completa como
// llave. Al visitante le sigue llegando `max-age=0`. Las teselas de tráfico
// responden `private`, sin `s-maxage`: no se guardan (términos de TomTom).
//
// Cada llamada deja un punto en Workers Analytics Engine (`USO`, ver
// `recordUse`): cuántas llamadas se gastan del tope diario del plan gratis y en
// qué. Las visitas las cuenta Cloudflare Web Analytics, aparte y sin pasar por
// aquí (/cdn-cgi/rum). `npm run usage` lee los puntos (README, «Uso del Worker»).

import * as cardBalance from '../api/card-balance.js';
import * as routeVehicles from '../api/route-vehicles.js';
import * as stopArrivals from '../api/stop-arrivals.js';
import * as trafficTile from '../api/traffic-tile.js';
import { handlePage } from './link-preview.js';
import { speedRoutes, type ServiceBinding } from './velocidad.js';

// Entrada interna para el recolector de velocidades (worker/source-identity.ts).
export { SourceIdentity } from './source-identity.js';

type Handler = (request: Request) => Promise<Response>;
export type HandlerModule = { GET?: Handler; POST?: Handler };

const METHODS = ['GET', 'POST'] as const;

export const API_ROUTES: Record<string, HandlerModule> = {
  '/api/stop-arrivals': stopArrivals,
  '/api/route-vehicles': routeVehicles,
  '/api/card-balance': cardBalance,
  '/api/traffic-tile': trafficTile,
};

/** Dataset de Workers Analytics Engine (el binding `USO` de wrangler.jsonc). */
export interface UsageDataset {
  writeDataPoint(point: { blobs?: string[]; doubles?: number[]; indexes?: string[] }): void;
}

export interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
  /** Recolector de velocidades (worker/velocidad.ts); falta en `wrangler dev` sin él. */
  VELOCIDAD?: ServiceBinding;
  /** Contador de llamadas (recordUse); falta en `wrangler dev`, en las pruebas y en las versiones de prueba. */
  USO?: UsageDataset;
}

/** De dónde salió la respuesta de /api/*: la caché del centro de datos, la fuente, o no se guarda. */
export type CacheState = 'hit' | 'miss' | 'none';

export interface Use {
  /** Ruta sin la consulta: `/api/stop-arrivals`, `/`, `/?route=`, `/wiki`, `/api/otra` u `/otra`. */
  route: string;
  cache: CacheState;
  status: number;
  ms: number;
}

/**
 * La ruta tal como se guarda: sin la consulta (ni el paradero ni la línea que
 * se pidió) y solo de una lista cerrada, así nadie llena el dataset con texto
 * propio pidiendo /api/lo-que-sea.
 */
export function useRoute(url: URL, routes: Record<string, HandlerModule>): string {
  if (url.pathname === '/') return url.searchParams.has('route') ? '/?route=' : '/';
  if (/^\/wiki(\/|$)/.test(url.pathname)) return '/wiki';
  if (!url.pathname.startsWith('/api/')) return '/otra';
  return Object.hasOwn(routes, url.pathname) ? url.pathname : '/api/otra';
}

/**
 * Un punto por llamada al Worker: lo mínimo para ver cuánto queda del tope de
 * 100.000 llamadas diarias del plan gratis y qué lo gasta. Ruta, caché,
 * código de respuesta y milisegundos; nada de IP, navegador, país, consulta
 * ni cookies. Si el dataset falla, la respuesta sale igual.
 */
export function recordUse(dataset: UsageDataset | undefined, use: Use): void {
  if (!dataset) return;
  try {
    dataset.writeDataPoint({
      blobs: [use.route, use.cache, String(use.status)],
      doubles: [use.ms],
      indexes: [use.route],
    });
  } catch {
    // El contador nunca tumba una respuesta.
  }
}

export interface WorkerContext {
  waitUntil(promise: Promise<unknown>): void;
}

export interface EdgeCache {
  match(request: Request): Promise<Response | undefined>;
  put(request: Request, response: Response): Promise<void>;
}

/** `caches.default` del Worker; en Node (pruebas) no existe y no se guarda nada. */
function defaultCache(): EdgeCache | null {
  const storage = (globalThis as { caches?: { default?: EdgeCache } }).caches;
  return storage?.default ?? null;
}

function sharedSeconds(response: Response): number {
  const match = /(?:^|,)\s*s-maxage=(\d+)/.exec(response.headers.get('cache-control') ?? '');
  return match ? Number(match[1]) : 0;
}

function withHeader(response: Response, name: string, value: string): Response {
  const copy = new Response(response.body, response);
  copy.headers.set(name, value);
  return copy;
}

async function runHandler(request: Request, mod: HandlerModule): Promise<Response> {
  const method = METHODS.find((m) => m === request.method && typeof mod[m] === 'function');
  if (!method) {
    return new Response(null, {
      status: 405,
      headers: { allow: METHODS.filter((m) => typeof mod[m] === 'function').join(', ') },
    });
  }
  return (mod[method] as Handler)(request);
}

export async function handleApi(
  request: Request,
  ctx: WorkerContext,
  routes: Record<string, HandlerModule> = API_ROUTES,
  cache: EdgeCache | null = defaultCache(),
  /** Dice si la respuesta salió de la caché (para recordUse). */
  seen: { cache: CacheState } = { cache: 'none' },
): Promise<Response> {
  const { pathname } = new URL(request.url);
  const mod = Object.hasOwn(routes, pathname) ? routes[pathname] : undefined;
  if (!mod) {
    return new Response(JSON.stringify({ error: 'not_found' }), {
      status: 404,
      headers: { 'content-type': 'application/json; charset=utf-8' },
    });
  }

  const cacheable = cache !== null && request.method === 'GET';
  const key = new Request(request.url, { method: 'GET' });
  if (cacheable) {
    const hit = await cache.match(key);
    if (hit) {
      seen.cache = 'hit';
      return withHeader(hit, 'cache-control', 'public, max-age=0');
    }
    seen.cache = 'miss';
  }

  const response = await runHandler(request, mod);
  const seconds = sharedSeconds(response);
  if (cacheable && response.status === 200 && seconds > 0) {
    ctx.waitUntil(cache.put(key, withHeader(response.clone(), 'cache-control', `public, max-age=${seconds}`)));
  }
  return response;
}

/**
 * Lo que no está en el build. Una ruta del visor (`/wiki/...`) recibe
 * `index.html`; un archivo (con extensión, o en `/assets/`), un 404 que nadie
 * guarda. Recién publicada una versión, un centro de datos puede no tener
 * todavía sus archivos: respondiendo ahí la página, con la cabecera de
 * `/assets/` (un año, public/_headers), el navegador se quedaba con ella en vez
 * del archivo y el sitio abría en blanco, también después (22-12-2026).
 */
export function handleMissing(request: Request, assets: Env['ASSETS']): Promise<Response> {
  const url = new URL(request.url);
  const isFile = url.pathname.startsWith('/assets/') || /\.[^/]*$/.test(url.pathname);
  if (isFile) return Promise.resolve(new Response(null, { status: 404, headers: { 'cache-control': 'no-store' } }));
  return assets.fetch(new Request(new URL('/', url), request));
}

export default {
  async fetch(request: Request, env: Env, ctx: WorkerContext): Promise<Response> {
    const started = Date.now();
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      const routes = { ...API_ROUTES, ...speedRoutes(env.VELOCIDAD) };
      const seen: { cache: CacheState } = { cache: 'none' };
      let response: Response;
      try {
        response = await handleApi(request, ctx, routes, undefined, seen);
      } catch {
        response = new Response(JSON.stringify({ error: 'internal' }), {
          status: 500,
          headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
        });
      }
      recordUse(env.USO, { route: useRoute(url, routes), cache: seen.cache, status: response.status, ms: Date.now() - started });
      return response;
    }
    if (url.pathname === '/') {
      // Si algo falla, la portada sin vista previa: el visor no depende de esto.
      const response = await handlePage(request, env.ASSETS).catch(() => env.ASSETS.fetch(request));
      recordUse(env.USO, { route: useRoute(url, API_ROUTES), cache: 'none', status: response.status, ms: Date.now() - started });
      return response;
    }
    const response = await handleMissing(request, env.ASSETS);
    recordUse(env.USO, { route: useRoute(url, API_ROUTES), cache: 'none', status: response.status, ms: Date.now() - started });
    return response;
  },
};
