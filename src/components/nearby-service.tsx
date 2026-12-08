// Paraderos y recorridos cerca de un punto: lo que muestran la ficha de un
// lugar (poi-detail-sheet.tsx) y la de una terminal. Primero los paraderos
// cercanos, a cuántos minutos a pie y qué líneas paran en cada uno; después
// los recorridos que paran en esos paraderos (no los que solo pasan cerca sin
// detenerse). Las distancias son en línea recta, como en Cerca de ti (lo dicen
// las Condiciones de uso, no un pie en la ficha).

import { useMemo } from 'react';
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
import { ROUTE_MODE_LABEL, routeLiveryName, routeMode, routePillCode, routeShortName } from '@/lib/route-labels';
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
  // Cada recorrido, con el paradero más cercano donde para.
  const routes = new Map<string, { route: Route; meters: number }>();
  for (const { meters, routes: serving } of stops) {
    for (const route of serving) if (!routes.has(route.id)) routes.set(route.id, { route, meters });
  }
  return {
    stops: stops.slice(0, STOPS_SHOWN).map(({ stop, meters, routes: serving }) => ({
      stop,
      meters,
      lines: stopLineRefs(stop.id, serving),
    })),
    routes: [...routes.values()],
  };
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
  const { stops, routes } = useMemo(() => {
    void routesVersion;
    return nearbyService({ lat, lng });
  }, [lat, lng, routesVersion]);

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

      {routes.length > 0 && (
        <section aria-label="Recorridos que paran cerca" data-place-routes>
          <SectionLabel icon={<Pictogram kind="micro" />} aside={plural(routes.length, 'recorrido', 'recorridos')}>
            Recorridos que paran cerca
          </SectionLabel>
          <List lines className="-mt-1">
            {routes.slice(0, ROUTES_SHOWN).map(({ route, meters }) => (
              <LineRow
                key={route.id}
                code={routePillCode(route)}
                color={route.color}
                name={routeShortName(route)}
                livery={routeLiveryName(route)}
                detail={
                  <span className="flex items-center gap-1">
                    <Pictogram kind={routeMode(route)} className="size-3 shrink-0" />
                    {ROUTE_MODE_LABEL[routeMode(route)]} · para a {walkLabel(meters)}
                  </span>
                }
                onClick={() => onSelectRoute(route.id)}
              />
            ))}
          </List>
          {routes.length > ROUTES_SHOWN && (
            <p className="pt-1 text-center text-[11px] text-muted-foreground">
              + {routes.length - ROUTES_SHOWN} recorridos más
            </p>
          )}
        </section>
      )}
    </>
  );
}
