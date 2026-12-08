import { ChevronRight, Info } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { RouteBadge } from '@/components/route-badge';
import { ToDestination } from '@/components/to-destination';
import { Notice } from '@/components/ui/notice';
import { SectionLabel } from '@/components/ui/section-label';
import { Skeleton } from '@/components/ui/skeleton';
import { StatTile } from '@/components/ui/stat-tile';
import { StatusDot } from '@/components/ui/status-dot';
import { AboutData, PROGRAM_SENTENCE, routeCodeOf, ScheduleError } from '@/components/route-detail/data-notes';
import { FareCard } from '@/components/route-detail/fare-card';
import {
  DAY_NAMES,
  fleetDetail,
  formatKm,
  formatProgramHeadway,
  formatRange,
  groupOfDay,
  nowStatus,
  PATTERNS_BY_ROUTE,
  stopsNoun,
  type DirectionView,
  type RouteScheduleData,
} from '@/components/route-detail/schedule-data';
import type { ScheduleState } from '@/components/route-detail/use-route-schedule';
import { knownFleetOfRoute } from '@/data/fleets';
import { operatorListRuns } from '@/data/operator-timetables';
import { chileClock } from '@/lib/chile-time';
import { isRouteOperatingAt } from '@/lib/operating-hours';
import { summarizeDay, summarizeProgramDay, summarizeToday } from '@/lib/route-schedule-summary';
import { routeLiveryName } from '@/lib/route-labels';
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
        // "Distintos": un paradero que sirve a los dos sentidos se cuenta una vez.
        detail={(route.directions?.length ?? 0) > 1 ? 'distintos, 2 sentidos' : formatKm(directions[0]?.km ?? routeKm)}
      />
    ) : (
      <StatTile label="Recorrido" value={formatKm(routeKm)} detail="sin paraderos cargados" />
    );
  // Info habla de hoy: en un feriado, la 201 con la lista de los festivos.
  const data = schedule.status === 'ready' ? schedule.today : null;
  const holidayToday = schedule.status === 'ready' && schedule.holidayToday;

  return (
    <div className="space-y-4">
      <section>
        <SectionLabel aside={`hoy, ${DAY_NAMES[today]}${holidayToday ? ' festivo' : ''}`}>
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
          <TodayCards route={route} data={data} holidayToday={holidayToday} now={now} routeCard={routeCard} />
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
                    {/* La insignia con el nombre de la línea a la izquierda, a la altura de las dos líneas. */}
                    <RouteBadge code={direction.code} color={route.color} livery={routeLiveryName(route)} />{' '}
                    <div className="min-w-0 flex-1">
                      <ToDestination
                        destination={direction.destination}
                        className={cn('block text-sm', active ? 'font-semibold' : 'font-medium')}
                      />
                      <div className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">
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

      <AboutData route={route} schedule={schedule} now={now} />
    </div>
  );
}

function TodayCards({
  route,
  data,
  holidayToday,
  now,
  routeCard,
}: {
  route: Route;
  data: RouteScheduleData;
  holidayToday: boolean;
  now: Date;
  routeCard: ReactNode;
}) {
  const [whyOpen, setWhyOpen] = useState(false);
  const whyId = useId();
  const summary = summarizeToday(data.all, now);
  const operatorToday = data.operatorTimetables.some((t) =>
    operatorListRuns(t, groupOfDay(summary.day), holidayToday),
  );
  // Misma regla que el punto "operando ahora" de la barra lateral y la ficha
  // de paradero (los tramos ya siguen la lista del operador los días que la
  // hay, y en feriado la de los festivos o el programa); sin tramos calculados
  // se usa el viaje en curso del horario.
  const operatingNow = route.serviceSpans ? isRouteOperatingAt(route, now) : summary.operatingNow;
  const program = summarizeProgramDay([...data.byDirection.values()], summary.day);
  const range = program ? formatRange(program.first, program.last) : formatRange(summary.first, summary.last);
  const bothWays = data.byDirection.size > 1;
  const status = nowStatus({
    operatingNow,
    listed: !program && (operatorToday || (PATTERNS_BY_ROUTE.has(route.id) && !data.estimated)),
    last: program ? program.last : summary.last,
    next: summary.nextDeparture,
    today: summary.day,
  });

  const nowTile = (
    <StatTile
      label={
        <span className="inline-flex items-center gap-1.5">
          <StatusDot on={operatingNow} label={operatingNow ? 'Operando ahora' : 'Fuera de horario ahora'} />
          Ahora
        </span>
      }
      value={status.value}
      detail={status.detail}
    />
  );
  const fleet = knownFleetOfRoute(route.id);
  const fleetTile = fleet && (
    <StatTile
      className="col-span-2"
      label="Flota"
      value={`${fleet.buses} buses`}
      detail={fleetDetail(fleet, route.id, routeCodeOf)}
    />
  );

  // Programa a intervalo fijo: su frecuencia y su ventana, nunca un conteo de salidas.
  if (program) {
    return (
      <div>
        <div className="grid grid-cols-2 gap-2">
          <StatTile label="Horario" value={range} detail="ventana del programa" />
          <StatTile
            label={bothWays ? 'Frecuencia por sentido' : 'Frecuencia'}
            value={formatProgramHeadway(program)}
            detail="según el programa"
          />
          {nowTile}
          {routeCard}
          {fleetTile}
        </div>
        {/* Fuera del tile: su detalle cabe en una línea y la explicación abre junto al botón. */}
        <button
          type="button"
          aria-expanded={whyOpen}
          aria-controls={whyOpen ? whyId : undefined}
          onClick={() => setWhyOpen((open) => !open)}
          className="mt-1 flex min-h-8 items-center gap-1.5 rounded-sm text-left text-[12px] text-muted-foreground hover:text-foreground focus-ring max-md:min-h-10"
        >
          <ChevronRight
            aria-hidden
            className={cn('size-3.5 shrink-0 transition-transform', whyOpen && 'rotate-90')}
          />
          ¿Por qué «según el programa»?
        </button>
        {whyOpen && (
          <p id={whyId} className="pl-5 text-[12px] leading-snug text-muted-foreground">
            {PROGRAM_SENTENCE}
          </p>
        )}
      </div>
    );
  }

  let departuresDetail: string;
  if (operatorToday) departuresDetail = 'según el operador';
  else if (data.estimated) departuresDetail = 'estimadas hoy';
  else if (route.type === 'biotren') departuresDetail = 'itinerario de EFE';
  else departuresDetail = 'programadas hoy';

  return (
    <div className="grid grid-cols-2 gap-2">
      <StatTile
        label="Horario"
        value={range ?? 'Sin servicio'}
        detail={range ? 'primera y última salida' : 'no hay salidas hoy'}
      />
      <StatTile label={bothWays ? 'Salidas, ambos sentidos' : 'Salidas'} value={summary.departures} detail={departuresDetail} />
      {nowTile}
      {routeCard}
      {fleetTile}
    </div>
  );
}
