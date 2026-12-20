import type { ReactNode } from 'react';
import { AlertTriangle } from 'lucide-react';
import { AboutDataFold, SourceLink } from '@/components/about-data-fold';
import { GPS_ALERT_SOURCE, GpsAlertAbout, useRouteWithoutGps } from '@/components/route-detail/gps-alert-note';
import { ANOMALY_SOURCE, AnomalyAbout, useRouteAnomalies } from '@/components/anomaly-notice';
import { Pictogram } from '@/components/brand/pictogram';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { DataRows, SourceChip, TermList, type DataRow } from '@/components/ui/data-rows';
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
import { EFE_VALID_FROM, type StaticServiceDay, type StaticServicePattern } from '@/data/static-service-patterns';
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
 * solo desplegable al pie. El resumen, siempre a la vista, nombra las fuentes
 * y si su calendario venció: eso no puede quedar escondido. Adentro, una fila
 * por dato con su fuente y su fecha (DataRows) y los rótulos que usa la
 * ficha, cada uno con lo que quiere decir: es el único lugar de la ficha que
 * explica qué es el programa, por qué una línea no tiene frecuencia y de dónde
 * sale la flota; las pestañas solo nombran el dato.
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
  const note: DataNote = patterns
    ? patternNote(route, patterns)
    : gtfs
      ? gtfsNote(route, data !== null, data?.operatorTimetables ?? [], now, measured)
      : {
          source: ['OpenStreetMap', 'descripción oficial del servicio'],
          rows: [
            {
              key: 'red',
              icon: <Pictogram kind="paradero" />,
              what: 'Recorrido y paraderos',
              value: (
                <>
                  <SourceChip>OpenStreetMap</SourceChip>
                  <SourceChip>descripción oficial del servicio</SourceChip>
                </>
              ),
            },
          ],
        };
  const rows: DataRow[] = [
    ...note.rows,
    // Recorrido dice solo «Trazado aproximado»: el porqué va aquí.
    ...(route.digitized
      ? [
          {
            key: 'trazado',
            icon: <Pictogram kind="paradero" />,
            what: 'Trazado',
            value: <SourceChip tone="stale">aproximado</SourceChip>,
            note: 'Rehecho con la descripción oficial y calles de OpenStreetMap: no hay uno oficial con coordenadas.',
          },
        ]
      : []),
    ...(noGps ? [GPS_ALERT_ROW] : []),
    ...(anomaly ? [ANOMALY_ROW] : []),
  ];
  // El resumen, siempre a la vista, nombra cada fuente con su fecha; las filas de adentro dicen qué dato sale de cuál.
  const source = [...note.source, ...(noGps ? ['alertas GPS de la app'] : []), ...(anomaly ? ['tacos: GPS contra lo normal'] : [])];
  return (
    <AboutDataFold source={source}>
      <DataRows rows={rows} />
      {note.after}
      {note.terms && note.terms.length > 0 && <TermList terms={note.terms} />}
      {noGps && <GpsAlertAbout />}
      {anomaly && <AnomalyAbout />}
    </AboutDataFold>
  );
}

interface DataNote {
  /** Las fuentes con su fecha, para el resumen siempre a la vista. */
  source: string[];
  rows: DataRow[];
  /** Lo que va bajo las filas: la tabla de listas del operador. */
  after?: ReactNode;
  terms?: { term: string; meaning: ReactNode }[];
}

/** De dónde salen la nota «Ninguna micro con GPS ahora» y las de tacos y líneas que no pasan, en su fila. */
const GPS_ALERT_ROW: DataRow = {
  key: 'sin-gps',
  icon: <Pictogram kind="dato-viejo" />,
  what: 'Sin GPS ahora',
  value: <SourceChip>{GPS_ALERT_SOURCE}</SourceChip>,
};
const ANOMALY_ROW: DataRow = {
  key: 'anomalias',
  icon: <Pictogram kind="en-vivo" />,
  what: 'Tacos y líneas que no pasan',
  value: <SourceChip>{ANOMALY_SOURCE}</SourceChip>,
};

