// Ficha de un corredor interurbano sin GTFS (Florida, Yumbel), con piezas en
// vez de frases: arriba, en chips, lo que cambia el viaje (no hay paraderos
// publicados); después viaje y tarifa en cifras, cada cuánto pasan por días,
// dónde se toma, cada camino con su tira de puntos de paso, los buses rurales
// con horario fijo que también llegan y quién lo opera. De dónde sale el
// dibujo y las fuentes van al pie, en «Sobre estos datos». Todo sale del
// artículo del wiki (src/data/interurban-corridors.ts).

import { useEffect, useState } from 'react';
import { AlertTriangle, ChevronRight } from 'lucide-react';
import { AboutDataFold, SourceList } from '@/components/about-data-fold';
import { Pictogram } from '@/components/brand/pictogram';
import { Button } from '@/components/ui/button';
import { FigureRow } from '@/components/ui/figure-row';
import { Notice } from '@/components/ui/notice';
import { SectionLabel } from '@/components/ui/section-label';
import { StatusChip } from '@/components/ui/status-chip';
import { StopStrip } from '@/components/ui/stop-strip';
import { WeekDays } from '@/components/ui/week-days';
import { FloatingInfoPanel } from '@/components/floating-info-panel';
import { CenterOnMapButton, SheetActions } from '@/components/sheet-actions';
import { WikiLinkButton } from '@/components/wiki-link';
import {
  CORRIDOR_BY_ID,
  loadCorridorGeometry,
  loadedCorridorGeometry,
  type CorridorGeometry,
} from '@/data/interurban-corridors';
import { RURAL_DAYS, RURAL_SERVICE_BY_CODE, type RuralService } from '@/data/rural-services';
import { useCurrentTheme } from '@/hooks/use-theme';
import { chileClock, formatIsoDate } from '@/lib/chile-time';
import { CORRIDOR_COLOR } from '@/lib/map-theme';
import { formatRuralDays } from '@/lib/rural-schedule';
import type { CorridorDetailSheetProps } from '@/types/ui-contracts';

const EYEBROW = (
  <>
    <Pictogram kind="interurbano" />
    Corredor interurbano
  </>
);

function Chips({ chips, className }: { chips: readonly string[]; className?: string }) {
  if (chips.length === 0) return null;
  return (
    <span className={`flex flex-wrap gap-1 ${className ?? ''}`}>
      {chips.map((chip) => (
        <StatusChip key={chip} tone="muted">
          {chip}
        </StatusChip>
      ))}
    </span>
  );
}

/** Los días en que corre un bus rural, juntando sus recorridos y sentidos. */
function ruralDays(service: RuralService) {
  const days = new Set(service.routes.flatMap((route) => [...route.outbound, ...route.inbound].flatMap((entry) => entry.days)));
  return RURAL_DAYS.filter((day) => days.has(day));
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
  const theme = useCurrentTheme();
  const today = chileClock(new Date()).day;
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
      headerTools={<WikiLinkButton kind="slug" slug={corridor.wikiSlug} iconOnly />}
      actions={
        <SheetActions>
          <CenterOnMapButton onClick={onFocus} />
        </SheetActions>
      }
    >
      <div data-corridor={corridor.id} className="space-y-4">
        <p className="flex flex-wrap gap-1" data-corridor-state>
          <StatusChip tone="dashed">sin paraderos publicados</StatusChip>
          <StatusChip tone="muted">cifras de referencia</StatusChip>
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

        <section aria-label="El viaje" className="space-y-2" data-corridor-trip>
          <FigureRow
            figures={[
              { key: 'viaje', value: corridor.trip, label: 'de viaje' },
              { key: 'tarifa', value: corridor.fare.value, label: 'tarifa adulto' },
            ]}
          />
          <ul className="divide-y border-y text-cuerpo leading-snug" aria-label="Cada cuánto pasan" data-corridor-frequency>
            {corridor.frequency.map((row) => (
              <li key={row.text} className="flex items-center gap-2 py-1.5">
                {row.days && <WeekDays days={row.days} label={row.daysLabel ?? ''} today={row.days.includes(today) ? today : undefined} className="shrink-0" />}
                <span>{row.text}</span>
              </li>
            ))}
          </ul>
          <Chips chips={[corridor.fare.chip, ...(corridor.chips ?? [])]} />
        </section>

        <section aria-label="Dónde se toma" data-corridor-from>
          <SectionLabel>Dónde se toma</SectionLabel>
          <ul className="divide-y border-y">
            {[{ name: corridor.from.name, chips: corridor.from.chips ?? [] }, ...(corridor.alsoFrom ?? [])].map((place, i) => (
              <li key={place.name} className="flex flex-wrap items-center gap-x-2 gap-y-1 py-2">
                <Pictogram kind={i === 0 ? 'paradero' : 'terminal'} className="size-4 shrink-0 text-muted-foreground" />
                <span className="text-cuerpo font-medium leading-snug">{place.name}</span>
                <Chips chips={place.chips} />
              </li>
            ))}
          </ul>
        </section>

        <section aria-label="Por dónde va" data-corridor-variants>
          <SectionLabel aside={corridor.variants.length > 1 ? `${corridor.variants.length} caminos` : undefined}>Por dónde va</SectionLabel>
          <ul className="divide-y border-y">
            {corridor.variants.map((variant) => (
              <li key={variant.id} className="space-y-2 py-2.5" data-corridor-variant={variant.id}>
                <p className="text-cuerpo font-medium leading-snug">{variant.name}</p>
                <FigureRow
                  figures={[
                    { key: 'minutos', value: variant.minutes.value, label: variant.minutes.label },
                    ...(km?.[variant.id] != null ? [{ key: 'km', value: `${km[variant.id]} km`, label: 'por el trazado' }] : []),
                  ]}
                />
                <StopStrip
                  color={CORRIDOR_COLOR[theme]}
                  label={`${variant.name}: puntos de paso`}
                  stops={[corridor.from, ...variant.via, corridor.to].map((place, i) => ({ key: `${i}-${place.name}`, name: place.name }))}
                />
                <Chips chips={variant.chips} />
              </li>
            ))}
          </ul>
        </section>

        {rural.length > 0 && (
          <section aria-label="Con horario fijo" data-corridor-rural>
            <SectionLabel aside={`${rural.length} ${rural.length === 1 ? 'bus rural' : 'buses rurales'}`}>Con horario fijo</SectionLabel>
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
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-nota leading-snug text-muted-foreground">
                        <WeekDays
                          days={ruralDays(service).map((day) => RURAL_DAYS.indexOf(day))}
                          label={formatRuralDays(ruralDays(service))}
                          today={ruralDays(service).map((day) => RURAL_DAYS.indexOf(day)).includes(today) ? today : undefined}
                        />
                        <span>Bus rural {service.code}</span>
                      </div>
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

        <AboutDataFold source={['Sin horario publicado ni GPS', `cotejado el ${formatIsoDate(corridor.checked)}`]}>
          <p>
            Son buses privados, sin contrato con el Ministerio: no publican horario ni paraderos y no hay GPS. El trazado
            es aproximado: une la salida y la llegada por los caminos de OpenStreetMap (© sus colaboradores, ODbL).
          </p>
          <SourceList items={corridor.sources} />
        </AboutDataFold>
      </div>
    </FloatingInfoPanel>
  );
}
