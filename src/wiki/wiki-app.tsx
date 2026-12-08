// Wiki app, entry point for /wiki and /wiki/{slug}. Same DOM root as the
// visor, swapped at main.tsx based on location.pathname so we don't need
// a routing library yet. State changes via history.pushState; back/forward
// works because we listen to popstate.

import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type MouseEvent, type ReactNode } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { ArrowLeft, List, X } from 'lucide-react';
import { Pictogram } from '@/components/brand/pictogram';
import { AppHeader } from '@/components/header';
import { Button } from '@/components/ui/button';
import { buttonVariants } from '@/components/ui/button-variants';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Tooltip } from '@/components/ui/tooltip';
import { useTheme } from '@/hooks/use-theme';
import { cn } from '@/lib/utils';
import { ArticlePage, REPO_BASE } from './article-page';
import { ARTICLE_PICTOGRAM } from './article-pictograms';
import { ARTICLES, articlesIn, findArticle, SECTIONS } from './articles';
import { followWikiLink, getSlugFromPath, isPlainClick, navigateTo, wikiDepth, wikiPath } from './navigation';
import { WikiHome } from './wiki-home';
import { WikiNotFound } from './wiki-not-found';
import { WikiSearch } from './wiki-search';

const WIKI_TITLE = 'Wiki — conce.patagua.dev';

