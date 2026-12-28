import * as React from 'react';
import { cn } from '@/lib/utils';

/**
 * Una fila que se desplaza de lado: cosas cortas que no caben a lo ancho y que
 * en varios renglones taparían el mapa. El borde por donde sigue se difumina
 * (`data-more`, index.css), y si cabe entera no se difumina nada.
 */
export function ScrollRow({ className, children, ...props }: React.ComponentPropsWithoutRef<'div'>) {
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    const row = ref.current;
    if (!row) return undefined;
    const mark = () => {
      // 1 px de holgura: con DPR fraccional scrollLeft no llega justo al final.
      const start = row.scrollLeft > 1;
      const end = row.scrollLeft + row.clientWidth < row.scrollWidth - 1;
      const more = start && end ? 'both' : start ? 'start' : end ? 'end' : 'none';
      if (row.dataset.more !== more) row.dataset.more = more;
    };
    const resize = new ResizeObserver(mark);
    resize.observe(row);
    // El ancho de la fila no cambia al sumar o quitar algo: sí el de lo que lleva.
    const change = new MutationObserver(mark);
    change.observe(row, { childList: true });
    row.addEventListener('scroll', mark, { passive: true });
    mark();
    return () => {
      row.removeEventListener('scroll', mark);
      resize.disconnect();
      change.disconnect();
    };
  }, []);
  return (
    <div ref={ref} className={cn('scroll-row flex min-w-0 items-center', className)} {...props}>
      {children}
    </div>
  );
}
