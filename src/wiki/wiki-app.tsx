// Wiki app, entry point for /wiki and /wiki/{slug}. Same DOM root as the
// visor, swapped at main.tsx based on location.pathname so we don't need
// a routing library yet. State changes via history.pushState; back/forward
// works because we listen to popstate.

import { Suspense, useEffect, useRef, useState, useSyncExternalStore, type MouseEvent, type ReactNode } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { ArrowLeft, BookOpen, ExternalLink, List, Pencil, X } from 'lucide-react';
import { AppHeader } from '@/components/header';
import { Button } from '@/components/ui/button';
import { buttonVariants } from '@/components/ui/button-variants';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Notice } from '@/components/ui/notice';
import { ScrollArea } from '@/components/ui/scroll-area';
import { SectionLabel } from '@/components/ui/section-label';
import { Tooltip } from '@/components/ui/tooltip';
import { useTheme } from '@/hooks/use-theme';
import { cn } from '@/lib/utils';
import { ARTICLES, findArticle, SECTION_LABELS, type ArticleMeta } from './articles';

const REPO_BASE = 'https://github.com/marcorojasb/conce.patagua.dev';
const WIKI_TITLE = 'Wiki — conce.patagua.dev';

function getSlugFromPath(path: string): string | null {
  const match = path.match(/^\/wiki\/?([^/?#]+)?/);
  if (!match) return null;
  return match[1] ?? null;
}

/** Artículos abiertos dentro del wiki desde que se entró (en `history.state`). */
function wikiDepth(): number {
  const state: unknown = window.history.state;
  const depth = state && typeof state === 'object' ? (state as { wikiDepth?: unknown }).wikiDepth : undefined;
  return typeof depth === 'number' && depth > 0 ? depth : 0;
}

const wikiPath = (slug: string | null) => (slug ? `/wiki/${slug}` : '/wiki');

function navigateTo(slug: string | null): void {
  const url = wikiPath(slug);
  if (window.location.pathname === url) return;
  window.history.pushState({ wikiDepth: wikiDepth() + 1 }, '', url);
  window.dispatchEvent(new PopStateEvent('popstate'));
}

/**
 * Enlace del índice: el clic simple cambia de artículo sin recargar, para que
 * `wikiDepth` siga en el historial y la flecha vuelva al visor.
 */
function followWikiLink(event: MouseEvent<HTMLAnchorElement>, go: () => void): void {
  if (!isPlainClick(event)) return;
  event.preventDefault();
  go();
}

/** Clic simple: con un modificador o la rueda, el enlace hace lo de siempre (otra pestaña, otra ventana). */
function isPlainClick(event: MouseEvent<HTMLAnchorElement>): boolean {
  return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
}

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
  const title = article ? `${article.title} · ${WIKI_TITLE}` : WIKI_TITLE;
  useEffect(() => {
    document.title = title;
  }, [title]);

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
        icon={BookOpen}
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
        <aside className="hidden w-[280px] shrink-0 border-r md:flex md:flex-col">
          <ScrollArea className="flex-1">
            <WikiNav slug={slug} onSelect={navigateTo} />
          </ScrollArea>
        </aside>

        <main className="relative min-w-0 flex-1">
          <ScrollArea className="h-full">
            <div className="mx-auto max-w-[760px] px-4 py-6 md:px-8 md:py-10">
              {article ? (
                <article className="prose-wiki">
                  <ArticleHeader article={article} />
                  <Suspense fallback={<Notice>Cargando contenido…</Notice>}>
                    <article.Component />
                  </Suspense>
                </article>
              ) : (
                <WikiHome onSelect={navigateTo} />
              )}
            </div>
          </ScrollArea>
        </main>
      </div>
    </div>
  );
}

function subscribeToHistory(onStoreChange: () => void): () => void {
  window.addEventListener('popstate', onStoreChange);
  return () => window.removeEventListener('popstate', onStoreChange);
}

function getCurrentSlug(): string | null {
  return getSlugFromPath(window.location.pathname);
}

function WikiNav({
  slug,
  onSelect,
}: {
  slug: string | null;
  onSelect: (slug: string | null) => void;
}) {
  const grouped = ARTICLES.reduce<Record<string, ArticleMeta[]>>((acc, a) => {
    (acc[a.section] = acc[a.section] ?? []).push(a);
    return acc;
  }, {});

  return (
    <nav aria-label="Índice del wiki" className="space-y-4 p-4">
      <NavLink target={null} current={slug === null} onSelect={onSelect}>
        Portada
      </NavLink>
      {Object.entries(grouped).map(([section, items]) => (
        <div key={section}>
          <SectionLabel className="mb-0 px-3 pb-1.5">
            {SECTION_LABELS[section as ArticleMeta['section']]}
          </SectionLabel>
          <ul className="space-y-0.5">
            {items.map((a) => (
              <li key={a.slug}>
                <NavLink target={a.slug} current={a.slug === slug} onSelect={onSelect}>
                  {a.title}
                </NavLink>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}

/** Enlace real: se abre en otra pestaña con el menú o un modificador. */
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
      className={cn(
        'block rounded-md px-3 py-2.5 text-sm leading-snug transition-colors focus-ring md:py-2',
        current ? 'bg-accent text-accent-foreground' : 'hover:bg-accent/50',
      )}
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
        <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          <WikiNav
            slug={slug}
            onSelect={(next) => {
              setOpenOn(null);
              navigateTo(next);
            }}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}

function ArticleHeader({ article }: { article: ArticleMeta }) {
  return (
    <header className="mb-6 border-b pb-4">
      <SectionLabel>{SECTION_LABELS[article.section]}</SectionLabel>
      <h1 className="text-2xl font-bold tracking-tight md:text-3xl">{article.title}</h1>
      <p className="mt-1.5 text-sm text-muted-foreground">{article.summary}</p>
      <div className="mt-3 flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
        <span>Actualizado: {article.updated}</span>
        <span aria-hidden>·</span>
        <a
          href={`${REPO_BASE}/edit/main/src/wiki/articles/${article.slug}.tsx`}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-10 items-center gap-1 rounded-sm focus-ring hover:text-foreground hover:underline md:min-h-0"
        >
          <Pencil className="size-3" aria-hidden />
          Editar en GitHub
        </a>
      </div>
    </header>
  );
}

function WikiHome({ onSelect }: { onSelect: (slug: string | null) => void }) {
  return (
    <div className="space-y-6">
      <header>
        <SectionLabel>Bienvenida</SectionLabel>
        <h1 className="text-2xl font-bold tracking-tight md:text-3xl">
          El wiki de conce.patagua.dev
        </h1>
        <p className="mt-2 text-base text-muted-foreground">
          Conocimiento contribuido sobre el transporte público, la planificación
          urbana y los servicios del Gran Concepción. Empezamos por lo que el
          GTFS oficial deja afuera (los corredores privados a Florida y Yumbel,
          el resto de los troncales Coronel–Lota, los colectivos y el Biotrén)
          y crecemos hacia ser el centro de verdad regional.
        </p>
      </header>

      <section className="rounded-md border bg-card p-4">
        <h2 className="mb-2 text-[13px] font-semibold">
          Qué hay acá
        </h2>
        <ul className="space-y-2">
          {ARTICLES.map((a) => (
            <li key={a.slug}>
              <button
                type="button"
                onClick={() => onSelect(a.slug)}
                className="group block w-full rounded-md p-2 text-left transition-colors hover:bg-accent/50 focus-ring"
              >
                <div className="text-sm font-medium group-hover:underline">{a.title}</div>
                <div className="text-[12px] leading-snug text-muted-foreground">
                  {a.summary}
                </div>
              </button>
            </li>
          ))}
        </ul>
      </section>

      <Notice className="leading-relaxed">
        <p>
          Este wiki es <strong>contribuido</strong>, no oficial. Los artículos
          se editan via pull requests en{' '}
          <a
            href={`${REPO_BASE}/tree/main/src/wiki/articles`}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-sm underline underline-offset-2 focus-ring hover:text-foreground"
          >
            github.com/marcorojasb/conce.patagua.dev/tree/main/src/wiki/articles
            <ExternalLink className="ml-1 inline size-3" aria-hidden />
          </a>
          . Cada artículo cita sus fuentes. Cuando una fuente oficial cambia,
          actualizamos el artículo.
        </p>
      </Notice>
    </div>
  );
}
