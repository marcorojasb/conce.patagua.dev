import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

interface Props {
  label: ReactNode;
  value: ReactNode;
  detail?: ReactNode;
  /** Una pieza dibujada entre la cifra y el detalle (la tira del día, una barra): no cuenta como renglón del detalle. */
  chart?: ReactNode;
  compact?: boolean;
  className?: string;
}

/** Cifra destacada con su rótulo (fichas, planificador, tarjeta de inicio). */
export function StatTile({ label, value, detail, chart, compact = false, className }: Props) {
  return (
    <div className={cn('min-w-0 rounded-md bg-muted/60', compact ? 'px-2 py-1.5' : 'px-2.5 py-2', className)}>
      <div className="text-balance text-nota leading-tight text-muted-foreground">{label}</div>
      <div
        className={cn(
          'mt-0.5 font-semibold tabular-nums leading-tight text-foreground',
          compact ? 'text-cuerpo' : 'text-destacado',
        )}
      >
        {value}
      </div>
      {chart}
      {detail != null && (
        <div className="mt-0.5 text-balance text-nota tabular-nums leading-snug text-muted-foreground" data-stat-detail>
          {detail}
        </div>
      )}
    </div>
  );
}
