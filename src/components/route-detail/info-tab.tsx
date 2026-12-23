import { ChevronRight, Info } from 'lucide-react';
import { Fragment, type ReactNode } from 'react';
import { AccessSymbol } from '@/components/access-symbol';
import { RouteBadge } from '@/components/route-badge';
import { ToDestination } from '@/components/to-destination';
import { Notice } from '@/components/ui/notice';
import { SectionLabel } from '@/components/ui/section-label';
import { Skeleton } from '@/components/ui/skeleton';
import { StatTile } from '@/components/ui/stat-tile';
import { AboutData, routeCodeOf, ScheduleError } from '@/components/route-detail/data-notes';
import { FareCard } from '@/components/route-detail/fare-card';
import { RouteProjects } from '@/components/route-detail/route-projects';
import { ServiceDayStrip } from '@/components/route-detail/service-day-strip';
import {
  DAY_NAMES,
  fleetDetail,
  formatHeadwayRange,
  formatKm,
  formatProgramHeadway,
  formatRange,
  formatWaitRange,
  groupOfDay,
  measuredDeparturesOf,
  measuredRouteDepartures,
  mergeWindows,
  nowStatus,
  PATTERNS_BY_ROUTE,
  stopsNoun,
  windowsOfDay,
  type DirectionView,
  type NowStatus,
  type MeasuredDepartures,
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
import { directionKey, headwayRange, keysMeasuredAt, measuredHours, serviceMinute, waitRange } from '@/lib/measured-frequency';
import { summarizeDay, summarizeProgramDay, summarizeToday } from '@/lib/route-schedule-summary';
import { cn } from '@/lib/utils';
import { serviceMoment, useMeasuredFrequency, type MeasuredFrequency } from '@/realtime/frequency';
import { useGpsFleet } from '@/realtime/gps-fleet';
import type { Route, ServiceSpan } from '@/types/transport';

export function InfoTab({
  route,
  directions,
  activeKey,
  schedule,
  now,
  routeKm,
  onShowDirection,
  onShowRecharge,
  onSelectProject,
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
  onSelectProject: (id: string) => void;
}) {
  const today = chileClock(now).day;
  // Cada cuánto pasan según el GPS, del tipo de día de servicio de ahora (de 04:00 a 04:00).
  const moment = serviceMoment(now);
  const frequency = useMeasuredFrequency(route.id.startsWith('gtfs-route-') ? moment.dayType : null);
  // La primera y la última salida de cada cabecera según el GPS: donde están, mandan sobre el programa.
  const departures = measuredDeparturesOf(route, directions, frequency);
  const routeCard =
    route.stops.length > 0 ? (
      <StatTile
        label="Recorrido"
        value={`${route.stops.length} ${stopsNoun(route, route.stops.length)}`}
        // Un paradero que sirve a los dos sentidos se cuenta una vez.
        detail={(route.directions?.length ?? 0) > 1 ? 'en 2 sentidos' : formatKm(directions[0]?.km ?? routeKm)}
      />
    ) : (
      <StatTile label="Recorrido" value={formatKm(routeKm)} detail="sin paraderos" />
    );
  const fleetTiles = <FleetTiles route={route} />;
  // Cada sentido con su propio letrero («30Q» y «30E»), o los dos con el de la línea («201»).
  const ownCodes = new Set(directions.map((direction) => direction.code)).size > 1;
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
            directions={directions}
            holidayToday={holidayToday}
            now={now}
            frequency={frequency}
            departures={departures}
            hour={moment.hour}
            routeCard={routeCard}
            fleetTiles={fleetTiles}
          />
        ) : directions.some((direction) => direction.serviceWindows) ? (
          <NoFrequencyCards
            route={route}
            directions={directions}
            holidayToday={holidayToday}
            now={now}
            frequency={frequency}
            departures={departures}
            hour={moment.hour}
            routeCard={routeCard}
            fleetTiles={fleetTiles}
          />
        ) : (
          <div className="space-y-2">
            <Notice icon={<Info />}>Sin horario publicado.</Notice>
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
                ? windowRanges(direction.serviceWindows[programDayOf(route, today, holidayToday)])
                : [];
              // Ahora, mientras la línea corre y dentro del horario de hoy del sentido: cada cuánto pasa según el GPS.
              const key = direction.directionId != null ? directionKey(route.code, direction.directionId) : null;
              const todayWindow = direction.serviceWindows
                ? windowOfSpans(direction.serviceWindows[programDayOf(route, today, holidayToday)])
                : day && day.first != null && day.last != null
                  ? ([day.first, day.last] as const)
                  : null;
              const measured = departures.get(direction.key);
              const measuredNow =
                key && isRouteOperatingAt(route, now) && keysMeasuredAt(frequency, [{ key, window: todayWindow }], moment.hour).length > 0
                  ? headwayRange(frequency, [key], [moment.hour])
                  : null;
              // Cuándo corre hoy y cada cuánto ahora en un renglón; lo que es el recorrido, en otro. Antes iba
              // todo en una cadena con « · » que se cortaba al medio de «05:00–21:00».
              const when: DirectionWhen | null = direction.serviceWindows
                ? measured
                  ? { lead: 'sale hoy', hours: [formatRange(measured.first, measured.last)!], gps: true }
                  : windows.length > 0
                    ? { lead: 'sale hoy', hours: windows }
                    : { none: 'hoy sin servicio' }
                : measured
                  ? { lead: 'hoy', hours: [formatRange(measured.first, measured.last)!], gps: true }
                  : data
                    ? range
                      ? { lead: 'hoy', hours: [range] }
                      : { none: 'hoy sin salidas' }
                    : null;
              const size = [
                direction.origin ? `desde ${direction.origin}` : null,
                `${direction.stops.length} ${stopsNoun(route, direction.stops.length)}`,
                formatKm(direction.km),
              ].filter((piece): piece is string => piece !== null);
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
                    {/* Solo el letrero, y solo si distingue los sentidos («30Q» y «30E»): la línea y su nombre ya van en la cabecera. */}
                    {ownCodes && (
                      <>
                        <RouteBadge code={direction.code} color={route.color} />{' '}
                      </>
                    )}
                    <div className="min-w-0 flex-1">
                      <ToDestination
                        destination={direction.destination}
                        className={cn('block text-cuerpo leading-5', active ? 'font-semibold' : 'font-medium')}
                      />
                      {when && (
                        <div className="mt-0.5 flex flex-wrap items-baseline gap-x-2.5 text-nota tabular-nums" data-direction-when>
                          {'none' in when ? (
                            <span className="text-muted-foreground">{when.none}</span>
                          ) : (
                            <span>
                              <span className="text-muted-foreground">{when.lead}</span>{' '}
                              <Pieces items={when.hours} separator=" y " className="font-medium text-foreground" />
                              {when.gps && <span className="text-muted-foreground"> con GPS</span>}
                            </span>
                          )}
                          {measuredNow && (
                            <span className="whitespace-nowrap">
                              <span className="text-muted-foreground">ahora</span>{' '}
                              <span className="font-medium text-foreground">{formatHeadwayRange(measuredNow.min, measuredNow.max)}</span>
                            </span>
                          )}
                        </div>
                      )}
                      <div className="text-nota text-muted-foreground tabular-nums" data-direction-size>
                        <Pieces items={size} separator=" · " />
                      </div>
                    </div>
                    <ChevronRight className="size-3.5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-foreground" />
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <RouteProjects route={route} onSelectProject={onSelectProject} />

      <FareCard route={route} now={now} onShowRecharge={onShowRecharge} />

      <AboutData route={route} schedule={schedule} now={now} />
    </div>
  );
}

