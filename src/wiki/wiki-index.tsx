// Índice del wiki (manual: /wiki/sistema-grafico-interfaz, «Anatomía del
// índice del wiki»), con la anatomía de la barra de recorridos del visor.
// Arriba, fijo, el buscador: mientras tiene texto, los resultados reemplazan
// a la lista. Al medio, Portada, Cambios recientes (con la fecha del último)
// y Artículo al azar, y las categorías como grupos que se abren (como las
// líneas de micros de la barra), con la del artículo que se lee abierta y ese
// artículo marcado y a la vista. Al pie, el visor y sus herramientas,
// Contacto y Código abierto. Desde lg va acoplado a la izquierda; antes, el
// mismo en un panel que entra desde la izquierda (wiki-app.tsx).

import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from 'react';
import { ChevronRight, History, House, Shuffle, type LucideIcon } from 'lucide-react';
import { Pictogram } from '@/components/brand/pictogram';
import { ScrollArea } from '@/components/ui/scroll-area';
import { MONTH_ABBREVIATIONS } from '@/lib/chile-time';
import { CONTACT_PAGE } from '@/lib/contact';
import { cn } from '@/lib/utils';
import { REPO_BASE } from './article-page';
import { ARTICLE_PICTOGRAM } from './article-pictograms';
import { ARTICLES, articlesIn, SECTIONS, type ArticleMeta } from './articles';
import { backToVisor, followWikiLink, getSlugFromPath, RECENT_CHANGES_SLUG, wikiPath } from './navigation';
import { searchArticles } from './search';
import { WikiSearchField, WikiSearchResults } from './wiki-search';

export type SectionId = ArticleMeta['section'];

/** Nombre del índice: el de su lista, el del panel del teléfono y el del botón que lo abre. */
export const INDEX_LABEL = 'Índice del wiki';

// Fila del índice: el fondo al pasar el puntero sobresale 8 px a la izquierda,
// así el texto queda alineado con el nombre de la categoría y el fondo, con
// las líneas entre categorías (como en la barra de recorridos). Con el dedo,
// 44 px de alto.
const ROW =
  '-ml-2 flex min-h-11 items-center gap-2 rounded-md px-2 py-1.5 text-left text-cuerpo leading-5 transition-colors duration-150 hover:bg-muted/60 focus-ring motion-reduce:transition-none lg:min-h-8';
const CURRENT = 'bg-accent font-medium text-accent-foreground hover:bg-accent';
// Con el dedo, 40 px de alto; el ancho lo completa la zona de 44 px de index.css.
const FOOTER_LINK = 'inline-flex min-h-10 items-center rounded-sm hover:text-foreground focus-ring lg:min-h-0';

/** Un artículo cualquiera que no sea el que se está leyendo. */
function randomArticle(current: string | null): string {
  const others = ARTICLES.filter((a) => a.slug !== current);
  return others[Math.floor(Math.random() * others.length)].slug;
}

// El último cambio del wiki, el mismo de la portada, en rótulo corto («12 dic»).
const LAST_CHANGE = ARTICLES.reduce((last, a) => (a.updated > last ? a.updated : last), '');
const LAST_CHANGE_LABEL = (() => {
  const [, month, day] = LAST_CHANGE.split('-');
  return day ? `${Number(day)} ${MONTH_ABBREVIATIONS[Number(month) - 1]}` : '';
})();

/** El ícono de una fila suelta del índice, en la columna de los pictogramas. */
function RowIcon({ icon: Icon, current = false }: { icon: LucideIcon; current?: boolean }) {
  return (
    <span className="flex h-5 w-3.5 shrink-0 items-center">
      <Icon aria-hidden className={cn('size-3.5', current ? 'text-foreground' : 'text-muted-foreground')} />
    </span>
  );
}

