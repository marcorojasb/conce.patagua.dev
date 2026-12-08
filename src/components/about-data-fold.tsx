import { ExternalLink } from 'lucide-react';
import { Fragment, type ReactNode } from 'react';
import { DisclosureSummary } from '@/components/ui/disclosure-summary';

/**
 * «Sobre estos datos»: el pie plegado de toda ficha (plan de unificación,
 * anatomía de ficha). Cerrado dice de dónde sale lo que muestra en una línea
 * («GTFS de Transapp del … · frecuencia: …», «Bases de licitación · leídas el
 * …»); abierto, cómo se armó el dibujo y las fuentes con su enlace. Lo que
 * cambia el viaje (no hay horario, todavía no existe) va arriba, en una
 * línea; la explicación técnica va aquí, al final.
 */
export function AboutDataFold({ source, children }: { source: readonly string[]; children: ReactNode }) {
  return (
    <details className="group border-t pt-3 text-detalle leading-snug text-muted-foreground" data-about-data>
      <DisclosureSummary>
        <span className="min-w-0">
          <span className="block font-medium text-foreground">Sobre estos datos</span>
          {/* Cada tramo entero en su línea: una fecha no se corta en el guion. */}
          <span className="block">
            {source.map((part, i) => (
              <Fragment key={part}>
                {i > 0 && ' · '}
                <span className="whitespace-nowrap">{part}</span>
              </Fragment>
            ))}
          </span>
        </span>
      </DisclosureSummary>
      <div className="mt-2 space-y-1.5 pl-5">{children}</div>
    </details>
  );
}

// En línea y no inline-flex: un rótulo largo se corta como el texto y el ícono sigue a la última palabra.
const linkClass = 'underline underline-offset-2 hover:text-foreground';

/** Enlace a una fuente, en el texto de «Sobre estos datos». */
export function SourceLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={linkClass}>
      {children}
      <ExternalLink className="ml-0.5 inline size-3 -translate-y-px" aria-hidden />
      <span className="sr-only"> (abre en otra pestaña)</span>
    </a>
  );
}

/** Las fuentes, una por renglón, con lo que va a la derecha (la fecha en que se leyó). */
export function SourceList({ items }: { items: readonly { href: string; label: string; aside?: string }[] }) {
  return (
    <ul className="divide-y border-y">
      {items.map((item) => (
        <li key={item.href} className="flex items-baseline justify-between gap-3 py-1.5">
          <SourceLink href={item.href}>{item.label}</SourceLink>
          {item.aside && <span className="shrink-0 tabular-nums">{item.aside}</span>}
        </li>
      ))}
    </ul>
  );
}