/**
 * Lo de hoy de una línea sin frecuencia (NoFrequencyCards): sus ventanas, con
 * la primera y la última salida que midió el GPS si las tiene, y qué dice «Ahora».
 */
export function noFrequencyFacts({
  route,
  directions,
  holidayToday,
  now,
  departures,
}: {
  route: Route;
  directions: DirectionView[];
  holidayToday: boolean;
  now: Date;
  departures: ReadonlyMap<string, MeasuredDepartures>;
}) {
  const { day, minutes } = chileClock(now);
  const programDay = programDayOf(route, day, holidayToday);
  // Con la primera y la última salida que midió el GPS en cada sentido que sale hoy, esas; si no, las ventanas.
  const measured = measuredRouteDepartures(
    directions.filter((direction) => (direction.serviceWindows?.[programDay].length ?? 0) > 0).map((direction) => direction.key),
    departures,
  );
  // Los dos sentidos juntos: la línea sale de alguna cabecera en estas ventanas
  // (en festivo, las del domingo).
  const windows = measured
    ? [[measured.first, measured.last] as [number, number]]
    : mergeWindows(windowsOfDay(directions, programDay));
  const first = windows[0]?.[0] ?? null;
  const last = windows[windows.length - 1]?.[1] ?? null;
  // Pausas entre ventanas ("sin salidas de 09:00 a 16:00").
  const gaps = windows.slice(1).map(([start], i) => `${formatServiceClock(windows[i][1])} a ${formatServiceClock(start)}`);
  // Operando ahora: lo mismo que la barra lateral (salidas más el viaje estimado).
  const operatingNow = isRouteOperatingAt(route, now);
  const at = measured ? serviceMinute(minutes) : minutes;
  const current = windows.find(([start, end]) => start <= at && at <= end);
  const nextStart = windows.find(([start]) => start > at)?.[0];
  let status: NowStatus;
  if (operatingNow && current) status = { value: 'En servicio', detail: `sale hasta las ${formatServiceClock(current[1])}` };
  else if (operatingNow) status = { value: 'Últimos viajes', detail: 'ya no sale de la cabecera' };
  else status = { value: 'Sin servicio', detail: nextStart !== undefined ? `vuelve ${formatServiceClock(nextStart)}` : 'sin más salidas hoy' };
  return { windows, first, last, gaps, measured, operatingNow, status };
}

