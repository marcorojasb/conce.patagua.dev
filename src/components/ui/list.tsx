// Listas de las fichas: filas separadas por líneas, no una tarjeta con borde
// por fila (AGENTS.md). Con onClick la fila es un botón; sin él es solo
// contenido, un <li> sin acción (nada que tocar que no haga nada).

import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from '@/lib/utils';

export { ListRowText } from './list-row-text';

export function List({ className, ...props }: HTMLAttributes<HTMLUListElement>) {
  return <ul className={cn('divide-y', className)} {...props} />;
}

interface ListRowProps {
  /** En fila: la insignia, un ListRowText y lo de la derecha (hora, precio, estado o chevron). */
  children: ReactNode;
  onClick?: () => void;
  className?: string;
  /** Bajo el botón, dentro del mismo <li>: lo que acompaña a la fila sin ser parte de su acción. */
  after?: ReactNode;
}

/** Fila de una List. Los data-* que reciba pasan al botón o, sin acción, al <li>. */
export function ListRow({ children, onClick, className, after, ...data }: ListRowProps) {
  if (!onClick) {
    if (after == null) {
      return (
        <li className={cn('flex items-center gap-2 py-2', className)} {...data}>
          {children}
        </li>
      );
    }
    return (
      <li {...data}>
        <div className={cn('flex items-center gap-2 py-2', className)}>{children}</div>
        {after}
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
        {children}
      </button>
      {after}
    </li>
  );
}
