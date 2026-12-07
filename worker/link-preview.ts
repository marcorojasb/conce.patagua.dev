// Vista previa del enlace de un recorrido. WhatsApp, Telegram, Facebook o X
// leen el HTML sin ejecutar JavaScript, así que `/?route=201` tiene que traer
// su título, descripción e imagen en el HTML. El build deja en dist/og/ la
// imagen de cada línea y el índice lineas.json (scripts/build-link-previews.ts);
// aquí se lee ese índice y se cambian las meta de index.html. El Worker corre
// en `/` (assets.run_worker_first): sin `route=`, o con una que no existe,
// entrega index.html tal cual.

import { routeCodeKey } from '../src/lib/route-code-key.js';

export const LINK_PREVIEWS_PATH = '/og/lineas.json';
const SITE = 'conce.patagua.dev';

export interface LinkPreview {
  title: string;
  description: string;
  /** Ruta de la imagen con su versión («/og/linea-201.png?v=…»). */
  image: string;
  alt: string;
}

export interface LinkPreviewIndex {
  /** Lo que miden las imágenes (LINK_PREVIEW_SIZE de src/brand/share-card.ts). */
  size: { width: number; height: number };
  /** Lo que puede venir en `?route=` (id o routeCodeKey) → la clave de la línea. */
  aliases: Record<string, string>;
  lines: Record<string, LinkPreview>;
}

interface Assets {
  fetch(request: Request): Promise<Response>;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function isPreview(v: unknown): v is LinkPreview {
  return isRecord(v) && (['title', 'description', 'image', 'alt'] as const).every((k) => typeof v[k] === 'string');
}

function parseIndex(raw: unknown): LinkPreviewIndex | null {
  if (!isRecord(raw) || !isRecord(raw.aliases) || !isRecord(raw.lines) || !isRecord(raw.size)) return null;
  const { width, height } = raw.size;
  if (typeof width !== 'number' || typeof height !== 'number') return null;
  const aliases: Record<string, string> = {};
  for (const [ref, key] of Object.entries(raw.aliases)) if (typeof key === 'string') aliases[ref] = key;
  const lines: Record<string, LinkPreview> = {};
  for (const [key, preview] of Object.entries(raw.lines)) if (isPreview(preview)) lines[key] = preview;
  return { size: { width, height }, aliases, lines };
}

// Un índice por binding de archivos: se lee una vez por instancia del Worker.
const indexes = new WeakMap<Assets, Promise<LinkPreviewIndex | null>>();

function loadIndex(assets: Assets, origin: string): Promise<LinkPreviewIndex | null> {
  let pending = indexes.get(assets);
  if (!pending) {
    pending = assets
      .fetch(new Request(new URL(LINK_PREVIEWS_PATH, origin)))
      .then(async (res) => (res.ok ? parseIndex(await res.json()) : null))
      .catch(() => null);
    indexes.set(assets, pending);
    // Si no se pudo leer, la próxima visita lo vuelve a intentar.
    void pending.then((index) => {
      if (!index) indexes.delete(assets);
    });
  }
  return pending;
}

/** La línea que pide la URL, como la abre el visor (src/lib/view-state.ts): `route=` o `focus=route:`. */
export function routeRef(url: URL): string | null {
  const route = url.searchParams.get('route')?.trim();
  if (route) return route;
  const focus = url.searchParams.get('focus');
  return focus?.startsWith('route:') ? focus.slice('route:'.length).trim() || null : null;
}

/** Como findRoute (src/data/routes.ts): el id tal cual, o el código o la variante de un sentido. */
export function findLinkPreview(index: LinkPreviewIndex, ref: string): LinkPreview | null {
  const key = index.aliases[ref] ?? index.aliases[routeCodeKey(ref.replace(/^interurban-/, ''))];
  return (key && index.lines[key]) || null;
}

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Cambia el contenido de una meta, o la agrega al final del head si no está. */
function setMeta(html: string, attr: 'name' | 'property', key: string, content: string): string {
  const tag = `<meta ${attr}="${key}" content="${escapeHtml(content)}" />`;
  const existing = new RegExp(`<meta\\s+${attr}="${key.replace(/[.:]/g, '\\$&')}"[^>]*>`);
  // Con función: un «$» del texto («$580») no es un patrón de reemplazo.
  return existing.test(html) ? html.replace(existing, () => tag) : html.replace('</head>', () => `  ${tag}\n  </head>`);
}

export function withLinkPreview(html: string, preview: LinkPreview, size: LinkPreviewIndex['size'], pageUrl: string): string {
  const metas: Array<['name' | 'property', string, string]> = [
    ['name', 'description', preview.description],
    ['property', 'og:title', preview.title],
    ['property', 'og:description', preview.description],
    ['property', 'og:url', pageUrl],
    ['property', 'og:image', new URL(preview.image, pageUrl).href],
    ['property', 'og:image:width', String(size.width)],
    ['property', 'og:image:height', String(size.height)],
    ['property', 'og:image:alt', preview.alt],
    ['name', 'twitter:card', 'summary_large_image'],
  ];
  let out = html.replace(/<title>[\s\S]*?<\/title>/, () => `<title>${escapeHtml(`${preview.title} — ${SITE}`)}</title>`);
  for (const [attr, key, content] of metas) out = setMeta(out, attr, key, content);
  return out;
}

/** `/` del sitio: index.html con la vista previa de la línea de `?route=`, si la hay. */
export async function handlePage(request: Request, assets: Assets): Promise<Response> {
  const url = new URL(request.url);
  const ref = request.method === 'GET' ? routeRef(url) : null;
  if (!ref) return assets.fetch(request);
  const index = await loadIndex(assets, url.origin);
  const preview = index && findLinkPreview(index, ref);
  if (!preview) return assets.fetch(request);
  // Sin las cabeceras condicionales de quien pide: el HTML cambia y un 304 dejaría el de la portada.
  const page = await assets.fetch(new Request(new URL('/', url.origin)));
  if (!page.ok || !page.headers.get('content-type')?.includes('text/html')) return page;
  const headers = new Headers(page.headers);
  headers.delete('etag');
  headers.delete('content-length');
  const pageUrl = new URL(`/?route=${encodeURIComponent(ref)}`, url.origin).href;
  return new Response(withLinkPreview(await page.text(), preview, index.size, pageUrl), { status: 200, headers });
}
