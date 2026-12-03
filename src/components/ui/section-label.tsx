import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

interface Props {
  children: ReactNode;
  /** Ícono antes del texto: solo cuando dice un estado (p. ej. "en vivo"), no de adorno. */
  icon?: ReactNode;
  /** Dato a la derecha (conteo, hora, estado). */
  aside?: ReactNode;
  className?: string;
}

/** Título de sección de las fichas y herramientas, con un dato opcional a la derecha. */
export function SectionLabel({ children, icon, aside, className }: Props) {
  return (
    <div
      className={cn(
        'mb-2 flex items-baseline justify-between gap-2 text-[12px] font-semibold leading-tight text-foreground',
        className,
      )}
    >
      <span className="flex min-w-0 items-center gap-1.5 [&_svg]:size-3.5 [&_svg]:shrink-0">
        {icon}
        <span className="truncate">{children}</span>
      </span>
      {aside != null && <span className="shrink-0 font-normal tabular-nums text-muted-foreground">{aside}</span>}
    </div>
  );
}