function gtfsNote(
  route: Route,
  hasSchedule: boolean,
  operatorTimetables: OperatorTimetable[],
  now: Date,
  measured: MeasuredFrequency | null,
): DataNote {
  const dtpr = routeFeed(route) === 'dtpr';
  const program = routeHasProgram(route);
  const expired = Date.parse(`${PROGRAM_END}T23:59:59-03:00`) < now.getTime();
  const fleet = knownFleetOfRoute(route.id);
  const measuredAt = measured ? formatIsoDate(chileDate(new Date(measured.generatedAt))) : null;
  const programSource = PROGRAM_DATE ? `programa DTPR ${PROGRAM_DATE}` : 'programa DTPR';
  const programChip = (prefix = '') => (
    <SourceChip href={PROGRAM_URL}>
      {prefix}programa DTPR{PROGRAM_DATE ? ` · ${PROGRAM_DATE}` : ''}
    </SourceChip>
  );
  const fleetRow: DataRow[] = fleet
    ? [
        {
          key: 'flota',
          icon: <Pictogram kind="micro" />,
          what: 'Flota',
          value: <SourceChip href={fleet.sourceUrl}>{fleet.sourceLabel}</SourceChip>,
          note: `${fleetClause(fleet, routeCodeOf)}.`,
        },
      ]
    : [];
  if (dtpr) {
    return {
      source: [PROGRAM_DATE ? `GTFS DTPR, programa del ${PROGRAM_DATE}` : 'GTFS DTPR', ...(expired ? ['calendario vencido'] : [])],
      rows: [
        {
          key: 'red',
          icon: <Pictogram kind="paradero" />,
          what: hasSchedule ? 'Recorrido, paraderos y salidas' : 'Recorrido y paraderos',
          value: programChip('GTFS '),
          note: `Versión «${PROGRAM_VERSION}». Transapp no trae esta línea.`,
        },
        ...(expired
          ? [
              {
                key: 'calendario',
                icon: <Pictogram kind="horario" />,
                what: 'Calendario',
                value: <SourceChip tone="stale">vencido</SourceChip>,
                note: 'Es la última programación publicada: puede no tener cambios posteriores.',
              },
            ]
          : []),
        ...fleetRow,
      ],
      terms: hasSchedule ? [PROGRAM_TERM] : [],
    };
  }
  const operator = operatorTimetables.length > 0;
  return {
    // Cada fuente con su fecha, en un renglón; cuántos días midió el GPS va en las filas de abajo.
    source: [
      ...(operator ? ['kupos.cl'] : []),
      ...(measured ? [`frecuencia: GPS al ${measuredAt}`] : []),
      `GTFS Transapp ${NETWORK_COPY_DATE}`,
      // Con la frecuencia del GPS, el programa queda de respaldo: se nombra sin repetir «frecuencia».
      ...(program ? [measured ? 'programa DTPR' : `frecuencia: ${programSource}`] : measured ? [] : ['sin frecuencia']),
    ],
    rows: [
      {
        key: 'red',
        icon: <Pictogram kind="paradero" />,
        what: 'Recorrido y paraderos',
        value: <SourceChip>GTFS Transapp · {NETWORK_COPY_DATE}</SourceChip>,
        note: `Red vigente desde el ${NETWORK_SINCE}, en una copia que se revisa cada noche: no se consulta en vivo.`,
      },
      {
        key: 'horario',
        icon: <Pictogram kind="horario" />,
        what: 'Horario de servicio',
        value: (
          <>
            <SourceChip>GTFS Transapp</SourceChip>
            {measured && <SourceChip>GPS</SourceChip>}
          </>
        ),
      },
      {
        key: 'frecuencia',
        icon: <Pictogram kind={measured ? 'en-vivo' : 'horario'} />,
        what: 'Frecuencia',
        value: measured ? (
          <>
            <SourceChip>
              GPS · {measuredDaysLabel(measured)} · {measuredAt}
            </SourceChip>
            {program && programChip('donde no midió: ')}
          </>
        ) : program ? (
          programChip()
        ) : (
          <SourceChip tone="stale">sin dato</SourceChip>
        ),
        note: program ? undefined : 'Línea nueva de 2026: no está en el programa de 2025 de la DTPR.',
      },
      ...(operator
        ? [
            {
              key: 'salidas',
              icon: <Pictogram kind="horario" />,
              what: 'Salidas',
              value: <SourceChip>kupos.cl · lista del operador</SourceChip>,
              note: `${operatorDays(operatorTimetables).long}, ${operatorTimetables.some((t) => t.holidays) ? 'festivos incluidos' : 'salvo festivos'}: las que vende el operador.`,
            },
          ]
        : [
            {
              key: 'puntas',
              icon: <Pictogram kind="horario" />,
              what: 'Primera y última',
              value: (
                <>
                  {measured && <SourceChip>GPS</SourceChip>}
                  <SourceChip>{measured ? 'donde no midió: ' : ''}GTFS Transapp</SourceChip>
                </>
              ),
            },
          ]),
      ...fleetRow,
    ],
    after: operator ? <OperatorLists timetables={operatorTimetables} /> : undefined,
    terms: [
      ...(measured
        ? [
            { term: 'cada N min', meaning: `intervalo mediano entre una micro y la siguiente, por sentido y hora, en los últimos ${measured.window} días.` },
            { term: 'espera', meaning: 'media de quien llega al paradero sin mirar la hora; crece si pasan disparejas.' },
            { term: 'con GPS', meaning: 'primera y última micro de esos días, seguidas hasta la cabecera.' },
            { term: 'Operando ahora', meaning: 'suma las horas en que el GPS ve correr la línea, aunque el programa la dé por terminada.' },
          ]
        : []),
      ...(program ? [PROGRAM_TERM] : []),
    ],
  };
}

