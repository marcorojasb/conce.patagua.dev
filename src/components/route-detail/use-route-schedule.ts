import { useEffect, useMemo, useState } from 'react';
import { scheduleForRoute, type RouteScheduleData } from '@/components/route-detail/schedule-data';
import { holidayServiceOf } from '@/data/holiday-service';
import { holidayWeekdaysAround, isChileHoliday } from '@/lib/chile-time';
import { loadHolidaySchedules, loadScheduleIndex, scheduleIndexWithHolidays } from '@/realtime/schedule-index';
import type { Route, RouteSchedule } from '@/types/transport';

export type ScheduleState =
  | { status: 'loading' }
  | { status: 'error'; retry: () => void }
  | {
      status: 'ready';
      /** Por tipo de día: la 201 con la lista del operador de cada uno. */
      data: RouteScheduleData | null;
      /** Lo que vale hoy y los días que la ficha mira desde hoy: en un feriado, la lista de los festivos (o el programa). */
      today: RouteScheduleData | null;
      /**
       * Hoy es feriado y el recorrido no sale como su día: una línea de
       * Transapp (el programa del domingo) o con lista del operador (la de los
       * festivos o, sin ella, el programa).
       */
      holidayToday: boolean;
    };

interface Indexes {
  index: Record<string, RouteSchedule>;
  holidaySchedules: Record<string, RouteSchedule>;
}

export function useRouteSchedule(route: Route, now: Date): ScheduleState {
  const [indexes, setIndexes] = useState<Indexes | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (indexes || failed) return undefined;
    let cancelled = false;
    Promise.all([loadScheduleIndex(), loadHolidaySchedules()])
      .then(([index, holidaySchedules]) => {
        if (!cancelled) setIndexes({ index, holidaySchedules });
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [indexes, failed]);

  // Cambia una vez al día: el reloj de la ficha no rehace el horario cada 30 s.
  const holidayKey = holidayWeekdaysAround(now).join(',');
  const holidayNow = isChileHoliday(now);

  return useMemo<ScheduleState>(() => {
    if (failed) return { status: 'error', retry: () => setFailed(false) };
    if (!indexes) return { status: 'loading' };
    const data = scheduleForRoute(route, indexes.index);
    const holidayWeekdays = holidayKey ? holidayKey.split(',').map(Number) : [];
    const dated = scheduleIndexWithHolidays(indexes.index, indexes.holidaySchedules, holidayWeekdays);
    const today = dated === indexes.index ? data : scheduleForRoute(route, dated);
    // Festivo que cambia algo o que hay que avisar: la lista de los festivos,
    // el domingo, el Biotrén sin trenes o la 302 sin dato (holiday-service.ts).
    const holidayToday =
      holidayNow && ((data?.operatorTimetables.length ?? 0) > 0 || holidayServiceOf(route) !== 'own-day');
    return { status: 'ready', data, today, holidayToday };
  }, [failed, indexes, route, holidayKey, holidayNow]);
}
