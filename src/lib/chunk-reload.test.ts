// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// El estado "recargando" es del módulo: uno nuevo por prueba.
async function load() {
  vi.resetModules();
  return import('@/lib/chunk-reload');
}

const preloadError = () => new Event('vite:preloadError', { cancelable: true });

beforeEach(() => sessionStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe('chunk que ya no existe tras un despliegue', () => {
  it('recarga una vez y avisa que está recargando (la ficha no se cierra)', async () => {
    const { onChunkPreloadError, reloadingForNewDeploy } = await load();
    const reload = vi.fn();
    const event = preloadError();
    onChunkPreloadError(event, reload);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(event.defaultPrevented).toBe(true);
    expect(reloadingForNewDeploy()).toBe(true);
  });

  it('un segundo fallo en menos de un minuto no recarga otra vez', async () => {
    sessionStorage.setItem('conce.chunkReloadAt', String(Date.now() - 10_000));
    const { onChunkPreloadError, reloadingForNewDeploy } = await load();
    const reload = vi.fn();
    const event = preloadError();
    onChunkPreloadError(event, reload);
    expect(reload).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(false);
    expect(reloadingForNewDeploy()).toBe(false);
  });

  it('sin red no recarga', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const { onChunkPreloadError } = await load();
    const reload = vi.fn();
    onChunkPreloadError(preloadError(), reload);
    expect(reload).not.toHaveBeenCalled();
  });
});
