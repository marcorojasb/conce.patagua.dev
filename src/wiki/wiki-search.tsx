// Campo «Buscar en el wiki»: mientras tiene texto, la lista de resultados
// reemplaza a lo que va debajo (el índice en la columna lateral); en la
// portada los resultados aparecen bajo el campo. Enter abre el primero.

import { useId, useState, type ReactNode } from 'react';
import { Search, X } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { SECTION_LABELS } from './articles';
import { followWikiLink, wikiPath } from './navigation';
import { searchArticles } from './search';

export function WikiSearch({
  onSelect,
  large = false,
  className,
  children,
}: {
  onSelect: (slug: string) => void;
  /** El campo grande de la portada, con el resumen de cada resultado. */
  large?: boolean;
  className?: string;
  /** Lo que se ve mientras el campo está vacío. */
  children?: ReactNode;
}) {
  const [query, setQuery] = useState('');
  const resultsId = useId();
  const results = searchArticles(query);
  const searching = query.trim() !== '';
  const pick = (slug: string) => {
    setQuery('');
    onSelect(slug);
  };
  return (
    <>
      <div role="search" className={cn('relative', className)}>
        <Search
          className={cn(
            'pointer-events-none absolute top-1/2 -translate-y-1/2 text-muted-foreground',
            large ? 'left-3.5 size-[18px]' : 'left-3 size-4',
          )}
          aria-hidden
        />
        <Input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && results[0]) {
              event.preventDefault();
              pick(results[0].slug);
            } else if (event.key === 'Escape' && searching) {
              // Escape vacía el campo; con el campo vacío sigue de largo (cierra la hoja del índice).
              event.stopPropagation();
              setQuery('');
            }
          }}
          placeholder="Buscar en el wiki"
          aria-label="Buscar en el wiki"
          aria-controls={searching ? resultsId : undefined}
          autoComplete="off"
          enterKeyHint="search"
          className={cn(
            // 16 px con el dedo: con menos, el iPhone amplía la página al enfocar.
            'pr-9 [&::-webkit-search-cancel-button]:hidden [@media(pointer:coarse)]:text-base',
            large ? 'h-12 rounded-lg pl-10 text-base md:h-12' : 'pl-9',
          )}
        />
        {searching && (
          <button
            type="button"
            onClick={() => setQuery('')}
            aria-label="Borrar la búsqueda"
            className="absolute right-0 top-1/2 flex size-10 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground focus-ring hover:text-foreground"
          >
            <X className="size-4" aria-hidden />
          </button>
        )}
      </div>
      {searching ? (
        <div id={resultsId} className={large ? 'mt-2' : 'mt-3'}>
          <p className="px-1 text-[12px] text-muted-foreground" aria-live="polite">
            {results.length === 0
              ? `Ningún artículo con «${query.trim()}». Prueba con otra palabra o mira las categorías.`
              : results.length === 1
                ? '1 artículo'
                : `${results.length} artículos`}
          </p>
          <ul className={cn('mt-1 divide-y', large && 'rounded-md border bg-card px-3')}>
            {results.map((article) => (
              <li key={article.slug}>
                <a
                  href={wikiPath(article.slug)}
                  onClick={(event) => followWikiLink(event, () => pick(article.slug))}
                  className={cn('group block rounded-sm py-2 focus-ring', !large && 'px-1')}
                >
                  <span className="block text-[14px] font-medium leading-snug group-hover:underline">{article.title}</span>
                  <span className="block text-[12px] text-muted-foreground">{SECTION_LABELS[article.section]}</span>
                  {large && (
                    <span className="mt-0.5 line-clamp-2 block text-[13px] leading-snug text-muted-foreground">
                      {article.summary}
                    </span>
                  )}
                </a>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        children
      )}
    </>
  );
}
