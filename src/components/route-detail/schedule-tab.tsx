import { Info } from 'lucide-react';
import { Fragment, useState } from 'react';
import { Notice } from '@/components/ui/notice';
import { SectionLabel } from '@/components/ui/section-label';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Skeleton } from '@/components/ui/skeleton';
import { StatTile } from '@/components/ui/stat-tile';
import { AboutData, ScheduleError } from '@/components/route-detail/data-notes';
import { DeparturesBoard, type BoardBlock } from '@/components/route-detail/departures-board';
import { DirectionSign } from '@/components/route-detail/direction-group';
import { FrequencyStrip, maxPerHour } from '@/components/route-detail/frequency-strip';
import { HourlyChart } from '@/components/route-detail/hourly-chart';
import { ServiceDayAxis, ServiceDayStrip } from '@/components/route-detail/service-day-strip';
import {
  DAY_GROUPS,
  DAY_NAMES,
  dayTypeOfGroup,
  departuresForDay,
  formatHeadway,
  formatHeadwayRange,
  formatProgramHeadway,
  formatRange,
  formatWindows,
  mergeWindows,
  groupOfDay,
  measuredDeparturesOf,
  measuredRouteDepartures,
  representativeDay,
  type DayGroup,
  type DirectionView,
} from '@/components/route-detail/schedule-data';
import type { ScheduleState } from '@/components/route-detail/use-route-schedule';
import { programDayOf, runsSundayOnHolidays } from '@/data/bus-feeds';
import { holidayNoteOf } from '@/data/holiday-service';
import { chileClock, isChileHoliday } from '@/lib/chile-time';
import { directionKey, headwayByHour, headwayRange, measuredHours } from '@/lib/measured-frequency';
import {
  departuresByHour,
  directionProgram,
  isEvenlySpaced,
  summarizeDay,
  summarizeProgramDay,
} from '@/lib/route-schedule-summary';
import { formatServiceClock } from '@/lib/stop-services';
import { useMeasuredFrequency, type MeasuredFrequency } from '@/realtime/frequency';
import type { Route, ServiceSpan } from '@/types/transport';

const HOLIDAY_LIKE: Record<DayGroup, string> = {
  weekday: 'un día hábil',
  saturday: 'el sábado',
  sunday: 'el domingo',
};

