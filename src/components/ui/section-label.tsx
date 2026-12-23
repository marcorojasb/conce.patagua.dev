import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

interface Props {
  children: ReactNode;
  /** Ícono antes del texto: solo cuando dice algo (el medio, el tipo de lugar o un estado como "en vivo"), no de adorno. */
  icon?: ReactNode;
  /** Dato a la derecha (conteo, hora, estado). */
  aside?: ReactNode;
  className?: string;
}

/**
 * Título de sección de las fichas y herramientas, con un dato opcional a la
 * derecha. El título va en la letra de títulos (Roboto Condensed 700, la de la insignia); el dato, en Inter. En «destacado» (15 px), sobre las filas que encabeza («cuerpo»,
 * 13 px): del mismo tamaño se perdía entre ellas en los paneles largos.
 */
export function SectionLabel({ children, icon, aside, className }: Props) {
  return (
    <div
      className={cn(
        'mb-2 flex items-baseline justify-between gap-2 text-destacado font-semibold leading-tight text-foreground',
        className,
      )}
    >
      {/* Con ícono, la línea base es la del texto y no la del ícono: así el dato de la derecha queda a su altura. */}
      <span className="flex min-w-0 items-baseline gap-1.5 [&_svg]:size-3.5 [&_svg]:shrink-0 [&>svg:first-child]:self-center">
        {icon}
        {/* Pasa de renglón en vez de cortarse: «Recorridos que paran cerca» no cabe junto a su conteo en 320 px. */}
        <span className="min-w-0 text-balance font-display font-bold">{children}</span>
      </span>
      {aside != null && <span className="shrink-0 text-detalle font-normal tabular-nums text-muted-foreground">{aside}</span>}
    </div>
  );
}
