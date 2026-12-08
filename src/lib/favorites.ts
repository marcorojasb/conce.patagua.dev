// Favoritos: las líneas y los paraderos que la persona marca con la estrella
// de su ficha. Viven solo en este navegador (`localStorage`, clave
// `conce.favoritos`): nunca a la URL, al historial, a logs ni a un servidor,
// y no hay cuentas (decisión de quien administra el sitio, 8-12-2026). Un
// paradero guardado puede delatar la casa o el trabajo: por eso se guarda solo
// lo que se marca, y la barra los quita todos de una vez. Lo explica
// /wiki/privacidad.
//
// Las líneas van por su código («30QE», «L1»), como `lineas=`: los ids del
// GTFS pueden cambiar al rehacer los datos. Los paraderos, por su id («gtfs-
// stop-37477»), que se conserva aunque la fuente renombre el código.

const STORAGE_KEY = 'conce.favoritos';
/** Tope por lista: lo que no cabe en la barra ya no sirve de atajo, y acota lo que se lee del almacenamiento. */
export const MAX_FAVORITES = 40;

export interface Favorites {
  lines: readonly string[];
  stops: readonly string[];
}

const EMPTY: Favorites = { lines: [], stops: [] };

function stringList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const value = item.trim();
    if (value && value.length <= 40 && !out.includes(value)) out.push(value);
    if (out.length === MAX_FAVORITES) break;
  }
  return out;
}

/** Lo guardado, validado: cualquier otra forma (o un JSON roto) es «sin favoritos». */
export function parseFavorites(raw: string | null): Favorites {
  if (!raw) return EMPTY;
  try {
    const data: unknown = JSON.parse(raw);
    if (!data || typeof data !== 'object') return EMPTY;
    const { lines, stops } = data as { lines?: unknown; stops?: unknown };
    return { lines: stringList(lines), stops: stringList(stops) };
  } catch {
    return EMPTY;
  }
}

/** Agrega al final o quita; pasado el tope, lo nuevo no entra. */
export function toggleIn(list: readonly string[], value: string): string[] {
  if (list.includes(value)) return list.filter((item) => item !== value);
  return list.length >= MAX_FAVORITES ? [...list] : [...list, value];
}

// ── Store ───────────────────────────────────────────────────────────────────

let current: Favorites | null = null;
const listeners = new Set<() => void>();

function read(): Favorites {
  try {
    return parseFavorites(window.localStorage.getItem(STORAGE_KEY));
  } catch {
    // Sin almacenamiento (bloqueado por el navegador): quedan en memoria.
    return EMPTY;
  }
}

export function getFavorites(): Favorites {
  if (typeof window === 'undefined') return EMPTY;
  current ??= read();
  return current;
}

function emit(): void {
  for (const listener of listeners) listener();
}

function write(next: Favorites): void {
  current = next;
  try {
    if (next.lines.length === 0 && next.stops.length === 0) window.localStorage.removeItem(STORAGE_KEY);
    else window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ lines: next.lines, stops: next.stops }));
  } catch {
    // Lleno o bloqueado: siguen en memoria mientras dure la pestaña.
  }
  emit();
}

function onStorage(event: StorageEvent): void {
  if (event.key !== null && event.key !== STORAGE_KEY) return;
  current = read();
  emit();
}

export function subscribeFavorites(listener: () => void): () => void {
  // Otra pestaña del visor cambió los favoritos: esta los toma.
  if (listeners.size === 0) window.addEventListener('storage', onStorage);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) window.removeEventListener('storage', onStorage);
  };
}

export function toggleFavoriteLine(code: string): void {
  const favorites = getFavorites();
  write({ ...favorites, lines: toggleIn(favorites.lines, code) });
}

export function toggleFavoriteStop(stopId: string): void {
  const favorites = getFavorites();
  write({ ...favorites, stops: toggleIn(favorites.stops, stopId) });
}

/** Quita todos y devuelve los que había, para «Deshacer». */
export function clearFavorites(): Favorites {
  const before = getFavorites();
  write(EMPTY);
  return before;
}

export function restoreFavorites(favorites: Favorites): void {
  write({ lines: stringList(favorites.lines), stops: stringList(favorites.stops) });
}