export function ScheduleTab({
  route,
  directions,
  activeKey,
  schedule,
  now,
}: {
  route: Route;
  directions: DirectionView[];
  /** Sentido elegido en la URL (micros de dos sentidos); null = ambos, y siempre en Biotrén. */
  activeKey: string | null;
  schedule: ScheduleState;
  now: Date;
}) {
  const clock = chileClock(now);
  const [pickedGroup, setPickedGroup] = useState<DayGroup | null>(null);
  const group = pickedGroup ?? groupOfDay(clock.day);
  // Cada cuánto pasan según el GPS en ese tipo de día (hoy festivo, la de los domingos y festivos).
  const frequency = useMeasuredFrequency(
    route.id.startsWith('gtfs-route-') ? dayTypeOfGroup(group, group === groupOfDay(clock.day) && isChileHoliday(now)) : null,
  );

  if (schedule.status === 'loading') {
    return (
      <div className="space-y-3" aria-busy="true" aria-label="Cargando horario">
        <Skeleton className="h-8 w-48" />
        <div className="grid grid-cols-2 gap-2">
          <Skeleton className="h-12" />
          <Skeleton className="h-12" />
          <Skeleton className="h-12" />
          <Skeleton className="h-12" />
        </div>
        <Skeleton className="h-32" />
      </div>
    );
  }
  if (schedule.status === 'error') return <ScheduleError retry={schedule.retry} />;
  const windowDirections = directions.filter(
    (direction) => direction.serviceWindows && (activeKey === null || direction.key === activeKey),
  );
  // Sin frecuencia, la primera y la última salida que midió el GPS mandan sobre las ventanas de Transapp.
  const windowDepartures = measuredDeparturesOf(route, windowDirections, frequency);
  if (!schedule.data && windowDirections.length > 0) {
    return (
      <div className="space-y-4">
        <ServiceWindowsByDay
          route={route}
          directions={windowDirections}
          today={programDayOf(route, clock.day, schedule.holidayToday)}
          nowMinutes={clock.minutes}
          holidayToday={schedule.holidayToday}
        />
        <MeasuredWindows
          route={route}
          directions={windowDirections}
          day={programDayOf(route, clock.day, schedule.holidayToday)}
          frequency={frequency}
          nowMinutes={clock.minutes}
          label={`hoy, ${DAY_NAMES[clock.day]}${schedule.holidayToday ? ' festivo' : ''}`}
        />
        <AboutData route={route} schedule={schedule} now={now} />
      </div>
    );
  }
  if (!schedule.data) {
    return (
      <div className="space-y-4">
        <Notice icon={<Info />}>Sin horario publicado.</Notice>
        <AboutData route={route} schedule={schedule} now={now} />
      </div>
    );
  }

  const day = representativeDay(group, clock.day);
  const isToday = day === clock.day;
  // Hoy vale lo de hoy (en un feriado, la lista de los festivos o, sin ella, el
  // programa); los otros tipos de día se muestran como son.
  const data = isToday ? (schedule.today ?? schedule.data) : schedule.data;
  const holiday = isToday && schedule.holidayToday;
  // Hoy festivo en una línea de Transapp: el programa es el del domingo.
  const sundayToday = holiday && runsSundayOnHolidays(route);
  // El Biotrén y la 302/304 cuentan qué pasa en el festivo (holiday-service.ts).
  const holidayNote = holiday ? holidayNoteOf(route, DAY_NAMES[day]) : null;
  const summary = summarizeDay(data.all, day);
  const program = summarizeProgramDay([...data.byDirection.values()], day);
  const currentHour = isToday ? Math.floor(clock.minutes / 60) : null;
  const dayLabel = isToday ? `hoy, ${DAY_NAMES[day]}${holiday ? ' festivo' : ''}` : DAY_NAMES[day];
  const scheduledDirections = directions.filter((d) => data.byDirection.has(d.key));
  // Lo que midió el GPS por sentido, en las horas de su horario de ese día.
  const measuredRows = new Map(
    scheduledDirections.map((direction) => {
      const s = summarizeDay(data.byDirection.get(direction.key) ?? [], day);
      return [direction.key, measuredRow(route, direction, frequency, s.first != null && s.last != null ? [s.first, s.last] : null)] as const;
    }),
  );
  const rowScale = maxPerHour(
    [...measuredRows.values()].map((row) => row?.byHour ?? null),
    [...measuredRows.values()].map((row) => row?.hours ?? []),
  );
  const measuredTotal = rangeOfRows([...measuredRows.values()]);
  // La primera y la última salida de cada cabecera que midió el GPS en los días de ese tipo: mandan sobre el programa.
  const departures = measuredDeparturesOf(route, scheduledDirections, frequency);
  const measuredEdges = measuredRouteDepartures(
    scheduledDirections.filter((direction) => summarizeDay(data.byDirection.get(direction.key) ?? [], day).first != null).map((d) => d.key),
    departures,
  );
  // Hoy, Info ya muestra la ventana, la frecuencia y las salidas: aquí van por
  // sentido. Con un solo sentido, su fila ya dice lo mismo que los totales.
  const showTotals = scheduledDirections.length === 0 || (!isToday && scheduledDirections.length > 1);
  // El día se nombra una sola vez: junto a los sentidos o, si no hay, en
  // «Salidas por hora». Un programa sin sentidos no tiene gráfico: ahí lo
  // nombra solo el selector.
  const dayOnChart = scheduledDirections.length === 0;
  // Solo salidas publicadas una a una (lista del operador, EFE): el programa del GTFS no se lista.
  const boardBlocks = directions.flatMap((direction): BoardBlock[] => {
    if (activeKey !== null && direction.key !== activeKey) return [];
    const departures = departuresForDay(route, direction, day, holiday);
    return departures ? [{ direction, departures }] : [];
  });
  // Un festivo entre semana con la lista de los festivos: a qué día se parece.
  const holidayList = holiday ? data.operatorTimetables.find((t) => t.holidays) : undefined;
  const holidayLike =
    holidayList && !holidayList.days.includes(groupOfDay(day)) ? HOLIDAY_LIKE[holidayList.days[0]] : null;
  // Festivo con programa: qué programa vale hoy.
  const programHoliday = !holiday
    ? null
    : data.operatorTimetables.length > 0
      ? `Hoy es festivo y la lista del operador no cubre los festivos: vale el programa${sundayToday ? ' del domingo' : ''}.`
      : sundayToday
        ? 'Hoy es festivo: vale el programa del domingo.'
        : holidayNote;

  return (
    <div className="space-y-4">
      <SegmentedControl
        variant="toggle"
        label="Día de la semana"
        value={group}
        onChange={setPickedGroup}
        options={DAY_GROUPS.map((g) => ({
          value: g.id,
          label:
            groupOfDay(clock.day) === g.id ? (
              <>
                {g.label} <span className="text-nota font-normal opacity-75">hoy</span>
              </>
            ) : (
              g.label
            ),
        }))}
      />

      {summary.departures === 0 ? (
        <Notice icon={<Info />}>
          {holidayNote ??
            (sundayToday ? 'Hoy es festivo y sale como el domingo: sin salidas.' : `Sin salidas el ${DAY_NAMES[day]}.`)}
        </Notice>
      ) : (
        <>
          {showTotals &&
            (program ? (
              // Programa a intervalo fijo: ventana y frecuencia, sin conteo ni gráfico por hora.
              <div className="grid grid-cols-3 gap-2">
                <StatTile
                  compact
                  label="Primera"
                  value={formatServiceClock(measuredEdges?.first ?? program.first)}
                  detail={measuredEdges ? 'con GPS' : undefined}
                />
                <StatTile
                  compact
                  label="Última"
                  value={formatServiceClock(measuredEdges?.last ?? program.last)}
                  detail={measuredEdges ? 'con GPS' : undefined}
                />
                <StatTile
                  compact
                  label="Frecuencia"
                  value={measuredTotal ? formatHeadwayRange(measuredTotal.min, measuredTotal.max) : formatProgramHeadway(program)}
                  detail={measuredTotal ? 'con GPS' : 'programada'}
                />
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <StatTile compact label="Primera" value={formatServiceClock(summary.first ?? 0)} />
                <StatTile compact label="Última" value={formatServiceClock(summary.last ?? 0)} />
                <StatTile compact label="Salidas" value={summary.departures} />
                <StatTile
                  compact
                  label="Intervalo"
                  value={summary.medianHeadway ? `~${formatHeadway(summary.medianHeadway)}` : '—'}
                />
              </div>
            ))}

          {scheduledDirections.length > 0 && (
            <section aria-label={scheduledDirections.length > 1 ? 'Por sentido' : undefined}>
              <SectionLabel aside={dayLabel}>{scheduledDirections.length > 1 ? 'Por sentido' : 'Sentido'}</SectionLabel>
              <ul className="-mt-1 divide-y">
                {scheduledDirections.map((direction) => {
                  const schedules = data.byDirection.get(direction.key) ?? [];
                  const s = summarizeDay(schedules, day);
                  const measuredRange = departures.get(direction.key);
                  const range = measuredRange
                    ? `${formatRange(measuredRange.first, measuredRange.last)} con GPS`
                    : formatRange(s.first, s.last);
                  const directionHeadway = directionProgram(schedules, day)?.headwayMin;
                  const measured = measuredRows.get(direction.key);
                  return (
                    <li key={direction.key} className="py-2">
                      <DirectionSign
                        route={route}
                        direction={direction}
                        className="text-cuerpo font-medium leading-tight"
                      />
                      <div className="mt-1 text-nota text-muted-foreground tabular-nums">
                        {range
                          ? [
                              direction.origin ? `sale de ${direction.origin}` : null,
                              range,
                              ...(measured
                                ? [formatHeadwayRange(measured.range.min, measured.range.max)]
                                : directionHeadway
                                ? [`cada ${formatHeadway(directionHeadway)}`, 'programada']
                                : [
                                    `${s.departures} ${s.departures === 1 ? 'salida' : 'salidas'}`,
                                    s.medianHeadway ? `cada ~${formatHeadway(s.medianHeadway)}` : null,
                                  ]),
                            ]
                              .filter(Boolean)
                              .join(' · ')
                          : 'sin servicio este día'}
                      </div>
                      {measured ? (
                        <FrequencyStrip
                          color={route.color}
                          headways={measured.byHour}
                          hours={measured.hours}
                          maxPerHour={rowScale}
                          nowMinutes={isToday ? clock.minutes : null}
                        />
                      ) : s.first !== null && s.last !== null && (
                        <ServiceDayStrip
                          color={route.color}
                          // A intervalo fijo, una barra de la primera a la última; con salidas publicadas, una marca por salida.
                          spans={directionHeadway ? [[s.first, s.last]] : undefined}
                          departures={directionHeadway ? undefined : schedules.flatMap((one) => one[day].map(([start]) => start))}
                          nowMinutes={isToday ? clock.minutes : null}
                        />
                      )}
                    </li>
                  );
                })}
              </ul>
              {summary.first !== null && <ServiceDayAxis />}
              {measuredTotal && <MeasuredCaption />}
            </section>
          )}

          {program ? (
            // Un programa a intervalo fijo no se lista ni se grafica por hora. Qué
            // es el programa lo explica «Sobre estos datos»: aquí, solo lo que
            // cambia hoy por ser festivo.
            programHoliday && (
              <Notice icon={<Info />} data-schedule-holiday>
                {programHoliday}
              </Notice>
            )
          ) : (
            <>
              {holidayLike && boardBlocks.length > 0 && (
                <Notice icon={<Info />}>Hoy es festivo: salen las mismas que {holidayLike}.</Notice>
              )}
              {holidayNote && <Notice icon={<Info />}>{holidayNote}</Notice>}
              {boardBlocks.length > 0 && (
                <section aria-label="Salidas">
                  {/* Sin margen: cada sentido trae su encabezado con aire arriba (va pegado al desplazar). */}
                  <SectionLabel className="mb-0">Salidas</SectionLabel>
                  <DeparturesBoard route={route} blocks={boardBlocks} nowMinutes={isToday ? clock.minutes : null} />
                </section>
              )}
              <section>
                <SectionLabel aside={dayOnChart ? dayLabel : undefined}>
                  {scheduledDirections.length > 1 ? 'Salidas por hora · ambos sentidos' : 'Salidas por hora'}
                </SectionLabel>
                <HourlyChart
                  hourly={departuresByHour(data.all, day)}
                  currentHour={currentHour}
                  dayName={DAY_NAMES[day]}
                  evenlySpaced={data.estimated || isEvenlySpaced(data.all, day)}
                />
              </section>
            </>
          )}
        </>
      )}

      {/* Un sentido sin frecuencia en una línea con programa en el otro (la 02L de la 02LH). */}
      {windowDirections.length > 0 && (
        <section aria-label="Sin frecuencia">
          <SectionLabel aside={dayLabel}>Sin frecuencia</SectionLabel>
          <ul className="-mt-1 divide-y">
            {windowDirections.map((direction) => {
              const measuredRange = windowDepartures.get(direction.key);
              const windows = measuredRange
                ? `${formatRange(measuredRange.first, measuredRange.last)} con GPS`
                : formatWindows(direction.serviceWindows![day]);
              const measured = measuredRow(route, direction, frequency, windowOfSpans(direction.serviceWindows![day]));
              return (
                <li key={direction.key} className="py-2">
                  <DirectionSign route={route} direction={direction} className="text-cuerpo font-medium leading-tight" />
                  <div className="mt-1 text-nota text-muted-foreground tabular-nums">
                    {windows
                      ? [`sale ${windows}`, measured ? formatHeadwayRange(measured.range.min, measured.range.max) : null]
                          .filter(Boolean)
                          .join(' · ')
                      : 'sin servicio este día'}
                  </div>
                  {windows &&
                    (measured ? (
                      <FrequencyStrip
                        color={route.color}
                        headways={measured.byHour}
                        hours={measured.hours}
                        maxPerHour={rowScale}
                        nowMinutes={isToday ? clock.minutes : null}
                      />
                    ) : (
                      <ServiceDayStrip
                        color={route.color}
                        spans={mergeWindows(direction.serviceWindows![day])}
                        nowMinutes={isToday ? clock.minutes : null}
                      />
                    ))}
                </li>
              );
            })}
          </ul>
          {windowDirections.some((direction) => direction.serviceWindows![day].length > 0) && <ServiceDayAxis />}
        </section>
      )}

      <AboutData route={route} schedule={schedule} now={now} />
    </div>
  );
}

