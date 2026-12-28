import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

// Datos sueltos de una fila en un renglón: el ícono dice qué mide y el dato va
// al lado («desde las 08:18», «4 km/h», «1,4 km»). Sin fondo ni borde: el chip
// (StatusChip, CauseChip) queda para un estado o una causa, y en una lista larga
// se ve cuál lo tiene. Con pastillas grises en cada dato, todo pesaba lo mismo.

export interface Fact {
  key: string;
  icon: ReactNode;
  value: ReactNode;
  /** Lo que oye un lector de pantalla cuando el dato necesita su ícono para entenderse: «6 de 6 micros lentas». */
  spoken?: string;
}

export function FactLine({
  facts,
  className,
  ...data
}: { facts: readonly Fact[]; className?: string } & { [data: `data-${string}`]: string | boolean | undefined }) {
  if (facts.length === 0) return null;
  return (
    <ul {...data} className={cn('flex flex-wrap gap-x-3 gap-y-0.5 text-detalle leading-snug text-muted-foreground', className)} data-fact-line>
      {facts.map(({ key, icon, value, spoken }) => (
        <li key={key} className="inline-flex max-w-full items-center gap-1 tabular-nums [&_svg]:size-3.5 [&_svg]:shrink-0 [&_svg]:!text-muted-foreground" data-fact={key}>
          <span aria-hidden className="contents">
            {icon}
          </span>
          {spoken ? (
            <>
              <span aria-hidden>{value}</span>
              <span className="sr-only">{spoken}</span>
            </>
          ) : (
            value
          )}
        </li>
      ))}
    </ul>
  );
}
