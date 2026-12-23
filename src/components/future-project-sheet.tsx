// Ficha de un tramo futuro (src/data/future-projects.ts), con piezas en vez de
// frases: arriba que todavía no existe y quién lo hace, en chips; las etapas
// en una fila (hecha, en curso, por venir); las cifras; los hitos anunciados
// con su fecha y su fuente; las estaciones o las puntas en una tira y las
// fuentes principales en chips. Qué es el acto, qué tan fiel es el dibujo y
// todas las fuentes con su fecha van al pie, en «Sobre estos datos».

import { AlertTriangle, ExternalLink, FileCheck, Milestone } from 'lucide-react';
import { AboutDataFold, SourceList } from '@/components/about-data-fold';
import type { PictogramId } from '@/brand/pictograms';
import { Pictogram } from '@/components/brand/pictogram';
import { LineBadges, type BadgeLine } from '@/components/line-badges';
import { RouteBadge } from '@/components/route-badge';
import { Button } from '@/components/ui/button';
import { SourceChip } from '@/components/ui/data-rows';
import { FigureRow } from '@/components/ui/figure-row';
import { Notice } from '@/components/ui/notice';
import { StageSteps } from '@/components/ui/stage-steps';
import { StatusChip } from '@/components/ui/status-chip';
import { StopStrip } from '@/components/ui/stop-strip';
import { Timeline } from '@/components/ui/timeline';
import { FloatingInfoPanel } from '@/components/floating-info-panel';
import { CenterOnMapButton, SheetActions } from '@/components/sheet-actions';
import { WikiLinkButton } from '@/components/wiki-link';
import {
  FUTURE_BACKING_LABEL,
  FUTURE_PRECISION_LABEL,
  FUTURE_PROJECT_BY_ID,
  type FutureProject,
  type FutureProjectMode,
  type FutureProjectSource,
  type FutureProjectStop,
} from '@/data/future-projects';
import { findRoute, ROUTES_BY_ID } from '@/data/routes';
import { useProjectRoutes } from '@/hooks/use-route-projects';
import { useCurrentTheme } from '@/hooks/use-theme';
import { chileDate, formatIsoDate } from '@/lib/chile-time';
import { futureLineColor } from '@/lib/map-theme';
import type { RouteProjectLink } from '@/lib/route-projects';
import type { FutureProjectSheetProps } from '@/types/ui-contracts';

const PROJECT_EYEBROW = (
  <>
    <Milestone />
    Proyecto
  </>
);

const MODE_PICTOGRAM: Partial<Record<FutureProjectMode, PictogramId>> = { tren: 'biotren', corredor: 'micro', bus: 'micro' };

function LinkChip({ source, label = source.chip ?? source.label }: { source: FutureProjectSource; label?: string }) {
  return (
    <SourceChip href={source.href}>
      <ExternalLink aria-hidden className="size-3" />
      {label}
    </SourceChip>
  );
}

/** Una estación que ya existe lleva la insignia de la línea que llega hoy; una nueva, su chip punteado. */
function StopTag({ stop }: { stop: FutureProjectStop }) {
  if (stop.route) {
    const route = findRoute(stop.route)?.route;
    return (
      <span className="inline-flex items-center gap-1 text-nota font-medium text-live" data-future-today={stop.route}>
        <RouteBadge code={stop.route} color={route?.color ?? ''} neutral={!route} size="sm" />
        hoy
      </span>
    );
  }
  if (!stop.tag) return null;
  return <StatusChip tone={stop.tag === 'nueva' ? 'dashed' : 'muted'}>{stop.tag}</StatusChip>;
}

/** Las líneas que toca el proyecto, enteras (los dos sentidos), en el orden de route-projects.ts. */
function badgeLines(links: readonly RouteProjectLink[]): BadgeLine[] {
  return links.flatMap((link) => {
    const route = ROUTES_BY_ID.get(link.routeId);
    return route ? [{ service: route.id, code: route.code, color: route.color, routeId: route.id, directionId: null }] : [];
  });
}

/** Las fuentes con chip, sin repetir: el acto, la de la inversión y las que la ficha nombra. */
function keySources(project: FutureProject): FutureProjectSource[] {
  const all = [{ ...project.act, chip: project.act.label }, ...(project.investment ? [project.investment.source] : []), ...project.sources];
  const seen = new Set<string>();
  return all.filter((source) => {
    if (!source.chip || seen.has(source.href)) return false;
    seen.add(source.href);
    return true;
  });
}

export function FutureProjectSheet({ chrome, projectId, onFocus, traceError, onRetryTrace, onSelectRoute }: FutureProjectSheetProps) {
  const project = FUTURE_PROJECT_BY_ID.get(projectId);
  if (!project) return null;
  return <ProjectSheet chrome={chrome} project={project} onFocus={onFocus} traceError={traceError} onRetryTrace={onRetryTrace} onSelectRoute={onSelectRoute} />;
}