/** Horario de servicio por tipo de día de los sentidos sin frecuencia, del GTFS de Transapp. */
function ServiceWindowsByDay({
  route,
  directions,
  today,
  nowMinutes,
  holidayToday,
}: {
  route: Route;
  directions: DirectionView[];
  /** Día del programa de hoy: en festivo, el domingo (`programDayOf`). */
  today: number;
  nowMinutes: number;
  holidayToday: boolean;
}) {
  const todayGroup = groupOfDay(today);
  return (
    <section aria-label="Horario de servicio">
      <SectionLabel>Horario de servicio</SectionLabel>
      {/* Una sola grilla para todos los sentidos: el día, sus horas y la tira, a la misma escala en cada fila. */}
      <ul className="-mt-1 grid grid-cols-[auto_auto_1fr] gap-x-3 divide-y">
        {directions.map((direction) => (
          // El letrero y sus tres días: también toman las filas de la lista (LINE_SUBGRID dice por qué).
          <li key={direction.key} className="col-span-3 row-span-4 grid grid-cols-subgrid grid-rows-subgrid py-2">
            <DirectionSign route={route} direction={direction} className="col-span-3 text-cuerpo font-medium leading-tight" />
            <dl className="col-span-3 row-span-3 mt-1 grid grid-cols-subgrid grid-rows-subgrid items-center gap-y-0.5 text-detalle tabular-nums">
              {DAY_GROUPS.map((group) => {
                const spans = mergeWindows(direction.serviceWindows![representativeDay(group.id, today)]);
                const windows = formatWindows(spans);
                return (
                  <Fragment key={group.id}>
                    <dt className={group.id === todayGroup ? 'font-medium text-foreground' : 'text-muted-foreground'}>
                      {group.label}
                      {group.id === todayGroup && (
                        <span className="text-nota font-normal opacity-75">{holidayToday ? ' hoy, festivo' : ' hoy'}</span>
                      )}
                    </dt>
                    <dd className={windows ? 'text-foreground' : 'text-muted-foreground'}>{windows ?? 'sin servicio'}</dd>
                    <dd>
                      <ServiceDayStrip
                        color={route.color}
                        spans={spans}
                        nowMinutes={group.id === todayGroup ? nowMinutes : null}
                        className="mt-0"
                      />
                    </dd>
                  </Fragment>
                );
              })}
            </dl>
          </li>
        ))}
        <li aria-hidden className="col-start-3 border-t-0">
          <ServiceDayAxis />
        </li>
      </ul>
    </section>
  );
}