// Si se llegó desde el visor (misma web, fuera de /wiki), la flecha vuelve a
// esa misma entrada del historial, con la ficha que estaba abierta, aunque se
// hayan leído otros artículos entremedio; si no (enlace directo al wiki), es
// un enlace normal al visor.
function backToVisor(event: MouseEvent<HTMLAnchorElement>): void {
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

export default function WikiApp() {
  const [theme, toggleTheme] = useTheme();
  const slug = useSyncExternalStore(subscribeToHistory, getCurrentSlug, getCurrentSlug);

  const article = slug ? findArticle(slug) : null;

  // El wiki se abre con una carga completa desde el visor: no hay título anterior que devolver.
  const title = article ? `${article.title} · ${WIKI_TITLE}` : slug ? `No encontramos esta página · ${WIKI_TITLE}` : WIKI_TITLE;
  useEffect(() => {
    document.title = title;
  }, [title]);

  const mainRef = useRef<HTMLDivElement>(null);
  const scroller = useCallback(
    () => mainRef.current?.querySelector<HTMLElement>('[data-radix-scroll-area-viewport]') ?? null,
    [],
  );
  useScrollOnNavigate(slug, scroller);

  return (
    <div className="flex h-full w-full flex-col bg-background text-foreground">
      <AppHeader
        leading={
          <Tooltip content="Volver al visor" side="bottom">
            <a
              href="/"
              onClick={backToVisor}
              className={cn(buttonVariants({ variant: 'ghost', size: 'icon' }), 'shrink-0')}
              aria-label="Volver al visor"
            >
              <ArrowLeft className="size-[18px]" />
            </a>
          </Tooltip>
        }
        title="conce.patagua.dev/wiki"
        phoneTitle="Wiki"
        subtitle="Conocimiento contribuido sobre el transporte y la planificación del Gran Concepción"
        repoUrl={`${REPO_BASE}/tree/main/src/wiki/articles`}
        repoLabel="Repositorio del wiki"
        repoHiddenOnPhone
        theme={theme}
        onToggleTheme={toggleTheme}
      >
        <IndexSheet slug={slug} />
      </AppHeader>

      <div className="relative flex min-h-0 flex-1">
        <aside className="hidden w-[272px] shrink-0 border-r md:flex md:flex-col">
          <ScrollArea className="flex-1">
            <div className="p-3">
              <WikiSearch onSelect={(next) => navigateTo(next)}>
                <WikiNav slug={slug} onSelect={(next, hash) => navigateTo(next, hash)} />
              </WikiSearch>
            </div>
          </ScrollArea>
        </aside>

        <main ref={mainRef} className="relative min-w-0 flex-1">
          <ScrollArea className="h-full">
            {article ? (
              <ArticlePage key={article.slug} article={article} scroller={scroller} />
            ) : slug ? (
              <WikiNotFound key={slug} slug={slug} />
            ) : (
              <WikiHome />
            )}
          </ScrollArea>
        </main>
      </div>
    </div>
  );
}

/** Otro artículo parte arriba (si trae ancla, la página la busca al cargar). */
function useScrollOnNavigate(slug: string | null, scroller: () => HTMLElement | null): void {
  useEffect(() => {
    const viewport = scroller();
    if (viewport && !window.location.hash) viewport.scrollTop = 0;
  }, [slug, scroller]);
}

function subscribeToHistory(onStoreChange: () => void): () => void {
  window.addEventListener('popstate', onStoreChange);
  return () => window.removeEventListener('popstate', onStoreChange);
}

function getCurrentSlug(): string | null {
  return getSlugFromPath(window.location.pathname);
}

/** Un artículo cualquiera que no sea el que se está leyendo. */
function randomArticle(current: string | null): string {
  const others = ARTICLES.filter((a) => a.slug !== current);
  return others[Math.floor(Math.random() * others.length)].slug;
}

function WikiNav({
  slug,
  onSelect,
}: {
  slug: string | null;
  onSelect: (slug: string | null, hash?: string) => void;
}) {
  return (
    <nav aria-label="Índice del wiki" className="mt-3 space-y-4">
      <ul className="space-y-px">
        <li>
          <NavLink target={null} current={slug === null} onSelect={onSelect}>
            Portada
          </NavLink>
        </li>
        <li>
          <a
            href="/wiki#cambios-recientes"
            onClick={(event) => followWikiLink(event, () => onSelect(null, '#cambios-recientes'))}
            className={NAV_LINK}
          >
            Cambios recientes
          </a>
        </li>
        <li>
          <button type="button" onClick={() => onSelect(randomArticle(slug))} className={cn(NAV_LINK, 'w-full text-left')}>
            Artículo al azar
          </button>
        </li>
      </ul>
      {SECTIONS.map((section) => {
        const items = articlesIn(section.id);
        if (items.length === 0) return null;
        return (
          <div key={section.id}>
            <div className="px-3 pb-1 text-[12px] font-semibold text-muted-foreground">{section.label}</div>
            <ul className="space-y-px">
              {items.map((a) => (
                <li key={a.slug}>
                  <NavLink target={a.slug} current={a.slug === slug} onSelect={onSelect}>
                    <ArticleTitleWithPictogram slug={a.slug} title={a.title} />
                  </NavLink>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </nav>
  );
}

const NAV_LINK =
  'block rounded-md px-3 py-2.5 text-[14px] leading-snug transition-colors focus-ring hover:bg-accent/50 md:py-1.5 md:text-[13px]';

/** Enlace real: se abre en otra pestaña con el menú o un modificador. */
/** Título de un artículo en el índice, con el pictograma de su medio si lo tiene. */
function ArticleTitleWithPictogram({ slug, title }: { slug: string; title: string }) {
  const pictogram = ARTICLE_PICTOGRAM[slug];
  if (!pictogram) return title;
  return (
    <span className="flex items-baseline gap-1.5">
      <Pictogram kind={pictogram} className="size-3.5 shrink-0 translate-y-0.5 text-muted-foreground" />
      <span>{title}</span>
    </span>
  );
}

function NavLink({
  target,
  current,
  onSelect,
  children,
}: {
  target: string | null;
  current: boolean;
  onSelect: (slug: string | null) => void;
  children: ReactNode;
}) {
  return (
    <a
      href={wikiPath(target)}
      onClick={(event) => followWikiLink(event, () => onSelect(target))}
      className={cn(NAV_LINK, current && 'bg-accent font-medium text-accent-foreground hover:bg-accent')}
      aria-current={current ? 'page' : undefined}
    >
      {children}
    </a>
  );
}

/**
 * Bajo md el índice lateral no cabe: el mismo, en una hoja desde abajo.
 * Abrirlo no toca el historial; elegir un artículo la cierra y, como toda
 * hoja de Radix, Escape devuelve el foco al botón.
 */
function IndexSheet({ slug }: { slug: string | null }) {
  // La hoja vale para el artículo sobre el que se abrió: Atrás (el gesto de
  // Android) cambia el de abajo y la cierra, en vez de dejarla sobre otro.
  const here = wikiPath(slug);
  const [openOn, setOpenOn] = useState<string | null>(null);
  if (openOn !== null && openOn !== here) setOpenOn(null);
  const listRef = useRef<HTMLDivElement>(null);
  return (
    <Dialog open={openOn === here} onOpenChange={(next) => setOpenOn(next ? here : null)}>
      <DialogPrimitive.Trigger asChild>
        <Button variant="ghost" size="sm" className="shrink-0 gap-1.5 px-2.5 text-[13px] md:hidden">
          <List className="size-4" aria-hidden />
          Índice
        </Button>
      </DialogPrimitive.Trigger>
      <DialogContent
        aria-describedby={undefined}
        onOpenAutoFocus={() => {
          // Abre en el artículo que se está leyendo, no al principio de la lista.
          const list = listRef.current;
          const current = list?.querySelector('[aria-current="page"]');
          if (list && current) {
            list.scrollTop = current.getBoundingClientRect().top - list.getBoundingClientRect().top - list.clientHeight / 3;
          }
        }}
        className="bottom-0 left-0 top-auto flex max-h-[85dvh] max-w-none translate-x-0 flex-col rounded-b-none pb-[env(safe-area-inset-bottom)] data-[state=closed]:slide-out-to-bottom-8 data-[state=open]:slide-in-from-bottom-8"
      >
        <div className="flex shrink-0 items-center justify-between gap-2 border-b py-1.5 pl-4 pr-2">
          <DialogTitle className="text-[15px] font-semibold">Índice del wiki</DialogTitle>
          <DialogPrimitive.Close asChild>
            <Button variant="ghost" size="icon" aria-label="Cerrar índice">
              <X className="size-[18px]" />
            </Button>
          </DialogPrimitive.Close>
        </div>
        <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3">
          <WikiSearch
            onSelect={(next) => {
              setOpenOn(null);
              navigateTo(next);
            }}
          >
            <WikiNav
              slug={slug}
              onSelect={(next, hash) => {
                setOpenOn(null);
                navigateTo(next, hash);
              }}
            />
          </WikiSearch>
        </div>
      </DialogContent>
    </Dialog>
  );
}
