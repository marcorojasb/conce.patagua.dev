// Página de un artículo del wiki: las migas (wiki › categoría), el título en
// la letra angosta de la marca, una línea con la fecha, «Editar» e
// «Historial», el artículo, y al pie «Véase también», «Referencias»,
// «Enlaces externos» y la caja de su categoría. La tabla de contenidos
// («Contenido») va a la derecha desde xl.
//
// La tabla de contenidos y las citas se leen del artículo ya dibujado: cada
// título de sección lleva `data-toc` (Section, NewsPulse, CollapsibleSection)
// y cada fuente `data-source` (SourceLink, y la llamada numerada de Sources).
// Así un artículo nuevo las tiene sin escribir nada aparte.

import { Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ArrowUp, ChevronRight, History, Pencil } from 'lucide-react';
import { Pictogram } from '@/components/brand/pictogram';
import { PlacePair } from '@/components/place-pair';
import { Notice } from '@/components/ui/notice';
import { cn } from '@/lib/utils';
import { ArticleTitle, readableDate } from './article-context';
import { ARTICLE_PICTOGRAM } from './article-pictograms';
import { articlesIn, SECTION_LABELS, SECTIONS, type ArticleMeta } from './articles';
import { Citations, readCitations, type CitationIndex, type CitedSource } from './citations';
import { categorySlug, followArticleLinks, followWikiLink, navigateTo, replaceHash, wikiPath } from './navigation';
import { relatedArticles } from './related';
import { FooterSection } from './wiki-section';

export const REPO_BASE = 'https://github.com/marcorojasb/conce.patagua.dev';

interface OutlineItem {
  id: string;
  title: string;
}

const SEE_ALSO_ID = 'vease-tambien';
const REFERENCES_ID = 'referencias';
const EXTERNAL_ID = 'enlaces-externos';

const LINK = 'rounded-sm underline-offset-2 focus-ring hover:underline';

