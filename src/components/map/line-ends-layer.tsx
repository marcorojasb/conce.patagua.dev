// Las cabeceras de la línea abierta con su nombre: de un vistazo se ve de
// dónde a dónde va, sin buscar las puntas ni leer el título. El anillo va
// sobre los recorridos y los paraderos y bajo las micros, que en la cabecera se
// juntan; el nombre, sobre ellas: una micro le tapaba el borde y las primeras
// letras. Los dos bajo los pines, y no reciben toques.
//
// El nombre va del lado que el trazado deja libre; si ahí no cabe entero entre
// los botones, la ficha y el borde, o cae sobre el otro nombre, se prueba el
// siguiente. Se decide otra vez al terminar cada movimiento del mapa y cuando la
// ficha termina de cambiar de alto.

import { useEffect, useMemo, useState } from 'react';
import { Marker, Pane, useMap } from 'react-leaflet';
import L from 'leaflet';
import { ROUTES_BY_ID } from '@/data/routes';
import { coveredByRail, coveredBySurface, watchSurface } from '@/components/map/map-cover';
import { lineEndDotHtml, lineEndNameHtml, lineEndNameWidth } from '@/components/map/pin-html';
import { placeEndNames, REACH, type Box, type EndSide } from '@/lib/end-names';
import { routeEnds, type RouteEnd } from '@/lib/route-ends';
import { displayRouteColor } from '@/lib/route-colors';
import type { Theme } from '@/types/transport';
import type { MapFocus } from '@/types/ui-contracts';

/** Sobre el viaje del planificador (420) y bajo las micros (450); el nombre, sobre ellas y bajo los pines (600). */
const PANES = { dot: { name: 'lineEndsPane', z: 440 }, name: { name: 'lineEndNamesPane', z: 460 } } as const;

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

/** El trazado en px desde la cabecera hasta salir del alcance de una placa. */
function nearEnd(map: L.Map, end: RouteEnd): L.Point[] {
  const at = map.latLngToContainerPoint(end.at);
  const line: L.Point[] = [];
  for (const point of end.path) {
    line.push(map.latLngToContainerPoint(point));
    if (line[line.length - 1].distanceTo(at) > REACH) break;
  }
  return line;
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
      const next = placeEndNames(
        ends.map((end) => ({ at: map.latLngToContainerPoint(end.at), line: nearEnd(map, end), width: lineEndNameWidth(end.name) })),
        visibleBox(map, surfaceOpen),
      );
      setSides((prev) => (prev.length === next.length && prev.every((side, i) => side === next[i]) ? prev : next));
    };
    place();
    map.on('moveend', place);
    const unwatch = watchSurface(place);
    return () => {
      map.off('moveend', place);
      unwatch();
    };
  }, [map, ends, surfaceOpen]);

  return (
    <>
      {[PANES.dot, PANES.name].map((pane) => (
        <Pane key={pane.name} name={pane.name} style={{ zIndex: String(pane.z), pointerEvents: 'none' }}>
          {route &&
            ends.map((end, i) => {
              const color = displayRouteColor(route.color, theme);
              const html = pane === PANES.dot ? lineEndDotHtml(color) : lineEndNameHtml(end.name, color, sides[i] ?? 'right');
              return <LineEnd key={`${end.name}-${i}`} at={end.at} html={html} pane={pane.name} />;
            })}
        </Pane>
      ))}
    </>
  );
}

function LineEnd({ at, html, pane }: { at: RouteEnd['at']; html: string; pane: string }) {
  const icon = useMemo(() => L.divIcon({ className: 'line-end-wrap', html, iconSize: [0, 0] }), [html]);
  return <Marker position={at} icon={icon} interactive={false} keyboard={false} pane={pane} />;
}
