// Ficha de un tramo futuro (src/data/future-projects.ts): lo primero que dice
// es que todavía no existe y de dónde sale el dibujo; después el acto o
// documento oficial que lo hace entrar a la capa, lo que viene, quién lo
// anuncia y las fuentes con su fecha, para que cada dato se pueda revisar.

import type { ReactNode } from 'react';
import { AlertTriangle, Crosshair, ExternalLink, Milestone } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { SectionLabel } from '@/components/ui/section-label';
import { FloatingInfoPanel } from '@/components/floating-info-panel';
import { WikiLinkButton } from '@/components/wiki-link';
import { FUTURE_BACKING_LABEL, FUTURE_PRECISION_LABEL, FUTURE_PROJECT_BY_ID } from '@/data/future-projects';
import type { FutureProjectSheetProps } from '@/types/ui-contracts';

const PROJECT_EYEBROW = (
  <>
    <Milestone />
    Proyecto
  </>
);

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/** "2026-10-14" → "14-oct-2026"; "2025-04" → "abr-2025" (como en el wiki). */
function shortDate(iso: string): string {
  const [year, month, day] = iso.split('-');
  const name = MONTHS[Number(month) - 1] ?? month;
  return day ? `${Number(day)}-${name}-${year}` : `${name}-${year}`;
}

const LINK_CLASS =
  'rounded-sm text-foreground underline decoration-muted-foreground/50 underline-offset-2 hover:decoration-foreground focus-ring';

function ExternalAnchor({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={LINK_CLASS}>
      {children}
      <ExternalLink aria-hidden className="ml-1 inline size-3 align-[-1px] text-muted-foreground" />
    </a>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="py-2">
      <dt className="text-[11px] text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-[13px] leading-snug">{children}</dd>
    </div>
  );
}

export function FutureProjectSheet({ chrome, projectId, onFocus, traceError, onRetryTrace }: FutureProjectSheetProps) {
  const project = FUTURE_PROJECT_BY_ID.get(projectId);
  if (!project) return null;

  return (
    <FloatingInfoPanel
      chrome={chrome}
      title={project.title}
      eyebrow={PROJECT_EYEBROW}
      description={project.statusLabel}
      actions={
        <div className="flex flex-wrap gap-1.5">
          <WikiLinkButton kind="project" projectId={project.id} />
          <Button size="sm" variant="outline" onClick={onFocus}>
            <Crosshair className="size-3.5" />
            Centrar en el mapa
          </Button>
        </div>
      }
    >
      <div data-future-project={project.id} className="space-y-4">
        <Notice>
          <p className="font-medium text-foreground">Todavía no existe.</p>
          <p className="mt-1">
            {FUTURE_PRECISION_LABEL[project.precision]}: {project.precisionNote}
          </p>
        </Notice>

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

        <p className="text-[13px] leading-snug">{project.summary}</p>

        <dl className="divide-y border-y">
          <Fact label={FUTURE_BACKING_LABEL[project.backing]}>
            <ExternalAnchor href={project.act.href}>{project.act.label}</ExternalAnchor>
            <span className="text-muted-foreground tabular-nums">
              {' · '}
              {project.act.accessed ? `consultada el ${shortDate(project.act.date)}` : shortDate(project.act.date)}
            </span>
          </Fact>
          {project.next && <Fact label="Próximo hito">{project.next}</Fact>}
          {project.years && <Fact label="Plazo anunciado">{project.years}</Fact>}
          {project.investment && (
            <Fact label="Inversión anunciada">
              <span className="tabular-nums">{project.investment.amount}</span>
              <span className="text-muted-foreground"> · </span>
              <ExternalAnchor href={project.investment.source.href}>{project.investment.source.label}</ExternalAnchor>
            </Fact>
          )}
          {project.stations.length > 0 && (
            <Fact label="Estaciones anunciadas">{project.stations.join(' · ')}</Fact>
          )}
          <Fact label="Organismo">{project.agency}</Fact>
        </dl>

        <section aria-label="Fuentes">
          <SectionLabel aside={`Verificado el ${shortDate(project.checkedAt)}`}>Fuentes</SectionLabel>
          <ul className="divide-y border-y text-[12px] leading-snug">
            {project.sources.map((source) => (
              <li key={source.href} className="flex items-baseline justify-between gap-3 py-1.5">
                <ExternalAnchor href={source.href}>{source.label}</ExternalAnchor>
                <span className="shrink-0 text-muted-foreground tabular-nums">
                  {source.accessed ? `consultada el ${shortDate(source.date)}` : shortDate(source.date)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </FloatingInfoPanel>
  );
}
