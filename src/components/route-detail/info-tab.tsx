import { ChevronRight, Info } from 'lucide-react';
import type { ReactNode } from 'react';
import { Notice } from '@/components/ui/notice';
import { SectionLabel } from '@/components/ui/section-label';
import { Skeleton } from '@/components/ui/skeleton';
import { StatTile } from '@/components/ui/stat-tile';
import { StatusDot } from '@/components/ui/status-dot';
import { programNote, ScheduleError, SourceNote } from '@/components/route-detail/data-notes';
import { DirectionSign } from '@/components/route-detail/direction-group';
import { FareCard } from '@/components/route-detail/fare-card';
import {
  DAY_NAMES,
  formatHeadway,
  formatKm,
  formatNext,
  formatProgramHeadway,
  formatRange,
  groupOfDay,
  stopsNoun,
  type DirectionView,
  type RouteScheduleData,
} from '@/components/route-detail/schedule-data';
import type { ScheduleState } from '@/components/route-detail/use-route-schedule';
import { chileClock } from '@/lib/chile-time';
import { isRouteOperatingAt } from '@/lib/operating-hours';
import { summarizeDay, summarizeProgramDay, summarizeToday } from '@/lib/route-schedule-summary';
import { formatServiceClock } from '@/lib/stop-services';
import { cn } from '@/lib/utils';
import type { Route } from '@/types/transport';

export function InfoTab({
  route,
  directions,
  activeKey,
  schedule,
  now,
  routeKm,
  onShowDirection,
  onShowRecharge,
}: {
  route: Route;
  directions: DirectionView[];
  /** Sentido elegido (solo micros de dos sentidos); null = ambos. */
  activeKey: string | null;
  schedule: ScheduleState;
  now: Date;
  routeKm: number;
  onShowDirection: (key: string) => void;
  onShowRecharge: () => void;
}) {
  const today = chileClock(now).day;
  const routeCard =
    route.stops.length > 0 ? (
      <StatTile
        label="Recorrido"
        value={`${route.stops.length} ${stopsNoun(route, route.stops.length)}`}
        detail={
          (route.directions?.length ?? 0) > 1
            ? 'distintos, en ambos sentidos'
            : formatKm(directions[0]?.km ?? routeKm)
        }
      />
    ) : (
      <StatTile label="Recorrido" value={formatKm(routeKm)} detail="sin paraderos cargados" />
    );
  const data = schedule.status === 'ready' ? schedule.data : null;

  return (
    <div className="space-y-4">
      <section>
        <SectionLabel aside={`hoy, ${DAY_NAMES[today]}`}>
          Servicio
        </SectionLabel>
        {schedule.status === 'loading' ? (
          <div className="grid grid-cols-2 gap-2" aria-busy="true" aria-label="Cargando horario">
            <Skeleton className="h-[78px]" />
            <Skeleton className="h-[78px]" />
            <Skeleton className="h-[78px]" />
            {routeCard}
          </div>
        ) : schedule.status === 'error' ? (
          <div className="space-y-2">
            <ScheduleError retry={schedule.retry} />
            <div className="grid grid-cols-2 gap-2">{routeCard}</div>
          </div>
        ) : data ? (
          <TodayCards route={route} data={data} now={now} routeCard={routeCard} />
        ) : (
          <div className="space-y-2">
            <Notice icon={<Info />}>
              Este recorrido no tiene horario publicado en los datos abiertos que usa
              el visor, así que no podemos indicar a qué hora pasa.
            </Notice>
            <div className="grid grid-cols-2 gap-2">{routeCard}</div>
          </div>
        )}
      </section>

      {directions.length > 0 && (
        <section aria-label="Sentidos">
          <SectionLabel>
            {directions.length === 1 ? 'Sentido' : 'Sentidos'}
          </SectionLabel>
          <ul className="-mt-1 divide-y">
            {directions.map((direction) => {
              const daySchedules = data?.byDirection.get(direction.key);
              const day = daySchedules ? summarizeDay(daySchedules, today) : null;
              const range = day ? formatRange(day.first, day.last) : null;
              const details = [
                direction.origin ? `desde ${direction.origin}` : null,
                `${direction.stops.length} ${stopsNoun(route, direction.stops.length)}`,
                formatKm(direction.km),
                data ? (range ? `hoy ${range}` : 'hoy sin salidas') : null,
              ].filter(Boolean);
              const active = direction.key === activeKey;
              return (
                <li key={direction.key}>
                  <button
                    type="button"
                    onClick={() => onShowDirection(direction.key)}
                    title="Ver sus paraderos en orden"
                    aria-current={active ? 'true' : undefined}
                    className="group flex w-full items-center gap-2 py-2.5 text-left focus-ring"
                  >
                    <div className="min-w-0 flex-1">
                      <DirectionSign
                        route={route}
                        direction={direction}
                        className={cn('text-sm', active ? 'font-semibold' : 'font-medium')}
                      />
                      <div className="mt-0.5 truncate text-[11px] text-muted-foreground tabular-nums">
                        {details.join(' · ')}
                      </div>
                    </div>
                    <ChevronRight className="size-3.5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-foreground" />
                  </button>
                </li>
              );
            })}
          </ul>
          {route.directions?.length === 1 && (
            <p className="mt-1.5 text-[11px] leading-snug text-muted-foreground">
              El GTFS oficial publica un solo sentido para este recorrido.
            </p>
          )}
        </section>
      )}

      <FareCard route={route} now={now} onShowRecharge={onShowRecharge} />

      <SourceNote route={route} schedule={schedule} />
    </div>
  );
}

