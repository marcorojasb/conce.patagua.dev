import { useMemo } from 'react';
import { AlertTriangle, Check, CheckCircle2, ChevronRight, Info, Route as RouteIcon } from 'lucide-react';
import { Pictogram } from '@/components/brand/pictogram';
import { RouteBadge } from '@/components/route-badge';
import { Button } from '@/components/ui/button';
import { CompareBars, type CompareBar } from '@/components/ui/compare-bars';
import { SourceChip } from '@/components/ui/data-rows';
import { FigureRow } from '@/components/ui/figure-row';
import { Notice } from '@/components/ui/notice';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { StatTile } from '@/components/ui/stat-tile';
import { StatusChip } from '@/components/ui/status-chip';
import { ROUTES_BY_ID } from '@/data/routes';
import { useStickyState } from '@/hooks/use-sticky-state';
import {
  buildDataQualityReport,
  groupIssues,
  type DataQualityBar,
  type DataQualityCategory,
  type DataQualityIssue,
  type DataQualitySeverity,
  type DataQualitySubject,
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
  const visible = groupIssues(report.issues.filter((issue) => filter === 'all' || issue.severity === filter));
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
            {visible.slice(0, 80).map((entry) => (
              <li key={`${entry.category}-${entry.title}-${entry.issues[0].detail}`}>
                {entry.issues.length > 1 ? (
                  <IssueGroupRow issues={entry.issues} onSelectRoute={onSelectRoute} />
                ) : (
                  <IssueRow issue={entry.issues[0]} onSelectRoute={onSelectRoute} />
                )}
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

const SEVERITY_ICON_TONE: Record<DataQualitySeverity, 'stale' | 'muted'> = { error: 'stale', warning: 'stale', info: 'muted' };

function IssueIcon({ issue }: { issue: DataQualityIssue }) {
  // Una estimación que cuadra (la flota del programa cabe en la real) es un visto bueno.
  const okInfo = issue.severity === 'info' && issue.category === 'simulation';
  const Icon = okInfo ? CheckCircle2 : issue.severity === 'info' ? Info : AlertTriangle;
  return <Icon className={cn('mt-0.5 size-4 shrink-0', SEVERITY_TONE[issue.severity])} aria-hidden />;
}

function IssueTitle({ issue, count }: { issue: DataQualityIssue; count?: number }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="text-cuerpo leading-5 font-medium">{issue.title}</span>
      <StatusChip tone="muted">{CATEGORY_LABEL[issue.category]}</StatusChip>
      {count !== undefined && (
        <StatusChip tone={SEVERITY_ICON_TONE[issue.severity]} className="tabular-nums">
          {count}
        </StatusChip>
      )}
    </div>
  );
}

function SubjectBadges({ subject }: { subject: DataQualitySubject }) {
  if (!subject.routes) {
    return (
      <StatusChip tone="muted" icon={<Pictogram kind={subject.kind === 'biotren' ? 'biotren' : 'micro'} />}>
        {subject.label}
      </StatusChip>
    );
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-1" aria-label={subject.label}>
      {subject.kind === 'biotren' && <Pictogram kind="biotren" className="size-3.5 text-muted-foreground" />}
      {subject.routes.map((route) => (
        <RouteBadge
          key={route.id}
          code={route.code}
          color={ROUTES_BY_ID.get(route.id)?.color ?? ''}
          neutral={!ROUTES_BY_ID.has(route.id)}
          size="sm"
        />
      ))}
      {subject.name && <span className="text-nota leading-tight text-muted-foreground">{subject.name}</span>}
    </span>
  );
}

function issueBars(bars: readonly DataQualityBar[]): CompareBar[] {
  return bars.map((bar) => ({
    key: bar.key,
    label: bar.label,
    value: bar.value,
    display: bar.value.toLocaleString('es-CL'),
    tone: bar.over ? 'stale' : bar.reference ? 'foreground' : 'muted',
    emphasis: bar.over,
  }));
}

function RouteButton({ issue, onSelectRoute }: { issue: DataQualityIssue; onSelectRoute: (id: string) => void }) {
  if (!issue.routeId) return null;
  return (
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
  );
}

function IssueRow({
  issue,
  onSelectRoute,
}: {
  issue: DataQualityIssue;
  onSelectRoute: (id: string) => void;
}) {
  const { subject, facts = [], figures, bars, handled, source } = issue;
  const pieces = Boolean(subject || facts.length > 0 || figures || bars || handled || source);
  return (
    <div className="flex items-start gap-2 p-3" data-quality-issue={issue.title}>
      <IssueIcon issue={issue} />
      <div className="min-w-0 flex-1 space-y-1.5">
        <IssueTitle issue={issue} />
        {(subject || facts.length > 0 || source) && (
          <div className="flex flex-wrap items-center gap-1.5">
            {subject && <SubjectBadges subject={subject} />}
            {subject?.direction !== undefined && <StatusChip tone="muted">sentido {subject.direction}</StatusChip>}
            {facts.map((fact) => (
              <StatusChip key={fact} tone="muted">
                {fact}
              </StatusChip>
            ))}
            {source && <SourceChip href={source.url}>{source.label}</SourceChip>}
          </div>
        )}
        {figures && <FigureRow figures={figures} />}
        {bars && <CompareBars bars={issueBars(bars)} className="max-w-xs" />}
        {handled && (
          <StatusChip tone="live" icon={<Check />}>
            {handled}
          </StatusChip>
        )}
        {!pieces && <div className="text-nota leading-snug text-muted-foreground">{issue.detail}</div>}
      </div>
      <RouteButton issue={issue} onSelectRoute={onSelectRoute} />
    </div>
  );
}

/** «sentido 0», o «ida y vuelta» si faltan los dos; los datos sueltos, después. */
function routeChipText(issues: readonly DataQualityIssue[]): string {
  const directions = [...new Set(issues.flatMap((issue) => issue.subject?.direction ?? []))];
  const facts = [...new Set(issues.flatMap((issue) => issue.facts ?? []))];
  const sense = directions.length === 2 ? 'ida y vuelta' : directions.map((d) => `sentido ${d}`).join(' · ');
  return [sense, ...facts].filter(Boolean).join(' · ');
}

function IssueGroupRow({
  issues,
  onSelectRoute,
}: {
  issues: DataQualityIssue[];
  onSelectRoute: (id: string) => void;
}) {
  const byRoute = new Map<string, DataQualityIssue[]>();
  for (const issue of issues) {
    const id = issue.subject!.routes![0].id;
    byRoute.set(id, [...(byRoute.get(id) ?? []), issue]);
  }
  return (
    <div className="flex items-start gap-2 p-3" data-quality-issue={issues[0].title}>
      <IssueIcon issue={issues[0]} />
      <div className="min-w-0 flex-1 space-y-1.5">
        <IssueTitle issue={issues[0]} count={issues.length} />
        <div className="flex flex-wrap gap-1.5">
          {[...byRoute].map(([id, ofRoute]) => {
            const { code } = ofRoute[0].subject!.routes![0];
            const text = routeChipText(ofRoute);
            return (
              <button
                key={id}
                type="button"
                onClick={() => onSelectRoute(id)}
                aria-label={`Ver la ficha del recorrido ${code}${text ? `, ${text}` : ''}`}
                className="inline-flex items-center gap-1.5 rounded-md border py-0.5 pl-0.5 pr-1.5 text-nota leading-tight text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-ring"
              >
                <RouteBadge code={code} color={ROUTES_BY_ID.get(id)?.color ?? ''} neutral={!ROUTES_BY_ID.has(id)} size="sm" />
                {text}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
