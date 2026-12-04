import { useEffect, useMemo, useState } from 'react';
import { scheduleForRoute, type RouteScheduleData } from '@/components/route-detail/schedule-data';
import { loadScheduleIndex } from '@/realtime/schedule-index';
import type { Route, RouteSchedule } from '@/types/transport';

export type ScheduleState =
  | { status: 'loading' }
  | { status: 'error'; retry: () => void }
  | { status: 'ready'; data: RouteScheduleData | null };

export function useRouteSchedule(route: Route): ScheduleState {
  const [index, setIndex] = useState<Record<string, RouteSchedule> | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (index || failed) return undefined;
    let cancelled = false;
    loadScheduleIndex()
      .then((loaded) => {
        if (!cancelled) setIndex(loaded);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [index, failed]);

  return useMemo<ScheduleState>(() => {
    if (failed) return { status: 'error', retry: () => setFailed(false) };
    if (!index) return { status: 'loading' };
    return { status: 'ready', data: scheduleForRoute(route, index) };
  }, [failed, index, route]);
}
