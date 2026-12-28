import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

// Filas de datos: a la izquierda qué es (con su pictograma), a la derecha el
// dato en chips, cifras o enlaces y, si hace falta, una nota corta debajo. En
// «Sobre estos datos», cada dato de la ficha con su fuente y su fecha, en vez
// de un párrafo que las cuenta una tras otra; en «Cómo pagar», cada medio de
// pago con lo que cuesta. Y los rótulos que usa la ficha («programada», «con
// GPS»), cada uno con lo que quiere decir.

export interface DataRow {
  key: string;
  icon?: ReactNode;
  /** Qué es: «Recorrido y paraderos», «Tarjeta BusApp». */
  what: ReactNode;
  /** El dato o su fuente: chips, cifras o enlaces. */
  value: ReactNode;
  /** Una oración corta, si la fuente sola no basta. */
  note?: ReactNode;
}

export function DataRows({ rows, className }: { rows: readonly DataRow[]; className?: string }) {
  return (
    <dl className={cn('divide-y divide-border/70', className)} data-rows>
      {rows.map((row) => (
        <div key={row.key} className="grid grid-cols-[minmax(0,7.5rem)_minmax(0,1fr)] gap-x-3 py-1.5 first:pt-0 last:pb-0" data-row={row.key}>
          <dt className="flex min-w-0 items-start gap-1.5 font-medium text-foreground [&_svg]:mt-0.5 [&_svg]:size-3.5 [&_svg]:shrink-0 [&_svg]:text-muted-foreground">
            {row.icon}
            <span className="min-w-0">{row.what}</span>
          </dt>
          <dd className="min-w-0">
            <div className="flex min-w-0 flex-wrap items-center gap-1">{row.value}</div>
            {row.note != null && <p className="mt-0.5 break-words">{row.note}</p>}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** Un rótulo de la ficha y lo que quiere decir, en una línea. */
export function TermList({ terms, className }: { terms: readonly { term: string; meaning: ReactNode }[]; className?: string }) {
  return (
    <dl className={cn('space-y-1', className)} data-term-list>
      {terms.map(({ term, meaning }) => (
        <div key={term}>
          <dt className="inline font-medium text-foreground">«{term}»</dt> <dd className="inline">{meaning}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Una fuente en un chip: nombre y fecha; con enlace si lo hay. */
export function SourceChip({ href, children, tone = 'muted' }: { href?: string; children: ReactNode; tone?: 'muted' | 'stale' }) {
  const className = cn(
    'inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-nota font-medium leading-tight',
    tone === 'stale' ? 'bg-stale/5 text-stale dark:bg-stale/10' : 'bg-muted text-foreground/70',
  );
  if (!href) return <span className={className}>{children}</span>;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={cn(className, 'underline decoration-foreground/25 underline-offset-2 hover:decoration-foreground focus-ring')}>
      {children}
    </a>
  );
}
