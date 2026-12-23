// «En proyecto» de la ficha de una línea: los tramos futuros que van por su
// recorrido, la siguen desde una cabecera o corren en paralelo (la regla está
// en src/lib/route-projects.ts). Cada fila lleva el trazo con que el mapa los
// dibuja y cómo tocan la línea, y abre la ficha del proyecto. Sin proyectos
// cerca, la sección no sale.

import { ChevronRight } from 'lucide-react';
import { LineSwatch } from '@/components/map/map-swatches';
import { SectionLabel } from '@/components/ui/section-label';
import { StatusChip } from '@/components/ui/status-chip';
import { FUTURE_PROJECT_BY_ID } from '@/data/future-projects';
import { useRouteProjects } from '@/hooks/use-route-projects';
import { useCurrentTheme } from '@/hooks/use-theme';
import { FUTURE_LINE, futureLineColor } from '@/lib/map-theme';
import { relationText } from '@/lib/route-projects';
import type { Route } from '@/types/transport';

export function RouteProjects({ route, onSelectProject }: { route: Route; onSelectProject: (id: string) => void }) {
  const theme = useCurrentTheme();
  const links = useRouteProjects(route);
  if (links.length === 0) return null;
  return (
    <section aria-label="En proyecto" data-route-projects>
      {/* Que todavía no existen se dice una vez, junto al título, y no en cada fila. */}
      <SectionLabel aside={<StatusChip tone="dashed">{links.length > 1 ? 'Todavía no existen' : 'Todavía no existe'}</StatusChip>}>
        En proyecto
      </SectionLabel>
      <ul className="-mt-1 divide-y">
        {links.map((link) => {
          const project = FUTURE_PROJECT_BY_ID.get(link.projectId);
          if (!project) return null;
          return (
            <li key={link.projectId}>
              <button
                type="button"
                onClick={() => onSelectProject(project.id)}
                className="group flex w-full items-center gap-2.5 py-2.5 text-left focus-ring"
                data-route-project={project.id}
                data-relation={link.relation}
              >
                <span aria-hidden className="flex shrink-0 items-center">
                  <LineSwatch
                    color={futureLineColor(project.mode, theme)}
                    dash={FUTURE_LINE.dash}
                    weight={FUTURE_LINE.weight}
                    cap="butt"
                    casing={false}
                    width={32}
                  />
                </span>
                <div className="min-w-0 flex-1">
                  <span className="block text-cuerpo font-medium leading-5">{project.title}</span>
                  <span className="block text-nota text-muted-foreground" data-route-project-relation>
                    {relationText(link)}
                  </span>
                </div>
                <ChevronRight className="size-3.5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-foreground" />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
