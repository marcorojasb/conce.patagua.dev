import { AlertTriangle, ExternalLink } from 'lucide-react';
import { Fragment, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { DisclosureSummary } from '@/components/ui/disclosure-summary';
import { Notice } from '@/components/ui/notice';
import { fleetClause, PATTERNS_BY_ROUTE } from '@/components/route-detail/schedule-data';
import type { ScheduleState } from '@/components/route-detail/use-route-schedule';
import { knownFleetOfRoute } from '@/data/fleets';
import { GTFS_CONCEPCION_SOURCE } from '@/data/gtfs-stops.generated';
import type { OperatorTimetable } from '@/data/operator-timetables';
import { ROUTES_BY_ID } from '@/data/routes';
import { EFE_VALID_FROM, type StaticServicePattern } from '@/data/static-service-patterns';
import { formatIsoDate } from '@/lib/chile-time';
import { routePillCode } from '@/lib/route-labels';
import type { Route } from '@/types/transport';

export const PROGRAM_SENTENCE =
  'El GTFS de la DTPR reparte las salidas a intervalo fijo entre la primera y la última: es un programa, no un itinerario. Las salidas reales pueden ser otras, casi siempre menos, y variar según la hora.';

/** Letrero de un recorrido por su id ("30Q/E"), para nombrar los que comparten flota. */
export function routeCodeOf(routeId: string): string | undefined {
  const route = ROUTES_BY_ID.get(routeId);
  return route ? routePillCode(route) : undefined;
}

/** Frase del programa más, si se conoce, la flota real de la línea. */
export function programNote(route: Route): string {
  const fleet = knownFleetOfRoute(route.id);
  return fleet ? `${PROGRAM_SENTENCE} ${fleetClause(fleet, routeCodeOf)}, según ${fleet.sourceLabel}.` : PROGRAM_SENTENCE;
}

// DTPR versiona como "Gran Concepción20250228": la fecha del programa va al final.
export const FEED_PROGRAM_DATE = (() => {
  const match = /(\d{4})(\d{2})(\d{2})\s*$/.exec(GTFS_CONCEPCION_SOURCE.feedVersion);
  return match ? `${match[3]}-${match[2]}-${match[1]}` : null;
})();

export function ScheduleError({ retry }: { retry: () => void }) {
  return (
    <Notice tone="danger" icon={<AlertTriangle />}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span>No se pudo cargar el horario.</span>
        <Button size="sm" variant="outline" onClick={retry}>
          Reintentar
        </Button>
      </div>
    </Notice>
  );
}

// En línea y no inline-flex: un rótulo largo se corta como el texto y el ícono sigue a la última palabra.
const linkClass = 'underline underline-offset-2 hover:text-foreground';

function SourceLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={linkClass}>
      {children}
      <ExternalLink className="ml-0.5 inline size-3 -translate-y-px" aria-hidden />
      <span className="sr-only"> (abre en otra pestaña)</span>
    </a>
  );
}

/**
 * De dónde salen el trazado, los paraderos y los horarios de la ficha, en un
 * solo desplegable al pie. El resumen, siempre a la vista, nombra la fuente y
 * si su calendario venció: eso no puede quedar escondido.
 */
export function AboutData({
  route,
  schedule,
  now,
  withFleet = true,
}: {
  route: Route;
  schedule: ScheduleState;
  now: Date;
  /** false cuando la pestaña ya cita la flota (el aviso del programa de Horarios). */
  withFleet?: boolean;
}) {
  const patterns = PATTERNS_BY_ROUTE.get(route.id);
  const data = schedule.status === 'ready' ? schedule.data : null;
  const note = patterns
    ? patternNote(route, patterns)
    : route.id.startsWith('gtfs-route-')
      ? gtfsNote(route, data !== null, data?.operatorTimetables ?? [], now, withFleet)
      : {
          source: ['OpenStreetMap', 'descripción oficial del servicio'],
          body: (
            <p>
              Trazado y paraderos desde datos abiertos (OpenStreetMap y descripción oficial del servicio).
            </p>
          ),
        };
  return (
    <details className="group border-t pt-3 text-[12px] leading-snug text-muted-foreground" data-about-data>
      <DisclosureSummary>
        <span className="min-w-0">
          <span className="block font-medium text-foreground">Sobre estos datos</span>
          {/* Cada tramo entero en su línea: una fecha no se corta en el guion. */}
          <span className="block">
            {note.source.map((part, i) => (
              <Fragment key={part}>
                {i > 0 && ' · '}
                <span className="whitespace-nowrap">{part}</span>
              </Fragment>
            ))}
          </span>
        </span>
      </DisclosureSummary>
      <div className="mt-2 space-y-1.5 pl-5">{note.body}</div>
    </details>
  );
}