function ProjectSheet({
  chrome,
  project,
  onFocus,
  traceError,
  onRetryTrace,
  onSelectRoute,
}: Omit<FutureProjectSheetProps, 'projectId'> & { project: FutureProject }) {
  const theme = useCurrentTheme();
  const routeLinks = useProjectRoutes(project);
  const pictogram = MODE_PICTOGRAM[project.mode];
  const today = chileDate(new Date());
  const figures = [
    ...project.figures.map((figure, i) => ({ key: `${i}`, ...figure })),
    ...(project.investment ? [{ key: 'inversion', value: project.investment.amount, label: project.investment.label }] : []),
  ];
  const stops = project.line.stops.map((stop, i) => ({
    key: `${i}-${stop.name}`,
    name: stop.name,
    planned: i > 0 && !stop.route,
    tag: <StopTag stop={stop} />,
  }));

  return (
    <FloatingInfoPanel
      chrome={chrome}
      title={project.title}
      eyebrow={PROJECT_EYEBROW}
      description={project.statusLabel}
      headerTools={<WikiLinkButton kind="project" projectId={project.id} iconOnly />}
      actions={
        <SheetActions>
          <CenterOnMapButton onClick={onFocus} />
        </SheetActions>
      }
    >
      <div data-future-project={project.id} className="space-y-4">
        <p className="flex flex-wrap gap-1" data-future-state>
          <StatusChip tone="dashed">Todavía no existe</StatusChip>
          <StatusChip tone="muted" icon={pictogram ? <Pictogram kind={pictogram} /> : undefined}>
            {project.agency}
          </StatusChip>
        </p>

        {traceError && (
          <Notice tone="danger" icon={<AlertTriangle />}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>No se pudo cargar el trazado en el mapa.</span>
              <Button size="sm" variant="outline" onClick={onRetryTrace}>
                Reintentar
              </Button>
            </div>
          </Notice>
        )}

        <StageSteps stages={project.stages.map((stage) => ({ key: stage.label, ...stage }))} />

        <FigureRow figures={figures} />

        {project.chips.length > 0 && (
          <p className="flex flex-wrap gap-1">
            {project.chips.map((chip) => (
              <StatusChip key={chip} tone="muted">
                {chip}
              </StatusChip>
            ))}
          </p>
        )}

        {project.milestones.length > 0 && (
          <section aria-label="Próximos hitos" data-future-milestones>
            <p className="mb-1.5 text-detalle text-muted-foreground">Próximos hitos</p>
            <Timeline
              events={[...project.milestones]
                .sort((a, b) => a.when.localeCompare(b.when))
                .map((milestone) => ({
                  key: `${milestone.when}-${milestone.title}`,
                  when: milestone.whenLabel ?? formatIsoDate(milestone.when),
                  title: milestone.title,
                  state: milestone.when.slice(0, today.length) <= today ? 'done' : 'next',
                  detail: (
                    <>
                      {milestone.chips?.map((chip) => (
                        <StatusChip key={chip} tone="muted">
                          {chip}
                        </StatusChip>
                      ))}
                      {milestone.sources.map((source) => (
                        <LinkChip key={source.href} source={source} />
                      ))}
                    </>
                  ),
                }))}
            />
          </section>
        )}

        <section aria-label={project.line.label} data-future-line>
          <p className="mb-1 text-detalle text-muted-foreground">{project.line.label}</p>
          <StopStrip color={futureLineColor(project.mode, theme)} label={`${project.line.label} de ${project.title}`} stops={stops} />
        </section>

        {routeLinks.length > 0 && (
          <section aria-label="Líneas de hoy por aquí" data-future-routes>
            <p className="mb-1.5 text-detalle text-muted-foreground">Líneas de hoy por aquí</p>
            <LineBadges lines={badgeLines(routeLinks)} onSelectRoute={onSelectRoute} />
          </section>
        )}

        <section aria-label="Fuentes" data-future-sources>
          <p className="mb-1.5 text-detalle text-muted-foreground">Fuentes</p>
          <p className="flex flex-wrap gap-1">
            {/* El respaldo va a la vista, antes del acto que lo prueba: es lo que hace del tramo algo más que un anuncio. */}
            <StatusChip tone="muted" icon={<FileCheck />}>
              {FUTURE_BACKING_LABEL[project.backing]}
            </StatusChip>
            {keySources(project).map((source) => (
              <LinkChip key={source.href} source={source} />
            ))}
          </p>
        </section>

        <AboutDataFold source={[FUTURE_PRECISION_LABEL[project.precision], `verificado el ${formatIsoDate(project.checkedAt)}`]}>
          <p>
            {FUTURE_BACKING_LABEL[project.backing]}: {project.backingAbout}
          </p>
          <p>
            {FUTURE_PRECISION_LABEL[project.precision]}: {project.precisionAbout}
          </p>
          <SourceList
            items={project.sources.map((source) => ({
              label: source.label,
              href: source.href,
              aside: source.accessed ? `consultada el ${formatIsoDate(source.date)}` : formatIsoDate(source.date),
            }))}
          />
        </AboutDataFold>
      </div>
    </FloatingInfoPanel>
  );
}
