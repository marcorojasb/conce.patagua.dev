import { CONTACT_PAGE } from '@/lib/contact';
import { FOOTER_LINK } from './shared';

/** Pie de la barra: herramientas, el wiki, contacto y el repositorio. Pasa a dos renglones si no cabe (282 px en un teléfono de 320). */
export function SidebarFooter({ onOpenPlanner, onOpenSources }: { onOpenPlanner: () => void; onOpenSources: () => void }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 whitespace-nowrap border-t px-3 py-0.5 text-nota text-muted-foreground md:py-2.5 md:text-detalle">
      <div className="flex flex-wrap items-center gap-x-3">
        <button type="button" onClick={onOpenPlanner} className={FOOTER_LINK}>
          Planificador
        </button>
        <button type="button" onClick={onOpenSources} className={FOOTER_LINK}>
          Fuentes de datos
        </button>
        <a href="/wiki" className={FOOTER_LINK}>
          Wiki
        </a>
      </div>
      <div className="flex flex-wrap items-center gap-x-3">
        <a href={CONTACT_PAGE} className={FOOTER_LINK}>
          Contacto
        </a>
        <a href="https://github.com/marcorojasb/conce.patagua.dev" target="_blank" rel="noopener noreferrer" className={FOOTER_LINK}>
          Código abierto
          <span className="sr-only"> en GitHub (abre en otra pestaña)</span>
        </a>
      </div>
    </div>
  );
}
