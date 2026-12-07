// Tras un despliegue nuevo los chunks del anterior ya no existen (el Worker
// responde index.html): en una pestaña abierta antes, la primera ficha de un
// tipo que no había cargado se cerraba sola al tocarla. Ante el
// `vite:preloadError` se recarga una vez, con la URL (y la ficha) que había,
// para tomar la versión nueva. Sin red no se recarga (quedaría la página de
// error del navegador) y un segundo fallo en menos de un minuto sigue de largo:
// LazyBoundary cierra lo que no cargó y avisa. Mientras la recarga está en
// camino, LazyBoundary no cierra nada: cerrar es `history.back()`, que le
// cambiaría la URL a la recarga.

const RELOAD_KEY = 'conce.chunkReloadAt';
const RETRY_AFTER_MS = 60_000;

let reloading = false;

export function reloadingForNewDeploy(): boolean {
  return reloading;
}

export function onChunkPreloadError(event: Event, reload: () => void = () => window.location.reload()): void {
  if (!navigator.onLine) return;
  try {
    if (Date.now() - Number(sessionStorage.getItem(RELOAD_KEY) ?? 0) < RETRY_AFTER_MS) return;
    sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
  } catch {
    return;
  }
  reloading = true;
  event.preventDefault();
  reload();
}
