// Paradero seguido: la isla «próxima micro» sobre el mapa. Vive solo en la
// memoria de este módulo: nunca a la URL, a `history.state`, a `localStorage`
// ni a logs (un paradero seguido puede delatar la casa o el trabajo; AGENTS.md).
// Se pierde al recargar.
//
// Se apaga solo a los 30 min sin tocar la isla: así no se queda consultando
// la fuente en vivo una pestaña olvidada. Quien escucha `subscribeFollowExpired`
// (App) avisa con «Seguir otra vez».

export interface FollowedStop {
  stopId: string;
  /** Desde cuándo (ms Unix) se sigue, o la última vez que se tocó la isla. */
  since: number;
}

/** Sin tocar la isla por este tiempo, se deja de seguir. */
export const FOLLOW_IDLE_MS = 30 * 60_000;

let followed: FollowedStop | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();
const expiredListeners = new Set<(stop: FollowedStop) => void>();

function set(next: FollowedStop | null): void {
  followed = next;
  if (timer != null) clearTimeout(timer);
  timer = next ? setTimeout(expire, Math.max(0, next.since + FOLLOW_IDLE_MS - Date.now())) : null;
  for (const listener of listeners) listener();
}

function expire(): void {
  const stop = followed;
  if (!stop) return;
  set(null);
  for (const listener of expiredListeners) listener(stop);
}

export function getFollowedStop(): FollowedStop | null {
  return followed;
}

export function subscribeFollowedStop(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Se llama cuando el seguimiento se apaga solo, con el paradero que se dejó de seguir. */
export function subscribeFollowExpired(listener: (stop: FollowedStop) => void): () => void {
  expiredListeners.add(listener);
  return () => {
    expiredListeners.delete(listener);
  };
}

/** Seguir un paradero (uno a la vez: reemplaza al anterior). */
export function followStop(stopId: string): void {
  set({ stopId, since: Date.now() });
}

export function unfollowStop(): void {
  if (followed) set(null);
}

/** Tocar la isla vuelve a contar los 30 min. */
export function touchFollowedStop(): void {
  if (followed) set({ ...followed, since: Date.now() });
}
