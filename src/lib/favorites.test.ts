// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

const KEY = 'conce.favoritos';

// El store guarda lo leído en el módulo: cada caso parte de un módulo nuevo.
async function load() {
  vi.resetModules();
  return import('@/lib/favorites');
}

beforeEach(() => {
  localStorage.clear();
});

describe('parseFavorites', () => {
  it('acepta solo listas de textos, sin repetidos ni vacíos, y con tope', async () => {
    const { parseFavorites, MAX_FAVORITES } = await load();
    expect(parseFavorites(null)).toEqual({ lines: [], stops: [] });
    expect(parseFavorites('no es json')).toEqual({ lines: [], stops: [] });
    expect(parseFavorites('["30QE"]')).toEqual({ lines: [], stops: [] });
    expect(parseFavorites(JSON.stringify({ lines: ['30QE', 30, '', '30QE', ' L1 '], stops: 'gtfs-stop-1' }))).toEqual({
      lines: ['30QE', 'L1'],
      stops: [],
    });
    const many = Array.from({ length: MAX_FAVORITES + 5 }, (_, i) => `gtfs-stop-${i}`);
    expect(parseFavorites(JSON.stringify({ stops: many })).stops).toHaveLength(MAX_FAVORITES);
  });
});

describe('toggleIn', () => {
  it('agrega al final, quita lo que estaba y respeta el tope', async () => {
    const { toggleIn, MAX_FAVORITES } = await load();
    expect(toggleIn(['a'], 'b')).toEqual(['a', 'b']);
    expect(toggleIn(['a', 'b'], 'a')).toEqual(['b']);
    const full = Array.from({ length: MAX_FAVORITES }, (_, i) => String(i));
    expect(toggleIn(full, 'nuevo')).toEqual(full);
    expect(toggleIn(full, '0')).toHaveLength(MAX_FAVORITES - 1);
  });
});

describe('store en localStorage', () => {
  it('guarda líneas por código y paraderos por id, y avisa a quien escucha', async () => {
    const favorites = await load();
    const listener = vi.fn();
    const unsubscribe = favorites.subscribeFavorites(listener);
    favorites.toggleFavoriteLine('30QE');
    favorites.toggleFavoriteStop('gtfs-stop-37477');
    expect(favorites.getFavorites()).toEqual({ lines: ['30QE'], stops: ['gtfs-stop-37477'] });
    expect(JSON.parse(localStorage.getItem(KEY) ?? 'null')).toEqual({ lines: ['30QE'], stops: ['gtfs-stop-37477'] });
    expect(listener).toHaveBeenCalledTimes(2);
    unsubscribe();
    // Una recarga lee lo guardado.
    const reloaded = await load();
    expect(reloaded.getFavorites()).toEqual({ lines: ['30QE'], stops: ['gtfs-stop-37477'] });
  });

  it('«Quitar todos» borra la clave y Deshacer la vuelve a escribir', async () => {
    const favorites = await load();
    favorites.toggleFavoriteLine('L1');
    favorites.toggleFavoriteStop('gtfs-stop-1');
    const before = favorites.clearFavorites();
    expect(localStorage.getItem(KEY)).toBeNull();
    expect(favorites.getFavorites()).toEqual({ lines: [], stops: [] });
    favorites.restoreFavorites(before);
    expect(favorites.getFavorites()).toEqual({ lines: ['L1'], stops: ['gtfs-stop-1'] });
    expect(localStorage.getItem(KEY)).not.toBeNull();
  });

  it('toma lo que otra pestaña escribió', async () => {
    const favorites = await load();
    const listener = vi.fn();
    favorites.subscribeFavorites(listener);
    expect(favorites.getFavorites().lines).toEqual([]);
    localStorage.setItem(KEY, JSON.stringify({ lines: ['201'], stops: [] }));
    window.dispatchEvent(new StorageEvent('storage', { key: KEY }));
    expect(listener).toHaveBeenCalled();
    expect(favorites.getFavorites().lines).toEqual(['201']);
  });
});
