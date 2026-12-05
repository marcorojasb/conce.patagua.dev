import { useEffect, useMemo, useState } from 'react';
import { scheduleForRoute, type RouteScheduleData } from '@/components/route-detail/schedule-data';
import { holidayWeekdaysAround, isChileHoliday } from '@/lib/chile-time';
import { loadHolidayPrograms, loadScheduleIndex, scheduleIndexWithHolidays } from '@/realtime/schedule-index';
import type { Route, RouteSchedule } from '@/types/transport';

export type ScheduleState =
  | { status: 'loading' }
  | { status: 'error'; retry: () => void }
  | {
      status: 'ready';
      /** Por tipo de día: la 201 con la lista del operador de lunes a viernes. */
      data: RouteScheduleData | null;
      /** Lo que vale hoy y los días que la ficha mira desde hoy: en un feriado, el programa en vez de la lista. */
      today: RouteScheduleData | null;
      /** Hoy es feriado y el recorrido deja su lista del operador por el programa del GTFS. */
      holidayToday: boolean;
    };

interface Indexes {
  index: Record<string, RouteSchedule>;
  holidayPrograms: Record<string, RouteSchedule>;
}

export function useRouteSchedule(route: Route, now: Date): ScheduleState {
  const [indexes, setIndexes] = useState<Indexes | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (indexes || failed) return undefined;
    let cancelled = false;
    Promise.all([loadScheduleIndex(), loadHolidayPrograms()])
      .then(([index, holidayPrograms]) => {
        if (!cancelled) setIndexes({ index, holidayPrograms });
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
    const dated = scheduleIndexWithHolidays(indexes.index, indexes.holidayPrograms, holidayWeekdays);
    const today = dated === indexes.index ? data : scheduleForRoute(route, dated);
    const holidayToday = holidayNow && (data?.operatorTimetables.length ?? 0) > 0;
    return { status: 'ready', data, today, holidayToday };
  }, [failed, indexes, route, holidayKey, holidayNow]);
}
