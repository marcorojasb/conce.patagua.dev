// Navegación del wiki sin recargar la página: cada artículo abierto suma uno a
// `wikiDepth` en `history.state`, para que la flecha de la cabecera sepa
// cuántos pasos atrás está el visor (backToVisor, wiki-app.tsx).

import type { MouseEvent } from 'react';

export function getSlugFromPath(path: string): string | null {
  const match = path.match(/^\/wiki\/?([^/?#]+)?/);
  if (!match) return null;
  return match[1] ?? null;
}

/** Artículos abiertos dentro del wiki desde que se entró (en `history.state`). */
export function wikiDepth(): number {
  const state: unknown = window.history.state;
  const depth = state && typeof state === 'object' ? (state as { wikiDepth?: unknown }).wikiDepth : undefined;
  return typeof depth === 'number' && depth > 0 ? depth : 0;
}

export const wikiPath = (slug: string | null) => (slug ? `/wiki/${slug}` : '/wiki');

/**
 * Páginas del wiki que no son artículos, con la dirección de las de un wiki:
 * la de cada categoría (/wiki/categoria:urbanos, como «Categoría:» de un wiki)
 * y «Cambios recientes» (/wiki/cambios-recientes).
 */
const CATEGORY_PREFIX = 'categoria:';
export const RECENT_CHANGES_SLUG = 'cambios-recientes';

export const categorySlug = (id: string) => `${CATEGORY_PREFIX}${id}`;

/** «categoria:urbanos» → «urbanos»; lo que no es una página de categoría, null. */
export function categoryOfSlug(slug: string | null): string | null {
  return slug?.startsWith(CATEGORY_PREFIX) ? slug.slice(CATEGORY_PREFIX.length) : null;
}

/** Abre un artículo (o la portada) con un ancla opcional, «#tarifas». */
export function navigateTo(slug: string | null, hash = ''): void {
  const url = `${wikiPath(slug)}${hash}`;
  if (window.location.pathname + window.location.hash === url) {
    // Ya está ahí: con ancla (el índice a «Cambios recientes») vuelve a bajar a ella, sin sumar historial.
    if (hash) window.dispatchEvent(new PopStateEvent('popstate'));
    return;
  }
  window.history.pushState({ wikiDepth: wikiDepth() + 1 }, '', url);
  window.dispatchEvent(new PopStateEvent('popstate'));
}

/**
 * Ancla de una sección del artículo que se lee: reemplaza la entrada, así
 * saltar por la tabla de contenidos no llena el historial ni pierde `wikiDepth`.
 */
export function replaceHash(id: string): void {
  window.history.replaceState(window.history.state, '', `${window.location.pathname}#${id}`);
}

/** Clic simple: con un modificador o la rueda, el enlace hace lo de siempre (otra pestaña, otra ventana). */
export function isPlainClick(event: MouseEvent<HTMLElement>): boolean {
  return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
}

/**
 * Enlace al visor (la flecha de la cabecera, «Visor» al pie del índice). Si
 * se llegó desde el visor (misma web, fuera de /wiki), vuelve a esa misma
 * entrada del historial, con la ficha que estaba abierta, aunque se hayan
 * leído otros artículos entremedio; si no (enlace directo al wiki), es un
 * enlace normal al visor.
 */
export function backToVisor(event: MouseEvent<HTMLAnchorElement>): void {
  if (!isPlainClick(event)) return;
  let referrer: URL;
  try {
    referrer = new URL(document.referrer);
  } catch {
    return;
  }
  if (referrer.origin !== window.location.origin || referrer.pathname.startsWith('/wiki')) return;
  const steps = wikiDepth() + 1;
  if (window.history.length <= steps) return;
  event.preventDefault();
  window.history.go(-steps);
}

/**
 * Enlace del wiki: el clic simple cambia de artículo sin recargar, para que
 * `wikiDepth` siga en el historial y la flecha vuelva al visor.
 */
export function followWikiLink(event: MouseEvent<HTMLAnchorElement>, go: () => void): void {
  if (!isPlainClick(event)) return;
  event.preventDefault();
  go();
}

/**
 * Los artículos enlazan a otros con un <a href="/wiki/…"> común: un clic
 * simple en uno de esos, en cualquier parte del artículo, también cambia de
 * artículo sin recargar.
 */
export function followArticleLinks(event: MouseEvent<HTMLElement>, goToAnchor: (id: string) => void): void {
  if (event.defaultPrevented || !isPlainClick(event)) return;
  const anchor = (event.target as Element).closest('a');
  if (!anchor || anchor.target || anchor.hasAttribute('download')) return;
  const url = new URL(anchor.href, window.location.href);
  if (url.origin !== window.location.origin || !/^\/wiki(\/[^/]+)?\/?$/.test(url.pathname)) return;
  event.preventDefault();
  // Un ancla del mismo artículo (#ctr0402) baja a esa parte, sin sumar historial.
  if (url.pathname === window.location.pathname && url.hash) goToAnchor(decodeURIComponent(url.hash.slice(1)));
  else navigateTo(getSlugFromPath(url.pathname), url.hash);
}
