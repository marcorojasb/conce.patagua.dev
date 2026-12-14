import { AlertTriangle } from 'lucide-react';
import { AboutDataFold, SourceLink } from '@/components/about-data-fold';
import { GPS_ALERT_SOURCE, GpsAlertAbout, useRouteWithoutGps } from '@/components/route-detail/gps-alert-note';
import { ANOMALY_SOURCE, AnomalyAbout, useRouteAnomalies } from '@/components/anomaly-notice';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { fleetClause, PATTERNS_BY_ROUTE } from '@/components/route-detail/schedule-data';
import type { ScheduleState } from '@/components/route-detail/use-route-schedule';
import { knownFleetOfRoute } from '@/data/fleets';
import {
  NETWORK_COPY_DATE,
  NETWORK_SINCE,
  PROGRAM_DATE,
  PROGRAM_END,
  PROGRAM_URL,
  PROGRAM_VERSION,
  routeFeed,
  routeHasProgram,
} from '@/data/bus-feeds';
import type { OperatorTimetable } from '@/data/operator-timetables';
import { ROUTES_BY_ID } from '@/data/routes';
import { EFE_VALID_FROM, type StaticServicePattern } from '@/data/static-service-patterns';
import { chileDate, formatIsoDate } from '@/lib/chile-time';
import { directionKey, measuredDaysLabel } from '@/lib/measured-frequency';
import { routePillCode } from '@/lib/route-labels';
import { serviceMoment, useMeasuredFrequency, type MeasuredFrequency } from '@/realtime/frequency';
import type { Route } from '@/types/transport';

/** Letrero de un recorrido por su id ("30Q/E"), para nombrar los que comparten flota. */
export function routeCodeOf(routeId: string): string | undefined {
  const route = ROUTES_BY_ID.get(routeId);
  return route ? routePillCode(route) : undefined;
}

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

/**
 * De dónde salen el trazado, los paraderos y los horarios de la ficha, en un
 * solo desplegable al pie. El resumen, siempre a la vista, nombra la fuente y
 * si su calendario venció: eso no puede quedar escondido. Es el único lugar de
 * la ficha que explica qué es el programa, por qué una línea no tiene
 * frecuencia y de dónde sale la flota: las pestañas solo nombran el dato.
 */
export function AboutData({
  route,
  schedule,
  now,
}: {
  route: Route;
  schedule: ScheduleState;
  now: Date;
}) {
  const patterns = PATTERNS_BY_ROUTE.get(route.id);
  const data = schedule.status === 'ready' ? schedule.data : null;
  // La nota «Ninguna micro con GPS ahora» de arriba de la ficha dice aquí de dónde sale.
  const noGps = useRouteWithoutGps(route).length > 0;
  // Y las de tacos fuera de lo común y sentidos que no pasan.
  const anomalies = useRouteAnomalies(route);
  const anomaly = anomalies.tacos.length > 0 || anomalies.noPass.length > 0;
  // La frecuencia que muestran las pestañas, si la midió el GPS.
  const gtfs = route.id.startsWith('gtfs-route-');
  const frequency = useMeasuredFrequency(gtfs ? serviceMoment(now).dayType : null);
  const measured =
    frequency && route.directions?.some((d) => frequency.directions.has(directionKey(route.code, d.directionId))) ? frequency : null;
  const note = patterns
    ? patternNote(route, patterns)
    : gtfs
      ? gtfsNote(route, data !== null, data?.operatorTimetables ?? [], now, measured)
      : {
          source: ['OpenStreetMap', 'descripción oficial del servicio'],
          body: (
            <p>
              Trazado y paraderos desde datos abiertos (OpenStreetMap y descripción oficial del servicio).
            </p>
          ),
        };
  return (
    <AboutDataFold source={[...note.source, ...(noGps ? [GPS_ALERT_SOURCE] : []), ...(anomaly ? [ANOMALY_SOURCE] : [])]}>
      {note.body}
      {/* Recorrido dice solo «Trazado aproximado»: el porqué va aquí. */}
      {route.digitized && (
        <p data-about-digitized>
          El trazado es aproximado: se reconstruyó con la descripción oficial del recorrido y calles de
          OpenStreetMap, no con un trazado oficial georreferenciado.
        </p>
      )}
      {noGps && <GpsAlertAbout />}
      {anomaly && <AnomalyAbout />}
    </AboutDataFold>
  );
}

