// Wiki app, entry point for /wiki and /wiki/{slug}. Same DOM root as the
// visor, swapped at main.tsx based on location.pathname so we don't need
// a routing library yet. State changes via history.pushState; back/forward
// works because we listen to popstate.
//
// El índice (wiki-index.tsx) va como la barra de recorridos del visor: desde
// lg acoplado a la izquierda, y el botón de la cabecera (en el mismo lugar que
// el de la barra en el visor) lo oculta o lo muestra; antes de lg, ese botón
// lo abre en un panel que entra desde la izquierda, sobre el artículo, que así
// usa todo el ancho, y la lupa de la cabecera lo abre con el foco en el
// buscador, como la del visor abre el suyo.

import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type RefObject } from 'react';
import { flushSync } from 'react-dom';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { ArrowLeft, PanelLeft, Search, X } from 'lucide-react';
import { AppHeader } from '@/components/header';
import { Button } from '@/components/ui/button';
import { buttonVariants } from '@/components/ui/button-variants';
import { Dialog, DialogOverlay } from '@/components/ui/dialog';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Tooltip } from '@/components/ui/tooltip';
import { useMediaQuery } from '@/hooks/use-media-query';
import { useTheme } from '@/hooks/use-theme';
import { LG_QUERY } from '@/lib/breakpoints';
import { cn } from '@/lib/utils';
import { ArticlePage } from './article-page';
import { findArticle, SECTION_LABELS } from './articles';
import { backToVisor, categoryOfSlug, getSlugFromPath, navigateTo, RECENT_CHANGES_SLUG, wikiPath } from './navigation';
import { WikiHome } from './wiki-home';
import { INDEX_LABEL, WikiIndex, type SectionId } from './wiki-index';
import { WikiNotFound } from './wiki-not-found';
import { CategoryPage, RecentChangesPage } from './wiki-pages';

const WIKI_TITLE = 'Wiki — conce.patagua.dev';
const INDEX_ID = 'indice-del-wiki';

