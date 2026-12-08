// Ficha de un corredor interurbano sin GTFS (Florida, Yumbel). Primero lo que
// falta (horario y paraderos) y de dónde sale el dibujo; después lo que sirve
// para viajar: dónde se toma, por qué camino va, cuánto demora y cuesta, los
// buses rurales con horario fijo que también llegan, quién lo opera y las
// fuentes. Todo sale del artículo del wiki (src/data/interurban-corridors.ts).

import { useEffect, useState, type ReactNode } from 'react';
import { AlertTriangle, ChevronRight, Crosshair, ExternalLink } from 'lucide-react';
import { Pictogram } from '@/components/brand/pictogram';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { SectionLabel } from '@/components/ui/section-label';
import { FloatingInfoPanel } from '@/components/floating-info-panel';
import { WikiLinkButton } from '@/components/wiki-link';
import {
  CORRIDOR_BY_ID,
  loadCorridorGeometry,
  loadedCorridorGeometry,
  type CorridorGeometry,
} from '@/data/interurban-corridors';
import { RURAL_SERVICE_BY_CODE } from '@/data/rural-services';
import { MONTH_ABBREVIATIONS } from '@/lib/chile-time';
import type { CorridorDetailSheetProps } from '@/types/ui-contracts';

const EYEBROW = (
  <>
    <Pictogram kind="interurbano" />
    Corredor interurbano
  </>
);

const LINK_CLASS =
  'rounded-sm text-foreground underline decoration-muted-foreground/50 underline-offset-2 hover:decoration-foreground focus-ring';

/** "2026-11-25" → "25 nov 2026". */
function readableDate(iso: string): string {
  const [year, month, day] = iso.split('-');
  return `${Number(day)} ${MONTH_ABBREVIATIONS[Number(month) - 1]} ${year}`;
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="py-2">
      <dt className="text-nota text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-cuerpo leading-snug">{children}</dd>
    </div>
  );
}

/** El largo de cada camino sale del trazado: aparece cuando el chunk llega (la capa ya lo pidió). */
function useCorridorKm(): CorridorGeometry['km'] | null {
  const [geometry, setGeometry] = useState(loadedCorridorGeometry);
  useEffect(() => {
    if (geometry) return;
    let cancelled = false;
    loadCorridorGeometry().then(
      (g) => {
        if (!cancelled) setGeometry(g);
      },
      () => {},
    );
    return () => {
      cancelled = true;
    };
  }, [geometry]);
  return geometry?.km ?? null;
}

