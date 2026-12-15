// Ficha de un bus rural subsidiado (src/data/rural-services.ts), con las piezas
// de rural-pieces.tsx (las mismas del wiki): arriba el estado en chips;
// después, por recorrido, las salidas de la semana con hoy marcado y la tira de
// localidades con la tarifa a cada punta; al final el contrato en cifras y su
// historia en una línea de tiempo. De dónde sale el dibujo va al pie, en
// «Sobre estos datos».

import { AlertTriangle } from 'lucide-react';
import { AboutDataFold, SourceList } from '@/components/about-data-fold';
import { Pictogram } from '@/components/brand/pictogram';
import { RuralContract, RuralDiscounts, RuralRouteBlock, RuralStateChips } from '@/components/rural-pieces';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { FloatingInfoPanel } from '@/components/floating-info-panel';
import { CenterOnMapButton, SheetActions } from '@/components/sheet-actions';
import { WikiLinkButton } from '@/components/wiki-link';
import { DTPR_TENDERS_URL, dtprDocumentUrl, RURAL_SERVICE_BY_CODE, RURAL_WIKI_SLUG, type RuralService } from '@/data/rural-services';
import { findRoute, useRoutesVersion } from '@/data/routes';
import { useClock } from '@/hooks/use-clock';
import { useCurrentTheme } from '@/hooks/use-theme';
import { formatIsoDate } from '@/lib/chile-time';
import { RURAL_COLOR } from '@/lib/map-theme';
import type { RuralServiceSheetProps } from '@/types/ui-contracts';

const EYEBROW = (
  <>
    <Pictogram kind="interurbano" />
    Bus rural subsidiado
  </>
);

/** Una línea del visor que para en una localidad va en su insignia, con el color de su recorrido. */
const routeColor = (code: string) => findRoute(code)?.route?.color;

/** De dónde sale el trazado del mapa, para «Sobre estos datos». */
function ruralTraceAbout(service: RuralService): string {
  return service.routes.every((r) => r.osmRelation != null)
    ? 'El trazado es la ruta de bus que colaboradores de OpenStreetMap mapearon con este código. Las bases no dicen dónde para: los puntos son las localidades que nombran, no paraderos.'
    : 'Trazado aproximado: une las localidades de las bases por los caminos de OpenStreetMap. Las bases no dicen por qué calles va, dónde para ni cuál es su terminal.';
}

export function RuralServiceSheet({ chrome, code, onFocus, traceError, onRetryTrace }: RuralServiceSheetProps) {
  const now = useClock(60_000);
  const theme = useCurrentTheme();
  useRoutesVersion();
  const service = RURAL_SERVICE_BY_CODE.get(code);
  if (!service) return null;
  const { contract } = service;

  return (
    <FloatingInfoPanel
      chrome={chrome}
      title={service.name}
      eyebrow={EYEBROW}
      description={`${service.code} · comuna de ${service.commune}`}
      headerTools={<WikiLinkButton kind="slug" slug={RURAL_WIKI_SLUG} iconOnly />}
      actions={
        <SheetActions>
          <CenterOnMapButton onClick={onFocus} />
        </SheetActions>
      }
    >
      <div data-rural-service={service.code} className="space-y-4">
        <p className="flex flex-wrap gap-1" data-rural-state>
          <RuralStateChips service={service} now={now} />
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

        {service.routes.map((route) => (
          <RuralRouteBlock
            key={route.id}
            route={route}
            now={now}
            titled={service.routes.length > 1}
            color={RURAL_COLOR[theme]}
            routeColor={routeColor}
          />
        ))}

        <RuralDiscounts />

        <RuralContract service={service} now={now} />

        <AboutDataFold source={['Bases de licitación', 'DTPR', 'leídas el 7 dic 2026']}>
          <p>
            Horario y tarifas de las bases ({contract.bases.label}): la SEREMI puede haberlos cambiado. {ruralTraceAbout(service)}
          </p>
          <SourceList
            items={[
              ...[contract.bases, contract.award, ...service.documents].map((doc) => ({
                href: dtprDocumentUrl(doc.documentId),
                label: doc.label,
                aside: formatIsoDate(doc.date),
              })),
              ...(service.links ?? []),
              { href: DTPR_TENDERS_URL, label: 'DTPR · Consulta de licitaciones (rurales del Biobío)' },
            ]}
          />
        </AboutDataFold>
      </div>
    </FloatingInfoPanel>
  );
}
