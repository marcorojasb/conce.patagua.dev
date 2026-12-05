// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useMediaQuery } from './use-media-query';

type Listener = () => void;
const listeners = new Map<string, Set<Listener>>();
let width = 400;

function matches(query: string): boolean {
  const min = /min-width:\s*(\d+)px/.exec(query);
  return min ? width >= Number(min[1]) : false;
}

beforeEach(() => {
  listeners.clear();
  width = 400;
  window.matchMedia = ((query: string) => ({
    get matches() {
      return matches(query);
    },
    media: query,
    addEventListener: (_: string, l: Listener) => {
      if (!listeners.has(query)) listeners.set(query, new Set());
      listeners.get(query)!.add(l);
    },
    removeEventListener: (_: string, l: Listener) => listeners.get(query)?.delete(l),
  })) as unknown as typeof window.matchMedia;
});
afterEach(cleanup);

function Probe({ query }: { query: string }) {
  return <span>{useMediaQuery(query, true) ? 'sí' : 'no'}</span>;
}

describe('useMediaQuery', () => {
  it('sigue al cambio de ancho y no se vuelve a suscribir en cada render', () => {
    const { rerender } = render(<Probe query="(min-width: 768px)" />);
    expect(screen.getByText('no')).toBeTruthy();
    rerender(<Probe query="(min-width: 768px)" />);
    expect(listeners.get('(min-width: 768px)')?.size).toBe(1);
    width = 1024;
    act(() => listeners.get('(min-width: 768px)')!.forEach((l) => l()));
    expect(screen.getByText('sí')).toBeTruthy();
  });

  it('al desmontar suelta la suscripción', () => {
    const { unmount } = render(<Probe query="(min-width: 640px)" />);
    unmount();
    expect(listeners.get('(min-width: 640px)')?.size ?? 0).toBe(0);
  });
});