export function WikiIndex({
  slug,
  openSections,
  onToggleSection,
  onNavigate,
  searchAside,
  searchRef,
  shortcut = false,
}: {
  slug: string | null;
  /** Categorías abiertas: las mismas en la barra y en el panel del teléfono. */
  openSections: ReadonlySet<SectionId>;
  onToggleSection: (id: SectionId) => void;
  /** Abre un artículo, la portada o un ancla de la portada. */
  onNavigate: (slug: string | null, hash?: string) => void;
  /** Al lado del buscador: la «×» del panel del teléfono. */
  searchAside?: ReactNode;
  /** El campo del buscador, para llevar el foco a él (⌘K / Ctrl K, el botón de buscar del teléfono). */
  searchRef?: RefObject<HTMLInputElement | null>;
  /** El atajo del buscador (⌘K / Ctrl K), en la barra acoplada. */
  shortcut?: boolean;
}) {
  const [query, setQuery] = useState('');
  const searching = query.trim() !== '';
  const results = searching ? searchArticles(query) : [];
  const resultsId = useId();
  const listRef = useRef<HTMLDivElement>(null);
  const ownRef = useRef<HTMLInputElement>(null);
  const fieldRef = searchRef ?? ownRef;

  const pick = (next: string) => {
    setQuery('');
    onNavigate(next);
  };
  const clear = () => {
    setQuery('');
    fieldRef.current?.focus();
  };

  // El artículo que se lee queda a la vista: al llegar a él, al abrir el panel
  // y al vaciar el buscador. Solo si está fuera; si se ve, la lista no se mueve.
  useEffect(() => {
    if (searching) return;
    const list = listRef.current;
    const viewport = list?.closest<HTMLElement>('[data-radix-scroll-area-viewport]');
    const current = list?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!viewport || !current) return;
    const box = viewport.getBoundingClientRect();
    const row = current.getBoundingClientRect();
    if (row.top < box.top || row.bottom > box.bottom) viewport.scrollTop += row.top - box.top - viewport.clientHeight / 3;
  }, [slug, searching]);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center gap-1.5 border-b p-3">
        <WikiSearchField
          query={query}
          onQueryChange={setQuery}
          onPickFirst={() => results[0] && pick(results[0].slug)}
          resultsId={resultsId}
          shortcut={shortcut}
          inputRef={fieldRef}
          className="min-w-0 flex-1"
        />
        {searchAside}
      </div>

      <ScrollArea className="min-h-0 flex-1 scroll-fade-y">
        <div ref={listRef} className="px-3 pb-4 pt-3">
          {searching ? (
            <WikiSearchResults id={resultsId} query={query} results={results} onPick={pick} onClear={clear} />
          ) : (
            <nav aria-label={INDEX_LABEL}>
              <ul className="pb-3">
                <li>
                  <a
                    href={wikiPath(null)}
                    onClick={(event) => followWikiLink(event, () => onNavigate(null))}
                    aria-current={slug === null ? 'page' : undefined}
                    className={cn(ROW, slug === null && CURRENT)}
                  >
                    <RowIcon icon={House} current={slug === null} />
                    Portada
                  </a>
                </li>
                <li>
                  <a
                    href={wikiPath(RECENT_CHANGES_SLUG)}
                    onClick={(event) => followWikiLink(event, () => onNavigate(RECENT_CHANGES_SLUG))}
                    aria-current={slug === RECENT_CHANGES_SLUG ? 'page' : undefined}
                    className={cn(ROW, slug === RECENT_CHANGES_SLUG && CURRENT)}
                  >
                    <RowIcon icon={History} current={slug === RECENT_CHANGES_SLUG} />
                    <span className="min-w-0 flex-1">Cambios recientes</span>
                    {LAST_CHANGE_LABEL && (
                      <time dateTime={LAST_CHANGE} className="shrink-0 whitespace-nowrap text-detalle text-muted-foreground">
                        {LAST_CHANGE_LABEL}
                      </time>
                    )}
                  </a>
                </li>
                <li>
                  <button type="button" onClick={() => onNavigate(randomArticle(slug))} className={cn(ROW, 'w-[calc(100%+0.5rem)]')}>
                    <RowIcon icon={Shuffle} />
                    Artículo al azar
                  </button>
                </li>
              </ul>
              <div className="divide-y border-y">
                {SECTIONS.map((section) => {
                  const items = articlesIn(section.id);
                  if (items.length === 0) return null;
                  return (
                    <IndexGroup
                      key={section.id}
                      label={section.label}
                      items={items}
                      slug={slug}
                      open={openSections.has(section.id)}
                      onToggle={() => onToggleSection(section.id)}
                      onPick={(next) => onNavigate(next)}
                    />
                  );
                })}
              </div>
            </nav>
          )}
        </div>
      </ScrollArea>

      {/* El pie de la barra de recorridos, con el visor en lugar del wiki. Pasa a dos renglones si no cabe. */}
      <div className="flex flex-wrap items-center justify-between gap-x-3 whitespace-nowrap border-t px-3 py-0.5 text-nota text-muted-foreground lg:py-2.5 lg:text-detalle">
        <div className="flex flex-wrap items-center gap-x-3">
          <a href="/" onClick={backToVisor} className={FOOTER_LINK}>
            Visor
          </a>
          <a href="/?panel=planificador" className={FOOTER_LINK}>
            Planificador
          </a>
          <a href="/?panel=fuentes" className={FOOTER_LINK}>
            Fuentes de datos
          </a>
        </div>
        <div className="flex flex-wrap items-center gap-x-3">
          <a
            href={CONTACT_PAGE}
            onClick={(event) => followWikiLink(event, () => onNavigate(getSlugFromPath(CONTACT_PAGE)))}
            className={FOOTER_LINK}
          >
            Contacto
          </a>
          <a href={REPO_BASE} target="_blank" rel="noopener noreferrer" className={FOOTER_LINK}>
            Código abierto<span className="sr-only"> en GitHub (abre en otra pestaña)</span>
          </a>
        </div>
      </div>
    </div>
  );
}

