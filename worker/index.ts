// Entrada del Worker de Cloudflare (wrangler.jsonc). Cloudflare sirve directo
// el build de Vite (`dist/`, sin pasar por aquí y sin contar como consulta) y
// solo llama a este archivo para `/api/*` y para `/` (`assets.run_worker_first`):
// en `/?route=…` pone en el HTML la vista previa del enlace de esa línea
// (worker/link-preview.ts). Las rutas del visor que no son archivos, como
// `/wiki/...`, reciben `index.html` (`not_found_handling: single-page-application`).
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

export interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
  /** Recolector de velocidades (worker/velocidad.ts); falta en `wrangler dev` sin él. */
  VELOCIDAD?: ServiceBinding;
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
): Promise<Response> {
  const mod = routes[new URL(request.url).pathname];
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
    if (hit) return withHeader(hit, 'cache-control', 'public, max-age=0');
  }

  const response = await runHandler(request, mod);
  const seconds = sharedSeconds(response);
  if (cacheable && response.status === 200 && seconds > 0) {
    ctx.waitUntil(cache.put(key, withHeader(response.clone(), 'cache-control', `public, max-age=${seconds}`)));
  }
  return response;
}

export default {
  async fetch(request: Request, env: Env, ctx: WorkerContext): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith('/api/')) {
      try {
        return await handleApi(request, ctx, { ...API_ROUTES, ...speedRoutes(env.VELOCIDAD) });
      } catch {
        return new Response(JSON.stringify({ error: 'internal' }), {
          status: 500,
          headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
        });
      }
    }
    if (pathname === '/') {
      // Si algo falla, la portada sin vista previa: el visor no depende de esto.
      return handlePage(request, env.ASSETS).catch(() => env.ASSETS.fetch(request));
    }
    return env.ASSETS.fetch(request);
  },
};
