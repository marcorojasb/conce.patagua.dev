import { ChevronRight, Info } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { AccessSymbol } from '@/components/access-symbol';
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
  formatWindows,
  groupOfDay,
  mergeWindows,
  NO_FREQUENCY_SENTENCE,
  nowStatus,
  PATTERNS_BY_ROUTE,
  stopsNoun,
  windowsOfDay,
  type DirectionView,
  type RouteScheduleData,
} from '@/components/route-detail/schedule-data';
import type { ScheduleState } from '@/components/route-detail/use-route-schedule';
import { programDayOf } from '@/data/bus-feeds';
import { holidayNoteOf, holidayServiceOf } from '@/data/holiday-service';
import { knownFleetOfRoute } from '@/data/fleets';
import { operatorListRuns } from '@/data/operator-timetables';
import { chileClock } from '@/lib/chile-time';
import { formatServiceClock } from '@/lib/stop-services';
import { isRouteOperatingAt } from '@/lib/operating-hours';
import { summarizeDay, summarizeProgramDay, summarizeToday } from '@/lib/route-schedule-summary';
import { routeLiveryName } from '@/lib/route-labels';
import { cn } from '@/lib/utils';
import { useGpsFleet } from '@/realtime/gps-fleet';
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
  const fleetTiles = <FleetTiles route={route} />;
  // Info habla de hoy: en un feriado, la 201 con la lista de los festivos.
  const data = schedule.status === 'ready' ? schedule.today : null;
  const holidayToday = schedule.status === 'ready' && schedule.holidayToday;
  // El Biotrén y la 302/304 dicen qué pasa en el festivo (holiday-service.ts).
  const holidayNote = holidayToday ? holidayNoteOf(route, DAY_NAMES[today]) : null;

  return (
    <div className="space-y-4">
      <section>
        <SectionLabel aside={`hoy, ${DAY_NAMES[today]}${holidayToday ? ' festivo' : ''}`}>
          Servicio
        </SectionLabel>
        {holidayNote && (
          <Notice icon={<Info />} className="mb-2">
            {holidayNote}
          </Notice>
        )}
        {schedule.status === 'loading' ? (
          <div className="grid grid-cols-2 gap-2" aria-busy="true" aria-label="Cargando horario">
            <Skeleton className="h-[78px]" />
            <Skeleton className="h-[78px]" />
            <Skeleton className="h-[78px]" />
            {routeCard}
            {fleetTiles}
          </div>
        ) : schedule.status === 'error' ? (
          <div className="space-y-2">
            <ScheduleError retry={schedule.retry} />
            <div className="grid grid-cols-2 gap-2">
              {routeCard}
              {fleetTiles}
            </div>
          </div>
        ) : data ? (
          <TodayCards
            route={route}
            data={data}
            holidayToday={holidayToday}
            now={now}
            routeCard={routeCard}
            fleetTiles={fleetTiles}
          />
        ) : directions.some((direction) => direction.serviceWindows) ? (
          <NoFrequencyCards
            route={route}
            directions={directions}
            holidayToday={holidayToday}
            now={now}
            routeCard={routeCard}
            fleetTiles={fleetTiles}
          />
        ) : (
          <div className="space-y-2">
            <Notice icon={<Info />}>
              Este recorrido no tiene horario publicado en los datos abiertos que usa
              el visor, así que no podemos indicar a qué hora pasa.
            </Notice>
            <div className="grid grid-cols-2 gap-2">
              {routeCard}
              {fleetTiles}
            </div>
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
              // Sin frecuencia: a qué horas sale hoy, según Transapp (en festivo, como el domingo).
              const windows = direction.serviceWindows
                ? formatWindows(direction.serviceWindows[programDayOf(route, today, holidayToday)])
                : null;
              const details = [
                direction.origin ? `desde ${direction.origin}` : null,
                `${direction.stops.length} ${stopsNoun(route, direction.stops.length)}`,
                formatKm(direction.km),
                direction.serviceWindows
                  ? windows
                    ? `sale hoy ${windows}`
                    : 'hoy sin servicio'
                  : data
                    ? range
                      ? `hoy ${range}`
                      : 'hoy sin salidas'
                    : null,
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
                        className={cn('block text-cuerpo leading-5', active ? 'font-semibold' : 'font-medium')}
                      />
                      <div className="mt-0.5 text-nota text-muted-foreground tabular-nums">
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
            <p className="mt-1.5 text-nota leading-snug text-muted-foreground">
              El GTFS publica un solo sentido para este recorrido.
            </p>
          )}
        </section>
      )}

      <FareCard route={route} now={now} onShowRecharge={onShowRecharge} />

      <AboutData route={route} schedule={schedule} now={now} />
    </div>
  );
}

/**
 * Línea sin frecuencia (nueva de 2026): a qué horas sale de su cabecera según
 * Transapp y si anda ahora, sin salidas ni frecuencia inventadas.
 */
