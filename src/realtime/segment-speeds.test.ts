import { afterEach, describe, expect, it, vi } from 'vitest';
import { speedsFixture } from '@/lib/bus-speeds.fixtures';
import { loadBusSpeeds, resetBusSpeedsCache } from '@/realtime/segment-speeds';

function stubFetch(status = 200) {
  const fetchMock = vi.fn(async () =>
    status === 200
      ? new Response(JSON.stringify(speedsFixture(Date.UTC(2026, 11, 6, 15, 0))), { status })
      : new Response('{"error":"unconfigured"}', { status }),
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

afterEach(() => {
  resetBusSpeedsCache();
  vi.unstubAllGlobals();
});

describe('loadBusSpeeds', () => {
  it('dos pedidos a la vez quedan en uno y lo guardado sirve mientras tenga menos de maxAgeMs', async () => {
    const fetchMock = stubFetch();
    const [a, b] = await Promise.all([loadBusSpeeds(), loadBusSpeeds()]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(a).toBe(b);
    expect(a.segments.size).toBe(5);
    expect(await loadBusSpeeds(60_000)).toBe(a);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await loadBusSpeeds(0);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('un error no queda guardado: el siguiente pedido consulta de nuevo', async () => {
    const failing = stubFetch(503);
    await expect(loadBusSpeeds()).rejects.toThrow('HTTP 503');
    expect(failing).toHaveBeenCalledTimes(1);
    const ok = stubFetch();
    await expect(loadBusSpeeds(60_000)).resolves.toMatchObject({ windowMinutes: 60 });
    expect(ok).toHaveBeenCalledTimes(1);
  });
});