function gtfsNote(
  route: Route,
  hasSchedule: boolean,
  operatorTimetables: OperatorTimetable[],
  now: Date,
  withFleet: boolean,
) {
  const feed = GTFS_CONCEPCION_SOURCE;
  const expired = Date.parse(`${feed.feedEndDate}T23:59:59-03:00`) < now.getTime();
  const fleet = withFleet ? knownFleetOfRoute(route.id) : null;
  const source = [
    ...(operatorTimetables.length > 0 ? [`kupos.cl (${operatorDays(operatorTimetables).short})`] : []),
    FEED_PROGRAM_DATE ? `GTFS DTPR, programa del ${FEED_PROGRAM_DATE}` : 'GTFS DTPR',
    ...(expired ? ['calendario vencido'] : []),
  ];
  return {
    source,
    body: (
      <>
        <p>
          {hasSchedule ? 'Recorrido, paraderos y programa de salidas' : 'Recorrido y paraderos'} del GTFS
          oficial de la DTPR{FEED_PROGRAM_DATE ? `, programa del ${FEED_PROGRAM_DATE}` : ''} (versión «
          {feed.feedVersion}»): <SourceLink href={feed.url}>DTPR · granconcepcion.zip</SourceLink>
        </p>
        <p>
          {expired
            ? `Su calendario declarado (${formatIsoDate(feed.feedStartDate)} a ${formatIsoDate(feed.feedEndDate)}) ya venció, pero es la última programación publicada: puede no reflejar cambios posteriores.`
            : `Calendario declarado vigente hasta el ${formatIsoDate(feed.feedEndDate)}.`}
          {hasSchedule &&
            ' Ese programa reparte las salidas a intervalo fijo; no es un itinerario ni son llegadas en vivo.'}
        </p>
        {fleet && (
          <p>
            {fleetClause(fleet, routeCodeOf)}, según <SourceLink href={fleet.sourceUrl}>{fleet.sourceLabel}</SourceLink>.
          </p>
        )}
        {operatorTimetables.length > 0 && (
          <>
            <p>
              {operatorDays(operatorTimetables).long},{' '}
              {operatorTimetables.some((t) => t.holidays) ? 'festivos incluidos' : 'salvo festivos'}, las salidas
              son las que vende el operador, no las del GTFS.
            </p>
            {/* Una página por sentido y una lectura por tipo de día: el rótulo los distingue. */}
            <SourceList
              items={operatorTimetables.map((t) => ({ ...t, sourceLabel: `${t.label}: ${t.sourceLabel}` }))}
            />
          </>
        )}
      </>
    ),
  };
}

/** Días con lista del operador: «lun–sáb» en las fuentes, «De lunes a sábado» en la nota. */
function operatorDays(timetables: OperatorTimetable[]): { short: string; long: string } {
  const days = new Set(timetables.flatMap((t) => t.days));
  if (days.has('sunday')) return { short: 'todos los días', long: 'Todos los días' };
  if (days.has('saturday')) return { short: 'lun–sáb', long: 'De lunes a sábado' };
  return { short: 'lun–vie', long: 'De lunes a viernes' };
}

function patternNote(route: Route, patterns: StaticServicePattern[]) {
  const official = patterns.every((p) => p.confidence === 'official' && p.trips);
  const efe = route.type === 'biotren';
  return {
    source: official
      ? efe
        ? ['Itinerario oficial de EFE', `vigente desde ${EFE_VALID_FROM}`]
        : ['Itinerario oficial del operador']
      : ['Horario estimado desde una frecuencia publicada'],
    body: (
      <>
        <p>
          {official
            ? `Itinerario oficial de ${efe ? 'EFE' : 'el operador'}, salida por salida. Cuenta solo los viajes de cabecera a cabecera.`
            : 'Horario estimado desde una frecuencia publicada; no es el itinerario oficial.'}
          {efe && ' Estaciones y vía: OpenStreetMap.'}
        </p>
        <SourceList items={patterns} />
      </>
    ),
  };
}

/** Enlaces y notas, sin repetir (la misma página leída otro día es otra fuente). */
function SourceList({ items }: { items: ReadonlyArray<{ sourceUrl: string; sourceLabel: string; note: string }> }) {
  const notes = [...new Set(items.map((item) => item.note))];
  const sources = new Map<string, [url: string, label: string]>();
  for (const item of items) {
    const key = `${item.sourceUrl} ${item.sourceLabel}`;
    if (!sources.has(key)) sources.set(key, [item.sourceUrl, item.sourceLabel]);
  }
  return (
    <ul className="list-disc space-y-0.5 pl-4">
      {[...sources].map(([key, [url, label]]) => (
        <li key={key}>
          <SourceLink href={url}>{label}</SourceLink>
        </li>
      ))}
      {notes.map((note) => (
        <li key={note}>{note}</li>
      ))}
    </ul>
  );
}
