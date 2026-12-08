// Ficha de un bus rural subsidiado (src/data/rural-services.ts). Lo primero
// es qué se sabe de hoy y de dónde sale el dibujo; después las salidas de hoy
// y de la semana una por una (nunca una frecuencia: son de una a seis al día),
// las tarifas por tramo, el contrato y los documentos de la DTPR. De los
// operadores que son personas naturales solo se dice eso y el decreto.

import type { ReactNode } from 'react';
import { AlertTriangle, Crosshair, ExternalLink } from 'lucide-react';
import { Pictogram } from '@/components/brand/pictogram';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { SectionLabel } from '@/components/ui/section-label';
import { FloatingInfoPanel } from '@/components/floating-info-panel';
import { WikiLinkButton } from '@/components/wiki-link';
import {
  DTPR_TENDERS_URL,
  dtprDocumentUrl,
  RURAL_PLACES,
  RURAL_SERVICE_BY_CODE,
  RURAL_WIKI_SLUG,
  type RuralDocument,
  type RuralRoute,
  type RuralService,
} from '@/data/rural-services';
import { useClock } from '@/hooks/use-clock';
import { MONTH_ABBREVIATIONS } from '@/lib/chile-time';
import {
  departuresOn,
  formatClp,
  formatRuralDays,
  nextDeparture,
  RURAL_DAY_NAME,
  ruralNow,
  weeklyRows,
} from '@/lib/rural-schedule';
import type { RuralServiceSheetProps } from '@/types/ui-contracts';

const EYEBROW = (
  <>
    <Pictogram kind="interurbano" />
    Bus rural subsidiado
  </>
);

/** "2025-10-30" → "30 oct 2025". */
function readableDate(iso: string): string {
  const [year, month, day] = iso.split('-');
  return `${Number(day)} ${MONTH_ABBREVIATIONS[Number(month) - 1]} ${year}`;
}

const placeName = (id: string) => RURAL_PLACES[id]?.name ?? id;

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

function DocumentLink({ doc }: { doc: RuralDocument }) {
  return (
    <>
      <ExternalAnchor href={dtprDocumentUrl(doc.documentId)}>{doc.label}</ExternalAnchor>
      <span className="whitespace-nowrap text-muted-foreground"> · {readableDate(doc.date)}</span>
    </>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="py-2">
      <dt className="text-nota text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-cuerpo leading-snug">{children}</dd>
    </div>
  );
}

function Times({ times }: { times: readonly string[] }) {
  return times.length > 0 ? <span className="tabular-nums">{times.join(' · ')}</span> : <span className="text-muted-foreground">no sale</span>;
}

function Today({ route, now }: { route: RuralRoute; now: number }) {
  const date = new Date(now);
  const { day } = ruralNow(date);
  const first = placeName(route.places[0]);
  const last = placeName(route.places[route.places.length - 1]);
  const out = departuresOn(route.outbound, day);
  const back = departuresOn(route.inbound, day);
  if (out.length === 0 && back.length === 0) {
    const next = nextDeparture(route.outbound, date);
    return (
      <p className="text-cuerpo">
        Hoy {RURAL_DAY_NAME[day]} no corre.
        {next && (
          <span className="text-muted-foreground">
            {' '}
            Vuelve {next.inDays === 1 ? 'mañana' : `el ${RURAL_DAY_NAME[next.day]}`}, a las{' '}
            <span className="tabular-nums">{next.time}</span> desde {first}.
          </span>
        )}
      </p>
    );
  }
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-cuerpo">
      <dt className="text-muted-foreground">Desde {first}</dt>
      <dd>
        <Times times={out} />
      </dd>
      <dt className="text-muted-foreground">Desde {last}</dt>
      <dd>
        <Times times={back} />
      </dd>
    </dl>
  );
}

function RouteBlock({ route, now, titled }: { route: RuralRoute; now: number; titled: boolean }) {
  const first = placeName(route.places[0]);
  const last = placeName(route.places[route.places.length - 1]);
  const rows = weeklyRows(route.outbound, route.inbound);
  const unlocated = [...new Set(route.places.filter((id) => !RURAL_PLACES[id]?.at))].map(placeName);
  const destinations = [...new Set(route.fares.map((f) => f.to))];
  const { day } = ruralNow(new Date(now));
  return (
    <section aria-label={route.name} className="space-y-3" data-rural-route={route.id}>
      {titled && <SectionLabel aside={`${route.km} km`}>{route.name}</SectionLabel>}
      <div>
        <p className="mb-1 text-detalle text-muted-foreground">Hoy, {RURAL_DAY_NAME[day]}</p>
        <Today route={route} now={now} />
      </div>
      <div>
        <p className="mb-1 text-detalle text-muted-foreground">En la semana (festivos incluidos)</p>
        <ul className="divide-y border-y text-cuerpo leading-snug">
          {rows.map((row) => (
            <li key={row.days.join()} className="py-1.5">
              <p className="first-letter:uppercase">{formatRuralDays(row.days)}</p>
              <p className="text-muted-foreground">
                Desde {first}: <Times times={row.outbound} />
              </p>
              <p className="text-muted-foreground">
                Desde {last}: <Times times={row.inbound} />
              </p>
            </li>
          ))}
        </ul>
      </div>
      <div>
        <p className="mb-1 text-detalle text-muted-foreground">Pasa por</p>
        <p className="text-cuerpo leading-snug">{route.places.map(placeName).join(' – ')}</p>
        {unlocated.length > 0 && (
          <p className="mt-1 text-detalle text-muted-foreground">
            Sin ubicar en OpenStreetMap, fuera del dibujo: {unlocated.join(', ')}.
          </p>
        )}
      </div>
      <div>
        <p className="mb-1 text-detalle text-muted-foreground">Tarifa adulto máxima</p>
        <ul className="divide-y border-y text-cuerpo leading-snug">
          {destinations.map((to) => (
            <li key={to} className="py-1.5">
              <span>A {placeName(to)}: </span>
              <span className="text-muted-foreground">
                {route.fares
                  .filter((f) => f.to === to)
                  .map((f) => `${placeName(f.from)} ${formatClp(f.clp)}`)
                  .join(' · ')}
              </span>
            </li>
          ))}
        </ul>
      </div>
      {route.note && <p className="text-detalle leading-snug text-muted-foreground">{route.note}</p>}
    </section>
  );
}