function NoFrequencyCards({
  route,
  directions,
  holidayToday,
  now,
  routeCard,
  fleetTiles,
}: {
  route: Route;
  directions: DirectionView[];
  holidayToday: boolean;
  now: Date;
  routeCard: ReactNode;
  fleetTiles: ReactNode;
}) {
  const { day, minutes } = chileClock(now);
  // Los dos sentidos juntos: la línea sale de alguna cabecera en estas ventanas
  // (en festivo, las del domingo).
  const windows = mergeWindows(windowsOfDay(directions, programDayOf(route, day, holidayToday)));
  const first = windows[0]?.[0] ?? null;
  const last = windows[windows.length - 1]?.[1] ?? null;
  // Pausas entre ventanas ("sin salidas de 09:00 a 16:00").
  const gaps = windows.slice(1).map(([start], i) => `${formatServiceClock(windows[i][1])} a ${formatServiceClock(start)}`);
  // Operando ahora: lo mismo que la barra lateral (salidas más el viaje estimado).
  const operatingNow = isRouteOperatingAt(route, now);
  const current = windows.find(([start, end]) => start <= minutes && minutes <= end);
  const nextStart = windows.find(([start]) => start > minutes)?.[0];
  let status: { value: string; detail: string };
  if (operatingNow && current) status = { value: 'En servicio', detail: `sale hasta las ${formatServiceClock(current[1])}` };
  else if (operatingNow) status = { value: 'Últimos viajes', detail: 'ya no sale de la cabecera' };
  else status = { value: 'Sin servicio', detail: nextStart !== undefined ? `vuelve ${formatServiceClock(nextStart)}` : 'sin más salidas hoy' };
  return (
    <div className="space-y-2" data-no-frequency>
      <Notice icon={<Info />}>{NO_FREQUENCY_SENTENCE}</Notice>
      <div className="grid grid-cols-2 gap-2">
        <StatTile
          label="Horario"
          value={formatRange(first, last) ?? 'Sin servicio'}
          detail={
            first === null
              ? holidayToday
                ? 'no sale en festivo'
                : 'no sale hoy'
              : gaps.length > 0
                ? `sin salidas de ${gaps.join(' y de ')}`
                : 'salidas desde la cabecera'
          }
        />
        <StatTile label="Frecuencia" value="Sin dato" detail="no está en el programa" />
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
        {routeCard}
        {fleetTiles}
      </div>
    </div>
  );
}

function TodayCards({
  route,
  data,
  holidayToday,
  now,
  routeCard,
  fleetTiles,
}: {
  route: Route;
  data: RouteScheduleData;
  holidayToday: boolean;
  now: Date;
  routeCard: ReactNode;
  fleetTiles: ReactNode;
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
          {fleetTiles}
        </div>
        {/* Fuera del tile: su detalle cabe en una línea y la explicación abre junto al botón. */}
        <button
          type="button"
          aria-expanded={whyOpen}
          aria-controls={whyOpen ? whyId : undefined}
          onClick={() => setWhyOpen((open) => !open)}
          className="mt-1 flex min-h-8 items-center gap-1.5 rounded-sm text-left text-detalle text-muted-foreground hover:text-foreground focus-ring max-md:min-h-10"
        >
          <ChevronRight
            aria-hidden
            className={cn('size-3.5 shrink-0 transition-transform', whyOpen && 'rotate-90')}
          />
          ¿Por qué «según el programa»?
        </button>
        {whyOpen && (
          <p id={whyId} className="pl-5 text-detalle leading-snug text-muted-foreground">
            {PROGRAM_SENTENCE}
          </p>
        )}
      </div>
    );
  }

  let departuresDetail: string;
  if (operatorToday) departuresDetail = 'según el operador';
  else if (data.estimated) departuresDetail = 'estimadas hoy';
  else if (route.type === 'biotren')
    departuresDetail = !holidayToday
      ? 'itinerario de EFE'
      : holidayServiceOf(route) === 'none'
        ? 'sin trenes en festivo'
        : 'itinerario del domingo';
  else departuresDetail = 'programadas hoy';

  return (
    <div className="grid grid-cols-2 gap-2">
      <StatTile
        label="Horario"
        value={range ?? 'Sin servicio'}
        detail={range ? 'primera y última salida' : holidayToday ? 'no corre en festivo' : 'no hay salidas hoy'}
      />
      <StatTile label={bothWays ? 'Salidas, ambos sentidos' : 'Salidas'} value={summary.departures} detail={departuresDetail} />
      {nowTile}
      {routeCard}
      {fleetTiles}
    </div>
  );
}

/**
 * La flota del recorrido en una fila: la cifra oficial, si se conoce
 * (src/data/fleets.ts), o las micros que el GPS vio en él en los últimos 14
 * días, y cuántas de esas traen el símbolo de acceso universal en la fuente en
 * vivo, con su porcentaje (/api/fleet; solo si el recolector tiene una cuenta
 * al día y vio micros en este recorrido).
 */
function FleetTiles({ route }: { route: Route }) {
  const known = knownFleetOfRoute(route.id);
  const gps = useGpsFleet();
  const counts = gps && gps.routes.get(route.code);
  const total = known
    ? `${known.buses} buses`
    : counts
      ? `${counts.vehicles} ${counts.vehicles === 1 ? 'micro' : 'micros'}`
      : null;
  if (!total) return null;
  const knownDetail = known ? fleetDetail(known, route.id, routeCodeOf) : '';
  let detail = knownDetail;
  if (gps && counts) {
    const percent = `${Math.round((100 * counts.universal) / counts.vehicles)}\u00a0%`;
    const seen = known
      ? `${percent} de las ${counts.vehicles} ${counts.vehicles === 1 ? 'micro vista' : 'micros vistas'} por GPS en ${gps.days} días`
      : `${percent} de ${counts.vehicles === 1 ? 'la micro vista' : 'las micros vistas'} por GPS en ${gps.days} días`;
    detail = [seen, knownDetail].filter(Boolean).join(' · ');
  }
  return (
    <StatTile
      className="col-span-2"
      label="Flota"
      value={
        <>
          {total}
          {counts && (
            <>
              {' · '}
              <AccessSymbol className="inline-block size-3.5 align-[-2px]" /> {counts.universal} con acceso universal
            </>
          )}
        </>
      }
      detail={detail || undefined}
    />
  );
}
