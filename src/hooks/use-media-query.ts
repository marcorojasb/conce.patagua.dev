import { useSyncExternalStore } from 'react';
import { DESKTOP_QUERY } from '@/lib/breakpoints';

// Una suscripción estable por consulta: useSyncExternalStore se vuelve a
// suscribir si la función cambia entre renders.
const subscribers = new Map<string, (listener: () => void) => () => void>();

function subscribeTo(query: string): (listener: () => void) => () => void {
  let subscribe = subscribers.get(query);
  if (!subscribe) {
    subscribe = (listener) => {
      if (typeof window === 'undefined' || !window.matchMedia) return () => {};
      const list = window.matchMedia(query);
      list.addEventListener('change', listener);
      return () => list.removeEventListener('change', listener);
    };
    subscribers.set(query, subscribe);
  }
  return subscribe;
}

/** Si la consulta de medios calza ahora; se actualiza al cambiar. `fallback` sin window (o sin matchMedia). */
export function useMediaQuery(query: string, fallback: boolean): boolean {
  return useSyncExternalStore(
    subscribeTo(query),
    () => (window.matchMedia ? window.matchMedia(query).matches : fallback),
    () => fallback,
  );
}

/** Escritorio (barra lateral acoplada, fichas a la derecha) o teléfono. */
export function useIsDesktop(): boolean {
  return useMediaQuery(DESKTOP_QUERY, true);
}
