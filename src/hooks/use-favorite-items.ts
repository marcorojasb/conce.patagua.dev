// Los favoritos que existen en el visor, ya resueltos (barra de recorridos,
// buscador y mapa vacío): las micros aparecen recién al llegar su chunk y una
// línea o un paradero que dejó de existir no sale.

import { useMemo } from 'react';
import { useFavorites } from '@/components/favorite-button';
import { findRoute, useRoutesVersion } from '@/data/routes';
import { findStop } from '@/lib/stop-index';
import type { Route, StopWithRoutes } from '@/types/transport';

export interface FavoriteItems {
  routes: readonly Route[];
  stops: readonly StopWithRoutes[];
}

export function useFavoriteItems(): FavoriteItems {
  const favorites = useFavorites();
  const routesVersion = useRoutesVersion();
  return useMemo(() => {
    void routesVersion;
    const routes = favorites.lines.flatMap((code) => {
      const match = findRoute(code);
      return match ? [match.route] : [];
    });
    return {
      // Dos códigos guardados pueden ser hoy la misma línea.
      routes: [...new Set(routes)],
      stops: favorites.stops.map((id) => findStop(id)).filter((stop): stop is StopWithRoutes => !!stop),
    };
  }, [favorites, routesVersion]);
}
