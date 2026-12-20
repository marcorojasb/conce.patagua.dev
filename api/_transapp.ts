// Lo común a las dos intermediarias de la fuente en vivo de la app de Transapp
// (phone.dtpr.transapp.cl/v7/phone/<id>/…): api/stop-arrivals.ts y
// api/route-vehicles.ts (api/card-balance.ts y api/traffic-tile.ts usan solo
// `isRecord`, `minuteBudget` y `fromOwnSite`: sus servicios sí tienen cuota).
// El Worker (worker/index.ts) no lo monta como ruta.
//
// El <id> sale de TRANSAPP_PHONE_ID y nunca se escribe en respuestas, errores
// ni registros: una falla de la fuente se reduce a un mensaje sin la URL.
//
// Freno: las dos intermediarias dejan de consultar la fuente solo si ella
// rechaza consultas, con un 429 («demasiadas consultas») o un 403
// («prohibido»): en esta instancia, lo que pida su Retry-After o, sin él,
// SOURCE_BRAKE.firstMs la primera vez y el doble cada vez que vuelve a
// rechazar, hasta SOURCE_BRAKE.maxMs; una respuesta buena lo reinicia. El
// freno es uno para las dos porque la identidad es una. Nunca se frena por
// cantidad de consultas ni por lentitud: la sonda de carga del recolector
// midió el 9-12-2026 unas 790 consultas por minuto con la misma identidad (el
// GPS de todos los sentidos cada 30 s y todos los paraderos cada 5 min) sin un
// rechazo ni fallas. Mientras frena, cada intermediaria sirve lo último que
// guardó o responde "rate_limited".

const UPSTREAM = 'https://phone.dtpr.transapp.cl/v7/phone';
const USER_AGENT = 'visor-transporte/1.0';

export function sourceId(): string | null {
  const id = process.env.TRANSAPP_PHONE_ID?.trim();
  return id ? id : null;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function jsonResponse(body: unknown, status: number, cdnSeconds: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': `public, max-age=0, s-maxage=${cdnSeconds}`,
    },
  });
}

export const SOURCE_BRAKE = {
  /** Sin Retry-After, la primera vez que la fuente rechaza: tanto sin consultarla. */
  firstMs: 60_000,
  /** Lo más que se espera por rechazos seguidos sin Retry-After (el doble cada vez). */
  maxMs: 15 * 60_000,
  /** Lo más que se respeta un Retry-After. */
  maxRetryAfterMs: 60 * 60_000,
} as const;

/** La fuente rechazó la consulta (429 o 403) o el freno sigue puesto. */
export class SourceRejected extends Error {
  constructor() {
    super('la fuente rechazó la consulta');
    this.name = 'SourceRejected';
  }
}

let brakeUntil = 0;
let rejections = 0;

/** ¿Está puesto el freno? Mientras tanto no se consulta la fuente. */
export function sourceBraked(now: number): boolean {
  return now < brakeUntil;
}

/** Retry-After en ms: segundos o una fecha HTTP; null si no viene o no se entiende. */
function retryAfterMs(header: string | null, now: number): number | null {
  const text = header?.trim();
  if (!text) return null;
  if (/^\d+$/.test(text)) return Number(text) * 1000;
  const at = Date.parse(text);
  return Number.isFinite(at) ? Math.max(0, at - now) : null;
}

function brake(retryAfter: string | null, now: number): void {
  rejections += 1;
  const backoff = Math.min(SOURCE_BRAKE.firstMs * 2 ** (rejections - 1), SOURCE_BRAKE.maxMs);
  const asked = Math.min(retryAfterMs(retryAfter, now) ?? 0, SOURCE_BRAKE.maxRetryAfterMs);
  brakeUntil = Math.max(brakeUntil, now + Math.max(backoff, asked));
}

/**
 * JSON de `<id>/<pathAndQuery>`. Lanza `SourceRejected` si el freno está
 * puesto o la fuente rechaza (y entonces pone el freno), y un error genérico
 * si no responde bien por otra cosa: lentitud, otro HTTP o una respuesta
 * ilegible no frenan.
 */
export async function fetchSource(id: string, pathAndQuery: string, timeoutMs: number): Promise<unknown> {
  if (sourceBraked(Date.now())) throw new SourceRejected();
  let res: Response;
  try {
    res = await fetch(`${UPSTREAM}/${encodeURIComponent(id)}/${pathAndQuery}`, {
      headers: { 'user-agent': USER_AGENT, accept: 'application/json' },
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    throw new Error('la fuente no respondió');
  }
  if (res.status === 429 || res.status === 403) {
    brake(res.headers.get('retry-after'), Date.now());
    throw new SourceRejected();
  }
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  rejections = 0;
  try {
    return await res.json();
  } catch {
    throw new Error('respuesta ilegible');
  }
}

/** Tope de consultas en el último minuto, por instancia: para servicios con cuota (TomTom, BusApp), no para la fuente de Transapp. */
export function minuteBudget(max: number): { take(now: number): boolean } {
  let calls: number[] = [];
  return {
    take(now) {
      calls = calls.filter((t) => now - t < 60_000);
      if (calls.length >= max) return false;
      calls.push(now);
      return true;
    },
  };
}

/** El pedido viene del propio visor: el navegador lo dice en sec-fetch-site (u origin, si es viejo). */
export function fromOwnSite(request: Request): boolean {
  const site = request.headers.get('sec-fetch-site');
  if (site) return site === 'same-origin';
  const origin = request.headers.get('origin');
  return origin === null || origin === new URL(request.url).origin;
}
