// Qué avisos de servicio (src/data/service-notices.ts) rigen a una hora, y
// cuáles tocan a una línea o a un paradero. Puro: la hora entra como ms.

import { SERVICE_NOTICES, type ServiceDetour, type ServiceNotice } from '@/data/service-notices';
import { chileClock, chileDate } from '@/lib/chile-time';
import type { SkippedStops } from '@/lib/journeys';
import { visorServiceNames } from '@/realtime/live-arrivals';
import type { Route, RouteDirection } from '@/types/transport';

export function isNoticeActive(notice: ServiceNotice, now: number): boolean {
  return Date.parse(notice.start) <= now && now < Date.parse(notice.hideAfter);
}

export function activeServiceNotices(now: number, notices: readonly ServiceNotice[] = SERVICE_NOTICES): ServiceNotice[] {
  return notices.filter((n) => isNoticeActive(n, now));
}

/** «21:00» en Chile. */
export function clockLabel(ms: number): string {
  const minutes = Math.floor(chileClock(new Date(ms)).minutes);
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

const WEEKDAYS = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];

/** «hoy», «mañana», «ayer» o «el martes 8». */
export function dayLabel(ms: number, now: number): string {
  const day = chileDate(new Date(ms));
  if (day === chileDate(new Date(now))) return 'hoy';
  if (day === chileDate(new Date(now + 86_400_000))) return 'mañana';
  if (day === chileDate(new Date(now - 86_400_000))) return 'ayer';
  return `el ${WEEKDAYS[chileClock(new Date(ms)).day]} ${Number(day.slice(8))}`;
}

/**
 * Cuándo rige, dicho desde `now`: «Hasta las 21:00» (o «Hasta al menos las
 * 21:00»), «Desde mañana a las 20:00», o, pasado el fin anunciado, «Anunciado
 * hasta las 21:00» (el aviso se queda un rato por si se alarga).
 */
export function noticeWhenLabel(notice: ServiceNotice, now: number): string {
  const start = Date.parse(notice.start);
  const end = Date.parse(notice.end);
  const endDay = dayLabel(end, now);
  const endText = `${endDay === 'hoy' ? '' : `${endDay} `}${notice.endAtLeast ? 'al menos ' : ''}las ${clockLabel(end)}`;
  if (now < start) {
    const startDay = dayLabel(start, now);
    return `Desde ${startDay === 'hoy' ? '' : `${startDay} `}las ${clockLabel(start)}, hasta ${endText}`;
  }
  if (now < end) return `Hasta ${endText}`;
  return `Anunciado hasta las ${clockLabel(end)}; puede seguir`;
}

/** «10:20» del día en que se comprobó con el GPS, para «GPS, hoy 10:20». */
export function noticeCheckedLabel(notice: ServiceNotice, now: number): string {
  const at = Date.parse(notice.checkedAt);
  return `${dayLabel(at, now)} ${clockLabel(at)}`;
}

export interface DetourMatch {
  notice: ServiceNotice;
  detour: ServiceDetour;
}

/** El desvío de un aviso vigente que toca a este sentido de la línea, si hay. */
export function directionDetour(
  route: Pick<Route, 'code'>,
  direction: Pick<RouteDirection, 'directionId'>,
  now: number,
  notices: readonly ServiceNotice[] = SERVICE_NOTICES,
): DetourMatch | null {
  const names = visorServiceNames(route.code, direction);
  if (names.length === 0) return null;
  for (const notice of activeServiceNotices(now, notices)) {
    for (const detour of notice.detours) {
      if (names.some((name) => detour.lines.includes(name))) return { notice, detour };
    }
  }
  return null;
}

/** Los desvíos vigentes que dejan sin pasar líneas por este paradero. */
export function stopDetours(stopId: string, now: number, notices: readonly ServiceNotice[] = SERVICE_NOTICES): DetourMatch[] {
  const matches: DetourMatch[] = [];
  for (const notice of activeServiceNotices(now, notices)) {
    for (const detour of notice.detours) {
      if (detour.skippedStops.includes(stopId)) matches.push({ notice, detour });
    }
  }
  return matches;
}

/**
 * Para el planificador con «Ahora»: los paraderos por donde hoy no pasa cada
 * sentido, según los avisos de desvío que rigen ahora (de `start` a `end`).
 */
export function noticeSkippedStops(routes: readonly Route[], now: number, notices: readonly ServiceNotice[] = SERVICE_NOTICES): SkippedStops[] {
  const detours = notices
    .filter((notice) => Date.parse(notice.start) <= now && now < Date.parse(notice.end))
    .flatMap((notice) => notice.detours)
    .filter((detour) => detour.skippedStops.length > 0);
  if (detours.length === 0) return [];
  const found: SkippedStops[] = [];
  for (const route of routes) {
    for (const direction of route.directions ?? []) {
      const names = visorServiceNames(route.code, direction);
      const stops = detours
        .filter((detour) => names.some((name) => detour.lines.includes(name)))
        .flatMap((detour) => detour.skippedStops.map((id) => id.replace(/^gtfs-stop-/, '')));
      if (stops.length > 0) found.push({ route: route.code, directionId: direction.directionId, stops });
    }
  }
  return found;
}
