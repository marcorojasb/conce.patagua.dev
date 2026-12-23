// Columna izquierda sobre el mapa: arriba el control de micros, los avisos,
// "Cerca de ti" (desde 640 px; en el teléfono es una hoja de abajo) y la
// tarjeta de inicio; abajo la leyenda. Lo de arriba nunca
// pasa por debajo de la leyenda: si no cabe, se desplaza. La leyenda se apoya
// sobre la atribución (--sheet-bottom), que en una pantalla angosta ocupa dos
// líneas y todo el ancho, y sobre la hoja de abajo del teléfono si la hay
// (--map-sheet-inset, use-map-sheet-inset.ts). Cuando lo de arriba no cabe,
// su borde de abajo se desvanece: una tarjeta cortada en seco bajo la leyenda
// parecía tapada por ella (revisión general, 8-12-2026).

import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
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
  const topRef = useRef<HTMLDivElement>(null);
  const more = useMoreBelow(topRef);
  return (
    <div className="pointer-events-none absolute bottom-[calc(var(--sheet-bottom)+var(--map-sheet-inset,0px)+0.625rem)] left-2 top-2 z-10 flex max-w-[calc(100%-4rem)] flex-col justify-between gap-1.5 md:left-3 md:top-3">
      <div
        ref={topRef}
        data-map-overlay="top-left"
        data-more-below={more || undefined}
        className="thin-scroll pointer-events-none -m-1 flex min-h-0 shrink flex-col items-start gap-1.5 overflow-y-auto p-1 data-[more-below]:[mask-image:linear-gradient(to_bottom,#000_calc(100%-2rem),transparent)]"
      >
        {children}
      </div>
      <div data-map-legend className={cn('pointer-events-auto shrink-0 self-start', hideLegendOnPhone && 'hidden sm:block')}>
        {legend}
      </div>
    </div>
  );
}

/**
 * Un elemento de la columna: recibe el puntero y no pasa del ancho de la
 * columna. Vacío no deja un hueco; la región que anuncia a los lectores de
 * pantalla (MapHints) no cuenta como vacía: escondida no se oiría.
 */
export function OverlayItem({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('pointer-events-auto max-w-full empty:hidden has-[>:only-child:empty:not([role=status])]:hidden', className)}>{children}</div>;
}

/** Queda contenido más abajo en la zona de arriba (se desplaza y no está al final). */
function useMoreBelow(ref: RefObject<HTMLDivElement | null>): boolean {
  const [more, setMore] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => setMore(el.scrollHeight - el.scrollTop - el.clientHeight > 4);
    update();
    const resize = new ResizeObserver(update);
    resize.observe(el);
    const mutation = new MutationObserver(update);
    mutation.observe(el, { childList: true, subtree: true });
    el.addEventListener('scroll', update, { passive: true });
    return () => {
      resize.disconnect();
      mutation.disconnect();
      el.removeEventListener('scroll', update);
    };
  }, [ref]);
  return more;
}
