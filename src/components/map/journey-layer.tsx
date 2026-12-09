// La opción abierta del planificador dibujada en el mapa: a pie punteado,
// cada micro o tren en su color solo entre la subida y la bajada, y un punto
// en cada paradero donde se sube, se cambia y se baja. Los trechos a pie van
// en línea recta entre sus puntas (los metros por calles los dice el pase):
// A y B no salen a ningún servicio para dibujarlos. Por calles solo si se
// pide en el pase («Trazar la caminata por calles»). Va en su propio panel,
// sobre los recorridos y bajo las micros y los pines. El panel queda montado
// aunque no haya opción abierta (Leaflet guarda un canvas por panel: si el
// panel se fuera y volviera, dejaría uno huérfano cada vez) y no recibe
// toques: los recorridos y paraderos de debajo se siguen tocando.

import { useEffect, useMemo, useState } from 'react';
import { CircleMarker, Pane, Polyline } from 'react-leaflet';
import type L from 'leaflet';
import { journeyGeometry, type JourneyGeometry } from '@/lib/journey-geometry';
import type { Journey } from '@/lib/journeys';
import { MAP_THEME } from '@/lib/map-theme';
import { displayRouteColor } from '@/lib/route-colors';
import type { LatLngTuple, Theme } from '@/types/transport';
import type { LatLng } from '@/types/ui-contracts';

export const JOURNEY_PANE = 'journeyPane';
/** Sobre los recorridos y paraderos (overlayPane, 400), bajo las micros (450) y los pines (600). */
const JOURNEY_PANE_Z = 420;

const FIXED: L.PathOptions = { interactive: false, lineCap: 'round', lineJoin: 'round' };

export function JourneyLayer({
  journey,
  walkPaths,
  a,
  b,
  theme,
}: {
  journey: Journey | null;
  /** Los trechos a pie por calles, en el orden de journeyGeometry; null: en recta. */
  walkPaths: LatLngTuple[][] | null;
  a: LatLng | null;
  b: LatLng | null;
  theme: Theme;
}) {
  const geometry = useMemo(
    () => (journey && a && b ? journeyGeometry(journey, [a.lat, a.lng], [b.lat, b.lng]) : null),
    [journey, a, b],
  );
  const [pane, setPane] = useState<HTMLElement | null>(null);
  // Por calles solo si hay un trazado para cada trecho.
  const streets = geometry && walkPaths && walkPaths.length === geometry.walks.length ? walkPaths : null;
  // Para las pruebas: qué opción está dibujada y cómo va su caminata (el canvas no se puede leer).
  useEffect(() => {
    if (!pane) return;
    if (geometry && journey) {
      pane.dataset.plannerJourneyMap = journey.key;
      pane.dataset.plannerJourneyWalk = streets ? 'calles' : 'recta';
    } else {
      delete pane.dataset.plannerJourneyMap;
      delete pane.dataset.plannerJourneyWalk;
    }
  }, [pane, geometry, journey, streets]);
  const colors = MAP_THEME[theme];
  return (
    <Pane name={JOURNEY_PANE} ref={setPane} style={{ zIndex: String(JOURNEY_PANE_Z), pointerEvents: 'none' }}>
      {geometry && <JourneyShapes geometry={geometry} walkPaths={streets} theme={theme} colors={colors} />}
    </Pane>
  );
}

function JourneyShapes({
  geometry,
  walkPaths,
  theme,
  colors,
}: {
  geometry: JourneyGeometry;
  walkPaths: LatLngTuple[][] | null;
  theme: Theme;
  colors: (typeof MAP_THEME)[Theme];
}) {
  return (
    <>
      {geometry.rides.map((ride) => (
        <Polyline key={`casing-${ride.leg}`} positions={ride.path} pathOptions={{ ...FIXED, color: colors.casing, opacity: 0.9, weight: 10 }} />
      ))}
      {geometry.rides.map((ride) => (
        <Polyline
          key={`ride-${ride.leg}`}
          positions={ride.path}
          pathOptions={{ ...FIXED, color: displayRouteColor(ride.route.color, theme), opacity: 1, weight: 6 }}
        />
      ))}
      {geometry.walks.map((walk, i) => (
        <Polyline
          key={`walk-${i}`}
          positions={walkPaths?.[i] ?? [walk.from, walk.to]}
          pathOptions={{ ...FIXED, color: colors.text, opacity: 0.85, weight: 4, dashArray: '0.1 8' }}
        />
      ))}
      {geometry.stops.map((stop, i) => (
        <CircleMarker
          key={`stop-${i}`}
          center={stop.at}
          radius={stop.kind === 'transfer' ? 6 : 5}
          pathOptions={{
            ...FIXED,
            color: stop.kind === 'transfer' ? colors.text : displayRouteColor(stop.route.color, theme),
            weight: 3,
            fillColor: colors.stopFill,
            fillOpacity: 1,
          }}
        />
      ))}
    </>
  );
}