function TodayCards({
  route,
  data,
  now,
  routeCard,
}: {
  route: Route;
  data: RouteScheduleData;
  now: Date;
  routeCard: ReactNode;
}) {
  const summary = summarizeToday(data.all, now);
  const operatorToday = data.operatorTimetables.some((t) => t.days.includes(groupOfDay(summary.day)));
  // Misma regla que el punto "operando ahora" de la barra lateral y la ficha
  // de paradero (los tramos ya siguen la lista del operador los días que la
  // hay); sin tramos calculados se usa el viaje en curso del horario.
  const operatingNow = route.serviceSpans ? isRouteOperatingAt(route, now) : summary.operatingNow;
  const program = summarizeProgramDay([...data.byDirection.values()], summary.day);
  const range = program ? formatRange(program.first, program.last) : formatRange(summary.first, summary.last);
  const bothWays = data.byDirection.size > 1;
  const next = summary.nextDeparture ? formatNext(summary.nextDeparture, summary.day) : null;

  let nowValue: string;
  let nowDetail: string;
  if (operatingNow && summary.nextDeparture && summary.nextDeparture.dayOffset > 0) {
    nowValue = 'Últimos viajes';
    nowDetail = next ? `próxima salida ${next}` : 'sin más salidas';
  } else if (operatingNow && program) {
    nowValue = 'En servicio';
    nowDetail = `última salida ${formatServiceClock(program.last)}`;
  } else if (operatingNow) {
    nowValue = summary.headwayNow ? `cada ~${formatHeadway(summary.headwayNow)}` : 'En servicio';
    nowDetail = next ? `próxima ${next}` : 'sin más salidas';
    if (summary.headwayNow && bothWays) nowDetail = `por sentido · ${nowDetail}`;
  } else {
    nowValue = 'Sin servicio';
    nowDetail = next ? `próxima ${next}` : 'sin salidas programadas';
  }

  const nowTile = (
    <StatTile
      label={
        <span className="inline-flex items-center gap-1.5">
          <StatusDot on={operatingNow} label={operatingNow ? 'Operando ahora' : 'Fuera de horario ahora'} />
          Ahora
        </span>
      }
      value={nowValue}
      detail={nowDetail}
    />
  );

  // Programa a intervalo fijo: su frecuencia y su ventana, nunca un conteo de salidas.
  if (program) {
    return (
      <div>
        <div className="grid grid-cols-2 gap-2">
          <StatTile label="Horario" value={range} detail="ventana del programa" />
          <StatTile
            label="Frecuencia"
            value={formatProgramHeadway(program)}
            detail={bothWays ? 'programa oficial, por sentido' : 'programa oficial DTPR'}
          />
          {nowTile}
          {routeCard}
        </div>
        <p className="mt-2 text-[11px] leading-snug text-muted-foreground">{programNote(route)}</p>
      </div>
    );
  }

  let departuresDetail: string;
  if (operatorToday) departuresDetail = bothWays ? 'según el operador, 2 sentidos' : 'según el operador';
  else if (data.estimated) departuresDetail = bothWays ? 'estimadas, 2 sentidos' : 'estimadas hoy';
  else departuresDetail = bothWays ? 'en ambos sentidos' : 'programadas hoy';

  return (
    <div className="grid grid-cols-2 gap-2">
      <StatTile
        label="Horario"
        value={range ?? 'Sin servicio'}
        detail={range ? 'primera y última salida' : 'no hay salidas hoy'}
      />
      <StatTile label="Salidas" value={summary.departures} detail={departuresDetail} />
      {nowTile}
      {routeCard}
    </div>
  );
}