/**
 * Línea sin frecuencia (nueva de 2026): a qué horas sale de su cabecera según
 * Transapp y si anda ahora, sin salidas ni frecuencia inventadas. Que no se
 * sabe cada cuánto pasa lo dice el tile «Frecuencia: Sin dato»; el porqué va
 * en «Sobre estos datos».
 */
function NoFrequencyCards({
  route,
  directions,
  holidayToday,
  now,
  frequency,
  departures,
  hour,
  routeCard,
  fleetTiles,
}: {
  route: Route;
  directions: DirectionView[];
  holidayToday: boolean;
  now: Date;
  frequency: MeasuredFrequency | null;
  /** Primera y última salida de cada cabecera según el GPS. */
  departures: ReadonlyMap<string, MeasuredDepartures>;
  /** Hora de Chile de ahora. */
  hour: number;
  routeCard: ReactNode;
  fleetTiles: ReactNode;
}) {
  const { windows, first, last, gaps, measured, operatingNow, status } = noFrequencyFacts({ route, directions, holidayToday, now, departures });
  const { day } = chileClock(now);
  return (
    <div className="grid grid-cols-2 gap-2" data-no-frequency>
      <StatTile
        label="Horario"
        value={formatRange(first, last) ?? 'Sin servicio'}
        // Las pausas del día («sin salidas de 09:00 a 16:00») las dibuja la tira.
        chart={first !== null ? <TodayStrip route={route} spans={windows} now={now} gaps={gaps} /> : undefined}
        detail={measured ? 'con GPS' : first === null ? (holidayToday ? 'no sale en festivo' : 'no sale hoy') : undefined}
      />
      {/* Sin programa: solo lo que midió el GPS; sin medición, «Sin dato», nunca un intervalo inventado. */}
      <MeasuredFrequencyTile
        route={route}
        directions={directions}
        windowOf={(direction) => windowOfSpans(direction.serviceWindows?.[programDayOf(route, day, holidayToday)])}
        frequency={frequency}
        hour={hour}
        operatingNow={operatingNow}
        fallback={<StatTile label="Frecuencia" value="Sin dato" />}
      />
      <StatTile label="Ahora" value={status.value} detail={status.detail} />
      {routeCard}
      {fleetTiles}
    </div>
  );
}

