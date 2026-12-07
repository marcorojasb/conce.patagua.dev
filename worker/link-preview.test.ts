import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  findLinkPreview,
  handlePage,
  LINK_PREVIEWS_PATH,
  routeRef,
  withLinkPreview,
  type LinkPreviewIndex,
} from './link-preview';

const INDEX_HTML = readFileSync(join(process.cwd(), 'index.html'), 'utf8');

const INDEX: LinkPreviewIndex = {
  size: { width: 1200, height: 630 },
  aliases: { '30QE': '30QE', '30Q': '30QE', '30E': '30QE', 'gtfs-route-1': '30QE', '201': '201' },
  lines: {
    '30QE': {
      title: 'Línea 30Q/E · Higueras ↔ Penco Chico',
      description: '30Q hacia Penco Chico; 30E hacia Higueras. Tarifa adulto: $580 · Paraderos: 64.',
      image: '/og/linea-30qe.png?v=abc123',
      alt: 'Línea 30Q/E: su trazado sobre un mapa del Gran Concepción.',
    },
    '201': {
      title: 'Línea 201 · Concepción ↔ Santa Juana',
      description: 'Dice "hola" & <b>chao</b>.',
      image: '/og/linea-201.png?v=def456',
      alt: 'Línea 201.',
    },
  },
};

/** Los archivos del build: index.html en `/` y el índice en LINK_PREVIEWS_PATH. */
function assets(index: unknown = INDEX) {
  return {
    fetch: vi.fn(async (request: Request) => {
      const { pathname } = new URL(request.url);
      if (pathname === '/') {
        return new Response(INDEX_HTML, { headers: { 'content-type': 'text/html; charset=utf-8', etag: '"portada"' } });
      }
      if (pathname === LINK_PREVIEWS_PATH && index) return Response.json(index);
      return new Response('no', { status: 404 });
    }),
  };
}

const metas = (html: string, key: string) =>
  [...html.matchAll(new RegExp(`<meta\\s+(?:name|property)="${key}"[^>]*content="([^"]*)"`, 'g'))].map((m) => m[1]);

describe('routeRef', () => {
  it('lee route= y focus=route:, como el visor', () => {
    expect(routeRef(new URL('https://x.test/?route=30QE&tab=recorrido'))).toBe('30QE');
    expect(routeRef(new URL('https://x.test/?focus=route:201'))).toBe('201');
    expect(routeRef(new URL('https://x.test/?stop=P123'))).toBeNull();
    expect(routeRef(new URL('https://x.test/?route=%20'))).toBeNull();
    expect(routeRef(new URL('https://x.test/'))).toBeNull();
  });
});

describe('findLinkPreview', () => {
  it('encuentra la línea por id, código o variante, con o sin mayúsculas, guiones y ceros', () => {
    for (const ref of ['30QE', '30qe', '30Q/E', '30q', 'gtfs-route-1']) expect(findLinkPreview(INDEX, ref)?.title, ref).toContain('30Q/E');
    expect(findLinkPreview(INDEX, '201-AU')?.title).toContain('201');
    expect(findLinkPreview(INDEX, 'interurban-201')?.title).toContain('201');
    expect(findLinkPreview(INDEX, '999')).toBeNull();
  });
});

describe('withLinkPreview', () => {
  const html = withLinkPreview(INDEX_HTML, INDEX.lines['30QE'], INDEX.size, 'https://conce.patagua.dev/?route=30QE');

  it('cambia título, descripción e imagen del index.html de verdad, sin duplicarlos', () => {
    expect(html).toContain('<title>Línea 30Q/E · Higueras ↔ Penco Chico — conce.patagua.dev</title>');
    for (const key of ['description', 'og:title', 'og:description', 'og:image', 'og:image:width', 'og:image:height', 'og:image:alt', 'og:url', 'twitter:card']) {
      expect(metas(html, key), key).toHaveLength(1);
    }
    expect(metas(html, 'og:title')).toEqual(['Línea 30Q/E · Higueras ↔ Penco Chico']);
    expect(metas(html, 'og:image')).toEqual(['https://conce.patagua.dev/og/linea-30qe.png?v=abc123']);
    expect(metas(html, 'og:url')).toEqual(['https://conce.patagua.dev/?route=30QE']);
    // El «$580» llega tal cual (no es un patrón de reemplazo).
    expect(metas(html, 'og:description')[0]).toContain('Tarifa adulto: $580');
    expect(metas(html, 'description')).toEqual(metas(html, 'og:description'));
    // El resto del HTML no cambia.
    expect(html).toContain('<div id="root"></div>');
    expect(html).toContain('<meta property="og:site_name" content="conce.patagua.dev" />');
  });

  it('escapa comillas y etiquetas', () => {
    const out = withLinkPreview(INDEX_HTML, INDEX.lines['201'], INDEX.size, 'https://x.test/?route=201');
    expect(metas(out, 'og:description')).toEqual(['Dice &quot;hola&quot; &amp; &lt;b&gt;chao&lt;/b&gt;.']);
  });

  it('la imagen mide lo que dice el índice', () => {
    expect(metas(html, 'og:image:width')).toEqual(['1200']);
    expect(metas(html, 'og:image:height')).toEqual(['630']);
  });
});

describe('handlePage', () => {
  it('/?route= de una línea: index.html con su vista previa y sin el etag de la portada', async () => {
    const files = assets();
    const res = await handlePage(new Request('https://conce.patagua.dev/?route=30q', { headers: { 'if-none-match': '"portada"' } }), files);
    expect(res.status).toBe(200);
    expect(res.headers.get('etag')).toBeNull();
    expect(res.headers.get('content-type')).toContain('text/html');
    const html = await res.text();
    expect(metas(html, 'og:title')).toEqual(['Línea 30Q/E · Higueras ↔ Penco Chico']);
    expect(metas(html, 'og:url')).toEqual(['https://conce.patagua.dev/?route=30q']);
    // El HTML se pide sin las cabeceras condicionales de quien visita.
    const page = files.fetch.mock.calls.map(([r]) => r).find((r) => new URL(r.url).pathname === '/');
    expect(page?.headers.get('if-none-match')).toBeNull();
  });

  it('sin route=, con una línea que no existe o en un HEAD, entrega la portada tal cual', async () => {
    for (const request of [
      new Request('https://x.test/'),
      new Request('https://x.test/?route=999'),
      new Request('https://x.test/?route=30QE', { method: 'HEAD' }),
    ]) {
      const files = assets();
      const res = await handlePage(request, files);
      expect(files.fetch).toHaveBeenLastCalledWith(request);
      expect(res.headers.get('etag')).toBe('"portada"');
    }
  });

  it('sin índice (build sin vistas previas) entrega la portada y lo vuelve a buscar en la próxima visita', async () => {
    const files = assets(null);
    const request = new Request('https://x.test/?route=30QE');
    expect(await (await handlePage(request, files)).text()).toBe(INDEX_HTML);
    await handlePage(request, files);
    const indexReads = files.fetch.mock.calls.filter(([r]) => new URL(r.url).pathname === LINK_PREVIEWS_PATH);
    expect(indexReads).toHaveLength(2);
  });

  it('lee el índice una vez por binding', async () => {
    const files = assets();
    await handlePage(new Request('https://x.test/?route=30QE'), files);
    await handlePage(new Request('https://x.test/?route=201'), files);
    expect(files.fetch.mock.calls.filter(([r]) => new URL(r.url).pathname === LINK_PREVIEWS_PATH)).toHaveLength(1);
  });
});