/** Qué es el programa de la DTPR, en una línea: lo rotula «programada» la ficha. */
const PROGRAM_TERM = {
  term: 'programada',
  meaning: 'frecuencia del programa de 2025, a intervalo fijo: no es un itinerario y las salidas reales suelen ser menos.',
};

/** Días con lista del operador: «lun–sáb» en las fuentes, «De lunes a sábado» en su fila. */
function operatorDays(timetables: OperatorTimetable[]): { short: string; long: string } {
  const days = new Set(timetables.flatMap((t) => t.days));
  if (days.has('sunday')) return { short: 'todos los días', long: 'Todos los días' };
  if (days.has('saturday')) return { short: 'lun–sáb', long: 'De lunes a sábado' };
  return { short: 'lun–vie', long: 'De lunes a viernes' };
}

const DAY_ROWS: readonly { day: StaticServiceDay; label: string }[] = [
  { day: 'weekday', label: 'L a V' },
  { day: 'saturday', label: 'Sáb' },
  { day: 'sunday', label: 'Dom' },
];

/**
 * Las listas del operador en una tabla: una fila por tipo de día, una columna
 * por cabecera, y en cada celda el día en que se leyó, con su enlace. Lo que
 * la lista no asegura va en chips debajo.
 */
function OperatorLists({ timetables }: { timetables: OperatorTimetable[] }) {
  const origins = [...new Set(timetables.map((t) => t.origin))];
  const rows = DAY_ROWS.flatMap(({ day, label }) => {
    const cells = origins.map((origin) => timetables.find((t) => t.origin === origin && t.days.includes(day)));
    if (cells.every((c) => c == null)) return [];
    const holidays = cells.some((c) => c?.holidays);
    return [{ day, label: holidays ? `${label} y festivos` : label, cells }];
  });
  const years = [...new Set(timetables.map((t) => t.readOn.slice(0, 4)))];
  const missingFirst = timetables.filter((t) => t.firstMayBeMissing).map((t) => t.origin);
  // «25 nov y 3 dic»: el año va en el título de la tabla.
  const read = (t: OperatorTimetable) => [t.readOn, ...(t.sameOn ?? [])].map((d) => formatIsoDate(d).replace(/ \d{4}$/, '')).join(' y ');
  return (
    <div className="space-y-1.5" data-operator-lists>
      <table className="w-full border-collapse text-left">
        <caption className="text-left font-medium text-foreground">Listas del operador, leídas en {years.join(' y ')}</caption>
        <thead>
          <tr className="text-nota text-muted-foreground">
            <th className="py-0.5 pr-2 font-normal">
              <span className="sr-only">Días</span>
            </th>
            {origins.map((origin) => (
              <th key={origin} className="py-0.5 pr-2 font-normal">
                desde {origin}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.day} className="border-t border-border/70">
              <th scope="row" className="py-1 pr-2 font-medium text-foreground">
                {row.label}
              </th>
              {row.cells.map((cell, i) => (
                <td key={origins[i]} className="py-1 pr-2">
                  {cell ? (
                    <SourceLink href={cell.sourceUrl}>
                      <span className="whitespace-nowrap">{read(cell)}</span>
                    </SourceLink>
                  ) : (
                    '·'
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="flex flex-wrap gap-1">
        {missingFirst.length > 0 && (
          <SourceChip tone="stale">desde {[...new Set(missingFirst)].join(' y ')} pueden faltar las primeras</SourceChip>
        )}
        <SourceChip>sin dato de acceso universal</SourceChip>
      </div>
    </div>
  );
}

function patternNote(route: Route, patterns: StaticServicePattern[]): DataNote {
  const official = patterns.every((p) => p.confidence === 'official' && p.trips);
  const efe = route.type === 'biotren';
  const sources = new Map<string, StaticServicePattern>();
  for (const p of patterns) if (!sources.has(`${p.sourceUrl} ${p.sourceLabel}`)) sources.set(`${p.sourceUrl} ${p.sourceLabel}`, p);
  return {
    source: official
      ? efe
        ? ['Itinerario oficial de EFE', `vigente desde ${EFE_VALID_FROM}`]
        : ['Itinerario oficial del operador']
      : ['Horario estimado desde una frecuencia publicada'],
    rows: [
      {
        key: 'salidas',
        icon: <Pictogram kind="horario" />,
        what: 'Salidas',
        // La fuente y la vigencia ya van en el resumen: cada chip nombra solo su imagen.
        value: [...sources.values()].map((p) => (
          <SourceChip key={`${p.sourceUrl} ${p.sourceLabel}`} href={p.sourceUrl}>
            {p.sourceLabel.replace(/^EFE · itinerario /, '').replace(/ · vigente desde .*$/, '')}
          </SourceChip>
        )),
        note: official ? 'Solo viajes de cabecera a cabecera.' : 'Estimadas desde una frecuencia publicada.',
      },
      ...remarkRows(patterns),
      ...(efe
        ? [
            {
              key: 'red',
              icon: <Pictogram kind="biotren" />,
              what: 'Estaciones y vía',
              value: <SourceChip>OpenStreetMap</SourceChip>,
            },
          ]
        : []),
    ],
  };
}

/**
 * Lo que cada lista deja fuera o junta (servicios cortos, el Tren
 * Laja–Talcahuano, la imagen de la punta tarde): una fila por día y sentido,
 * con las horas en chips. Si los dos sentidos dicen lo mismo, una sola fila.
 */
function remarkRows(patterns: readonly StaticServicePattern[]): DataRow[] {
  const groups = new Map<string, { day: StaticServiceDay; to: string[]; pattern: StaticServicePattern }>();
  for (const day of DAY_ROWS) {
    for (const p of patterns) {
      if (!p.days.includes(day.day) || p.remarks.length === 0) continue;
      const key = `${day.day} ${JSON.stringify(p.remarks)}`;
      const to = p.directionLabel?.split(' → ').pop() ?? '';
      const group = groups.get(key);
      if (group) group.to.push(to);
      else groups.set(key, { day: day.day, to: [to], pattern: p });
    }
  }
  return [...groups.entries()].map(([key, { day, to, pattern }]) => ({
    key: `lista-${key}`,
    what: `${DAY_ROWS.find((d) => d.day === day)?.label}${to.length === 1 && to[0] ? ` · a ${to[0]}` : ''}`,
    value: pattern.remarks.map((remark) =>
      remark.href ? (
        <SourceChip key={remark.label} href={remark.href}>
          {remark.label}
        </SourceChip>
      ) : (
        <span key={remark.label} className="flex w-full flex-wrap items-center gap-1" data-pattern-remark>
          <span>{remark.label}</span>
          {remark.times?.map((time) => (
            <span key={time} className="rounded bg-muted px-1 font-medium tabular-nums text-foreground">
              {time}
            </span>
          ))}
        </span>
      ),
    ),
  }));
}
