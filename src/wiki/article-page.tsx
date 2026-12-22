// Página de un artículo del wiki: migas, título, tabla de contenidos, el
// artículo y su pie (véase también, más de la categoría, fuentes citadas).
//
// La tabla de contenidos y las fuentes del pie se leen del artículo ya
// dibujado: cada título de sección lleva `data-toc` (Section, ArticleSummary,
// NewsPulse, CollapsibleSection) y cada fuente `data-source` (SourceLink). Así
// un artículo nuevo las tiene sin escribir nada aparte.

import { Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronRight, History, Pencil } from 'lucide-react';
import { Pictogram } from '@/components/brand/pictogram';
import { PlacePair } from '@/components/place-pair';
import { Notice } from '@/components/ui/notice';
import { cn } from '@/lib/utils';
import { ArticleTitle, readableDate } from './article-context';
import { ARTICLE_PICTOGRAM } from './article-pictograms';
import { SECTION_LABELS, type ArticleMeta } from './articles';
import { followArticleLinks, followWikiLink, navigateTo, replaceHash, wikiPath } from './navigation';
import { relatedArticles, sameSectionArticles } from './related';

export const REPO_BASE = 'https://github.com/marcorojasb/conce.patagua.dev';

interface OutlineItem {
  id: string;
  title: string;
}

interface CitedSource {
  href: string;
  label: string;
  host: string;
}

const SEE_ALSO_ID = 'vease-tambien';
const CITED_ID = 'fuentes-citadas';

const LINK = 'rounded-sm underline-offset-2 focus-ring hover:underline';

export function ArticlePage({ article, scroller }: { article: ArticleMeta; scroller: () => HTMLElement | null }) {
  const bodyRef = useRef<HTMLDivElement>(null);
  const [outline, setOutline] = useState<OutlineItem[]>([]);
  const [sources, setSources] = useState<CitedSource[]>([]);
  const related = relatedArticles(article.slug);
  const siblings = sameSectionArticles(article, related);

  // El artículo terminó de cargar (su chunk llega aparte): leer secciones y fuentes.
  const onContentReady = useCallback(() => {
    const body = bodyRef.current;
    if (!body) return;
    const seen = new Set<string>();
    const items: OutlineItem[] = [];
    for (const el of body.querySelectorAll<HTMLElement>('[data-toc]')) {
      if (!el.id || seen.has(el.id)) continue;
      seen.add(el.id);
      items.push({ id: el.id, title: el.dataset.toc ?? el.textContent ?? '' });
    }
    setOutline(items);
    setSources(citedSources(body));
    // Un enlace con ancla (/wiki/biotren#tarifas-vigentes-2026) baja a esa sección.
    const hash = decodeURIComponent(window.location.hash.slice(1));
    if (hash) requestAnimationFrame(() => goToSection(hash));
  }, []);

  const fullOutline = [
    ...outline,
    ...(related.length > 0 ? [{ id: SEE_ALSO_ID, title: 'Véase también' }] : []),
    ...(sources.length > 0 ? [{ id: CITED_ID, title: 'Fuentes citadas' }] : []),
  ];
  const active = useActiveSection(fullOutline, scroller);

  return (
    <div
      className={cn(
        'mx-auto w-full max-w-[1120px] px-4 pb-16 pt-5 md:px-8 md:pt-8',
        article.wide
          ? '2xl:grid 2xl:grid-cols-[minmax(0,1fr)_220px] 2xl:gap-12'
          : 'xl:grid xl:grid-cols-[minmax(0,1fr)_220px] xl:gap-12',
      )}
    >
      {/* Un clic en un enlace a otro artículo cambia de artículo sin recargar
          (delegado: Enter sobre esos mismos <a> también dispara el clic). */}
      <article className="prose-wiki min-w-0" onClick={(event) => followArticleLinks(event, goToSection)}>
        <ArticleHeader article={article} />
        {fullOutline.length > 2 && (
          <InlineContents items={fullOutline} active={active} wide={article.wide} onPick={(id) => goToSection(id)} />
        )}
        <div ref={bodyRef} className="wiki-body">
          <ArticleTitle value={article.title}>
            <Suspense fallback={<Notice>Cargando contenido…</Notice>}>
              <article.Component />
              <ContentReady onReady={onContentReady} />
            </Suspense>
          </ArticleTitle>
        </div>
        <ArticleFooter article={article} related={related} siblings={siblings} sources={sources} />
      </article>
      {fullOutline.length > 2 && (
        <aside aria-label="En esta página" className={cn('hidden', article.wide ? '2xl:block' : 'xl:block')}>
          <div className="sticky top-8 max-h-[calc(100dvh-10rem)] overflow-y-auto overscroll-contain pb-4">
            <div className="mb-2 text-[13px] font-semibold">En esta página</div>
            <ContentsList items={fullOutline} active={active} onPick={(id) => goToSection(id)} />
          </div>
        </aside>
      )}
    </div>
  );
}

