// La vista Horario del paradero en una sola lista (revisión general,
// 8-12-2026). Antes eran dos: «Próximas pasadas», con casi todas las filas en
// «cada ~5 min», y debajo «Recorridos que pasan», con las mismas líneas otra
// vez. Ahora, una fila por línea y sentido del paradero:
// - arriba, lo que pasa en los próximos SOON_MINUTES, con su hora;
// - después, las que un aviso vigente o el GPS dicen que no pasan por aquí:
//   hoy por un desvío, o desde hace días porque sus micros van por otra calle
//   (antes el Horario las prometía cada 5 min bajo el aviso que lo negaba);
// - plegado, el resto: más tarde, mañana, sin horario publicado o que
//   terminan aquí.

import { directionsServing, endsAt, type NextStopService } from '@/lib/stop-services';

/** Por qué una línea no pasa por el paradero (el mismo de service-notice.tsx). */
export type StopDetourKind = 'notice' | 'gps' | 'bypass';
import type { Route } from '@/types/transport';

/** Lo que pasa dentro de estos minutos va arriba, a la vista. */
export const SOON_MINUTES = 30;

export interface StopLineEntry {
  key: string;
  routeId: string;
  /** Sentido del recorrido (las micros); sin él, el Biotrén. */
  directionId?: 0 | 1;
  variant?: string;
  destination?: string;
  /** El sentido termina en el paradero: llega, no sale. */
  ends: boolean;
  /** La próxima pasada según el horario, o null si no hay en lo que se mira. */
  service: NextStopService | null;
  /** No pasa por aquí: por un aviso vigente, por un desvío que ve hoy el GPS o porque sus micros van por otra calle desde hace días. */
  detour: StopDetourKind | null;
}

export interface StopScheduleList {
  soon: StopLineEntry[];
  detoured: StopLineEntry[];
  later: StopLineEntry[];
}

/**
 * Arma la lista con las líneas del paradero (`routes`), sus próximas pasadas
 * (`services`, una por recorrido y sentido, como las da getNextStopServices)
 * y los sentidos desviados (`detoured`, «routeId#directionId»).
 */
export function stopScheduleList(
  stopId: string,
  routes: readonly Route[],
  services: readonly NextStopService[],
  detoured: ReadonlyMap<string, StopDetourKind>,
): StopScheduleList {
  const used = new Set<NextStopService>();
  const entries: StopLineEntry[] = [];
  const fromService = (service: NextStopService): StopLineEntry => {
    used.add(service);
    return {
      key: `${service.routeId}|${service.destination}`,
      routeId: service.routeId,
      variant: service.variant,
      destination: service.destination,
      ends: false,
      service,
      detour: null,
    };
  };
  for (const route of routes) {
    const here = directionsServing(route, stopId);
    if (here.length === 0) {
      // Sin sentidos en el modelo (el Biotrén): una fila por sentido con pasada.
      const own = services.filter((s) => s.routeId === route.id && !used.has(s));
      if (own.length === 0) entries.push({ key: route.id, routeId: route.id, ends: false, service: null, detour: null });
      for (const service of own) entries.push(fromService(service));
      continue;
    }
    for (const direction of here) {
      const destination = direction.destination ?? direction.headsign;
      const service =
        services.find(
          (s) => !used.has(s) && s.routeId === route.id && s.destination === destination && s.variant === direction.variant,
        ) ?? null;
      if (service) used.add(service);
      const key = `${route.id}#${direction.directionId}`;
      entries.push({
        key,
        routeId: route.id,
        directionId: direction.directionId,
        variant: direction.variant,
        destination,
        ends: endsAt(direction.stops, stopId),
        service,
        detour: detoured.get(key) ?? null,
      });
    }
  }
  // Una pasada que no calzó con ningún sentido no se pierde.
  for (const service of services) if (!used.has(service)) entries.push(fromService(service));

  const order = (entry: StopLineEntry) => (entry.service ? services.indexOf(entry.service) : Number.POSITIVE_INFINITY);
  const byTime = (a: StopLineEntry, b: StopLineEntry) => order(a) - order(b);
  const detouredRows = entries.filter((e) => e.detour && !e.ends);
  const rest = entries.filter((e) => !(e.detour && !e.ends));
  const soon = rest.filter((e) => e.service && e.service.minutesUntil <= SOON_MINUTES).sort(byTime);
  // Más tarde por hora; sin pasada (sin horario o termina aquí) al final, en el orden de las líneas.
  const later = rest.filter((e) => !soon.includes(e)).sort(byTime);
  return { soon, detoured: detouredRows, later };
}

/**
 * Encabezado de las que no pasan, dicho una vez para todas: «28 líneas
 * desviadas hoy: no pasan por aquí (aviso de desvío)», «2 líneas no pasan
 * por aquí: van por otra calle (lo ve el GPS)». Si hay de más de un motivo,
 * cada fila dice el suyo.
 */
export function detouredHeading(detoured: readonly Pick<StopLineEntry, 'detour'>[]): string {
  const n = detoured.length;
  const one = n === 1;
  const kinds = new Set(detoured.map((entry) => entry.detour));
  if (kinds.has('bypass')) {
    if (kinds.size > 1) return one ? '1 línea no pasa por aquí.' : `${n} líneas no pasan por aquí.`;
    return one ? '1 línea no pasa por aquí: va por otra calle (lo ve el GPS).' : `${n} líneas no pasan por aquí: van por otra calle (lo ve el GPS).`;
  }
  const lines = one ? '1 línea desviada hoy: no pasa' : `${n} líneas desviadas hoy: no pasan`;
  if (kinds.size > 1) return `${lines} por aquí.`;
  return kinds.has('gps') ? `${lines} por aquí (lo ve el GPS).` : `${lines} por aquí (aviso de desvío).`;
}
