// Cabecera de la barra: el buscador, «Ahora» (solo lo que opera) y el
// selector de medio.

import type { ReactNode, RefObject } from 'react';
import { Clock, LayoutGrid, Search, X } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Pictogram } from '@/components/brand/pictogram';
import { cn } from '@/lib/utils';
import type { ListFilter } from './shared';

// Cada medio con su pictograma; «Todos» con la grilla, que no es un medio.
export const FILTERS: Array<{
  value: ListFilter;
  label: string;
  icon: ReactNode;
}> = [
  { value: 'all', label: 'Todos', icon: <LayoutGrid /> },
  { value: 'micro', label: 'Micros', icon: <Pictogram kind="micro" /> },
  {
    value: 'interurban',
    label: 'Interurbanos',
    icon: <Pictogram kind="interurbano" />,
  },
  { value: 'biotren', label: 'Biotrén', icon: <Pictogram kind="biotren" /> },
];

export function SearchBar({
  query,
  searchRef,
  onQueryChange,
  onClear,
  onlyOperatingNow,
  onToggleOnlyOperatingNow,
  filter,
  onFilterChange,
}: {
  query: string;
  searchRef: RefObject<HTMLInputElement | null>;
  onQueryChange: (query: string) => void;
  onClear: () => void;
  onlyOperatingNow: boolean;
  onToggleOnlyOperatingNow: () => void;
  filter: ListFilter;
  onFilterChange: (filter: ListFilter) => void;
}) {
  return (
    <div className="space-y-2 border-b p-3">
      <div className="flex items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute inset-y-0 left-2.5 my-auto size-3.5 text-muted-foreground" />
          <Input
            ref={searchRef}
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder="Línea o paradero"
            aria-label="Buscar recorrido por número, empresa o destino, o un paradero"
            className={cn('pl-8', query ? 'pr-10 md:pr-8' : 'pr-2')}
          />
          {query && (
            <button
              type="button"
              onClick={onClear}
              aria-label="Borrar búsqueda"
              className="absolute inset-y-0 right-0 my-auto grid size-10 place-items-center rounded-md text-muted-foreground hover:text-foreground focus-ring md:right-1.5 md:size-6"
            >
              <X className="size-3.5" />
            </button>
          )}
        </div>
        {/* Filtro de la lista y del mapa, al lado del buscador: un botón que
            queda apretado, no un renglón entero para un interruptor. */}
        <button
          type="button"
          onClick={onToggleOnlyOperatingNow}
          aria-pressed={onlyOperatingNow}
          aria-label="Operando ahora"
          title={onlyOperatingNow ? 'Mostrando solo lo que opera ahora' : 'Mostrar solo lo que opera ahora'}
          className={cn(
            'flex h-10 shrink-0 items-center gap-1.5 rounded-md border px-2.5 text-cuerpo font-medium transition-colors duration-150 focus-ring motion-reduce:transition-none md:h-9',
            onlyOperatingNow
              ? 'border-foreground bg-foreground text-background'
              : 'text-foreground/75 hover:bg-accent hover:text-foreground',
          )}
        >
          <Clock className="size-3.5 shrink-0" aria-hidden />
          Ahora
        </button>
      </div>
      {/* Cada opción crece desde su ancho natural: a partes iguales
          "Interurbanos" no cabe en la barra. */}
      <SegmentedControl
        variant="toggle"
        size="sm"
        label="Filtrar la lista"
        value={filter}
        options={FILTERS}
        onChange={onFilterChange}
        className="[&>button]:flex-auto"
      />
    </div>
  );
}
