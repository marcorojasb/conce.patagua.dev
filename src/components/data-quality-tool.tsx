import { useMemo } from 'react';
import { AlertTriangle, CheckCircle2, ChevronRight, Info, Route as RouteIcon } from 'lucide-react';
import { RouteBadge } from '@/components/route-badge';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { StatTile } from '@/components/ui/stat-tile';
import { StatusChip } from '@/components/ui/status-chip';
import { ROUTES_BY_ID } from '@/data/routes';
import { useStickyState } from '@/hooks/use-sticky-state';
import {
  buildDataQualityReport,
  type DataQualityCategory,
  type DataQualityIssue,
  type DataQualitySeverity,
  type FixedIntervalRouteRow,
} from '@/lib/data-quality';
import { routeCountsText } from '@/lib/route-labels';
import { cn } from '@/lib/utils';

interface Props {
  onSelectRoute: (id: string) => void;
}

const SEVERITY_LABEL: Record<DataQualitySeverity, string> = {
  error: 'Errores',
  warning: 'Alertas',
  info: 'Info',
};

const CATEGORY_LABEL: Record<DataQualityCategory, string> = {
  routes: 'Recorridos',
  stops: 'Paraderos',
  schedules: 'Horarios',
  geometry: 'Trazado',
  simulation: 'Estimación',
};

const SEVERITY_TONE: Record<DataQualitySeverity, string> = {
  error: 'text-destructive',
  warning: 'text-stale',
  info: 'text-muted-foreground',
};

const FILTERS = ['all', 'error', 'warning', 'info'] as const;

export default function DataQualityTool({ onSelectRoute }: Props) {
  const report = useMemo(() => buildDataQualityReport(), []);
  // El filtro sigue igual al volver con Atrás desde un recorrido abierto aquí.
  const [filter, setFilter] = useStickyState<DataQualitySeverity | 'all'>('quality.filter', 'all');
  const visible = report.issues.filter((issue) => filter === 'all' || issue.severity === filter);
  // El filtro lleva la cuenta de cada severidad: no hace falta repetirla en casillas aparte.
  const filterOptions = FILTERS.map((value) => ({
    value,
    label:
      value === 'all' ? (
        'Todo'
      ) : (
        <>
          {SEVERITY_LABEL[value]} <span className="font-normal tabular-nums">{report.summary[value]}</span>
        </>
      ),
  }));

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-3 gap-2">
        <StatTile
          compact
          label="Recorridos"
          value={report.routeCount.toLocaleString('es-CL')}
          detail={routeCountsText(report.routeCounts)}
        />
        <StatTile compact label="Paraderos" value={report.stopCount.toLocaleString('es-CL')} />
        <StatTile compact label="Con horario" value={report.simulatedRouteCount.toLocaleString('es-CL')} />
      </div>

      <ProgramList programs={report.programs} onSelectRoute={onSelectRoute} />

      <SegmentedControl
        variant="toggle"
        size="sm"
        label="Filtrar hallazgos"
        value={filter}
        options={filterOptions}
        onChange={setFilter}
      />

      <div className="overflow-hidden rounded-md border">
        {visible.length === 0 ? (
          <div className="p-3 text-detalle text-muted-foreground">
            Sin hallazgos para este filtro.
          </div>
        ) : (
          <ul className="divide-y">
            {visible.slice(0, 80).map((issue) => (
              <li key={`${issue.category}-${issue.title}-${issue.detail}`}>
                <IssueRow issue={issue} onSelectRoute={onSelectRoute} />
              </li>
            ))}
          </ul>
        )}
      </div>

      {visible.length > 80 && (
        <Notice>80 de {visible.length.toLocaleString('es-CL')} hallazgos</Notice>
      )}
    </div>
  );
}

function headwayRange([min, max]: [number, number]): string {
  return min === max ? `${min} min` : `${min}–${max} min`;
}

/** "L 5 min · S/D 10 min": sábado y domingo juntos si coinciden; un día sin programa se omite. */
function programHeadways({ weekday, saturday, sunday }: FixedIntervalRouteRow['headways']): string {
  const parts: string[] = [];
  if (weekday) parts.push(`L ${headwayRange(weekday)}`);
  if (saturday && sunday && saturday[0] === sunday[0] && saturday[1] === sunday[1]) {
    parts.push(`S/D ${headwayRange(saturday)}`);
  } else {
    if (saturday) parts.push(`S ${headwayRange(saturday)}`);
    if (sunday) parts.push(`D ${headwayRange(sunday)}`);
  }
  return parts.join(' · ');
}

function ProgramList({
  programs,
  onSelectRoute,
}: {
  programs: FixedIntervalRouteRow[];
  onSelectRoute: (id: string) => void;
}) {
  if (programs.length === 0) return null;
  return (
    <details className="rounded-md border">
      <summary className="cursor-pointer rounded-md px-3 py-2 text-cuerpo leading-5 font-medium focus-ring">
        Programa a intervalo fijo · {programs.length} recorridos
      </summary>
      {/* La leyenda de las filas: qué es «pico» y el del grupo. */}
      <p className="border-t px-3 py-2 text-nota leading-snug text-muted-foreground">
        Pico: micros que el programa pone en ruta a la vez en día hábil. El del grupo suma las líneas que comparten la
        flota.
      </p>
      <ul className="divide-y border-t">
        {programs.map((row) => (
          <li key={row.routeId}>
            <button
              type="button"
              onClick={() => onSelectRoute(row.routeId)}
              aria-label={`Ver la ficha del recorrido ${row.code}`}
              className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-nota text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-ring"
            >
              <RouteBadge
                code={row.code}
                color={ROUTES_BY_ID.get(row.routeId)?.color ?? ''}
                neutral={!ROUTES_BY_ID.has(row.routeId)}
                size="sm"
                className="min-w-12"
              />
              <span className="min-w-0 flex-1 leading-snug">
                {programHeadways(row.headways)} · pico {row.weekdayPeak}
                {row.fleet && (
                  <>
                    {' · '}
                    <span className={cn(row.fleet.groupPeak > row.fleet.buses && 'text-stale')}>
                      flota {row.fleet.buses} · pico del grupo {row.fleet.groupPeak}
                    </span>
                  </>
                )}
              </span>
              <ChevronRight className="size-3.5 shrink-0" aria-hidden />
            </button>
          </li>
        ))}
      </ul>
    </details>
  );
}

function IssueRow({
  issue,
  onSelectRoute,
}: {
  issue: DataQualityIssue;
  onSelectRoute: (id: string) => void;
}) {
  const okInfo = issue.severity === 'info' && issue.category === 'simulation';
  const Icon = okInfo ? CheckCircle2 : issue.severity === 'info' ? Info : AlertTriangle;
  const tone = SEVERITY_TONE[issue.severity];
  return (
    <div className="p-3">
      <div className="flex items-start gap-2">
        <Icon className={`mt-0.5 size-4 shrink-0 ${tone}`} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-cuerpo leading-5 font-medium">{issue.title}</span>
            <StatusChip tone="muted">{CATEGORY_LABEL[issue.category]}</StatusChip>
          </div>
          <div className="mt-0.5 text-nota leading-snug text-muted-foreground">
            {issue.detail}
          </div>
        </div>
        {issue.routeId && (
          <Button
            type="button"
            variant="ghost"
            size="iconSm"
            className="shrink-0"
            onClick={() => onSelectRoute(issue.routeId!)}
            aria-label={`Ver la ficha del recorrido de «${issue.title}»`}
          >
            <RouteIcon className="size-3.5" />
          </Button>
        )}
      </div>
    </div>
  );
}