interface MeasuredRow {
  byHour: (number | null)[];
  hours: number[];
  range: { min: number; max: number };
}

/** Lo que midió el GPS de un sentido en las horas de su horario de ese día (`window`); null sin medición. */
function measuredRow(
  route: Route,
  direction: DirectionView,
  frequency: MeasuredFrequency | null,
  window: readonly [number, number] | null,
): MeasuredRow | null {
  if (direction.directionId == null) return null;
  const key = directionKey(route.code, direction.directionId);
  const byHour = headwayByHour(frequency, key);
  const hours = measuredHours(frequency, key, window);
  const range = headwayRange(frequency, [key], hours);
  return byHour && range ? { byHour, hours, range } : null;
}

/** El más seguido y el más espaciado de varios sentidos medidos. */
function rangeOfRows(rows: readonly (MeasuredRow | null)[]): { min: number; max: number } | null {
  const measured = rows.filter((row): row is MeasuredRow => row != null);
  if (measured.length === 0) return null;
  return { min: Math.min(...measured.map((row) => row.range.min)), max: Math.max(...measured.map((row) => row.range.max)) };
}

/** De la primera a la última salida de unas ventanas del día; null sin ninguna. */
function windowOfSpans(spans: readonly ServiceSpan[] | undefined): [number, number] | null {
  if (!spans || spans.length === 0) return null;
  return [Math.min(...spans.map(([start]) => start)), Math.max(...spans.map(([, end]) => end))];
}