/** Avisa cuando el artículo (que carga en su propio chunk) ya está en la página. */
// useEffect y no useLayoutEffect: el ref del cuerpo (el <div> que lo
// envuelve) se engancha después de los efectos de layout de sus hijos.
function ContentReady({ onReady }: { onReady: () => void }) {
  useEffect(() => {
    onReady();
  }, [onReady]);
  return null;
}

function citedSources(body: HTMLElement): CitedSource[] {
  const out = new Map<string, CitedSource>();
  for (const a of body.querySelectorAll<HTMLAnchorElement>('a[data-source]')) {
    if (out.has(a.href)) continue;
    // Las de la cronología van entre paréntesis: «(BioBioChile)».
    const label = (a.textContent ?? '').trim().replace(/^\((.*)\)$/, '$1');
    let host = '';
    try {
      host = new URL(a.href).hostname.replace(/^www\./, '');
    } catch {
      continue;
    }
    out.set(a.href, { href: a.href, label: label || host, host });
  }
  return [...out.values()];
}

/** Abre la sección (si está plegada), la lleva arriba y deja su ancla en la dirección. */
export function goToSection(id: string): void {
  const el = document.getElementById(id);
  if (!el) return;
  if (el instanceof HTMLDetailsElement) el.open = true;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  el.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' });
  replaceHash(id);
}

