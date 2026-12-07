// @vitest-environment jsdom
import { lazy, useState } from 'react';
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LazyBoundary } from '@/components/lazy-boundary';

afterEach(cleanup);

// Un chunk que no carga (sin red o tras un despliegue nuevo).
const Broken = lazy(() => Promise.reject(new Error('Failed to fetch dynamically imported module')));

function Host({ onError }: { onError: () => void }) {
  // El padre vuelve a renderizar al enterarse (como App al mostrar un aviso):
  // los hijos son un elemento nuevo en cada render.
  const [errors, setErrors] = useState(0);
  return (
    <div data-errors={errors}>
      <LazyBoundary
        resetKey="route:30QE"
        onError={() => {
          onError();
          setErrors((n) => n + 1);
        }}
      >
        <Broken />
      </LazyBoundary>
    </div>
  );
}

describe('LazyBoundary', () => {
  it('avisa una sola vez aunque el padre vuelva a renderizar (sin bucle)', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const onError = vi.fn();
    await act(async () => {
      render(<Host onError={onError} />);
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(onError).toHaveBeenCalledTimes(1);
  });

  it('vuelve a intentar con otra ficha', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const onError = vi.fn();
    const view = await act(async () => {
      const v = render(
        <LazyBoundary resetKey="a" onError={onError}>
          <Broken />
        </LazyBoundary>,
      );
      await new Promise((r) => setTimeout(r, 20));
      return v;
    });
    expect(onError).toHaveBeenCalledTimes(1);
    await act(async () => {
      view.rerender(
        <LazyBoundary resetKey="b" onError={onError}>
          <span>otra ficha</span>
        </LazyBoundary>,
      );
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(view.container.textContent).toBe('otra ficha');
  });

  it('con la página recargándose por un despliegue nuevo no cierra la ficha', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.resetModules();
    const { onChunkPreloadError } = await import('@/lib/chunk-reload');
    const { LazyBoundary: Fresh } = await import('@/components/lazy-boundary');
    onChunkPreloadError(new Event('vite:preloadError', { cancelable: true }), () => {});
    const onError = vi.fn();
    await act(async () => {
      render(
        <Fresh resetKey="route:30QE" onError={onError}>
          <Broken />
        </Fresh>,
      );
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(onError).not.toHaveBeenCalled();
    sessionStorage.clear();
  });
});