export default function WikiApp() {
  const [theme, toggleTheme] = useTheme();
  const slug = useSyncExternalStore(subscribeToHistory, getCurrentSlug, getCurrentSlug);

  const article = slug ? findArticle(slug) : null;
  // Las páginas que no son artículos: la de una categoría que existe y «Cambios recientes».
  const categoryId = categoryOfSlug(slug);
  const category = categoryId !== null && Object.hasOwn(SECTION_LABELS, categoryId) ? (categoryId as SectionId) : null;
  const recentChanges = slug === RECENT_CHANGES_SLUG;
  const pageTitle = article
    ? article.title
    : category
      ? `Categoría: ${SECTION_LABELS[category]}`
      : recentChanges
        ? 'Cambios recientes'
        : slug
          ? 'No encontramos esta página'
          : null;

  // El wiki se abre con una carga completa desde el visor: no hay título anterior que devolver.
  const title = pageTitle ? `${pageTitle} · ${WIKI_TITLE}` : WIKI_TITLE;
  useEffect(() => {
    document.title = title;
  }, [title]);

  const mainRef = useRef<HTMLDivElement>(null);
  const scroller = useCallback(
    () => mainRef.current?.querySelector<HTMLElement>('[data-radix-scroll-area-viewport]') ?? null,
    [],
  );
  useScrollOnNavigate(slug, scroller);

  // Desde lg, el índice acoplado; el botón de la cabecera lo oculta y lo muestra (en memoria, como la barra del visor).
  const wide = useMediaQuery(LG_QUERY, true);
  const [docked, setDocked] = useState(true);
  // Antes de lg, el panel del índice vale para la página sobre la que se abrió:
  // Atrás (el gesto de Android) cambia la de abajo y lo cierra, en vez de
  // dejarlo sobre otra. Al llegar a lg (una tableta que se gira) también se
  // cierra: queda el índice acoplado.
  const here = wikiPath(slug);
  const [drawerOn, setDrawerOn] = useState<string | null>(null);
  if (drawerOn !== null && (drawerOn !== here || wide)) setDrawerOn(null);
  const drawerOpen = drawerOn === here && !wide;

  // Categorías abiertas, las mismas en la barra y en el panel: la del artículo
  // que se lee se abre sola al llegar a él; las demás, como las dejó la persona.
  // En la página de una categoría, esa categoría.
  const pageSection = article?.section ?? category;
  const [openSections, setOpenSections] = useState<ReadonlySet<SectionId>>(() => new Set(pageSection ? [pageSection] : []));
  const [sectionsFor, setSectionsFor] = useState(slug);
  if (sectionsFor !== slug) {
    setSectionsFor(slug);
    if (pageSection && !openSections.has(pageSection)) setOpenSections(new Set([...openSections, pageSection]));
  }
  const toggleSection = useCallback(
    (id: SectionId) =>
      setOpenSections((current) => {
        const next = new Set(current);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      }),
    [],
  );

  // ⌘K / Ctrl K, como el buscador del visor: lleva al buscador del índice (y lo abre si estaba oculto).
  // Antes de lg lo mismo hace la lupa de la cabecera: abre el panel con el foco en el buscador, y al
  // cerrarlo el foco vuelve a donde estaba (abierto con su botón, Radix lo devuelve a ese botón).
  const dockedSearchRef = useRef<HTMLInputElement>(null);
  const drawerSearchRef = useRef<HTMLInputElement>(null);
  const drawerSearch = useRef(false);
  const drawerReturn = useRef<HTMLElement | null>(null);
  const searchInDrawer = useCallback(
    (returnTo: HTMLElement | null) => {
      drawerSearch.current = true;
      drawerReturn.current = returnTo;
      setDrawerOn(here);
    },
    [here],
  );
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'k') return;
      event.preventDefault();
      if (wide) {
        flushSync(() => setDocked(true));
        dockedSearchRef.current?.focus();
      } else if (drawerOpen) {
        drawerSearchRef.current?.focus();
      } else {
        searchInDrawer(document.activeElement instanceof HTMLElement ? document.activeElement : null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawerOpen, searchInDrawer, wide]);

  return (
    <div className="flex h-full w-full flex-col bg-background text-foreground">
      <AppHeader
        leading={
          <>
            <Tooltip content={docked ? 'Ocultar el índice' : 'Mostrar el índice'} side="bottom">
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setDocked((open) => !open)}
                aria-label={INDEX_LABEL}
                aria-expanded={docked}
                aria-controls={INDEX_ID}
                className="shrink-0 max-lg:hidden"
              >
                <PanelLeft className="size-[18px]" />
              </Button>
            </Tooltip>
            <IndexDrawer
              open={drawerOpen}
              onOpenChange={(next) => setDrawerOn(next ? here : null)}
              searchRef={drawerSearchRef}
              focusSearch={drawerSearch}
              returnFocus={drawerReturn}
              slug={slug}
              openSections={openSections}
              onToggleSection={toggleSection}
            />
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
          </>
        }
        title="conce.patagua.dev/wiki"
        phoneTitle="Wiki"
        subtitle="Wiki del Gran Concepción"
        theme={theme}
        onToggleTheme={toggleTheme}
      >
        <Tooltip content="Buscar en el wiki" side="bottom">
          <Button
            variant="ghost"
            size="icon"
            onClick={(event) => searchInDrawer(event.currentTarget)}
            aria-label="Buscar en el wiki"
            className="shrink-0 lg:hidden"
          >
            <Search className="size-[18px]" />
          </Button>
        </Tooltip>
      </AppHeader>

      <div className="relative flex min-h-0 flex-1">
        <div
          id={INDEX_ID}
          className={cn(
            'hidden shrink-0 overflow-hidden border-r transition-[width] duration-200 ease-out motion-reduce:transition-none lg:block',
            docked ? 'w-[288px]' : 'w-0 border-r-0',
          )}
        >
          {/* Oculto, fuera del orden del tabulador y del lector. */}
          <div className={cn('h-full w-[288px]', !docked && 'invisible')}>
            <WikiIndex
              slug={slug}
              openSections={openSections}
              onToggleSection={toggleSection}
              onNavigate={(next, hash) => navigateTo(next, hash)}
              searchRef={dockedSearchRef}
              shortcut
            />
          </div>
        </div>

        <main ref={mainRef} className="relative min-w-0 flex-1">
          <ScrollArea className="h-full">
            {article ? (
              <ArticlePage key={article.slug} article={article} scroller={scroller} />
            ) : category ? (
              <CategoryPage key={category} id={category} />
            ) : recentChanges ? (
              <RecentChangesPage />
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

/**
 * Antes de lg el índice no cabe al lado del artículo: el mismo, en un panel
 * que entra desde la izquierda, como la barra del visor en el teléfono.
 * Abrirlo no toca el historial; elegir un artículo lo cierra y, como todo
 * diálogo de Radix, Escape devuelve el foco al botón. Abre con el foco en la
 * «×» (no en el buscador, que en el teléfono sacaría el teclado), salvo con
 * ⌘K / Ctrl K.
 */
function IndexDrawer({
  open,
  onOpenChange,
  searchRef,
  focusSearch,
  returnFocus,
  slug,
  openSections,
  onToggleSection,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  searchRef: RefObject<HTMLInputElement | null>;
  /** Lo abrió el atajo o la lupa de la cabecera: el foco va al campo. */
  focusSearch: { current: boolean };
  /** Adónde vuelve el foco al cerrar si no lo abrió su botón. */
  returnFocus: { current: HTMLElement | null };
  slug: string | null;
  openSections: ReadonlySet<SectionId>;
  onToggleSection: (id: SectionId) => void;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Trigger asChild>
        <Button variant="ghost" size="icon" aria-label={INDEX_LABEL} className="shrink-0 lg:hidden">
          <PanelLeft className="size-[18px]" />
        </Button>
      </DialogPrimitive.Trigger>
      <DialogPrimitive.Portal>
        <DialogOverlay />
        {/* Radix no marca aria-modal; la guarda de Escape de la navegación lo reconoce por ese atributo. */}
        <DialogPrimitive.Content
          aria-modal="true"
          aria-describedby={undefined}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            (focusSearch.current ? searchRef.current : closeRef.current)?.focus({ preventScroll: true });
            focusSearch.current = false;
          }}
          onCloseAutoFocus={(event) => {
            const target = returnFocus.current;
            returnFocus.current = null;
            if (target?.isConnected) {
              event.preventDefault();
              target.focus({ preventScroll: true });
            }
          }}
          className={cn(
            'fixed inset-y-0 left-0 z-50 flex w-[88vw] max-w-[340px] flex-col border-r bg-background pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)] text-foreground shadow-xl outline-none',
            'duration-200 data-[state=open]:animate-in data-[state=closed]:animate-out',
            'data-[state=open]:slide-in-from-left-full data-[state=closed]:slide-out-to-left-full motion-reduce:animate-none',
          )}
        >
          <DialogPrimitive.Title className="sr-only">{INDEX_LABEL}</DialogPrimitive.Title>
          <WikiIndex
            slug={slug}
            openSections={openSections}
            onToggleSection={onToggleSection}
            onNavigate={(next, hash) => {
              onOpenChange(false);
              navigateTo(next, hash);
            }}
            searchRef={searchRef}
            searchAside={
              <DialogPrimitive.Close asChild>
                <Button ref={closeRef} variant="ghost" size="icon" aria-label="Cerrar índice" className="shrink-0">
                  <X className="size-[18px]" />
                </Button>
              </DialogPrimitive.Close>
            }
          />
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </Dialog>
  );
}
