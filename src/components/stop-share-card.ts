// Pieza para compartir de un paradero (src/brand/share-card.ts): su nombre y
// código, una fila por línea y sentido que se detiene (la insignia del
// letrero de la micro y hacia dónde sigue, como en la ficha) y un QR a la
// ficha en el visor. Nada del horario ni de la fuente en vivo: la imagen dura
// más que un día y el QR lleva a la ficha, que sí lo dice.

import type { StopShareCard, StopShareLine } from '@/brand/share-card';
import { SHARE_SITE, traceSource } from '@/components/route-detail/route-share-card';
import { directionCode, routePillCode, routeShortName } from '@/lib/route-labels';
import { pillRouteColor } from '@/lib/route-colors';
import { directionsServing, endsAt } from '@/lib/stop-services';
import type { Route, StopWithRoutes } from '@/types/transport';
import { stopLinkRef } from '@/lib/stop-link';

const byCode = new Intl.Collator('es', { numeric: true, sensitivity: 'base' });

export function stopShareCard(stop: StopWithRoutes, routes: Route[], station: boolean): StopShareCard {
  const lines = routes
    .flatMap((route): StopShareLine[] => {
      const color = pillRouteColor(route.color, 'light');
      const here = directionsServing(route, stop.id);
      if (here.length === 0) return [{ code: routePillCode(route), color, name: routeShortName(route) }];
      return here.map((d) =>
        endsAt(d.stops, stop.id)
          ? { code: directionCode(route, d.directionId), color, ends: true }
          : { code: directionCode(route, d.directionId), color, destination: d.destination ?? d.headsign },
      );
    })
    // Las que salen de aquí primero; las que terminan, al final.
    .sort((a, b) => Number(!!a.ends) - Number(!!b.ends) || byCode.compare(a.code, b.code));
  const sources = [...new Set(routes.map(traceSource))];
  return {
    kind: 'paradero',
    station,
    code: /^gtfs-stop-(.+)$/.exec(stop.id)?.[1],
    name: stop.name,
    lines,
    // «?stop=37477»: el mismo enlace corto que la barra de direcciones.
    link: `${SHARE_SITE}/?stop=${encodeURIComponent(stopLinkRef(stop.id))}`,
    source: `${sources.join('; ') || 'OpenStreetMap'}.`,
  };
}
