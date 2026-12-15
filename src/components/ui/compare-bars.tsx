import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

// Barras comparadas: una cifra contra su referencia («hoy» contra «lo común»,
// el programa contra la flota real). Cada barra mide lo que su cifra, desde
// cero, contra la mayor; la cifra y su rótulo van escritos al lado, así el
// lector de pantalla los lee y la barra queda de adorno (aria-hidden). Todo
// en <span>: también va dentro de un botón (el detalle de una fila de línea).

const TONES = {
  stale: 'bg-stale',
  live: 'bg-live',
  foreground: 'bg-foreground/70',
  muted: 'bg-muted-foreground/35',
} as const;

export type CompareBarTone = keyof typeof TONES;

export interface CompareBar {
  key: string;
  /** Rótulo corto: «hoy», «lo común», «programa». */
  label: ReactNode;
  value: number;
  /** La cifra escrita, con su unidad: «21 min», «4 km/h». */
  display: ReactNode;
  tone?: CompareBarTone;
  /** La cifra que importa va más grande; la referencia, en gris. */
  emphasis?: boolean;
}

interface Props {
  bars: CompareBar[];
  /** Tope común cuando varias comparaciones van una bajo otra; sin él, la mayor. */
  max?: number;
  className?: string;
}

/** Ancho de cada barra en %: desde cero, nunca menos de un trazo visible. */
export function barWidths(values: number[], max?: number): number[] {
  const top = Math.max(max ?? 0, ...values, 0);
  return values.map((v) => (top > 0 && v > 0 ? Math.max(3, Math.round((v / top) * 100)) : 0));
}

export function CompareBars({ bars, max, className }: Props) {
  const widths = barWidths(
    bars.map((b) => b.value),
    max,
  );
  return (
    <span className={cn('grid grid-cols-[auto_auto_1fr] items-center gap-x-2 gap-y-1', className)} data-compare-bars>
      {bars.map((bar, i) => (
        <span key={bar.key} className="contents">
          <span className="text-nota leading-tight text-muted-foreground">{bar.label}</span>
          <span
            className={cn(
              'text-right tabular-nums leading-tight',
              bar.emphasis ? 'text-destacado font-semibold text-foreground' : 'text-cuerpo text-muted-foreground',
            )}
          >
            {bar.display}
          </span>
          <span aria-hidden className="block h-2 min-w-0">
            <span className={cn('block h-2 rounded-full', TONES[bar.tone ?? 'muted'])} style={{ width: `${widths[i]}%` }} />
          </span>
        </span>
      ))}
    </span>
  );
}