export function CorridorDetailSheet({ chrome, corridorId, onFocus, traceError, onRetryTrace, onSelectRural }: CorridorDetailSheetProps) {
  const km = useCorridorKm();
  const corridor = CORRIDOR_BY_ID.get(corridorId);
  if (!corridor) return null;
  const rural = (corridor.ruralCodes ?? []).flatMap((code) => {
    const service = RURAL_SERVICE_BY_CODE.get(code);
    return service ? [service] : [];
  });

  return (
    <FloatingInfoPanel
      chrome={chrome}
      title={corridor.title}
      eyebrow={EYEBROW}
      description={corridor.subtitle}
      actions={
        <div className="flex flex-wrap gap-1.5">
          <WikiLinkButton kind="slug" slug={corridor.wikiSlug} />
          <Button size="sm" variant="outline" onClick={onFocus}>
            <Crosshair className="size-3.5" />
            Centrar en el mapa
          </Button>
        </div>
      }
    >
      <div data-corridor={corridor.id} className="space-y-4">
        <Notice>
          <p className="font-medium text-foreground">Sin horario ni paraderos publicados</p>
          <p className="mt-1">
            Son buses privados, sin contrato con el Ministerio: no hay GTFS ni GPS. Trazado aproximado: une la salida y la
            llegada por los caminos de OpenStreetMap. Tiempos y tarifas son de referencia.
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

        <section aria-label="Dónde se toma">
          <SectionLabel>Dónde se toma</SectionLabel>
          <dl className="divide-y border-y">
            <Fact label="En Concepción">
              {corridor.from.name}
              {corridor.fromNote && <p className="mt-0.5 text-detalle text-muted-foreground">{corridor.fromNote}</p>}
            </Fact>
            <Fact label="Llega a">{corridor.to.name}</Fact>
          </dl>
        </section>

        <section aria-label="Por dónde va">
          <SectionLabel>{corridor.variants.length > 1 ? `Dos caminos, según la empresa y la hora` : 'Por dónde va'}</SectionLabel>
          <ul className="divide-y border-y">
            {corridor.variants.map((variant) => (
              <li key={variant.id} className="py-2" data-corridor-variant={variant.id}>
                <p className="flex items-baseline justify-between gap-2 text-cuerpo font-medium">
                  <span>{variant.name}</span>
                  {km?.[variant.id] != null && (
                    <span className="shrink-0 text-detalle font-normal text-muted-foreground">{km[variant.id]} km</span>
                  )}
                </p>
                <p className="mt-0.5 text-detalle leading-snug text-muted-foreground">{variant.detail}</p>
              </li>
            ))}
          </ul>
        </section>

        <section aria-label="El viaje">
          <SectionLabel>El viaje</SectionLabel>
          <dl className="divide-y border-y">
            {corridor.facts.map((fact) => (
              <Fact key={fact.label} label={fact.label}>
                {fact.value}
              </Fact>
            ))}
          </dl>
          {corridor.notes && corridor.notes.length > 0 && (
            <ul className="mt-2 list-disc space-y-1 pl-4 text-detalle leading-snug text-muted-foreground">
              {corridor.notes.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
          )}
        </section>

        {rural.length > 0 && (
          <section aria-label="Con horario fijo">
            <SectionLabel>Con horario fijo</SectionLabel>
            <p className="mb-2 text-detalle leading-snug text-muted-foreground">
              También llegan a {corridor.destination} {rural.length === 1 ? 'un bus rural subsidiado' : `${rural.length} buses rurales subsidiados`},
              con horario y tarifa de contrato.
            </p>
            <ul className="divide-y border-y">
              {rural.map((service) => (
                <li key={service.code}>
                  <button
                    type="button"
                    onClick={() => onSelectRural(service.code)}
                    className="group flex w-full items-center gap-2 py-2 text-left focus-ring"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-cuerpo font-medium leading-snug">{service.name}</div>
                      <div className="text-nota leading-snug text-muted-foreground">Bus rural {service.code}</div>
                    </div>
                    <ChevronRight className="size-3.5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-foreground" />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section aria-label="Quién lo opera">
          <SectionLabel>Quién lo opera</SectionLabel>
          <ul className="divide-y border-y">
            {corridor.operators.map((op) => (
              <li key={op.name} className="py-2">
                <p className="text-cuerpo leading-snug">{op.name}</p>
                <p className="mt-0.5 text-detalle leading-snug text-muted-foreground">{op.detail}</p>
              </li>
            ))}
          </ul>
        </section>

        <section aria-label="Fuentes">
          <SectionLabel aside={<span className="whitespace-nowrap">Cotejadas el {readableDate(corridor.checked)}</span>}>Fuentes</SectionLabel>
          <ul className="divide-y border-y text-detalle leading-snug">
            {corridor.sources.map((source) => (
              <li key={source.href} className="py-1.5">
                <a href={source.href} target="_blank" rel="noopener noreferrer" className={LINK_CLASS}>
                  {source.label}
                  <ExternalLink aria-hidden className="ml-1 inline size-3 align-[-1px] text-muted-foreground" />
                </a>
              </li>
            ))}
            <li className="py-1.5 text-muted-foreground">Trazado: caminos de OpenStreetMap (© sus colaboradores, ODbL).</li>
          </ul>
        </section>
      </div>
    </FloatingInfoPanel>
  );
}
