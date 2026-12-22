// Cuando falta un archivo del sitio. Pasa en dos momentos:
//
// - Tras un despliegue, en una pestaña abierta antes: los chunks de su versión
//   ya no existen, y la primera ficha de un tipo que no había cargado se cerraba
//   sola al tocarla. Ante el `vite:preloadError` se recarga una vez, con la URL
//   (y la ficha) que había, para tomar la versión nueva. Sin red no se recarga
//   (quedaría la página de error del navegador) y un segundo fallo en menos de
//   un minuto sigue de largo: LazyBoundary cierra lo que no cargó y avisa.
//   Mientras la recarga está en camino, LazyBoundary no cierra nada: cerrar es
//   `history.back()`, que le cambiaría la URL a la recarga.
// - Durante el despliegue, al abrir el sitio: los archivos nuevos tardan hasta
//   un minuto en llegar a todos los centros de datos. Sin el visor (o la wiki)
//   no hay nada que mostrar, así que `loadPage` deja el «Cargando…» y vuelve a
//   intentar solo. Lo mismo hace index.html si lo que falta es el primer script.
//
// Antes de recargar se piden de nuevo los archivos de la página
// (`refreshAssets`): hasta el 22-12-2026 uno que faltaba llegaba como index.html
// con un año de caché, y con eso guardado el sitio abre en blanco cada vez.

const RELOAD_KEY = 'conce.chunkReloadAt';
const RETRY_AFTER_MS = 60_000;

/** Cuánto se espera antes de cada nuevo intento de abrir la página: 65 s en total. */
export const PAGE_RETRY_MS = [3_000, 6_000, 11_000, 20_000, 25_000] as const;
const PAGE_KEY = 'conce.pageRetries';
/** Lo que se espera a que los archivos se bajen de nuevo antes de recargar igual. */
const REFRESH_TIMEOUT_MS = 5_000;

let reloading = false;

export function reloadingForNewDeploy(): boolean {
  return reloading;
}

/** El primer script llegó: los intentos de index.html parten de cero la próxima vez. */
export function scriptLoaded(): void {
  try {
    sessionStorage.removeItem('conce.scriptRetries');
  } catch {
    // Sin sessionStorage, index.html tampoco los cuenta.
  }
}

const reloadPage = () => window.location.reload();
const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

/** Baja otra vez, sin mirar lo guardado, los archivos de /assets/ que no quedaron guardados como lo que son. */
export async function refreshAssets(): Promise<void> {
  const elements = document.querySelectorAll<HTMLLinkElement | HTMLScriptElement>('link[href*="/assets/"], script[src*="/assets/"]');
  const urls = new Set([...elements].map((el) => ('href' in el ? el.href : el.src)));
  const refresh = async (url: string) => {
    const kept = await fetch(url, { cache: 'force-cache' });
    if (kept.ok && !kept.headers.get('content-type')?.startsWith('text/html')) return;
    await fetch(url, { cache: 'reload' });
  };
  await Promise.race([Promise.allSettled([...urls].map(refresh)), wait(REFRESH_TIMEOUT_MS)]);
}

export function onChunkPreloadError(event: Event, reload: () => void = reloadPage): void {
  if (!navigator.onLine) return;
  try {
    if (Date.now() - Number(sessionStorage.getItem(RELOAD_KEY) ?? 0) < RETRY_AFTER_MS) return;
    sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
  } catch {
    return;
  }
  reloading = true;
  event.preventDefault();
  void refreshAssets().then(reload);
}

function pageRetries(): number {
  try {
    return Number(sessionStorage.getItem(PAGE_KEY) ?? 0);
  } catch {
    // Sin sessionStorage no se puede contar: ningún intento solo, para no recargar sin fin.
    return PAGE_RETRY_MS.length;
  }
}

function setPageRetries(count: number): void {
  try {
    if (count === 0) sessionStorage.removeItem(PAGE_KEY);
    else sessionStorage.setItem(PAGE_KEY, String(count));
  } catch {
    // Ver pageRetries.
  }
}

/**
 * Carga la página entera (el visor, la wiki). Si falta uno de sus archivos,
 * espera y recarga; mientras, la promesa queda pendiente y se ve el
 * «Cargando…». Cuando ya no quedan intentos, o sin red, falla.
 */
export async function loadPage<T>(load: () => Promise<T>, reload: () => void = reloadPage): Promise<T> {
  const forever = new Promise<T>(() => {});
  try {
    const page = await load();
    // Con la recarga de onChunkPreloadError en camino, Vite entrega undefined.
    if (page === undefined && reloading) return await forever;
    setPageRetries(0);
    return page;
  } catch (error) {
    if (reloading) return await forever;
    const tries = pageRetries();
    if (!navigator.onLine || tries >= PAGE_RETRY_MS.length) {
      setPageRetries(0);
      throw error;
    }
    setPageRetries(tries + 1);
    await wait(PAGE_RETRY_MS[tries]);
    await refreshAssets();
    reload();
    return await forever;
  }
}
