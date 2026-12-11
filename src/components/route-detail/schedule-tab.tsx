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
import { HourlyChart } from '@/components/route-detail/hourly-chart';
import { ServiceDayAxis, ServiceDayStrip } from '@/components/route-detail/service-day-strip';
import {
  DAY_GROUPS,
  DAY_NAMES,
  departuresForDay,
  formatHeadway,
  formatProgramHeadway,
  formatRange,
  formatWindows,
  mergeWindows,
  groupOfDay,
  representativeDay,
  type DayGroup,
  type DirectionView,
} from '@/components/route-detail/schedule-data';
import type { ScheduleState } from '@/components/route-detail/use-route-schedule';
import { programDayOf, runsSundayOnHolidays } from '@/data/bus-feeds';
import { holidayNoteOf } from '@/data/holiday-service';
import { chileClock } from '@/lib/chile-time';
import {
  departuresByHour,
  directionProgram,
  isEvenlySpaced,
  summarizeDay,
  summarizeProgramDay,
} from '@/lib/route-schedule-summary';
import { formatServiceClock } from '@/lib/stop-services';
import type { Route } from '@/types/transport';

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
                <StatTile compact label="Primera" value={formatServiceClock(program.first)} />
                <StatTile compact label="Última" value={formatServiceClock(program.last)} />
                <StatTile compact label="Frecuencia" value={formatProgramHeadway(program)} />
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
                  const range = formatRange(s.first, s.last);
                  const directionHeadway = directionProgram(schedules, day)?.headwayMin;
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
                              ...(directionHeadway
                                ? [`cada ${formatHeadway(directionHeadway)}`]
                                : [
                                    `${s.departures} ${s.departures === 1 ? 'salida' : 'salidas'}`,
                                    s.medianHeadway ? `cada ~${formatHeadway(s.medianHeadway)}` : null,
                                  ]),
                            ]
                              .filter(Boolean)
                              .join(' · ')
                          : 'sin servicio este día'}
                      </div>
                      {s.first !== null && s.last !== null && (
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
              const windows = formatWindows(direction.serviceWindows![day]);
              return (
                <li key={direction.key} className="py-2">
                  <DirectionSign route={route} direction={direction} className="text-cuerpo font-medium leading-tight" />
                  <div className="mt-1 text-nota text-muted-foreground tabular-nums">
                    {windows ? `sale ${windows}` : 'sin servicio este día'}
                  </div>
                  {windows && (
                    <ServiceDayStrip
                      color={route.color}
                      spans={mergeWindows(direction.serviceWindows![day])}
                      nowMinutes={isToday ? clock.minutes : null}
                    />
                  )}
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
          <li key={direction.key} className="col-span-3 grid grid-cols-subgrid py-2">
            <DirectionSign route={route} direction={direction} className="col-span-3 text-cuerpo font-medium leading-tight" />
            <dl className="col-span-3 mt-1 grid grid-cols-subgrid items-center gap-y-0.5 text-detalle tabular-nums">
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
