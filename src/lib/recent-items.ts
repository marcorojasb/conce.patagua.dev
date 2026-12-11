// Recientes del buscador: los últimos recorridos y paraderos cuya ficha se
// abrió en esta pestaña. Viven solo en la memoria de este módulo: nunca a la
// URL, a `history.state`, a `localStorage` ni a logs (un paradero que se mira
// seguido puede delatar la casa o el trabajo; AGENTS.md). Se pierden al
// recargar. Lo guardado en el equipo son solo los favoritos (favorites.ts).

export interface RecentItem {
  kind: 'route' | 'stop';
  id: string;
}

/** Cuántos se recuerdan: más que eso ya no es «reciente». */
export const MAX_RECENTS = 6;

let recents: readonly RecentItem[] = [];
const listeners = new Set<() => void>();

/** Del más nuevo al más viejo. */
export function getRecents(): readonly RecentItem[] {
  return recents;
}

export function subscribeRecents(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Se abrió su ficha: pasa adelante (sin repetirse) y el más viejo sale. */
export function rememberRecent(item: RecentItem): void {
  if (recents[0]?.kind === item.kind && recents[0].id === item.id) return;
  recents = [item, ...recents.filter((r) => r.kind !== item.kind || r.id !== item.id)].slice(0, MAX_RECENTS);
  for (const listener of listeners) listener();
}

/** Solo para pruebas. */
export function clearRecents(): void {
  recents = [];
  for (const listener of listeners) listener();
}
