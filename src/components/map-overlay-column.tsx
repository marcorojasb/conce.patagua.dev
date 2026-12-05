// Columna izquierda sobre el mapa: arriba el control de micros, los avisos,
// "Cerca de ti" y la tarjeta de inicio; abajo la leyenda. Lo de arriba nunca
// pasa por debajo de la leyenda: si no cabe, se desplaza. La leyenda se apoya
// sobre la atribución (--sheet-bottom), que en una pantalla angosta ocupa dos
// líneas y todo el ancho.

import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export function MapOverlayColumn({
  children,
  legend,
  hideLegendOnPhone,
}: {
  children: ReactNode;
  legend: ReactNode;
  /** Bajo 640 px con una ficha abierta: la hoja ocupa ese lugar. */
  hideLegendOnPhone: boolean;
}) {
  return (
    <div className="pointer-events-none absolute bottom-[calc(var(--sheet-bottom)+0.625rem)] left-2 top-2 z-10 flex max-w-[calc(100%-4rem)] flex-col justify-between gap-1.5 md:left-3 md:top-3">
      <div
        data-map-overlay="top-left"
        className="thin-scroll pointer-events-none -m-1 flex min-h-0 shrink flex-col items-start gap-1.5 overflow-y-auto p-1"
      >
        {children}
      </div>
      <div className={cn('pointer-events-auto shrink-0 self-start', hideLegendOnPhone && 'hidden sm:block')}>{legend}</div>
    </div>
  );
}

/** Un elemento de la columna: recibe el puntero y no pasa del ancho de la columna. */
export function OverlayItem({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('pointer-events-auto max-w-full', className)}>{children}</div>;
}
