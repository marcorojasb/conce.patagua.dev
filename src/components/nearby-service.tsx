// Paraderos y recorridos cerca de un punto: lo que muestran la ficha de un
// lugar (poi-detail-sheet.tsx) y la de una terminal. Primero los paraderos
// cercanos, a cuántos minutos a pie y qué líneas paran en cada uno; después
// los recorridos que paran en esos paraderos (no los que solo pasan cerca sin
// detenerse), agrupados por el paradero más cercano donde paran. Las
// distancias son en línea recta, como en Cerca de ti (lo dicen las
// Condiciones de uso, no un pie en la ficha).

import { Fragment, useMemo } from 'react';
import { Pictogram } from '@/components/brand/pictogram';
import { List } from '@/components/ui/list';
import { Notice } from '@/components/ui/notice';
import { SectionLabel } from '@/components/ui/section-label';
import { LineRow } from '@/components/line-row';
import { StopRow } from '@/components/stop-row';
import { ROUTES_BY_ID, STOPS, useRoutesVersion } from '@/data/routes';
import { plural } from '@/lib/micros-meta';
import { walkLabel } from '@/lib/nearby';
import { nearestPoints } from '@/lib/nearest-stop';
import { routeLiveryName, routePillCode, routeRowText } from '@/lib/route-labels';
import { stopCode } from '@/lib/stop-lines';
import { stopLineRefs } from '@/lib/stop-search';
import type { Route } from '@/types/transport';
import type { LatLng } from '@/types/ui-contracts';

/** Paraderos con alguna línea a lo más a ~10 min a pie; se muestran los más cercanos. */
export const NEARBY_RADIUS_M = 700;
const STOPS_SHOWN = 4;
const ROUTES_SHOWN = 20;

/** Los paraderos cercanos (todos, del más cercano al más lejano) y las líneas que paran en ellos. */
function nearbyService(point: LatLng) {
  const withLines = STOPS.filter((s) => s.routes.length > 0);
  const stops = nearestPoints(point, withLines, NEARBY_RADIUS_M, Number.POSITIVE_INFINITY).map(({ item, meters }) => {
    const routes = item.routes.flatMap((id) => {
      const route = ROUTES_BY_ID.get(id);
      return route ? [route] : [];
    });
    return { stop: item, meters, routes };
  });
  // Cada recorrido va con el paradero más cercano donde para, y los recorridos
  // se agrupan por ese paradero: su nombre y la distancia se dicen una vez,
  // no en cada fila («para a 580 m · 8 min a pie» seis veces seguidas).
  const seen = new Set<string>();
  const byStop: Array<{ stop: (typeof stops)[number]['stop']; meters: number; routes: Route[] }> = [];
  for (const { stop, meters, routes: serving } of stops) {
    const fresh = serving.filter((route) => !seen.has(route.id));
    for (const route of fresh) seen.add(route.id);
    if (fresh.length > 0) byStop.push({ stop, meters, routes: fresh });
  }
  return {
    stops: stops.slice(0, STOPS_SHOWN).map(({ stop, meters, routes: serving }) => ({
      stop,
      meters,
      lines: stopLineRefs(stop.id, serving),
    })),
    byStop,
    routeCount: seen.size,
  };
}

/** Los grupos de paradero que caben en ROUTES_SHOWN filas, sin partir el último. */
function firstRoutes<T extends { routes: Route[] }>(groups: readonly T[], max: number): T[] {
  const out: T[] = [];
  let shown = 0;
  for (const group of groups) {
    if (shown >= max) break;
    const routes = group.routes.slice(0, max - shown);
    out.push({ ...group, routes });
    shown += routes.length;
  }
  return out;
}

export function NearbyService({
  point,
  onSelectStop,
  onSelectRoute,
}: {
  point: LatLng;
  onSelectStop: (id: string) => void;
  onSelectRoute: (id: string) => void;
}) {
  // `ROUTES` y `STOPS` se mutan in-place al llegar el chunk de micros: sin la
  // versión en las deps, las listas se quedan con lo del primer paint.
  const routesVersion = useRoutesVersion();
  const { lat, lng } = point;
  const { stops, byStop, routeCount } = useMemo(() => {
    void routesVersion;
    return nearbyService({ lat, lng });
  }, [lat, lng, routesVersion]);
  const shownGroups = firstRoutes(byStop, ROUTES_SHOWN);
  const shown = shownGroups.reduce((n, group) => n + group.routes.length, 0);

  return (
    <>
      <section aria-label="Paraderos cerca" data-place-stops>
        <SectionLabel icon={<Pictogram kind="paradero" />}>Paraderos cerca</SectionLabel>
        {stops.length === 0 ? (
          <Notice>No hay paraderos con micros a {NEARBY_RADIUS_M} m o menos.</Notice>
        ) : (
          <List className="-mt-1">
            {stops.map(({ stop, meters, lines }) => (
              <StopRow
                key={stop.id}
                name={stop.name}
                code={stopCode(stop.id)}
                meters={meters}
                lines={lines}
                density="compact"
                onClick={() => onSelectStop(stop.id)}
              />
            ))}
          </List>
        )}
      </section>

      {routeCount > 0 && (
        <section aria-label="Recorridos que paran cerca" data-place-routes>
          <SectionLabel icon={<Pictogram kind="micro" />} aside={plural(routeCount, 'recorrido', 'recorridos')}>
            Recorridos que paran cerca
          </SectionLabel>
          {/* Una sola lista, con el paradero como encabezado de sus filas: las insignias de todos los grupos miden lo mismo. */}
          <List lines className="-mt-1">
            {shownGroups.map(({ stop, meters, routes }) => (
              <Fragment key={stop.id}>
                <li className="col-span-full flex items-baseline gap-1.5 pb-1 pt-3 text-detalle leading-4 text-muted-foreground first:pt-1" data-place-routes-stop>
                  <span className="min-w-0 text-balance font-medium text-foreground">{stop.name ?? 'Paradero'}</span>
                  <span className="shrink-0 tabular-nums">{walkLabel(meters)}</span>
                </li>
                {routes.map((route) => (
                  <LineRow
                    key={route.id}
                    code={routePillCode(route)}
                    color={route.color}
                    {...routeRowText(route)}
                    livery={routeLiveryName(route)}
                    onClick={() => onSelectRoute(route.id)}
                  />
                ))}
              </Fragment>
            ))}
          </List>
          {routeCount > shown && (
            <p className="pt-1 text-center text-nota text-muted-foreground">+ {routeCount - shown} recorridos más</p>
          )}
        </section>
      )}
    </>
  );
}