/**
 * Una categoría: su nombre, cuántos artículos tiene y la flecha, como un
 * grupo de la barra de recorridos. Abierta, sus artículos cuelgan de una línea
 * guía. El pictograma del medio va en una columna propia, así los títulos de
 * la categoría empiezan a la misma altura aunque no todos lo tengan.
 */
function IndexGroup({
  label,
  items,
  slug,
  open,
  onToggle,
  onPick,
}: {
  label: string;
  items: ArticleMeta[];
  slug: string | null;
  open: boolean;
  onToggle: () => void;
  onPick: (slug: string) => void;
}) {
  const listId = useId();
  const withPictograms = items.some((a) => ARTICLE_PICTOGRAM[a.slug]);
  return (
    <div className="py-1">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        className={cn(ROW, 'w-[calc(100%+0.5rem)] lg:min-h-9')}
      >
        <span className="min-w-0 flex-1 text-balance font-display text-destacado font-bold leading-tight">{label}</span>
        <span className="shrink-0 text-detalle tabular-nums text-muted-foreground">
          {items.length}
          <span className="sr-only"> artículos</span>
        </span>
        <ChevronRight
          aria-hidden
          className={cn(
            'size-4 shrink-0 text-muted-foreground transition-transform duration-150 motion-reduce:transition-none',
            open && 'rotate-90',
          )}
        />
      </button>
      {open && (
        <ul id={listId} className="mb-1 ml-2 mt-0.5 border-l pl-2">
          {items.map((article) => {
            const current = article.slug === slug;
            const pictogram = ARTICLE_PICTOGRAM[article.slug];
            return (
              <li key={article.slug}>
                <a
                  href={wikiPath(article.slug)}
                  onClick={(event) => followWikiLink(event, () => onPick(article.slug))}
                  aria-current={current ? 'page' : undefined}
                  // El título entero, al pasar el puntero, si el índice usa el corto.
                  title={article.navTitle ? article.title : undefined}
                  className={cn(ROW, current && CURRENT)}
                >
                  {withPictograms && (
                    <span className="flex h-5 w-3.5 shrink-0 items-center">
                      {pictogram && (
                        <Pictogram kind={pictogram} className={cn('size-3.5', current ? 'text-foreground' : 'text-muted-foreground')} />
                      )}
                    </span>
                  )}
                  <span className="min-w-0 text-balance">{article.navTitle ?? article.title}</span>
                </a>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
