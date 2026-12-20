// La opción abierta del planificador dibujada en el mapa, con los trazos de
// la barra de tiempo y del paso a paso: a pie en puntos, cada micro o tren en
// su color solo entre la subida y la bajada, con su código a mitad de camino
// y un punto en cada paradero por el que pasa, y un anillo donde se sube, se
// cambia y se baja. Todo lleva un borde del color del mapa que lo despega de
// las calles y de los recorridos de debajo. Los trechos a pie van en línea
// recta entre sus puntas (los metros por calles los dice el pase): A y B no
// salen a ningún servicio para dibujarlos. Por calles solo si se pide en el
// pase («Trazar la caminata por calles»). Va en su propio panel, sobre los
// recorridos y bajo las micros y los pines. El panel queda montado aunque no
// haya opción abierta (Leaflet guarda un canvas por panel: si el panel se
// fuera y volviera, dejaría uno huérfano cada vez) y no recibe toques: los
// recorridos y paraderos de debajo se siguen tocando.

import { useEffect, useMemo, useState } from 'react';
import { CircleMarker, Marker, Pane, Polyline, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import { journeyLinePinHtml } from '@/components/map/pin-html';
import { journeyGeometry, type JourneyGeometry, type RideLine } from '@/lib/journey-geometry';
import type { Journey } from '@/lib/journeys';
import { MAP_THEME } from '@/lib/map-theme';
import { displayRouteColor } from '@/lib/route-colors';
import type { LatLngTuple, Theme } from '@/types/transport';
import type { LatLng } from '@/types/ui-contracts';

export const JOURNEY_PANE = 'journeyPane';
/** Sobre los recorridos y paraderos (overlayPane, 400), bajo las micros (450) y los pines (600). */
const JOURNEY_PANE_Z = 420;

const FIXED: L.PathOptions = { interactive: false, lineCap: 'round', lineJoin: 'round' };

/** La micro o el tren: 5 px sobre un borde de 9. */
const RIDE = { weight: 5, casing: 9 } as const;
/** A pie: puntos de 4 px, uno cada 8, sobre un borde de 7 (un guion de largo casi nulo con la punta redonda es un punto). */
const WALK = { weight: 4, casing: 7, dash: '0.1 8' } as const;
/** Donde se sube y se baja, un anillo del color de la línea; donde se cambia, uno más grande del color del texto. */
const STOP = { radius: 5, transferRadius: 6, weight: 3, casing: 2 } as const;
/** Un paradero por el que pasa: un punto del color del borde sobre la línea. */
const PASSING_RADIUS = 1.75;
/** Desde este zoom se marcan los paraderos por los que pasa: más lejos quedan pegados unos con otros. */
const PASSING_MIN_ZOOM = 14;
/** El código de la línea va sobre su trecho si en pantalla mide al menos esto: en uno más corto taparía la subida o la bajada. */
const LABEL_MIN_PX = 96;

/** Metros por píxel del mapa (Web Mercator) a esa latitud y zoom. */
function metersPerPixel(lat: number, zoom: number): number {
  return (40_075_016.686 * Math.cos((lat * Math.PI) / 180)) / (256 * 2 ** zoom);
}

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
  const map = useMap();
  const [zoom, setZoom] = useState(() => map.getZoom());
  useMapEvents({ zoomend: () => setZoom(map.getZoom()) });
  const walkPath = (i: number): LatLngTuple[] => walkPaths?.[i] ?? [geometry.walks[i].from, geometry.walks[i].to];
  const stopRadius = (kind: JourneyGeometry['stops'][number]['kind']) => (kind === 'transfer' ? STOP.transferRadius : STOP.radius);
  const casing: L.PathOptions = { ...FIXED, color: colors.casing, opacity: 0.9 };
  return (
    <>
      {/* Primero todos los bordes: así ninguno tapa un trazo. */}
      {geometry.rides.map((ride) => (
        <Polyline key={`ride-casing-${ride.leg}`} positions={ride.path} pathOptions={{ ...casing, weight: RIDE.casing }} />
      ))}
      {geometry.walks.map((_, i) => (
        <Polyline key={`walk-casing-${i}`} positions={walkPath(i)} pathOptions={{ ...casing, weight: WALK.casing, dashArray: WALK.dash }} />
      ))}
      {geometry.stops.map((stop, i) => (
        <CircleMarker
          key={`stop-casing-${i}`}
          center={stop.at}
          radius={stopRadius(stop.kind) + STOP.weight / 2 + STOP.casing}
          pathOptions={{ ...FIXED, stroke: false, fillColor: colors.casing, fillOpacity: 0.9 }}
        />
      ))}
      {geometry.rides.map((ride) => (
        <Polyline
          key={`ride-${ride.leg}`}
          positions={ride.path}
          pathOptions={{ ...FIXED, color: displayRouteColor(ride.route.color, theme), opacity: 1, weight: RIDE.weight }}
        />
      ))}
      {zoom >= PASSING_MIN_ZOOM &&
        geometry.rides.flatMap((ride) =>
          ride.passing.map((at, i) => (
            <CircleMarker
              key={`passing-${ride.leg}-${i}`}
              center={at}
              radius={PASSING_RADIUS}
              pathOptions={{ ...FIXED, stroke: false, fillColor: colors.casing, fillOpacity: 1 }}
            />
          )),
        )}
      {geometry.walks.map((_, i) => (
        <Polyline
          key={`walk-${i}`}
          positions={walkPath(i)}
          pathOptions={{ ...FIXED, color: colors.text, opacity: 0.85, weight: WALK.weight, dashArray: WALK.dash }}
        />
      ))}
      {geometry.stops.map((stop, i) => (
        <CircleMarker
          key={`stop-${i}`}
          center={stop.at}
          radius={stopRadius(stop.kind)}
          pathOptions={{
            ...FIXED,
            color: stop.kind === 'transfer' ? colors.text : displayRouteColor(stop.route.color, theme),
            weight: STOP.weight,
            fillColor: colors.stopFill,
            fillOpacity: 1,
          }}
        />
      ))}
      {geometry.rides.map(
        (ride) => ride.meters / metersPerPixel(ride.middle[0], zoom) >= LABEL_MIN_PX && <RideLabel key={`label-${ride.leg}`} ride={ride} />,
      )}
    </>
  );
}

/** El código de la línea a mitad de su trecho: dice cuál es cada una sin depender del color. */
function RideLabel({ ride }: { ride: RideLine }) {
  const icon = useMemo(
    () => L.divIcon({ className: 'journey-line-wrap', html: journeyLinePinHtml(ride.code, ride.route.color), iconSize: [0, 0] }),
    [ride.code, ride.route.color],
  );
  return <Marker position={ride.middle} icon={icon} interactive={false} keyboard={false} />;
}