/**
 * Lo de hoy de una línea con salidas o programa (TodayCards): el resumen del
 * día, si rige la lista del operador, si anda ahora, el programa, lo que midió
 * el GPS, el horario y qué dice «Ahora».
 */
export function todayFacts({
  route,
  data,
  holidayToday,
  now,
  departures,
}: {
  route: Route;
  data: RouteScheduleData;
  holidayToday: boolean;
  now: Date;
  departures: ReadonlyMap<string, MeasuredDepartures>;
}) {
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
  // La primera y la última salida que midió el GPS, si las tiene cada sentido que sale hoy: mandan sobre el programa.
  const measured = program
    ? measuredRouteDepartures(
        [...data.byDirection].filter(([, schedules]) => summarizeDay(schedules, summary.day).first != null).map(([key]) => key),
        departures,
      )
    : null;
  const range = measured
    ? formatRange(measured.first, measured.last)
    : program
      ? formatRange(program.first, program.last)
      : formatRange(summary.first, summary.last);
  // Pasada la última salida medida, lo que queda en la calle son los últimos viajes.
  const pastMeasuredLast = measured != null && serviceMinute(chileClock(now).minutes) > measured.last;
  const status = nowStatus({
    operatingNow,
    listed: !program && (operatorToday || (PATTERNS_BY_ROUTE.has(route.id) && !data.estimated)),
    last: measured ? measured.last : program ? program.last : summary.last,
    next: pastMeasuredLast ? null : summary.nextDeparture,
    today: summary.day,
  });

  return { summary, operatorToday, operatingNow, program, measured, range, status };
}

/**
 * Qué dice «Ahora» en Info: lo mismo, fuera de la pestaña (la ficha asomada en
 * el teléfono). Null mientras carga el horario, sin horario o con error.
 */
export function routeNowStatus({
  route,
  directions,
  schedule,
  now,
  departures,
}: {
  route: Route;
  directions: DirectionView[];
  schedule: ScheduleState;
  now: Date;
  departures: ReadonlyMap<string, MeasuredDepartures>;
}): NowStatus | null {
  if (schedule.status !== 'ready') return null;
  const { holidayToday } = schedule;
  if (schedule.today) return todayFacts({ route, data: schedule.today, holidayToday, now, departures }).status;
  if (directions.some((direction) => direction.serviceWindows)) {
    return noFrequencyFacts({ route, directions, holidayToday, now, departures }).status;
  }
  return null;
}

/** «Ahora» de la línea con la frecuencia y las salidas que midió el GPS, como en Info. */
export function useRouteNowStatus(route: Route, directions: DirectionView[], schedule: ScheduleState, now: Date): NowStatus | null {
  const frequency = useMeasuredFrequency(route.id.startsWith('gtfs-route-') ? serviceMoment(now).dayType : null);
  const departures = measuredDeparturesOf(route, directions, frequency);
  return routeNowStatus({ route, directions, schedule, now, departures });
}

