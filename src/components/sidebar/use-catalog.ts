// Qué muestra el catálogo de la barra: lo que calza con la búsqueda y el
// medio, lo dibujado y, con «Ahora», solo lo que opera; además los favoritos
// que existen en el visor.

import { useMemo } from 'react';
import { useFavorites } from '@/components/favorite-button';
import { findRoute, useRoutesVersion } from '@/data/routes';
import { isRouteOperatingNow } from '@/lib/operating-hours';
import { groupByCorridor, groupByLine, rankRoutes, searchGroups } from '@/lib/route-labels';
import { findStop } from '@/lib/stop-index';
import { useMeasuredServiceToday } from '@/realtime/measured-service';
import type { Route, StopWithRoutes } from '@/types/transport';
import { kindOf, routeCount, type Catalog, type ListFilter, type ListGroup } from './shared';

export function useCatalog({
  routes,
  visibleRouteIds,
  filter,
  query,
  onlyOnMap,
  onlyOperatingNow,
}: {
  routes: readonly Route[];
  visibleRouteIds: readonly string[];
  filter: ListFilter;
  /** Lo buscado, sin espacios a los lados. */
  query: string;
  /** «N en el mapa» apretado. */
  onlyOnMap: boolean;
  onlyOperatingNow: boolean;
}) {
  // `ROUTES` se muta in-place cuando llega el chunk lazy de micros (misma
  // identidad de array), así que la señal real para recalcular es la versión.
  const routesVersion = useRoutesVersion();
  const searching = query.length > 0;

  // Catálogo con búsqueda y tipo, antes del filtro de horario: así se puede
  // decir "N de M" y por qué la lista quedó vacía. Micros por línea (empresa
  // y número) e interurbanos por corredor; la búsqueda deja la línea entera
  // si calza su número o su empresa, o solo los recorridos que calzan. El
  // calce (routeMatchScore) ordena solo dentro de cada sección.
  const matching = useMemo((): Catalog => {
    void routesVersion;
    const ofKind = (kind: Exclude<ListFilter, 'all'>) =>
      filter === 'all' || filter === kind ? routes.filter((r) => kindOf(r) === kind) : [];
    return {
      biotren: rankRoutes(ofKind('biotren'), query),
      interurban: searchGroups(groupByCorridor(ofKind('interurban')), query),
      micro: searchGroups(groupByLine(ofKind('micro')), query),
    };
  }, [routes, filter, query, routesVersion]);
  // Todo lo que está en el mapa, en orden de agregado; las que "Operando
  // ahora" saca del dibujo se listan igual.
  const onMap = useMemo(() => {
    void routesVersion;
    const byId = new Map(routes.map((r) => [r.id, r]));
    return visibleRouteIds.map((id) => byId.get(id)).filter((r): r is Route => !!r);
  }, [routes, visibleRouteIds, routesVersion]);
  const showOnlyOnMap = onlyOnMap && onMap.length > 0 && !searching;
  // «Operando ahora» suma las horas que mide el GPS: se rehace cuando llegan.
  const measuredToday = useMeasuredServiceToday();
  const sections = useMemo((): Catalog => {
    void measuredToday;
    if (showOnlyOnMap) {
      // Todo lo dibujado, de cualquier medio y aunque «Ahora» lo saque del dibujo.
      const ofKind = (kind: Exclude<ListFilter, 'all'>) => onMap.filter((r) => kindOf(r) === kind);
      return {
        biotren: ofKind('biotren'),
        interurban: searchGroups(groupByCorridor(ofKind('interurban')), ''),
        micro: searchGroups(groupByLine(ofKind('micro')), ''),
      };
    }
    if (!onlyOperatingNow) return matching;
    const operating = (groups: ListGroup[]) =>
      groups.flatMap((g) => {
        const routes = g.routes.filter((r) => isRouteOperatingNow(r));
        return routes.length > 0 ? [{ ...g, routes }] : [];
      });
    return {
      biotren: matching.biotren.filter((r) => isRouteOperatingNow(r)),
      interurban: operating(matching.interurban),
      micro: operating(matching.micro),
    };
  }, [matching, onlyOperatingNow, showOnlyOnMap, onMap, measuredToday]);

  // Favoritos que existen en el visor (las micros, recién al llegar su chunk).
  const favorites = useFavorites();
  const favoriteRoutes = useMemo(() => {
    void routesVersion;
    const found = favorites.lines.flatMap((code) => {
      const match = findRoute(code);
      return match ? [match.route] : [];
    });
    return [...new Set(found)];
  }, [favorites.lines, routesVersion]);
  const favoriteStops = useMemo(() => {
    void routesVersion;
    return favorites.stops.map((id) => findStop(id)).filter((stop): stop is StopWithRoutes => !!stop);
  }, [favorites.stops, routesVersion]);

  return {
    sections,
    onMap,
    showOnlyOnMap,
    matchingCount: routeCount(matching),
    filteredCount: routeCount(sections),
    favoriteRoutes,
    favoriteStops,
  };
}