/** La sección que se está leyendo: la última cuyo título ya pasó el primer tercio de la pantalla. */
function useActiveSection(items: OutlineItem[], scroller: () => HTMLElement | null): string | null {
  const [active, setActive] = useState<string | null>(null);
  const key = items.map((i) => i.id).join(' ');
  useEffect(() => {
    const viewport = scroller();
    if (!viewport || !key) return undefined;
    const ids = key.split(' ');
    let frame = 0;
    const measure = () => {
      frame = 0;
      const top = viewport.getBoundingClientRect().top + viewport.clientHeight / 3;
      let current: string | null = null;
      for (const id of ids) {
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top <= top) current = id;
      }
      setActive(current);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    measure();
    viewport.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      viewport.removeEventListener('scroll', onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [key, scroller]);
  return active;
}

function ContentsList({
  items,
  active,
  onPick,
}: {
  items: OutlineItem[];
  active: string | null;
  onPick: (id: string) => void;
}) {
  return (
    <ol className="space-y-0.5 border-l text-[13px] leading-snug">
      {items.map((item) => (
        <li key={item.id}>
          <a
            href={`#${item.id}`}
            onClick={(event) => followWikiLink(event, () => onPick(item.id))}
            aria-current={item.id === active ? 'location' : undefined}
            className={cn(
              '-ml-px block border-l-2 border-transparent py-1.5 pl-3 pr-1 focus-ring max-md:py-2.5',
              item.id === active
                ? 'border-foreground font-medium text-foreground'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {item.title}
          </a>
        </li>
      ))}
    </ol>
  );
}

/** Bajo xl (2xl en un artículo ancho) no hay columna para la tabla: va plegada, bajo el título. */
function InlineContents({
  items,
  active,
  wide,
  onPick,
}: {
  items: OutlineItem[];
  active: string | null;
  wide?: boolean;
  onPick: (id: string) => void;
}) {
  return (
    <details className={cn('group mb-6 rounded-md border bg-card', wide ? '2xl:hidden' : 'xl:hidden')}>
      <summary className="flex min-h-10 cursor-pointer list-none items-center gap-2 rounded-md px-3 text-[14px] font-semibold focus-ring marker:content-none [&::-webkit-details-marker]:hidden">
        <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-90" aria-hidden />
        Contenido
        <span className="font-normal text-muted-foreground">· {items.length} secciones</span>
      </summary>
      <nav aria-label="Contenido del artículo" className="border-t px-3 py-2">
        <ContentsList items={items} active={active} onPick={onPick} />
      </nav>
    </details>
  );
}

function ArticleHeader({ article }: { article: ArticleMeta }) {
  return (
    <header className="mb-6">
      <nav aria-label="Migas de pan" className="mb-2 text-[13px] text-muted-foreground">
        <ol className="flex flex-wrap items-center gap-x-1">
          <li>
            <CrumbLink href="/wiki" onGo={() => navigateTo(null)}>
              Wiki
            </CrumbLink>
          </li>
          <li aria-hidden className="text-muted-foreground/70">
            ›
          </li>
          <li>
            <CrumbLink href={`/wiki#${article.section}`} onGo={() => navigateTo(null, `#${article.section}`)}>
              {SECTION_LABELS[article.section]}
            </CrumbLink>
          </li>
        </ol>
      </nav>
      <h1 className="text-balance text-[28px] font-bold leading-[1.15] tracking-tight md:text-[34px]">
        <PlacePair>{article.title}</PlacePair>
      </h1>
      <p className="mt-2 text-[16px] leading-normal text-muted-foreground md:text-[17px]">{article.summary}</p>
      {/* Los dos enlaces van juntos: si no caben al lado de la fecha, bajan los dos. Su ícono los separa. */}
      <div className="mt-2 flex flex-wrap items-center gap-x-4 text-[12px] text-muted-foreground md:mt-3">
        <span className="whitespace-nowrap">Actualizado el {readableDate(article.updated)}</span>
        <span className="flex items-center gap-x-4 whitespace-nowrap">
          <EditLink slug={article.slug} />
          <a
            href={`${REPO_BASE}/commits/main/src/wiki/articles/${article.slug}.tsx`}
            target="_blank"
            rel="noopener noreferrer"
            className={cn(LINK, 'inline-flex min-h-10 items-center gap-1 hover:text-foreground md:min-h-0')}
          >
            <History className="size-3" aria-hidden />
            Historial
          </a>
        </span>
      </div>
    </header>
  );
}

function CrumbLink({ href, onGo, children }: { href: string; onGo: () => void; children: ReactNode }) {
  return (
    <a
      href={href}
      onClick={(event) => followWikiLink(event, onGo)}
      className={cn(LINK, 'inline-flex min-h-10 items-center hover:text-foreground md:min-h-0')}
    >
      {children}
    </a>
  );
}

function EditLink({ slug }: { slug: string }) {
  return (
    <a
      href={`${REPO_BASE}/edit/main/src/wiki/articles/${slug}.tsx`}
      target="_blank"
      rel="noopener noreferrer"
      className={cn(LINK, 'inline-flex min-h-10 items-center gap-1 hover:text-foreground md:min-h-0')}
    >
      <Pencil className="size-3" aria-hidden />
      Editar en GitHub
    </a>
  );
}

function FooterHeading({ id, children }: { id: string; children: ReactNode }) {
  return (
    <h2 id={id} className="mb-3 scroll-mt-4 border-b pb-1.5 text-[19px] font-semibold leading-snug tracking-tight md:text-[20px]">
      {children}
    </h2>
  );
}

function ArticleFooter({
  article,
  related,
  siblings,
  sources,
}: {
  article: ArticleMeta;
  related: ArticleMeta[];
  siblings: ArticleMeta[];
  sources: CitedSource[];
}) {
  return (
    <footer className="clear-both mt-12 space-y-10">
      {related.length > 0 && (
        <section aria-labelledby={SEE_ALSO_ID}>
          <FooterHeading id={SEE_ALSO_ID}>Véase también</FooterHeading>
          <ul className="grid gap-x-6 sm:grid-cols-2">
            {related.map((a) => (
              <li key={a.slug} className="border-b">
                <ArticleLink article={a} withSummary />
              </li>
            ))}
          </ul>
        </section>
      )}

      {sources.length > 0 && (
        <section aria-labelledby={CITED_ID}>
          <FooterHeading id={CITED_ID}>Fuentes citadas</FooterHeading>
          <ol className="ml-6 list-decimal space-y-1 text-[13px] leading-snug marker:text-muted-foreground">
            {sources.map((source) => (
              <li key={source.href} className="pl-1">
                <a
                  href={source.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline rounded-sm underline underline-offset-2 focus-ring hover:text-foreground max-md:inline-block max-md:min-h-10 max-md:py-2.5"
                >
                  {source.label}
                </a>{' '}
                {!source.label.toLowerCase().includes(source.host.split('.')[0]) && (
                  <span className="text-muted-foreground max-md:hidden">· {source.host}</span>
                )}
              </li>
            ))}
          </ol>
        </section>
      )}

      <div className="space-y-3 rounded-md border bg-muted/40 px-4 py-3 text-[13px]">
        <div>
          <span className="text-muted-foreground">Categoría: </span>
          <CrumbLink href={`/wiki#${article.section}`} onGo={() => navigateTo(null, `#${article.section}`)}>
            <span className="font-medium underline">{SECTION_LABELS[article.section]}</span>
          </CrumbLink>
        </div>
        {siblings.length > 0 && (
          <div>
            <div className="text-muted-foreground">Más en esta categoría</div>
            <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5">
              {siblings.map((a) => (
                <li key={a.slug}>
                  <CrumbLink href={wikiPath(a.slug)} onGo={() => navigateTo(a.slug)}>
                    <span className="underline">{a.title}</span>
                  </CrumbLink>
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-x-3 border-t pt-2 text-[12px] text-muted-foreground">
          <span>
            Wiki contribuido, no oficial. Actualizado el{' '}
            <span className="whitespace-nowrap">{readableDate(article.updated)}</span>.
          </span>
          <CrumbLink href={`${wikiPath('contacto')}#licencia`} onGo={() => navigateTo('contacto', '#licencia')}>
            <span className="underline">Texto CC BY 4.0</span>
          </CrumbLink>
          <CrumbLink href={wikiPath('contacto')} onGo={() => navigateTo('contacto')}>
            <span className="underline">Contacto</span>
          </CrumbLink>
          <EditLink slug={article.slug} />
        </div>
      </div>
    </footer>
  );
}

/** Fila que lleva a un artículo: título y, si se pide, su resumen. */
export function ArticleLink({ article, withSummary = false }: { article: ArticleMeta; withSummary?: boolean }) {
  const pictogram = ARTICLE_PICTOGRAM[article.slug];
  return (
    <a
      href={wikiPath(article.slug)}
      onClick={(event) => followWikiLink(event, () => navigateTo(article.slug))}
      className="group block rounded-sm py-2.5 focus-ring"
    >
      <span className="flex items-baseline gap-1.5 text-[15px] font-medium leading-snug">
        {pictogram && <Pictogram kind={pictogram} className="size-3.5 shrink-0 translate-y-0.5 text-muted-foreground" />}
        <span className="group-hover:underline">{article.title}</span>
      </span>
      {withSummary && (
        <span className="mt-0.5 line-clamp-2 block text-[13px] leading-snug text-muted-foreground">{article.summary}</span>
      )}
    </a>
  );
}