function gtfsNote(
  route: Route,
  hasSchedule: boolean,
  operatorTimetables: OperatorTimetable[],
  now: Date,
  measured: MeasuredFrequency | null,
) {
  const dtpr = routeFeed(route) === 'dtpr';
  const program = routeHasProgram(route);
  const expired = Date.parse(`${PROGRAM_END}T23:59:59-03:00`) < now.getTime();
  const fleet = knownFleetOfRoute(route.id);
  const programSource = PROGRAM_DATE ? `programa DTPR del ${PROGRAM_DATE}` : 'programa DTPR';
  const measuredAt = measured ? formatIsoDate(chileDate(new Date(measured.generatedAt))) : null;
  const source = [
    ...(operatorTimetables.length > 0 ? [`kupos.cl (${operatorDays(operatorTimetables).short})`] : []),
    ...(measured ? [`frecuencia: GPS de ${measuredDaysLabel(measured)}, al ${measuredAt}`] : []),
    ...(dtpr
      ? [PROGRAM_DATE ? `GTFS DTPR, programa del ${PROGRAM_DATE}` : 'GTFS DTPR', ...(expired ? ['calendario vencido'] : [])]
      : [
          `GTFS de Transapp del ${NETWORK_COPY_DATE}`,
          // Con la frecuencia del GPS, el programa queda de respaldo: se nombra sin repetir «frecuencia».
          program ? (measured ? programSource : `frecuencia: ${programSource}`) : measured ? null : 'sin frecuencia',
        ].filter((part): part is string => part != null)),
  ];
  const programLink = (
    <SourceLink href={PROGRAM_URL}>DTPR · granconcepcion.zip</SourceLink>
  );
  return {
    source,
    body: (
      <>
        {dtpr ? (
          <>
            <p>
              {hasSchedule ? 'Recorrido, paraderos y programa de salidas' : 'Recorrido y paraderos'} del GTFS
              oficial de la DTPR{PROGRAM_DATE ? `, programa del ${PROGRAM_DATE}` : ''} (versión «{PROGRAM_VERSION}
              »): {programLink}. El GTFS de Transapp, que el visor usa para las demás líneas, no la trae.
            </p>
            <p>
              {expired
                ? 'Su calendario declarado ya venció, pero es la última programación publicada: puede no reflejar cambios posteriores.'
                : null}
              {hasSchedule &&
                ' Ese programa reparte las salidas a intervalo fijo; no es un itinerario ni son llegadas en vivo. Las salidas reales pueden ser otras, casi siempre menos, y variar según la hora.'}
            </p>
          </>
        ) : (
          <>
            <p>
              Recorrido, paraderos y horario de servicio del GTFS que publica la app Transapp, con la red vigente
              desde el {NETWORK_SINCE}. El visor guarda una copia fija, del {NETWORK_COPY_DATE}, y no la consulta
              en vivo.
            </p>
            <p>
              {program
                ? <>Las salidas reparten ese horario con la frecuencia del programa oficial de la DTPR
                    {PROGRAM_DATE ? ` del ${PROGRAM_DATE}` : ''} ({programLink}), el último publicado: es un
                    programa a intervalo fijo de 2025, no un itinerario ni son llegadas en vivo. Las salidas
                    reales pueden ser otras, casi siempre menos, y variar según la hora.</>
                : measured
                  ? 'Es una línea nueva de 2026 que no estaba en el programa de 2025 de la DTPR: cada cuánto pasa sale solo del GPS, y a qué horas sale de su cabecera, del GPS o, donde no lo midió, del horario de Transapp.'
                  : 'Es una línea nueva de 2026 que no estaba en el programa de 2025 de la DTPR: el visor no sabe cada cuánto pasa, solo a qué horas sale de su cabecera.'}
            </p>
          </>
        )}
        {measured && (
          <p data-about-measured-frequency>
            Cada cuánto pasa y cuánto se espera lo midió el GPS de las micros en los últimos {measured.window} días
            ({measuredDaysLabel(measured)} con datos, al {measuredAt}): por sentido y hora, el intervalo mediano entre una
            micro y la siguiente y la espera media de quien llega al paradero sin mirar la hora, que crece cuando pasan
            disparejas. Donde no hay medición queda la frecuencia del programa, rotulada «programada». La primera y la
            última salida de cada cabecera, rotuladas «con GPS», son las del viaje de la primera y la última micro de esos
            días, seguido hasta la cabecera cuando el GPS se prende recién saliendo o se apaga antes de llegar; donde no las
            midió quedan las del horario. «Operando ahora» suma las horas en que el GPS ve correr la línea, aunque el
            programa ya la dé por terminada.
          </p>
        )}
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
