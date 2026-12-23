import * as React from 'react';
import * as ScrollAreaPrimitive from '@radix-ui/react-scroll-area';
import { cn } from '@/lib/utils';

/**
 * `data-at-start` y `data-at-end` en la raíz: "false" mientras queda contenido
 * arriba o abajo. De ahí salen los degradados de `scroll-fade-y` (index.css).
 * Se recalcula al desplazarse y cuando cambia el alto del área o de su
 * contenido (la hoja cambia de altura, se abre un desplegable) sin
 * desplazarse. Solo en las áreas con ese degradado: en las demás nadie lee la
 * marca.
 */
function useEdgeFlags(viewportRef: React.RefObject<HTMLDivElement | null>, enabled: boolean) {
  React.useEffect(() => {
    if (!enabled) return undefined;
    const viewport = viewportRef.current;
    const root = viewport?.parentElement;
    if (!viewport || !root) return undefined;
    const mark = () => {
      // 1 px de holgura: con DPR fraccional scrollTop no llega justo al final.
      const atStart = String(viewport.scrollTop <= 1);
      const atEnd = String(viewport.scrollTop + viewport.clientHeight >= viewport.scrollHeight - 1);
      if (root.dataset.atStart !== atStart) root.dataset.atStart = atStart;
      if (root.dataset.atEnd !== atEnd) root.dataset.atEnd = atEnd;
    };
    const resize = new ResizeObserver(mark);
    resize.observe(viewport);
    // Radix envuelve los hijos en un div: su alto es el del contenido.
    if (viewport.firstElementChild) resize.observe(viewport.firstElementChild);
    viewport.addEventListener('scroll', mark, { passive: true });
    mark();
    // Un área nueva (otra pestaña de la ficha) parte arriba: quien siga el
    // desplazamiento desde afuera (FloatingInfoPanel) se entera por un scroll.
    viewport.dispatchEvent(new Event('scroll'));
    return () => {
      viewport.removeEventListener('scroll', mark);
      resize.disconnect();
    };
  }, [viewportRef, enabled]);
}

export const ScrollArea = React.forwardRef<
  React.ElementRef<typeof ScrollAreaPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof ScrollAreaPrimitive.Root>
>(({ className, children, ...props }, ref) => {
  const viewportRef = React.useRef<HTMLDivElement>(null);
  useEdgeFlags(viewportRef, className?.split(/\s+/).includes('scroll-fade-y') ?? false);
  return (
    <ScrollAreaPrimitive.Root
      ref={ref}
      className={cn('relative max-w-full overflow-hidden', className)}
      {...props}
    >
      <ScrollAreaPrimitive.Viewport
        ref={viewportRef}
        className="h-full w-full max-w-full overflow-x-hidden rounded-[inherit] [&>div]:!block [&>div]:!max-w-full [&>div]:!min-w-0"
      >
        {children}
      </ScrollAreaPrimitive.Viewport>
      <ScrollBar />
      <ScrollAreaPrimitive.Corner />
    </ScrollAreaPrimitive.Root>
  );
});
ScrollArea.displayName = ScrollAreaPrimitive.Root.displayName;

const ScrollBar = React.forwardRef<
  React.ElementRef<typeof ScrollAreaPrimitive.ScrollAreaScrollbar>,
  React.ComponentPropsWithoutRef<typeof ScrollAreaPrimitive.ScrollAreaScrollbar>
>(({ className, orientation = 'vertical', ...props }, ref) => (
  <ScrollAreaPrimitive.ScrollAreaScrollbar
    ref={ref}
    orientation={orientation}
    className={cn(
      'flex touch-none select-none transition-colors',
      orientation === 'vertical' && 'h-full w-2.5 border-l border-l-transparent p-px',
      orientation === 'horizontal' && 'h-2.5 flex-col border-t border-t-transparent p-px',
      className,
    )}
    {...props}
  >
    <ScrollAreaPrimitive.ScrollAreaThumb className="relative flex-1 rounded-full bg-border" />
  </ScrollAreaPrimitive.ScrollAreaScrollbar>
));
ScrollBar.displayName = ScrollAreaPrimitive.ScrollAreaScrollbar.displayName;

export { ScrollBar };
