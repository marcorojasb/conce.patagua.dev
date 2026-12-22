// Las cabeceras de la línea abierta con su nombre: de un vistazo se ve de
// dónde a dónde va, sin buscar las puntas ni leer el título. Va en su propio
// panel, sobre los recorridos y los paraderos y bajo las micros (que en la
// cabecera se juntan) y los pines, y no recibe toques.
//
// El nombre va del lado que el trazado deja libre; si ahí no cabe entero entre
// los botones, la ficha y el borde, o cae sobre el otro nombre, se prueba el
// siguiente. Se decide otra vez al terminar cada movimiento del mapa.

import { useEffect, useMemo, useState } from 'react';
import { Marker, Pane, useMap } from 'react-leaflet';
import L from 'leaflet';
import { ROUTES_BY_ID } from '@/data/routes';
import { coveredByRail, coveredBySurface } from '@/components/map/map-cover';
import { lineEndHtml, lineEndNameWidth } from '@/components/map/pin-html';
import { placeEndNames, type Box, type EndSide } from '@/lib/end-names';
import { routeEnds, type RouteEnd } from '@/lib/route-ends';
import { displayRouteColor } from '@/lib/route-colors';
import type { Theme } from '@/types/transport';
import type { MapFocus } from '@/types/ui-contracts';

const LINE_ENDS_PANE = 'lineEndsPane';
/** Sobre el viaje del planificador (420), bajo las micros (450) y los pines (600). */
const LINE_ENDS_PANE_Z = 440;

/** La parte del mapa que no tapan la ficha, los controles ni los botones. */
function visibleBox(map: L.Map, surfaceOpen: boolean): Box {
  const { x, y } = map.getSize();
  const covered = coveredBySurface(map, surfaceOpen);
  return {
    left: covered.left,
    top: covered.top,
    right: x - Math.max(covered.right, coveredByRail(map)),
    bottom: y - covered.bottom,
  };
}

export function LineEndsLayer({ focus, theme, surfaceOpen }: { focus: MapFocus | null; theme: Theme; surfaceOpen: boolean }) {
  const map = useMap();
  // Una línea sola: con varias en foco (un paradero) los nombres serían una nube.
  const routeId = focus?.routeIds.length === 1 ? focus.routeIds[0] : null;
  const directionId = focus?.directionId ?? null;
  const route = routeId == null ? undefined : ROUTES_BY_ID.get(routeId);
  const ends = useMemo(() => (route ? routeEnds(route, directionId) : []), [route, directionId]);
  const [sides, setSides] = useState<readonly EndSide[]>([]);

  useEffect(() => {
    if (ends.length === 0) return;
    const place = () => {
      const at = (point: RouteEnd['at']) => map.latLngToContainerPoint(point);
      const next = placeEndNames(
        ends.map((end) => ({ at: at(end.at), inward: at(end.inward), width: lineEndNameWidth(end.name) })),
        visibleBox(map, surfaceOpen),
      );
      setSides((prev) => (prev.length === next.length && prev.every((side, i) => side === next[i]) ? prev : next));
    };
    place();
    map.on('moveend', place);
    return () => {
      map.off('moveend', place);
    };
  }, [map, ends, surfaceOpen]);

  return (
    <Pane name={LINE_ENDS_PANE} style={{ zIndex: String(LINE_ENDS_PANE_Z), pointerEvents: 'none' }}>
      {route &&
        ends.map((end, i) => <LineEnd key={`${end.name}-${i}`} end={end} side={sides[i] ?? 'right'} color={displayRouteColor(route.color, theme)} />)}
    </Pane>
  );
}

function LineEnd({ end, side, color }: { end: RouteEnd; side: EndSide; color: string }) {
  const icon = useMemo(() => L.divIcon({ className: 'line-end-wrap', html: lineEndHtml(end.name, color, side), iconSize: [0, 0] }), [end.name, color, side]);
  return <Marker position={end.at} icon={icon} interactive={false} keyboard={false} pane={LINE_ENDS_PANE} />;
}
