// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// El estado "recargando" es del módulo: uno nuevo por prueba.
async function load() {
  vi.resetModules();
  return import('@/lib/chunk-reload');
}

const preloadError = () => new Event('vite:preloadError', { cancelable: true });
const settle = () => vi.advanceTimersByTimeAsync(0);

beforeEach(() => {
  sessionStorage.clear();
  document.head.innerHTML = '';
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('chunk que ya no existe tras un despliegue', () => {
  it('recarga una vez y avisa que está recargando (la ficha no se cierra)', async () => {
    const { onChunkPreloadError, reloadingForNewDeploy } = await load();
    const reload = vi.fn();
    const event = preloadError();
    onChunkPreloadError(event, reload);
    expect(event.defaultPrevented).toBe(true);
    expect(reloadingForNewDeploy()).toBe(true);
    await settle();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('un segundo fallo en menos de un minuto no recarga otra vez', async () => {
    sessionStorage.setItem('conce.chunkReloadAt', String(Date.now() - 10_000));
    const { onChunkPreloadError, reloadingForNewDeploy } = await load();
    const reload = vi.fn();
    const event = preloadError();
    onChunkPreloadError(event, reload);
    await settle();
    expect(reload).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(false);
    expect(reloadingForNewDeploy()).toBe(false);
  });

  it('sin red no recarga', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const { onChunkPreloadError } = await load();
    const reload = vi.fn();
    onChunkPreloadError(preloadError(), reload);
    await settle();
    expect(reload).not.toHaveBeenCalled();
  });
});

describe('archivos guardados con la página adentro', () => {
  const response = (type: string, status = 200) => new Response('x', { status, headers: { 'content-type': type } });

  it('baja de nuevo solo los que no son lo que dicen ser', async () => {
    document.head.innerHTML = `
      <link rel="modulepreload" href="/assets/bueno.js">
      <link rel="modulepreload" href="/assets/malo.js">
      <link rel="modulepreload" href="/assets/falta.js">
      <link rel="icon" href="/icon.svg">`;
    const kept: Record<string, Response> = {
      '/assets/bueno.js': response('text/javascript'),
      '/assets/malo.js': response('text/html'),
      '/assets/falta.js': response('', 404),
    };
    const fetchMock = vi.fn(async (url: string, _init: RequestInit) => kept[new URL(url).pathname]);
    vi.stubGlobal('fetch', fetchMock);
    const { refreshAssets } = await load();
    await refreshAssets();
    const reloaded = fetchMock.mock.calls.filter(([, init]) => init.cache === 'reload').map(([url]) => new URL(url).pathname);
    expect(reloaded).toEqual(['/assets/malo.js', '/assets/falta.js']);
  });

  it('si la red no contesta, sigue igual a los 5 s', async () => {
    document.head.innerHTML = '<link rel="modulepreload" href="/assets/lento.js">';
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})));
    const { refreshAssets } = await load();
    const done = vi.fn();
    void refreshAssets().then(done);
    await vi.advanceTimersByTimeAsync(4_900);
    expect(done).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(200);
    expect(done).toHaveBeenCalled();
  });
});

describe('abrir la página a mitad de un despliegue', () => {
  const missing = () => Promise.reject(new Error('Failed to fetch dynamically imported module'));

  it('espera cada vez más y recarga; con los intentos agotados, falla', async () => {
    const reload = vi.fn();
    const { PAGE_RETRY_MS } = await load();
    for (const [i, ms] of PAGE_RETRY_MS.entries()) {
      // Cada recarga es una página nueva.
      const { loadPage } = await load();
      const settled = vi.fn();
      void loadPage(missing, reload).then(settled, settled);
      await vi.advanceTimersByTimeAsync(ms - 100);
      expect(reload).toHaveBeenCalledTimes(i);
      await vi.advanceTimersByTimeAsync(200);
      expect(reload).toHaveBeenCalledTimes(i + 1);
      expect(settled).not.toHaveBeenCalled();
    }
    const { loadPage } = await load();
    await expect(loadPage(missing, reload)).rejects.toThrow();
    expect(reload).toHaveBeenCalledTimes(PAGE_RETRY_MS.length);
  });

  it('con la recarga del preloadError en camino no intenta por su cuenta', async () => {
    const { loadPage, onChunkPreloadError } = await load();
    const first = vi.fn();
    onChunkPreloadError(preloadError(), first);
    const second = vi.fn();
    const settled = vi.fn();
    void loadPage(() => Promise.resolve(undefined), second).then(settled, settled);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).not.toHaveBeenCalled();
    expect(settled).not.toHaveBeenCalled();
  });

  it('sin red falla de una vez, y al cargar bien la cuenta parte de cero', async () => {
    const { loadPage } = await load();
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    await expect(loadPage(missing, vi.fn())).rejects.toThrow();
    online.mockReturnValue(true);
    sessionStorage.setItem('conce.pageRetries', '3');
    await expect(loadPage(async () => 'visor')).resolves.toBe('visor');
    expect(sessionStorage.getItem('conce.pageRetries')).toBeNull();
  });
});