/** Qué miden las barras de las tiras con GPS, una vez bajo el eje: la leyenda, con su muestra de barras. */
function MeasuredCaption() {
  return (
    <p className="mt-1 flex items-center gap-1.5 text-nota text-muted-foreground" data-frequency-caption>
      <svg aria-hidden viewBox="0 0 12 10" width={12} height={10} className="shrink-0 text-foreground/45">
        <rect x="0" y="5" width="3" height="5" rx="0.5" fill="currentColor" />
        <rect x="4.5" y="1" width="3" height="9" rx="0.5" fill="currentColor" />
        <rect x="9" y="3.5" width="3" height="6.5" rx="0.5" fill="currentColor" />
      </svg>
      micros por hora · con GPS
    </p>
  );
}

/** Líneas sin programa: lo que midió el GPS hoy, por sentido, en sus ventanas de salida. */
function MeasuredWindows({
  route,
  directions,
  day,
  frequency,
  nowMinutes,
  label,
}: {
  route: Route;
  directions: DirectionView[];
  /** Día de las ventanas de hoy (en festivo, el domingo). */
  day: number;
  frequency: MeasuredFrequency | null;
  nowMinutes: number;
  label: string;
}) {
  const rows = directions.map((direction) => measuredRow(route, direction, frequency, windowOfSpans(direction.serviceWindows?.[day])));
  const departures = measuredDeparturesOf(route, directions, frequency);
  if (rows.every((row) => row == null)) return null;
  const scale = maxPerHour(
    rows.map((row) => row?.byHour ?? null),
    rows.map((row) => row?.hours ?? []),
  );
  return (
    <section aria-label="Frecuencia con GPS">
      <SectionLabel aside={label}>Frecuencia</SectionLabel>
      <ul className="-mt-1 divide-y">
        {directions.map((direction, i) => {
          const row = rows[i];
          return (
            <li key={direction.key} className="py-2">
              <DirectionSign route={route} direction={direction} className="text-cuerpo font-medium leading-tight" />
              <div className="mt-1 text-nota text-muted-foreground tabular-nums">
                {row
                  ? [
                      departures.has(direction.key)
                        ? `sale ${formatRange(departures.get(direction.key)!.first, departures.get(direction.key)!.last)}`
                        : null,
                      formatHeadwayRange(row.range.min, row.range.max),
                    ]
                      .filter(Boolean)
                      .join(' · ')
                  : 'sin medición'}
              </div>
              {row && (
                <FrequencyStrip color={route.color} headways={row.byHour} hours={row.hours} maxPerHour={scale} nowMinutes={nowMinutes} />
              )}
            </li>
          );
        })}
      </ul>
      <ServiceDayAxis />
      <MeasuredCaption />
    </section>
  );
}
