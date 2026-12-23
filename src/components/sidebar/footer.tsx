import { CONTACT_PAGE } from '@/lib/contact';
import { FOOTER_LINK, FOOTER_ROW } from '@/components/ui/footer-links';

/** Pie de la barra: herramientas, el wiki, contacto y el repositorio. «Fuentes» y «Código» se leen completos con el lector de pantalla. */
export function SidebarFooter({ onOpenPlanner, onOpenSources }: { onOpenPlanner: () => void; onOpenSources: () => void }) {
  return (
    <div data-sidebar-footer className={FOOTER_ROW}>
      <button type="button" onClick={onOpenPlanner} className={FOOTER_LINK}>
        Planificador
      </button>
      <button type="button" onClick={onOpenSources} className={FOOTER_LINK}>
        Fuentes<span className="sr-only"> de datos</span>
      </button>
      <a href="/wiki" className={FOOTER_LINK}>
        Wiki
      </a>
      <a href={CONTACT_PAGE} className={FOOTER_LINK}>
        Contacto
      </a>
      <a href="https://github.com/marcorojasb/conce.patagua.dev" target="_blank" rel="noopener noreferrer" className={FOOTER_LINK}>
        Código<span className="sr-only"> abierto en GitHub (abre en otra pestaña)</span>
      </a>
    </div>
  );
}
