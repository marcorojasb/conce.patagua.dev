// Saldo de una tarjeta BusApp para "Tarjeta BusApp" del visor, vía la consulta
// pública de mibusapp.cl (POST /api/public/balance/, la de su página
// "Consultar saldo", sin login). Hace falta pasar por aquí porque ese sitio no
// manda cabecera CORS.
//
// APAGADA por defecto: solo consulta con BUSAPP_BALANCE_LOOKUP=1 en el Worker. No
// es una API publicada para terceros (los términos de BusApp autorizan el uso
// personal) y el número de tarjeta es un dato personal (Ley 21.719): activarla
// es decisión de quien administra el sitio, idealmente con permiso de
// Busmatick. Apagada, el visor ofrece el enlace a mibusapp.cl, que muestra el
// saldo.
//
// - GET: `{ enabled }`, sin consultar nada.
// - POST `{ cardNumber }`: `{ balance }` en pesos, nada más. De la respuesta de
//   mibusapp.cl no salen los últimos movimientos (horas de viaje), el tipo de
//   tarjeta (dice edad o discapacidad) ni el id de cuenta.
// - El número no se guarda, no se cachea (no-store) y no se escribe en
//   respuestas, errores ni registros.
// - Solo desde el propio visor (Sec-Fetch-Site / Origin): no es una barrera de
//   seguridad, solo evita que otros sitios la usen desde el navegador.
// - Tope de MAX_UPSTREAM_PER_MINUTE consultas por instancia.

import { isRecord, minuteBudget } from './_transapp.js';

const UPSTREAM = 'https://mibusapp.cl/api/public/balance/';
const USER_AGENT = 'visor-transporte/1.0';
const UPSTREAM_TIMEOUT_MS = 8_000;
const MAX_UPSTREAM_PER_MINUTE = 20;
const MAX_BODY_CHARS = 256;
/** Como lo acepta mibusapp.cl (y src/lib/busapp-card.ts). */
const CARD_NUMBER = /^[A-Z0-9]{6,20}$/;
/** Mensajes con que mibusapp.cl dice que la tarjeta existe pero no se puede consultar ni recargar. */
const NOT_ENABLED = /cuenta abt|no asociad|no habilitad/i;

export type CardBalanceError =
  | 'disabled'
  | 'forbidden'
  | 'bad_request'
  | 'not_found'
  | 'blocked'
  | 'not_enabled'
  | 'rate_limited'
  | 'upstream';

const budget = minuteBudget(MAX_UPSTREAM_PER_MINUTE);

function enabled(): boolean {
  return process.env.BUSAPP_BALANCE_LOOKUP?.trim() === '1';
}

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

function fail(error: CardBalanceError, status: number): Response {
  return json({ error }, status);
}

function fromOwnSite(request: Request): boolean {
  const site = request.headers.get('sec-fetch-site');
  if (site) return site === 'same-origin';
  const origin = request.headers.get('origin');
  return origin === null || origin === new URL(request.url).origin;
}

async function cardFrom(request: Request): Promise<string | null> {
  let text: string;
  try {
    text = await request.text();
  } catch {
    return null;
  }
  if (text.length > MAX_BODY_CHARS) return null;
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isRecord(body) || typeof body.cardNumber !== 'string') return null;
  const card = body.cardNumber.toUpperCase().replace(/[\s.-]/g, '');
  return CARD_NUMBER.test(card) ? card : null;
}

function balanceOf(raw: unknown): number | null {
  if (!isRecord(raw) || raw.isSuccess !== true || !isRecord(raw.objectResp)) return null;
  const value = raw.objectResp.balance;
  const balance = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN;
  return Number.isFinite(balance) && balance >= 0 ? Math.round(balance) : null;
}

export async function GET(): Promise<Response> {
  return new Response(JSON.stringify({ enabled: enabled() }), {
    status: 200,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=0, s-maxage=300' },
  });
}

export async function POST(request: Request): Promise<Response> {
  if (!enabled()) return fail('disabled', 503);
  if (!fromOwnSite(request)) return fail('forbidden', 403);
  const card = await cardFrom(request);
  if (!card) return fail('bad_request', 400);
  if (!budget.take(Date.now())) return fail('rate_limited', 429);

  let res: Response;
  try {
    res = await fetch(UPSTREAM, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json', 'user-agent': USER_AGENT },
      body: JSON.stringify({ cardNumber: card }),
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });
  } catch {
    return fail('upstream', 502);
  }
  if (res.status === 404) return fail('not_found', 404);
  if (res.status === 423) return fail('blocked', 423);
  if (res.status === 429) return fail('rate_limited', 429);
  let raw: unknown = null;
  try {
    raw = await res.json();
  } catch {
    // Sin cuerpo legible: se decide con el estado.
  }
  const balance = res.ok ? balanceOf(raw) : null;
  if (balance != null) return json({ balance }, 200);
  if (isRecord(raw) && typeof raw.message === 'string' && NOT_ENABLED.test(raw.message)) return fail('not_enabled', 422);
  return fail('upstream', 502);
}
