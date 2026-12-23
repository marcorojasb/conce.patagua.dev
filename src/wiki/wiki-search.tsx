// Buscador del wiki: el campo y la lista de resultados. En el índice lateral
// el campo va arriba, fijo, y mientras tiene texto los resultados reemplazan a
// las categorías (wiki-index.tsx); en la portada los resultados van bajo el
// campo, con el resumen de cada uno. Lo que calza va marcado. Enter abre el
// primero, las flechas pasan del campo a los resultados y entre ellos, y
// Escape vacía el campo.

import { useId, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import { Search, X } from 'lucide-react';
import { Pictogram } from '@/components/brand/pictogram';
import { Input } from '@/components/ui/input';
import { Kbd } from '@/components/ui/kbd';
import { SEARCH_MODIFIER_KEY } from '@/lib/platform';
import { cn } from '@/lib/utils';
import { ARTICLE_PICTOGRAM } from './article-pictograms';
import { SECTION_LABELS, type ArticleMeta } from './articles';
import { followWikiLink, wikiPath } from './navigation';
import { matchRanges, searchArticles } from './search';

/** El primer resultado de la lista que controla el campo (para pasar a él con la flecha). */
function firstResult(resultsId: string): HTMLAnchorElement | null {
  return document.getElementById(resultsId)?.querySelector('a') ?? null;
}

export function WikiSearchField({
  query,
  onQueryChange,
  onPickFirst,
  resultsId,
  large = false,
  shortcut = false,
  inputRef,
  className,
}: {
  query: string;
  onQueryChange: (query: string) => void;
  /** Enter: abre el primer resultado. */
  onPickFirst: () => void;
  /** La lista de resultados que el campo controla mientras tiene texto. */
  resultsId: string;
  /** El campo grande de la portada. */
  large?: boolean;
  /** Muestra el atajo (⌘K / Ctrl K) que lleva a este campo, solo con teclado y el campo vacío. */
  shortcut?: boolean;
  inputRef: RefObject<HTMLInputElement | null>;
  className?: string;
}) {
  const searching = query.trim() !== '';
  return (
    <div role="search" className={cn('relative', className)}>
      <Search
        className={cn(
          'pointer-events-none absolute top-1/2 -translate-y-1/2 text-muted-foreground',
          large ? 'left-3.5 size-[18px]' : 'left-2.5 size-3.5',
        )}
        aria-hidden
      />
      <Input
        ref={inputRef}
        type="search"
        value={query}
        onChange={(event) => onQueryChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && searching) {
            event.preventDefault();
            onPickFirst();
          } else if (event.key === 'ArrowDown' && searching) {
            const first = firstResult(resultsId);
            if (first) {
              event.preventDefault();
              first.focus();
            }
          } else if (event.key === 'Escape' && searching) {
            // Escape vacía el campo; con el campo vacío sigue de largo (cierra el índice del teléfono).
            event.stopPropagation();
            onQueryChange('');
          }
        }}
        placeholder="Buscar en el wiki"
        aria-label="Buscar en el wiki"
        aria-controls={searching ? resultsId : undefined}
        aria-keyshortcuts={shortcut ? 'Meta+K Control+K' : undefined}
        autoComplete="off"
        enterKeyHint="search"
        className={cn(
          '[&::-webkit-search-cancel-button]:hidden',
          large ? 'h-12 rounded-lg bg-background pl-10 pr-10 text-base md:h-12' : cn('pl-8', searching ? 'pr-10 md:pr-8' : 'pr-2'),
        )}
      />
      {searching ? (
        <button
          type="button"
          onClick={() => {
            onQueryChange('');
            // El botón desaparece al vaciar: el foco vuelve al campo, como en la barra del visor.
            inputRef.current?.focus();
          }}
          aria-label="Borrar búsqueda"
          className={cn(
            'absolute top-1/2 flex -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground focus-ring hover:text-foreground',
            large ? 'right-0 size-12' : 'right-0 size-10 md:right-1.5 md:size-6',
          )}
        >
          <X className={large ? 'size-4' : 'size-3.5'} aria-hidden />
        </button>
      ) : (
        shortcut && (
          // El atajo ya va en aria-keyshortcuts: leído, «Ctrl K» se pegaría al nombre.
          <span aria-hidden className="pointer-events-none absolute right-2 top-1/2 flex -translate-y-1/2 items-center gap-1 coarse:hidden">
            <Kbd>{SEARCH_MODIFIER_KEY}</Kbd>
            <Kbd>K</Kbd>
          </span>
        )
      )}
    </div>
  );
}

const countLabel = (n: number) => (n === 1 ? '1 artículo' : `${n} artículos`);

/** El texto con lo que calza con la búsqueda en seminegrita. */
function Marked({ text, query }: { text: string; query: string }) {
  const ranges = matchRanges(text, query);
  if (ranges.length === 0) return text;
  const parts: ReactNode[] = [];
  let at = 0;
  for (const [from, to] of ranges) {
    if (from > at) parts.push(text.slice(at, from));
    parts.push(
      <mark key={from} className="bg-transparent font-semibold text-inherit">
        {text.slice(from, to)}
      </mark>,
    );
    at = to;
  }
  if (at < text.length) parts.push(text.slice(at));
  return parts;
}

