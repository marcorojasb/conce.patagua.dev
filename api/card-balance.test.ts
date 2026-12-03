import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Número inventado: nunca se consulta mibusapp.cl de verdad (fetch simulado).
const CARD = 'TEST0000001AB';

// El módulo guarda el tope en memoria: cada prueba lo carga de nuevo.
async function load() {
  vi.resetModules();
  return import('./card-balance');
}

function post(body: unknown, headers: Record<string, string> = { 'sec-fetch-site': 'same-origin' }): Request {
  return new Request('https://visor.test/api/card-balance', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

function upstreamReply(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

describe('api/card-balance', () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    vi.stubEnv('BUSAPP_BALANCE_LOOKUP', '1');
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('GET dice si está activada, sin consultar nada', async () => {
    const { GET } = await load();
    expect(await (await GET()).json()).toEqual({ enabled: true });
    vi.stubEnv('BUSAPP_BALANCE_LOOKUP', '');
    expect(await (await GET()).json()).toEqual({ enabled: false });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('apagada por defecto: 503 sin consultar', async () => {
    vi.stubEnv('BUSAPP_BALANCE_LOOKUP', '');
    const { POST } = await load();
    const res = await POST(post({ cardNumber: CARD }));
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: 'disabled' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('solo desde el propio visor', async () => {
    const { POST } = await load();
    expect((await POST(post({ cardNumber: CARD }, { 'sec-fetch-site': 'cross-site' }))).status).toBe(403);
    expect((await POST(post({ cardNumber: CARD }, { origin: 'https://otro.test' }))).status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rechaza lo que no es un número de tarjeta sin consultar', async () => {
    const { POST } = await load();
    for (const body of ['', 'no-json', { cardNumber: 'abc' }, { cardNumber: '../x/y' }, { card: CARD }, { cardNumber: 'A'.repeat(300) }]) {
      expect((await POST(post(body))).status, JSON.stringify(body)).toBe(400);
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('devuelve solo el saldo: ni movimientos, ni tipo de tarjeta, ni cuenta, ni el número', async () => {
    fetchMock.mockResolvedValue(
      upstreamReply({
        isSuccess: true,
        message: 'OK',
        codigoResultado: 200,
        objectResp: {
          cardNumber: CARD,
          balance: 3420,
          idCuentaAbt: 123,
          cardType: 'TAM',
          movements: [{ date: '2026-12-02T08:00:00Z', type: 'trip', amount: -290 }],
        },
      }),
    );
    const log = vi.spyOn(console, 'log');
    const error = vi.spyOn(console, 'error');
    const { POST } = await load();
    const res = await POST(post({ cardNumber: ' test0000-001ab ' }));
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({ balance: 3420 });
    expect(text).not.toContain(CARD);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://mibusapp.cl/api/public/balance/');
    expect(init?.method).toBe('POST');
    expect(JSON.parse(String(init?.body))).toEqual({ cardNumber: CARD });
    expect(log).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
  });

  it('traduce las respuestas de mibusapp.cl', async () => {
    const { POST } = await load();
    const cases: Array<[Response, number, string]> = [
      [upstreamReply({ isSuccess: false, message: 'La tarjeta indicada no existe.', codigoResultado: 404 }, 404), 404, 'not_found'],
      [upstreamReply({ isSuccess: false, message: 'Tarjeta bloqueada', codigoResultado: 423 }, 423), 423, 'blocked'],
      [upstreamReply({ isSuccess: false, message: 'Tarjeta no habilitada para recarga' }, 400), 422, 'not_enabled'],
      [upstreamReply({ isSuccess: false }, 429), 429, 'rate_limited'],
      [upstreamReply({ isSuccess: true, objectResp: { balance: 'mucho' } }), 502, 'upstream'],
      [new Response('<html>', { status: 500 }), 502, 'upstream'],
    ];
    for (const [reply, status, error] of cases) {
      fetchMock.mockResolvedValueOnce(reply);
      const res = await POST(post({ cardNumber: CARD }));
      expect(res.status, error).toBe(status);
      expect(await res.json()).toEqual({ error });
    }
  });

  it('una falla de red no deja ver la URL ni el número', async () => {
    fetchMock.mockRejectedValue(new Error(`fallo hacia https://mibusapp.cl con ${CARD}`));
    const { POST } = await load();
    const res = await POST(post({ cardNumber: CARD }));
    expect(res.status).toBe(502);
    expect(await res.text()).toBe('{"error":"upstream"}');
  });

  it('tope de consultas por minuto', async () => {
    fetchMock.mockImplementation(async () => upstreamReply({ isSuccess: true, objectResp: { balance: 580 } }));
    const { POST } = await load();
    const statuses: number[] = [];
    for (let i = 0; i < 21; i++) statuses.push((await POST(post({ cardNumber: CARD }))).status);
    expect(statuses.slice(0, 20).every((s) => s === 200)).toBe(true);
    expect(statuses[20]).toBe(429);
    expect(fetchMock).toHaveBeenCalledTimes(20);
  });
});
