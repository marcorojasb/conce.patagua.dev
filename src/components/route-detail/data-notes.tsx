import { AlertTriangle, ExternalLink, Info } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { PATTERNS_BY_ROUTE } from '@/components/route-detail/schedule-data';
import type { ScheduleState } from '@/components/route-detail/use-route-schedule';
import { knownFleetOfRoute } from '@/data/fleets';
import { GTFS_CONCEPCION_SOURCE } from '@/data/gtfs-stops.generated';
import type { OperatorTimetable } from '@/data/operator-timetables';
import type { StaticServicePattern } from '@/data/static-service-patterns';
import type { Route } from '@/types/transport';

const PROGRAM_SENTENCE =
  'El GTFS de la DTPR reparte las salidas a intervalo fijo entre la primera y la última: es un programa, no un itinerario. Las salidas reales pueden ser otras, casi siempre menos, y variar según la hora.';

/** Frase del programa más, si se conoce, la flota real de la línea. */
export function programNote(route: Route): string {
  const fleet = knownFleetOfRoute(route.id);
  return fleet
    ? `${PROGRAM_SENTENCE} Flota real de ${fleet.label}: ${fleet.buses} buses (${fleet.sourceLabel}).`
    : PROGRAM_SENTENCE;
}

/** "2025-12-31" → "31-12-2025". */
function formatIsoDate(iso: string): string {
  const [y, m, d] = iso.split('-');
  return `${d}-${m}-${y}`;
}

// DTPR versiona como "Gran Concepción20250228": la fecha del programa va al final.
const FEED_PROGRAM_DATE = (() => {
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

const linkClass =
  'inline-flex items-center gap-0.5 underline underline-offset-2 hover:text-foreground';

export function SourceNote({ route, schedule }: { route: Route; schedule: ScheduleState }) {
  const patterns = PATTERNS_BY_ROUTE.get(route.id);
  if (patterns) return <PatternSourceNote route={route} patterns={patterns} />;
  if (route.id.startsWith('gtfs-route-')) {
    const data = schedule.status === 'ready' ? schedule.data : null;
    return <GtfsSourceNote hasSchedule={data !== null} operatorTimetables={data?.operatorTimetables ?? []} />;
  }
  return (
    <Notice icon={<Info />}>
      Trazado y paraderos desde datos abiertos (OpenStreetMap y descripción oficial del
      servicio).
    </Notice>
  );
}

function GtfsSourceNote({
  hasSchedule,
  operatorTimetables,
}: {
  hasSchedule: boolean;
  operatorTimetables: OperatorTimetable[];
}) {
  const feed = GTFS_CONCEPCION_SOURCE;
  const expired = Date.parse(`${feed.feedEndDate}T23:59:59-03:00`) < Date.now();
  return (
    <Notice icon={<Info />}>
      <p>
        {hasSchedule ? 'Recorrido, paraderos y programa de salidas' : 'Recorrido y paraderos'} del
        GTFS oficial de la DTPR
        {FEED_PROGRAM_DATE ? `, programa del ${FEED_PROGRAM_DATE}` : ''} (versión «
        {feed.feedVersion}»).
      </p>
      <p className="mt-1">
        {expired
          ? `Su calendario declarado (${formatIsoDate(feed.feedStartDate)} a ${formatIsoDate(feed.feedEndDate)}) ya venció, pero es la última programación publicada: puede no reflejar cambios posteriores.`
          : `Calendario declarado vigente hasta el ${formatIsoDate(feed.feedEndDate)}.`}
        {hasSchedule &&
          ' Ese programa reparte las salidas a intervalo fijo; no es un itinerario ni son llegadas en vivo.'}
      </p>
      <p className="mt-1">
        Fuente:{' '}
        <a href={feed.url} target="_blank" rel="noopener noreferrer" className={linkClass}>
          DTPR · granconcepcion.zip
          <ExternalLink className="size-3" />
        </a>
      </p>
      {operatorTimetables.length > 0 && (
        <>
          <p className="mt-1">
            De lunes a viernes, las salidas son las que vende el operador (kupos.cl, lista del
            25-11-2026), no las del GTFS.
          </p>
          {/* Una página por sentido con el mismo rótulo: el sentido las distingue. */}
          <SourceDetails
            summary="Fuentes y notas de las salidas del operador"
            items={operatorTimetables.map((t) => ({ ...t, sourceLabel: `${t.label}: ${t.sourceLabel}` }))}
          />

        </>
      )}
    </Notice>
  );
}

/** Enlaces y notas, sin repetir, bajo un desplegable. */
function SourceDetails({
  summary,
  items,
}: {
  summary: string;
  items: ReadonlyArray<{ sourceUrl: string; sourceLabel: string; note: string }>;
}) {
  const notes = [...new Set(items.map((item) => item.note))];
  const sources = new Map<string, string>();
  for (const item of items) if (!sources.has(item.sourceUrl)) sources.set(item.sourceUrl, item.sourceLabel);
  return (
    <details className="mt-1">
      <summary className="cursor-pointer rounded-sm hover:text-foreground focus-ring">{summary}</summary>
      <ul className="mt-1 list-disc space-y-0.5 pl-4">
        {[...sources].map(([url, label]) => (
          <li key={url}>
            <a href={url} target="_blank" rel="noopener noreferrer" className={linkClass}>
              {label}
              <ExternalLink className="size-3" />
            </a>
          </li>
        ))}
        {notes.map((note) => (
          <li key={note}>{note}</li>
        ))}
      </ul>
    </details>
  );
}

function PatternSourceNote({
  route,
  patterns,
}: {
  route: Route;
  patterns: StaticServicePattern[];
}) {
  const official = patterns.every((p) => p.confidence === 'official' && p.trips);
  const operator = route.type === 'biotren' ? 'EFE' : 'el operador';

  return (
    <Notice icon={<Info />}>
      <p>
        {official
          ? `Itinerario oficial de ${operator}, salida por salida. Cuenta solo los viajes de cabecera a cabecera.`
          : 'Horario estimado desde una frecuencia publicada; no es el itinerario oficial.'}
        {route.type === 'biotren' && ' Estaciones y vía: OpenStreetMap.'}
      </p>
      <SourceDetails summary="Fuentes y notas del itinerario" items={patterns} />
    </Notice>
  );
}
