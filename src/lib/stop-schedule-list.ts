// Lo que la ficha del paradero dice de cada línea fuera de las llegadas en
// vivo, en una sola lista (revisión general, 8-12-2026; sin pestañas desde el
// 12-12-2026). Una fila por línea y sentido del paradero:
// - arriba, lo que pasa en los próximos SOON_MINUTES, con su hora;
// - después, las que un aviso vigente o el GPS dicen que no pasan por aquí:
//   hoy por un desvío, o desde hace días porque sus micros van por otra calle
//   (antes el Horario las prometía cada 5 min bajo el aviso que lo negaba);
// - plegado, el resto: más tarde, mañana, sin horario publicado o que
//   terminan aquí.
// Un sentido que ya va en las llegadas en vivo no repite su hora: la ficha
// dice una sola hora por micro, la del GPS. Queda en lo plegado, sin hora
// («en vivo»), para abrir su línea desde la ficha.

import { directionsServing, endsAt, type NextStopService } from '@/lib/stop-services';

/**
 * Por qué una línea no pasa por el paradero (el mismo de service-notice.tsx):
 * un aviso vigente, un desvío que ve hoy el GPS (`fewer` si de sus últimas
 * micros algunas siguen pasando: pasan menos) o que sus micros van por otra
 * calle desde hace días.
 */
export type StopDetourKind = 'notice' | 'gps' | 'fewer' | 'bypass';
import type { Route } from '@/types/transport';

/** Sentidos («routeId#directionId») que ya van en las llegadas en vivo, con la llegada de la última de sus micros (ms Unix). */
export type LiveDirections = ReadonlyMap<string, number>;

const NO_LIVE: LiveDirections = new Map();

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
  /** No pasa por aquí (o pasan menos): por un aviso vigente, por un desvío que ve hoy el GPS o porque sus micros van por otra calle desde hace días. */
  detour: StopDetourKind | null;
  /** Ya va en las llegadas en vivo: sin hora del horario (la suya es la del GPS, arriba). */
  live?: boolean;
}

export interface StopScheduleList {
  soon: StopLineEntry[];
  detoured: StopLineEntry[];
  later: StopLineEntry[];
}

/**
 * Arma la lista con las líneas del paradero (`routes`), sus próximas pasadas
 * (`services`, una por recorrido y sentido, como las da getNextStopServices),
 * los sentidos desviados (`detoured`, «routeId#directionId») y los que ya van
 * en las llegadas en vivo (`live`, con la misma clave), que se dejan fuera.
 */
export function stopScheduleList(
  stopId: string,
  routes: readonly Route[],
  services: readonly NextStopService[],
  detoured: ReadonlyMap<string, StopDetourKind>,
  live: LiveDirections = NO_LIVE,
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
      // Ya en vivo arriba: su pasada del horario no se dice (ni queda suelta al final).
      if (live.has(key)) {
        entries.push({
          key,
          routeId: route.id,
          directionId: direction.directionId,
          variant: direction.variant,
          destination,
          ends: endsAt(direction.stops, stopId),
          service: null,
          detour: null,
          live: true,
        });
        continue;
      }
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

  // Por hora; sin pasada (sin horario o termina aquí) después y, al final, las que ya van en vivo.
  const order = (entry: StopLineEntry) =>
    entry.service ? services.indexOf(entry.service) : entry.live ? Number.MAX_SAFE_INTEGER : Number.MAX_SAFE_INTEGER - 1;
  const byTime = (a: StopLineEntry, b: StopLineEntry) => order(a) - order(b);
  const detouredRows = entries.filter((e) => e.detour && !e.ends);
  const rest = entries.filter((e) => !(e.detour && !e.ends));
  const soon = rest.filter((e) => e.service && e.service.minutesUntil <= SOON_MINUTES).sort(byTime);
  // Más tarde por hora; sin pasada (sin horario o termina aquí) al final, en el orden de las líneas, y las en vivo detrás.
  const later = rest.filter((e) => !soon.includes(e)).sort(byTime);
  return { soon, detoured: detouredRows, later };
}

/** La clave «routeId#directionId» del sentido de una pasada, o null si no calza con ninguno (el Biotrén). */
function directionKeyOf(stopId: string, routes: readonly Route[], service: NextStopService): string | null {
  const route = routes.find((r) => r.id === service.routeId);
  if (!route) return null;
  const direction = directionsServing(route, stopId).find(
    (d) => (d.destination ?? d.headsign) === service.destination && d.variant === service.variant,
  );
  return direction ? `${route.id}#${direction.directionId}` : null;
}

/** Margen para decir que una micro en vivo llega después de la «última». */
const AFTER_LAST_MS = 60_000;

/**
 * «Últimas de hoy» sin las que ya desmiente la lista en vivo: si una micro de
 * ese sentido llega después de la que se tenía por última (medida o del
 * programa), esa hora ya no es la última. Si la última llega a la par o
 * después de la que viene en vivo, se queda: dice que esa es la última.
 */
export function lastsNotBeforeLive(
  stopId: string,
  routes: readonly Route[],
  pending: readonly NextStopService[],
  live: LiveDirections,
  now: number,
): NextStopService[] {
  if (live.size === 0) return [...pending];
  return pending.filter((service) => {
    const key = directionKeyOf(stopId, routes, service);
    const arriving = key ? live.get(key) : undefined;
    return arriving == null || now + service.minutesUntil * 60_000 + AFTER_LAST_MS >= arriving;
  });
}
