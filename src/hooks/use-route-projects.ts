// Los tramos futuros que toca una línea y las líneas que toca un tramo
// (src/lib/route-projects.ts). La geometría de los proyectos baja en su propio
// chunk: la ficha de una línea la pide solo si su encuadre se cruza con el de
// algún proyecto; si no baja, la ficha sigue sin la sección.

import { useEffect, useMemo, useState } from 'react';
import {
  FUTURE_PROJECTS,
  loadedFutureProjectGeometry,
  loadFutureProjectGeometry,
  type FutureProject,
  type FutureProjectGeometryById,
} from '@/data/future-projects';
import { ROUTES, useRoutesVersion } from '@/data/routes';
import { projectRouteLinks, projectsNearRoute, routeProjectLinks, type RouteProjectLink } from '@/lib/route-projects';
import type { Route } from '@/types/transport';

function useProjectGeometry(wanted: boolean): FutureProjectGeometryById | null {
  const [geometry, setGeometry] = useState(loadedFutureProjectGeometry);
  useEffect(() => {
    if (!wanted || geometry) return;
    let live = true;
    loadFutureProjectGeometry().then(
      (loaded) => {
        if (live) setGeometry(loaded);
      },
      () => {},
    );
    return () => {
      live = false;
    };
  }, [wanted, geometry]);
  return geometry;
}

/** Los proyectos que tocan la línea, o [] mientras no hay geometría (o ninguno se le acerca). */
export function useRouteProjects(route: Route): RouteProjectLink[] {
  const candidates = useMemo(() => projectsNearRoute(route, FUTURE_PROJECTS), [route]);
  const geometry = useProjectGeometry(candidates.length > 0);
  return useMemo(
    () => (geometry && candidates.length > 0 ? routeProjectLinks(route, candidates, geometry) : []),
    [route, candidates, geometry],
  );
}

/** Las líneas de hoy que toca el proyecto. */
export function useProjectRoutes(project: FutureProject): RouteProjectLink[] {
  // `ROUTES` se completa en su lugar al llegar las micros: con la versión en las deps se vuelve a mirar.
  const routesVersion = useRoutesVersion();
  const geometry = useProjectGeometry(true);
  return useMemo(() => {
    void routesVersion;
    const own = geometry?.[project.id];
    return own ? projectRouteLinks(project, ROUTES, own) : [];
  }, [project, geometry, routesVersion]);
}