function TodayCards({
  route,
  data,
  directions,
  holidayToday,
  now,
  frequency,
  departures,
  hour,
  routeCard,
  fleetTiles,
}: {
  route: Route;
  data: RouteScheduleData;
  directions: DirectionView[];
  holidayToday: boolean;
  now: Date;
  frequency: MeasuredFrequency | null;
  /** Primera y última salida de cada cabecera según el GPS. */
  departures: ReadonlyMap<string, MeasuredDepartures>;
  /** Hora de Chile de ahora. */
  hour: number;
  routeCard: ReactNode;
  fleetTiles: ReactNode;
}) {
  const { summary, operatorToday, operatingNow, program, measured, range, status } = todayFacts({ route, data, holidayToday, now, departures });
  const bothWays = data.byDirection.size > 1;

  // El estado lo dice el valor («En servicio», «Sin servicio»): sin punto de color al lado.
  const nowTile = <StatTile label="Ahora" value={status.value} detail={status.detail} />;
  // Programa a intervalo fijo: su ventana y la frecuencia que midió el GPS,
  // nunca un conteo de salidas. Sin medición, la del programa, rotulada
  // «programada»; qué es el programa lo explica «Sobre estos datos».
  if (program) {
    return (
      <div className="grid grid-cols-2 gap-2">
        <StatTile
          label="Horario"
          value={range}
          chart={<TodayStrip route={route} spans={measured ? spanOf(measured.first, measured.last) : spanOf(program.first, program.last)} now={now} />}
          detail={measured ? 'con GPS' : undefined}
        />
        <MeasuredFrequencyTile
          route={route}
          directions={directions}
          windowOf={(direction) => {
            const day = summarizeDay(data.byDirection.get(direction.key) ?? [], summary.day);
            return day.first != null && day.last != null ? [day.first, day.last] : null;
          }}
          frequency={frequency}
          hour={hour}
          operatingNow={operatingNow}
          fallback={
            <StatTile
              label={bothWays ? 'Frecuencia por sentido' : 'Frecuencia'}
              value={formatProgramHeadway(program)}
              detail="programada"
            />
          }
        />
        {nowTile}
        {routeCard}
        {fleetTiles}
      </div>
    );
  }

  // De la lista del operador o del itinerario de EFE no se dice la fuente en el
  // tile («Sobre estos datos»); sí que son estimadas o qué rige en un festivo.
  let departuresDetail: string | undefined;
  if (operatorToday) departuresDetail = undefined;
  else if (data.estimated) departuresDetail = 'estimadas';
  else if (route.type === 'biotren' && holidayToday)
    departuresDetail = holidayServiceOf(route) === 'none' ? 'sin trenes en festivo' : 'itinerario del domingo';

  return (
    <div className="grid grid-cols-2 gap-2">
      <StatTile
        label="Horario"
        value={range ?? 'Sin servicio'}
        chart={range ? <TodayStrip route={route} spans={spanOf(summary.first, summary.last)} now={now} /> : undefined}
        detail={range ? undefined : holidayToday ? 'no corre en festivo' : 'no hay salidas hoy'}
      />
      <StatTile label={bothWays ? 'Salidas, ambos sentidos' : 'Salidas'} value={summary.departures} detail={departuresDetail} />
      {nowTile}
      {routeCard}
      {fleetTiles}
    </div>
  );
}

/** Cuándo corre hoy un sentido: sus horas (una por ventana) o por qué no hay. */
type DirectionWhen = { lead: string; hours: string[]; gps?: boolean } | { none: string };

/** Cada ventana del día como «07:00–09:00», juntas las que se tocan. */
function windowRanges(spans: readonly ServiceSpan[]): string[] {
  return mergeWindows(spans).map(([start, end]) => formatRange(start, end)!);
}

/**
 * Datos cortos uno tras otro, cada uno sin cortes adentro: el renglón se
 * corta entre ellos y nunca al medio de «34,2 km» o «05:00–21:00».
 */
function Pieces({ items, separator, className }: { items: readonly string[]; separator: string; className?: string }) {
  return (
    <>
      {items.map((item, i) => (
        <Fragment key={item}>
          {i > 0 && separator}
          <span className={cn('whitespace-nowrap', className)}>{item}</span>
        </Fragment>
      ))}
    </>
  );
}

/**
 * La jornada de hoy en la tira de Horarios (de las 04:00 a las 02:00, con la
 * hora de ahora): se ve de un vistazo si corre todo el día o solo en las
 * puntas. Las pausas, que la tira dibuja, se dicen al lector de pantalla.
 */
function TodayStrip({ route, spans, now, gaps = [] }: { route: Route; spans: readonly ServiceSpan[]; now: Date; gaps?: readonly string[] }) {
  return (
    <>
      <ServiceDayStrip color={route.color} spans={spans} nowMinutes={chileClock(now).minutes} />
      {gaps.length > 0 && <span className="sr-only">sin salidas de {gaps.join(' y de ')}</span>}
    </>
  );
}