/**
 * Resultados del buscador. En el índice, cada uno como una fila del índice
 * (pictograma, título entero y su categoría debajo); en la portada, con el
 * resumen. Sin resultados lo dice, con el botón que vacía el campo.
 */
export function WikiSearchResults({
  id,
  query,
  results,
  onPick,
  onClear,
  large = false,
}: {
  id: string;
  query: string;
  results: ArticleMeta[];
  onPick: (slug: string) => void;
  /** Vacía el campo y deja el foco en él. */
  onClear: () => void;
  large?: boolean;
}) {
  if (results.length === 0) {
    return (
      <div id={id} className="space-y-2 rounded-md border border-dashed px-3 py-4 text-center text-cuerpo text-muted-foreground">
        <p aria-live="polite">Ningún artículo coincide con «{query.trim()}».</p>
        <button
          type="button"
          onClick={onClear}
          className="inline-flex min-h-10 items-center rounded-sm font-medium text-foreground underline underline-offset-2 focus-ring md:min-h-0"
        >
          Borrar búsqueda
        </button>
      </div>
    );
  }

  // Flechas entre los resultados; hacia arriba desde el primero, de vuelta al campo.
  const onKeyDown = (event: KeyboardEvent<HTMLUListElement>) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const links = [...event.currentTarget.querySelectorAll<HTMLAnchorElement>('a')];
    const at = links.indexOf(document.activeElement as HTMLAnchorElement);
    if (at < 0) return;
    event.preventDefault();
    const next = links[event.key === 'ArrowDown' ? Math.min(at + 1, links.length - 1) : at - 1];
    if (next) next.focus();
    else document.querySelector<HTMLElement>(`[aria-controls="${CSS.escape(id)}"]`)?.focus();
  };

  return (
    <div id={id}>
      <p className={cn('text-detalle text-muted-foreground', large ? 'px-1' : 'pb-1')} aria-live="polite">
        {countLabel(results.length)}
      </p>
      <ul onKeyDown={onKeyDown} className={cn('mt-1 divide-y', large && 'rounded-md border bg-card px-3')}>
        {results.map((article) => {
          const pictogram = ARTICLE_PICTOGRAM[article.slug];
          return (
            <li key={article.slug}>
              <a
                href={wikiPath(article.slug)}
                onClick={(event) => followWikiLink(event, () => onPick(article.slug))}
                className={cn(
                  'group flex gap-2 rounded-md focus-ring',
                  large
                    ? 'py-2'
                    : // Como las filas del índice: el fondo sobresale a la izquierda, el texto queda alineado.
                      '-ml-2 min-h-11 px-2 py-2 transition-colors duration-150 hover:bg-muted/60 motion-reduce:transition-none lg:min-h-0 lg:coarse:min-h-11',
                )}
              >
                {!large && (
                  <span className="flex h-5 w-3.5 shrink-0 items-center">
                    {pictogram && <Pictogram kind={pictogram} className="size-3.5 text-muted-foreground" />}
                  </span>
                )}
                <span className="min-w-0">
                  <span
                    className={cn('block leading-5', large ? 'text-[14px] leading-snug group-hover:underline' : 'text-balance text-cuerpo')}
                  >
                    <Marked text={article.title} query={query} />
                  </span>
                  <span className="block text-detalle text-muted-foreground">{SECTION_LABELS[article.section]}</span>
                  {large && (
                    <span className="mt-0.5 line-clamp-2 block text-[13px] leading-snug text-muted-foreground">
                      <Marked text={article.summary} query={query} />
                    </span>
                  )}
                </span>
              </a>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/**
 * El buscador grande de la portada y de una dirección que no existe: los
 * resultados aparecen bajo el campo, en lugar de lo que va debajo.
 */
export function WikiSearch({
  onSelect,
  className,
  children,
}: {
  onSelect: (slug: string) => void;
  className?: string;
  /** Lo que se ve mientras el campo está vacío. */
  children?: ReactNode;
}) {
  const [query, setQuery] = useState('');
  const resultsId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const results = searchArticles(query);
  const pick = (slug: string) => {
    setQuery('');
    onSelect(slug);
  };
  const clear = () => {
    setQuery('');
    inputRef.current?.focus();
  };
  return (
    <>
      <WikiSearchField
        large
        query={query}
        onQueryChange={setQuery}
        onPickFirst={() => results[0] && pick(results[0].slug)}
        resultsId={resultsId}
        inputRef={inputRef}
        className={className}
      />
      {query.trim() !== '' ? (
        <div className="mt-2 max-w-[760px]">
          <WikiSearchResults large id={resultsId} query={query} results={results} onPick={pick} onClear={clear} />
        </div>
      ) : (
        children
      )}
    </>
  );
}
