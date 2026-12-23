// @vitest-environment jsdom
import { act, cleanup, render, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CREDITS_OPEN_MS, CreditsText, useCreditsOpen } from '@/components/map/map-credits';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const links = (container: HTMLElement) =>
  Object.fromEntries([...container.querySelectorAll('a')].map((a) => [a.textContent, a.getAttribute('href')]));

describe('CreditsText', () => {
  it('lleva lo que piden las licencias del mapa base vectorial', () => {
    const { container } = render(<CreditsText kind="vector" traffic={false} />);
    // La guía de la OSMF: «OpenStreetMap» y la licencia a un toque.
    expect(links(container)['© OpenStreetMap']).toBe('https://www.openstreetmap.org/copyright');
    expect(links(container)['© OpenMapTiles']).toBeTruthy();
    expect(container.textContent).toContain('Transapp y DTPR');
    expect(container.textContent).not.toContain('TomTom');
    expect(container.textContent).not.toContain('Esri');
  });

  it('con el respaldo de Esri nombra a Esri y sus datos, y no a OpenMapTiles', () => {
    const { container } = render(<CreditsText kind="raster" traffic={false} />);
    expect(links(container)['© OpenStreetMap']).toBe('https://www.openstreetmap.org/copyright');
    expect(container.textContent).toContain('Esri, HERE, Garmin');
    expect(container.textContent).not.toContain('OpenMapTiles');
  });

  it('con Tráfico suma el aviso de TomTom con el año en curso', () => {
    const { container } = render(<CreditsText kind="vector" traffic />);
    expect(container.textContent).toContain(`© 1992-${new Date().getFullYear()} TomTom`);
  });

  it('cada crédito va entero, con el punto que lo separa del anterior adentro', () => {
    const { container } = render(<CreditsText kind="vector" traffic />);
    const credits = [...container.querySelectorAll(':scope > .credit')];
    expect(credits[0].textContent).toBe('© OpenStreetMap');
    for (const credit of credits.slice(1)) expect(credit.textContent?.startsWith('· ')).toBe(true);
    // Lo que se esconde en un teléfono se lleva su punto.
    expect(container.querySelector('.credit-wide')?.textContent).toBe('· itinerarios EFE');
  });
});

describe('useCreditsOpen', () => {
  const setup = (autoCollapse: boolean) => {
    const map = document.createElement('div');
    const control = document.createElement('div');
    const link = document.createElement('a');
    control.append(link);
    map.append(control);
    document.body.append(map);
    const hook = renderHook(() => useCreditsOpen(map, control, autoCollapse));
    return { map, link, hook };
  };

  it('parte desplegado y se pliega solo a los 5 s', () => {
    vi.useFakeTimers();
    const { hook } = setup(true);
    expect(hook.result.current.open).toBe(true);
    act(() => vi.advanceTimersByTime(CREDITS_OPEN_MS - 1));
    expect(hook.result.current.open).toBe(true);
    act(() => vi.advanceTimersByTime(1));
    expect(hook.result.current.open).toBe(false);
  });

  it('un gesto sobre el mapa lo pliega; uno dentro de los créditos no', () => {
    const { map, link, hook } = setup(true);
    act(() => link.dispatchEvent(new Event('pointerdown', { bubbles: true })));
    expect(hook.result.current.open).toBe(true);
    act(() => map.dispatchEvent(new Event('wheel', { bubbles: true })));
    expect(hook.result.current.open).toBe(false);
  });

  it('desplegado con el (i) no se pliega solo, pero sí con un gesto sobre el mapa', () => {
    vi.useFakeTimers();
    const { map, hook } = setup(true);
    act(() => hook.result.current.toggle());
    expect(hook.result.current.open).toBe(false);
    act(() => hook.result.current.toggle());
    act(() => vi.advanceTimersByTime(CREDITS_OPEN_MS * 3));
    expect(hook.result.current.open).toBe(true);
    act(() => map.dispatchEvent(new Event('pointerdown', { bubbles: true })));
    expect(hook.result.current.open).toBe(false);
  });

  it('sin plegado automático (mapa de Esri) queda desplegado', () => {
    vi.useFakeTimers();
    const { map, hook } = setup(false);
    act(() => vi.advanceTimersByTime(CREDITS_OPEN_MS * 3));
    act(() => map.dispatchEvent(new Event('pointerdown', { bubbles: true })));
    expect(hook.result.current.open).toBe(true);
  });
});
