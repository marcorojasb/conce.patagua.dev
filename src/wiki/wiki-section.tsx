// Sección de un artículo del wiki: su título en la letra de los títulos del
// sitio. En el teléfono, como en la versión móvil de un wiki, cada sección
// va plegada bajo su título y se abre al tocarlo: la entrada, la ficha y la
// lista de secciones caben en una pantalla. En el escritorio va abierta,
// salvo las que el artículo pliega a propósito (historia larga, pendientes).
//
// Con `data-toc` entra a la tabla de contenidos (src/wiki/article-page.tsx),
// que la abre al elegirla; su ancla es el título (/wiki/biotren#tarifas-vigentes-2026).

import { use, useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { useMediaQuery } from '@/hooks/use-media-query';
import { MD } from '@/lib/breakpoints';
import { cn } from '@/lib/utils';
import { anchorId } from './article-context';
import { PrintEdition } from './print-edition';

const PHONE_QUERY = `(max-width: ${MD - 1}px)`;

/** Teléfono: las secciones van plegadas. Nunca en la edición impresa. */
export function useFoldedSections(): boolean {
  const printing = use(PrintEdition);
  const phone = useMediaQuery(PHONE_QUERY, false);
  return phone && !printing;
}

/** El título de una sección abierta. */
export function SectionHeading({ title, id = anchorId(title), className }: { title: string; id?: string; className?: string }) {
  return (
    <h2 id={id} data-toc={title} className={cn('wiki-h2 scroll-mt-4', className)}>
      {title}
    </h2>
  );
}

/**
 * Sección plegable: el mismo título, sobre una línea, y una flecha que dice que se
 * abre. Como <details>, el buscador de la página y la tabla de contenidos la
 * abren solos. El título sigue siendo un <h2> (dentro del <summary>), así el
 * lector de pantalla salta de sección en sección también en el teléfono.
 */
export function FoldSection({
  title,
  id = anchorId(title),
  label,
  defaultOpen = false,
  className,
  children,
}: {
  title: string;
  id?: string;
  /** Nombre de la sección para el lector de pantalla (las del pie). */
  label?: string;
  defaultOpen?: boolean;
  className?: string;
  children: ReactNode;
}) {
  // `open` controlado: el <details> de React no trae `defaultOpen`.
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section data-fold aria-label={label} className={className}>
      <details id={id} data-toc={title} className="group scroll-mt-4" open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
        <summary className="wiki-h2 flex min-h-11 cursor-pointer list-none items-center gap-2 border-b py-1 focus-ring marker:content-none [&::-webkit-details-marker]:hidden">
          <ChevronDown
            aria-hidden
            className="size-4 shrink-0 -rotate-90 text-muted-foreground transition-transform group-open:rotate-0 motion-reduce:transition-none"
          />
          <h2 className="min-w-0 flex-1">{title}</h2>
        </summary>
        <div className="space-y-3 pt-3">{children}</div>
      </details>
    </section>
  );
}

/**
 * Sección del pie del artículo («Véase también», «Referencias»): abierta en
 * el escritorio y plegada en el teléfono, como las del artículo.
 */
export function FooterSection({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  const folded = useFoldedSections();
  if (folded) {
    return (
      <FoldSection id={id} title={title} label={title}>
        {children}
      </FoldSection>
    );
  }
  return (
    <section aria-label={title}>
      <SectionHeading id={id} title={title} className="mb-3" />
      {children}
    </section>
  );
}