/** La primera y la última salida como tramo de la tira; ninguno si falta una. */
function spanOf(first: number | null | undefined, last: number | null | undefined): ServiceSpan[] {
  return first != null && last != null && Number.isFinite(first) && Number.isFinite(last) ? [[first, last]] : [];
}

/** De la primera a la última salida de unas ventanas del día; null sin ninguna. */
function windowOfSpans(spans: readonly (readonly [number, number])[] | undefined): [number, number] | null {
  if (!spans || spans.length === 0) return null;
  return [Math.min(...spans.map(([start]) => start)), Math.max(...spans.map(([, end]) => end))];
}

/**
 * Cada cuánto pasa según el GPS: con la línea corriendo, a esta hora y con
 * la espera media; si no, de lo más seguido a lo más espaciado en su horario
 * de hoy. Sin medición, `fallback` (el programa o «Sin dato»).
 */
function MeasuredFrequencyTile({
  route,
  directions,
  windowOf,
  frequency,
  hour,
  operatingNow,
  fallback,
}: {
  route: Route;
  directions: DirectionView[];
  /** Horario de hoy de un sentido: primera y última salida, en minutos del día de servicio. */
  windowOf: (direction: DirectionView) => readonly [number, number] | null;
  frequency: MeasuredFrequency | null;
  hour: number;
  operatingNow: boolean;
  fallback: ReactNode;
}) {
  const measured = directions.filter((direction) => direction.directionId != null);
  const keys = measured.map((direction) => directionKey(route.code, direction.directionId!));
  const label = measured.length > 1 ? 'Frecuencia por sentido' : 'Frecuencia';
  // Sin «con GPS» en el tile: en un teléfono de 360 px no cabe junto a la espera,
  // y lo rotulado es el programa («programada»); la fuente va en «Sobre estos datos».
  // «Ahora», solo de los sentidos que a esta hora corren según su horario de hoy y tienen micros medidas.
  const running = operatingNow
    ? keysMeasuredAt(frequency, measured.map((direction, i) => ({ key: keys[i], window: windowOf(direction) })), hour)
    : [];
  const now = headwayRange(frequency, running, [hour]);
  if (now) {
    const wait = waitRange(frequency, running, [hour]);
    return (
      <StatTile
        label={label}
        value={formatHeadwayRange(now.min, now.max)}
        detail={wait ? `espera ${formatWaitRange(wait.min, wait.max)}` : undefined}
      />
    );
  }
  let min = Infinity;
  let max = -Infinity;
  measured.forEach((direction, i) => {
    const range = headwayRange(frequency, [keys[i]], measuredHours(frequency, keys[i], windowOf(direction)));
    if (!range) return;
    min = Math.min(min, range.min);
    max = Math.max(max, range.max);
  });
  if (!Number.isFinite(min)) return <>{fallback}</>;
  return <StatTile label={label} value={formatHeadwayRange(min, max)} detail="en el día" />;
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
  // Cuántas traen el símbolo, en una barra con su porcentaje: antes, «93 % de las micros vistas por GPS en 14 días».
  const share = gps && counts ? counts.universal / counts.vehicles : null;
  const seen =
    gps && counts
      ? known
        ? `de ${counts.vehicles} ${counts.vehicles === 1 ? 'micro' : 'micros'} con GPS · ${gps.days} días`
        : `con GPS · ${gps.days} días`
      : null;
  const detail = [seen, knownDetail].filter(Boolean).join(' · ');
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
      chart={share != null ? <ShareBar share={share} /> : undefined}
      detail={detail || undefined}
    />
  );
}

/** Una proporción en una barra con su porcentaje al lado; el lector de pantalla oye el porcentaje. */
function ShareBar({ share }: { share: number }) {
  const percent = Math.round(share * 100);
  return (
    <div className="mt-1.5 flex items-center gap-2" data-fleet-share>
      <span aria-hidden className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-foreground/15">
        <span className="absolute inset-y-0 left-0 rounded-full bg-foreground/70" style={{ width: `${percent}%` }} />
      </span>
      <span className="text-nota font-medium tabular-nums text-foreground">{`${percent}\u00a0%`}</span>
    </div>
  );
}