function operatorText(service: RuralService): string {
  return service.operator.kind === 'company' ? service.operator.name : 'Persona natural';
}

function traceText(service: RuralService): string {
  return service.routes.every((r) => r.osmRelation != null)
    ? 'El trazado es la ruta de bus que colaboradores de OpenStreetMap mapearon con este código. Las bases no dicen dónde para: los puntos son las localidades que nombran, no paraderos.'
    : 'Trazado aproximado: une las localidades de las bases por los caminos de OpenStreetMap. Las bases no dicen por qué calles va, dónde para ni cuál es su terminal.';
}

export function RuralServiceSheet({ chrome, code, onFocus, traceError, onRetryTrace }: RuralServiceSheetProps) {
  const now = useClock(60_000);
  const service = RURAL_SERVICE_BY_CODE.get(code);
  if (!service) return null;
  const { contract } = service;

  return (
    <FloatingInfoPanel
      chrome={chrome}
      title={service.name}
      eyebrow={EYEBROW}
      description={`${service.code} · comuna de ${service.commune}`}
      actions={
        <div className="flex flex-wrap gap-1.5">
          <WikiLinkButton kind="slug" slug={RURAL_WIKI_SLUG} />
          <Button size="sm" variant="outline" onClick={onFocus}>
            <Crosshair className="size-3.5" />
            Centrar en el mapa
          </Button>
        </div>
      }
    >
      <div data-rural-service={service.code} className="space-y-4">
        <Notice tone={service.status === 'unknown' ? 'warning' : 'muted'} icon={service.status === 'unknown' ? <AlertTriangle /> : undefined}>
          <p className="font-medium text-foreground">{service.statusText}</p>
          <p className="mt-1">
            Horario y tarifas de las bases de licitación ({contract.bases.label}); la SEREMI puede haberlos cambiado. {traceText(service)}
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

        {service.routes.map((route) => (
          <RouteBlock key={route.id} route={route} now={now} titled={service.routes.length > 1} />
        ))}

        <p className="text-detalle leading-snug text-muted-foreground">
          Gratis: estudiantes de básica, menores de 7 años, adultos mayores y personas con discapacidad. Media y superior
          pagan el 33 % del adulto.
        </p>

        <section aria-label="Contrato">
          <SectionLabel>Contrato</SectionLabel>
          <dl className="divide-y border-y">
            <Fact label="Operador">
              {operatorText(service)}
              <span className="text-muted-foreground"> · </span>
              <DocumentLink doc={contract.award} />
            </Fact>
            <Fact label="Subsidio mensual">
              <span className="tabular-nums">{formatClp(contract.monthlyClp)}</span>
              {contract.months && <span className="text-muted-foreground"> · {contract.months} meses</span>}
              {contract.until && <span className="whitespace-nowrap text-muted-foreground"> · hasta el {readableDate(contract.until)}</span>}
            </Fact>
            <Fact label="Bases">
              <DocumentLink doc={contract.bases} />
            </Fact>
          </dl>
          {service.notes.length > 0 && (
            <ul className="mt-2 list-disc space-y-1 pl-4 text-detalle leading-snug text-muted-foreground">
              {service.notes.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
          )}
        </section>

        <section aria-label="Fuentes">
          <SectionLabel aside="Leídas el 7 dic 2026">Fuentes</SectionLabel>
          <ul className="divide-y border-y text-detalle leading-snug">
            {[contract.bases, contract.award, ...service.documents].map((doc) => (
              <li key={doc.documentId} className="py-1.5">
                <DocumentLink doc={doc} />
              </li>
            ))}
            {service.links?.map((link) => (
              <li key={link.href} className="py-1.5">
                <ExternalAnchor href={link.href}>{link.label}</ExternalAnchor>
              </li>
            ))}
            <li className="py-1.5">
              <ExternalAnchor href={DTPR_TENDERS_URL}>DTPR · Consulta de licitaciones (rurales del Biobío)</ExternalAnchor>
            </li>
          </ul>
        </section>
      </div>
    </FloatingInfoPanel>
  );
}
