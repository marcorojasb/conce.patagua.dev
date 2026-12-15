import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

// El texto va siempre en foreground (AA en ambos temas); el tono lo dan el
// borde, el fondo y el ícono con los tokens semánticos (--stale, --live y, en
// el ícono de danger, --destructive-text vía text-destructive). Sobre el fondo
// de color de un aviso, el gris secundario de siempre no llega a AA en claro
// (4,2:1 sobre el ámbar): ahí se oscurece, para los rótulos de las barras,
// las esquinas de un tramo y los chips de adentro.
const TINTED = '[--muted-foreground:240_4%_40%] dark:[--muted-foreground:240_5%_64.9%]';
const TONES = {
  muted: 'border bg-muted/40 text-muted-foreground',
  warning: cn('border border-stale/30 bg-stale/10 text-foreground [&_svg]:text-stale', TINTED),
  danger: cn('border border-destructive/30 bg-destructive/10 text-foreground [&_svg]:text-destructive', TINTED),
  success: cn('border border-live/30 bg-live/10 text-foreground [&_svg]:text-live', TINTED),
  // Un corte avisado: el índigo con que el mapa dibuja los avisos oficiales (--official).
  official: cn('border border-official/30 bg-official/10 text-foreground [&_svg]:text-official', TINTED),
} as const;

interface Props {
  children: ReactNode;
  tone?: keyof typeof TONES;
  icon?: ReactNode;
  className?: string;
  /** Marcas para las pruebas («data-live-offline»). */
  [data: `data-${string}`]: string | boolean | undefined;
}

/** Caja de aviso o nota de las fichas y herramientas (un solo estilo por tono). */
export function Notice({ children, tone = 'muted', icon, className, ...data }: Props) {
  return (
    <div
      {...data}
      className={cn(
        'flex items-start gap-2 rounded-md p-2.5 text-detalle leading-snug',
        TONES[tone],
        className,
      )}
    >
      {icon && <span className="mt-0.5 shrink-0 [&_svg]:size-3.5">{icon}</span>}
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
