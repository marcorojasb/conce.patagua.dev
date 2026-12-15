import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

// Fila de cifras: dos a cuatro números que cuentan un hecho, cada uno con su
// rótulo chico debajo («43 micros por otra calle · 2 días · 0 por aquí»), en
// vez de la oración que los encadena. La cifra que cambia la lectura (la que
// dice «no pasa») puede ir en el tono de lo que avisa.

export interface Figure {
  key: string;
  value: ReactNode;
  /** Qué cuenta, en dos o tres palabras: «micros por otra calle», «días». */
  label: string;
  /** `stale`: la cifra que avisa (ninguna pasó, el último día fue hace mucho). */
  tone?: 'default' | 'stale';
}

export function FigureRow({ figures, className, ...data }: { figures: readonly Figure[]; className?: string; [data: `data-${string}`]: string | undefined }) {
  return (
    <dl {...data} className={cn('flex flex-wrap items-start gap-x-4 gap-y-1.5', className)} data-figure-row>
      {figures.map((figure) => (
        <div key={figure.key} className="flex min-w-0 flex-col" data-figure={figure.key}>
          <dt className="order-2 text-nota leading-tight text-muted-foreground">{figure.label}</dt>
          <dd
            className={cn(
              'order-1 text-destacado font-semibold leading-tight tabular-nums',
              figure.tone === 'stale' ? 'text-stale' : 'text-foreground',
            )}
          >
            {figure.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}
