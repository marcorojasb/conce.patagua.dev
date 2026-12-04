// Listas de las fichas: filas separadas por líneas, no una tarjeta con borde
// por fila (AGENTS.md). Con onClick la fila es un botón; sin él es solo
// contenido, un <li> sin acción (nada que tocar que no haga nada).

import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from '@/lib/utils';

export function List({ className, ...props }: HTMLAttributes<HTMLUListElement>) {
  return <ul className={cn('divide-y', className)} {...props} />;
}

interface ListRowProps {
  /** Insignia o marca a la izquierda. */
  leading?: ReactNode;
  title: ReactNode;
  /** Segunda línea: 12 px, gris y con cifras tabulares. Lo que pueda ser largo va en un <span className="truncate">. */
  meta?: ReactNode;
  /** A la derecha: hora, precio, estado o chevron. */
  trailing?: ReactNode;
  onClick?: () => void;
  className?: string;
}

/** Fila de una List. Los data-* que reciba pasan al botón o, sin acción, al <li>. */
export function ListRow({ leading, title, meta, trailing, onClick, className, ...data }: ListRowProps) {
  const content = (
    <>
      {leading}
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-medium leading-5">{title}</div>
        {meta != null && (
          <div className="flex min-w-0 items-center gap-1.5 text-[12px] leading-4 tabular-nums text-muted-foreground">
            {meta}
          </div>
        )}
      </div>
      {trailing}
    </>
  );
  if (!onClick) {
    return (
      <li className={cn('flex items-center gap-2 py-2', className)} {...data}>
        {content}
      </li>
    );
  }
  return (
    <li>
      {/* El fondo del hover sobresale 8 px a cada lado: el texto queda alineado con el título de la sección. */}
      <button
        type="button"
        onClick={onClick}
        className={cn(
          '-mx-2 flex min-h-11 w-[calc(100%+1rem)] items-center gap-2 rounded-md px-2 py-2 text-left transition-colors duration-150 hover:bg-muted/60 focus-ring motion-reduce:transition-none md:min-h-0',
          className,
        )}
        {...data}
      >
        {content}
      </button>
    </li>
  );
}