export function ArticlePage({ article, scroller }: { article: ArticleMeta; scroller: () => HTMLElement | null }) {
  const bodyRef = useRef<HTMLDivElement>(null);
  const [outline, setOutline] = useState<OutlineItem[]>([]);
  const [cited, setCited] = useState<CitedSource[]>([]);
  const [external, setExternal] = useState<CitedSource[]>([]);
  const related = relatedArticles(article.slug);
  // La llamada que se tocó, para volver a ella desde su referencia.
  const lastCite = useRef<HTMLElement | null>(null);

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
    const sources = readCitations(body);
    setCited(sources.cited);
    setExternal(sources.external);
    // Un enlace con ancla (/wiki/biotren#tarifas-vigentes-2026) baja a esa sección.
    const hash = decodeURIComponent(window.location.hash.slice(1));
    if (hash) requestAnimationFrame(() => goToSection(hash));
  }, []);

  const citations = useMemo<CitationIndex>(() => {
    const numbers = new Map(cited.map((source, i) => [source.href, i + 1]));
    return {
      numberOf: (href) => numbers.get(absoluteHref(href)) ?? null,
      open: (n, from) => {
        lastCite.current = from;
        flashTo(`ref-${n}`, 'center');
      },
    };
  }, [cited]);

  const backToCite = useCallback((n: number) => {
    const from = lastCite.current;
    const target = from?.isConnected && from.dataset.citeN === String(n) ? from : document.querySelector<HTMLElement>(`[data-cite-n="${n}"]`);
    if (!target) return;
    target.closest('details')?.setAttribute('open', '');
    requestAnimationFrame(() => {
      target.scrollIntoView({ block: 'center', behavior: smoothness() });
      target.focus({ preventScroll: true });
    });
  }, []);

  const fullOutline = [
    ...outline,
    ...(related.length > 0 ? [{ id: SEE_ALSO_ID, title: 'Véase también' }] : []),
    ...(cited.length > 0 ? [{ id: REFERENCES_ID, title: 'Referencias' }] : []),
    ...(external.length > 0 ? [{ id: EXTERNAL_ID, title: 'Enlaces externos' }] : []),
  ];
  const active = useActiveSection(fullOutline, scroller);

  return (
    <div
      className={cn(
        'mx-auto w-full max-w-[1140px] px-4 pb-16 pt-4 md:px-8 md:pt-6',
        article.wide
          ? '2xl:grid 2xl:grid-cols-[minmax(0,1fr)_220px] 2xl:gap-10'
          : 'xl:grid xl:grid-cols-[minmax(0,1fr)_220px] xl:gap-10',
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
            <Citations value={citations}>
              <Suspense fallback={<Notice>Cargando contenido…</Notice>}>
                <article.Component />
                <ContentReady onReady={onContentReady} />
              </Suspense>
            </Citations>
          </ArticleTitle>
        </div>
        <ArticleFooter article={article} related={related} cited={cited} external={external} onBack={backToCite} />
      </article>
      {fullOutline.length > 2 && (
        <aside aria-label="Contenido" className={cn('hidden', article.wide ? '2xl:block' : 'xl:block')}>
          <div className="sticky top-6 max-h-[calc(100dvh-9rem)] overflow-y-auto overscroll-contain pb-4">
            <div className="mb-2 text-[13px] font-semibold text-muted-foreground">Contenido</div>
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

function absoluteHref(href: string): string {
  try {
    return new URL(href, window.location.href).href;
  } catch {
    return href;
  }
}

function smoothness(): ScrollBehavior {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
}

/** Lleva a un elemento (abriendo la sección plegada que lo tiene) y lo marca un momento. */
function flashTo(id: string, block: ScrollLogicalPosition): void {
  const el = document.getElementById(id);
  if (!el) return;
  el.closest('details')?.setAttribute('open', '');
  requestAnimationFrame(() => {
    el.scrollIntoView({ block, behavior: smoothness() });
    el.setAttribute('data-highlight', '');
    window.setTimeout(() => el.removeAttribute('data-highlight'), 1600);
  });
}

/** Abre la sección (si está plegada), la lleva arriba y deja su ancla en la dirección. */
export function goToSection(id: string): void {
  const el = document.getElementById(id);
  if (!el) return;
  if (el instanceof HTMLDetailsElement) el.open = true;
  else el.closest('details')?.setAttribute('open', '');
  el.scrollIntoView({ block: 'start', behavior: smoothness() });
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
    <ol className="space-y-0.5 text-[13px] leading-snug">
      {items.map((item) => (
        <li key={item.id}>
          <a
            href={`#${item.id}`}
            onClick={(event) => followWikiLink(event, () => onPick(item.id))}
            aria-current={item.id === active ? 'location' : undefined}
            className={cn(
              '-ml-px block border-l-2 py-1 pl-2.5 pr-1 focus-ring max-md:py-2.5',
              item.id === active
                ? 'border-foreground font-semibold text-foreground'
                : 'border-transparent text-muted-foreground hover:text-foreground',
            )}
          >
            {item.title}
          </a>
        </li>
      ))}
    </ol>
  );
}

/**
 * Entre md y xl (2xl en un artículo ancho) no hay columna para la tabla: va
 * plegada, bajo el título. En el teléfono no va: cada sección ya está plegada
 * bajo su título, como en la versión móvil de un wiki.
 */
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
    <details className={cn('wiki-box group mb-6 hidden md:block', wide ? '2xl:hidden' : 'xl:hidden')}>
      <summary className="flex min-h-10 cursor-pointer list-none items-center gap-2 rounded-lg px-3 text-[14px] font-semibold focus-ring marker:content-none [&::-webkit-details-marker]:hidden">
        <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-90" aria-hidden />
        Contenido
        <span className="font-normal text-muted-foreground">· {items.length} secciones</span>
      </summary>
      <nav aria-label="Contenido del artículo" className="border-t border-[hsl(var(--wiki-border)/0.6)] px-3 py-2">
        <ContentsList items={items} active={active} onPick={onPick} />
      </nav>
    </details>
  );
}

function ArticleHeader({ article }: { article: ArticleMeta }) {
  const category = categorySlug(article.section);
  return (
    <header className="mb-6">
      <nav aria-label="Migas de pan" className="text-[13px] text-muted-foreground">
        <ol className="flex flex-wrap items-center gap-x-1.5">
          <li>
            <CrumbLink href="/wiki" onGo={() => navigateTo(null)}>
              Wiki
            </CrumbLink>
          </li>
          <li aria-hidden className="text-muted-foreground/70">
            ›
          </li>
          <li>
            <CrumbLink href={wikiPath(category)} onGo={() => navigateTo(category)}>
              {SECTION_LABELS[article.section]}
            </CrumbLink>
          </li>
        </ol>
      </nav>
      <h1 className="wiki-title mt-1">
        <PlacePair>{article.title}</PlacePair>
      </h1>
      {/* La fecha y lo que se hace con la página, en una fila (dos renglones si no cabe). */}
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-muted-foreground">
        <span className="whitespace-nowrap">Actualizado el {readableDate(article.updated)}</span>
        <a
          href={`${REPO_BASE}/edit/main/src/wiki/articles/${article.slug}.tsx`}
          target="_blank"
          rel="noopener noreferrer"
          className={PAGE_TOOL}
        >
          <Pencil className="size-3.5" aria-hidden />
          Editar
        </a>
        <a
          href={`${REPO_BASE}/commits/main/src/wiki/articles/${article.slug}.tsx`}
          target="_blank"
          rel="noopener noreferrer"
          className={PAGE_TOOL}
        >
          <History className="size-3.5" aria-hidden />
          Historial
        </a>
      </div>
    </header>
  );
}

/** «Editar» e «Historial» junto a la fecha: texto gris con su ícono, como las herramientas de una ficha. */
const PAGE_TOOL = 'inline-flex min-h-10 items-center gap-1 rounded-sm hover:text-foreground focus-ring md:min-h-0';

/** Un paso de las migas: gris, subrayado al pasar encima. */
export function CrumbLink({ href, onGo, children }: { href: string; onGo: () => void; children: ReactNode }) {
  return (
    <a
      href={href}
      onClick={(event) => followWikiLink(event, onGo)}
      className="inline-flex min-h-10 items-center rounded-sm underline-offset-2 hover:text-foreground hover:underline focus-ring md:min-h-0"
    >
      {children}
    </a>
  );
}

function ArticleFooter({
  article,
  related,
  cited,
  external,
  onBack,
}: {
  article: ArticleMeta;
  related: ArticleMeta[];
  cited: CitedSource[];
  external: CitedSource[];
  onBack: (n: number) => void;
}) {
  return (
    <footer className="wiki-footer clear-both mt-10 space-y-8">
      {related.length > 0 && (
        <FooterSection id={SEE_ALSO_ID} title="Véase también">
          <ul className="ml-5 list-disc gap-x-8 marker:text-muted-foreground sm:columns-2">
            {related.map((a) => (
              <li key={a.slug} className="break-inside-avoid py-0.5 coarse:py-1.5">
                <InlineLink href={wikiPath(a.slug)} onGo={() => navigateTo(a.slug)}>
                  {a.title}
                </InlineLink>
              </li>
            ))}
          </ul>
        </FooterSection>
      )}

      {cited.length > 0 && (
        <FooterSection id={REFERENCES_ID} title="Referencias">
          <ol className={cn('ml-7 list-decimal gap-x-8 text-[13px] leading-snug marker:text-muted-foreground', cited.length > 8 && 'lg:columns-2')}>
            {cited.map((source, i) => (
              <li key={source.href} id={`ref-${i + 1}`} className="wiki-ref break-inside-avoid scroll-mt-4 py-0.5 pl-1 coarse:py-1.5">
                <button
                  type="button"
                  onClick={() => onBack(i + 1)}
                  aria-label={`Volver a la llamada ${i + 1}`}
                  className="wiki-link mr-1 inline-flex size-5 items-center justify-center rounded-sm align-[-0.2em] focus-ring"
                >
                  <ArrowUp className="size-3" aria-hidden />
                </button>
                <SourceEntry source={source} />
              </li>
            ))}
          </ol>
        </FooterSection>
      )}

      {external.length > 0 && (
        <FooterSection id={EXTERNAL_ID} title="Enlaces externos">
          <ul className="ml-5 list-disc text-[13px] leading-snug marker:text-muted-foreground">
            {external.map((source) => (
              <li key={source.href} className="py-0.5 coarse:py-1.5">
                <SourceEntry source={source} />
              </li>
            ))}
          </ul>
        </FooterSection>
      )}

      <CategoryNavbox article={article} />

      <p className="text-[12px] leading-relaxed text-muted-foreground">
        Esta página se editó por última vez el <span className="whitespace-nowrap">{readableDate(article.updated)}</span>. El texto
        está disponible bajo la licencia{' '}
        <InlineLink href={`${wikiPath('contacto')}#licencia`} onGo={() => navigateTo('contacto', '#licencia')}>
          CC BY 4.0
        </InlineLink>
        ; wiki contribuido, no oficial.{' '}
        <InlineLink href={wikiPath('contacto')} onGo={() => navigateTo('contacto')}>
          Contacto
        </InlineLink>
        {' · '}
        <a
          href={`${REPO_BASE}/edit/main/src/wiki/articles/${article.slug}.tsx`}
          target="_blank"
          rel="noopener noreferrer"
          className={cn(LINK, 'wiki-link')}
        >
          Editar en GitHub
        </a>
      </p>
    </footer>
  );
}

/** Enlace a una página del wiki dentro de un texto (tarjeta de la categoría, «Véase también», pie). */
export function InlineLink({ href, onGo, children }: { href: string; onGo: () => void; children: ReactNode }) {
  return (
    <a href={href} onClick={(event) => followWikiLink(event, onGo)} className={cn(LINK, 'wiki-link')}>
      {children}
    </a>
  );
}

/** Una fuente al pie: su nombre como enlace y, si el nombre no lo dice, el sitio. */
function SourceEntry({ source }: { source: CitedSource }) {
  return (
    <>
      <a
        href={source.href}
        target="_blank"
        rel="noopener noreferrer"
        className="wiki-link inline rounded-sm focus-ring max-md:inline-block max-md:min-h-10 max-md:py-2.5"
      >
        {source.label}
      </a>{' '}
      {!source.label.toLowerCase().includes(source.host.split('.')[0]) && (
        <span className="text-muted-foreground max-md:hidden">· {source.host}</span>
      )}
    </>
  );
}

/**
 * La caja de la categoría al pie, una tarjeta como las del sitio: el nombre
 * de la categoría (lleva a su página), sus artículos en una fila (el que se
 * lee, sin enlace y en negrita) y las demás categorías debajo.
 */
function CategoryNavbox({ article }: { article: ArticleMeta }) {
  const siblings = articlesIn(article.section);
  const category = categorySlug(article.section);
  return (
    <nav aria-label={`Artículos de ${SECTION_LABELS[article.section]}`} className="wiki-box overflow-hidden text-[13px]">
      <p className="wiki-heading border-b px-3 py-2 text-[16px]">
        <InlineLink href={wikiPath(category)} onGo={() => navigateTo(category)}>
          {SECTION_LABELS[article.section]}
        </InlineLink>
      </p>
      <NavboxRow label="Artículos">
        {siblings.map((a, i) => (
          <span key={a.slug}>
            {i > 0 && <NavboxDot />}
            {a.slug === article.slug ? (
              <strong className="font-semibold" aria-current="page">
                {a.navTitle ?? a.title}
              </strong>
            ) : (
              <InlineLink href={wikiPath(a.slug)} onGo={() => navigateTo(a.slug)}>
                {a.navTitle ?? a.title}
              </InlineLink>
            )}
          </span>
        ))}
      </NavboxRow>
      <NavboxRow label="Otras categorías">
        {SECTIONS.filter((s) => s.id !== article.section).map((s, i) => (
          <span key={s.id}>
            {i > 0 && <NavboxDot />}
            <InlineLink href={wikiPath(categorySlug(s.id))} onGo={() => navigateTo(categorySlug(s.id))}>
              {s.label}
            </InlineLink>
          </span>
        ))}
      </NavboxRow>
    </nav>
  );
}

export function NavboxDot() {
  return (
    <span aria-hidden className="px-1.5 text-muted-foreground">
      ·
    </span>
  );
}

/** Una fila de la caja: el rótulo en gris y los enlaces en un párrafo (enlaces de texto, sin la zona de 44 px). */
export function NavboxRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-x-4 px-3 py-2 sm:grid-cols-[8.5rem_1fr] [&+&]:border-t">
      <div className="font-medium text-muted-foreground">{label}</div>
      <p className="leading-relaxed">{children}</p>
    </div>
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
