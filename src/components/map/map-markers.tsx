// Los pocos marcadores DOM que quedan en el mapa (≤ ~120 con todas las capas):
// el paradero abierto, los pines del planificador, terminales, puntos de
// interés y estaciones de calidad del aire. Trazados, paradas, paraderos y
// micros van en canvas.
//
// Los íconos salen de un caché a nivel de módulo (clave tipo|color|activo) y
// las posiciones se memorizan: un render de App no reemplaza el DOM de ningún
// marcador. La terminal o el punto de interés elegido se dibuja aunque su capa
// esté apagada. Eligiendo un punto del planificador, tocar un marcador fija el
// punto ahí y no abre su ficha.

import { memo, useMemo, type RefObject } from 'react';
import { Marker, Polyline, useMap } from 'react-leaflet';
import L from 'leaflet';
import { STOPS } from '@/data/routes';
import { GTFS_STOPS } from '@/data/gtfs-stops';
import { TERMINALS } from '@/data/terminals.generated';
import { POIS } from '@/data/pois.generated';
import { AIRPORT } from '@/data/airport';
import { categorize } from '@/hooks/use-air-quality';
import { usePlace } from '@/hooks/use-place';
import { HEALTH_COLOR, SCHOOL_COLOR } from '@/lib/map-theme';
import {
  airportPinHtml,
  layerPlacePinHtml,
  nearbyStopPinHtml,
  plannerPinHtml,
  POI_LABEL,
  poiPinHtml,
  terminalPinHtml,
  type PlannerPinLabel,
} from '@/components/map/pin-html';
import { walkingMinutes, walkLabel, type NearbyState } from '@/lib/nearby';
import { linesAtStop } from '@/lib/stop-lines';
import { hideMapTooltip, leaveMapTooltip, mapTouchActive, showMapTooltip } from '@/components/map/map-tooltip';
import type { RoutingResult } from '@/lib/routing';
import type { LatLng, MapLayersState, MapTarget, Selection } from '@/types/ui-contracts';
import type { AirQualityStation, PoiCategory } from '@/types/transport';

// La leyenda (map-legend.tsx) todavía los importa desde aquí.
export { nearbyStopPinHtml, POI_LABEL, poiPinHtml, terminalPinHtml };

/** Lo que necesitan los manejadores de clic; vive en un ref para no rearmar marcadores. */
export interface MapActions {
  pick: 'a' | 'b' | null;
  onPick: (point: LatLng) => void;
  onSelect: (target: MapTarget) => void;
}


const iconCache = new Map<string, L.DivIcon>();

/** Un L.DivIcon por clave: el mismo objeto entre renders, así react-leaflet no toca el DOM. */
export function cachedIcon(key: string, make: () => L.DivIcon): L.DivIcon {
  let icon = iconCache.get(key);
  if (!icon) iconCache.set(key, (icon = make()));
  return icon;
}

/** Paradero abierto: neutro (no el color de una de sus líneas), con el estilo de `.stop-marker.is-active`. */
function stopIcon(): L.DivIcon {
  return cachedIcon('stop|active', () =>
    L.divIcon({
      className: 'stop-marker-wrap',
      html: '<div class="stop-marker is-active"></div>',
      iconSize: [12, 12],
      iconAnchor: [6, 6],
    }),
  );
}

function pinIcon(label: PlannerPinLabel): L.DivIcon {
  return cachedIcon(`pin|${label}`, () =>
    L.divIcon({
      className: 'planner-pin-wrap',
      html: plannerPinHtml(label),
      iconSize: [24, 24],
      iconAnchor: [12, 24],
    }),
  );
}

function terminalIcon(active: boolean): L.DivIcon {
  return cachedIcon(`terminal|${active}`, () =>
    L.divIcon({
      className: 'terminal-marker-wrap',
      html: terminalPinHtml(active),
      iconSize: [22, 22],
      iconAnchor: [11, 11],
    }),
  );
}

function airportIcon(active: boolean): L.DivIcon {
  return cachedIcon(`airport|${active}`, () =>
    L.divIcon({
      className: 'terminal-marker-wrap',
      html: airportPinHtml(active),
      iconSize: [22, 22],
      iconAnchor: [11, 11],
    }),
  );
}

function poiIcon(category: PoiCategory, active: boolean): L.DivIcon {
  return cachedIcon(`poi|${category}|${active}`, () =>
    L.divIcon({
      className: 'poi-marker-wrap',
      html: poiPinHtml(category, active),
      iconSize: [22, 22],
      iconAnchor: [11, 11],
    }),
  );
}

function aqIcon(pm25: number | null): L.DivIcon {
  const { color } = categorize(pm25);
  const label = pm25 == null || !Number.isFinite(pm25) ? '·' : String(Math.round(pm25));
  return cachedIcon(`aq|${color}|${label}`, () =>
    L.divIcon({
      className: 'aq-marker-wrap',
      html: `<div class="aq-marker" style="--aq-color:${color}">${label}</div>`,
      iconSize: [20, 20],
      iconAnchor: [10, 10],
    }),
  );
}

interface PointMarkerProps {
  lat: number;
  lng: number;
  icon: L.DivIcon;
  title: string;
  subtitle?: string;
  /** Qué abre el clic; null = nada (solo informa). */
  kind: 'terminal' | 'poi' | 'corridor' | 'planner' | 'stop' | null;
  id: string;
  actions: RefObject<MapActions>;
  zIndexOffset?: number;
}

/** Marcador interactivo con el tooltip compartido; eligiendo un punto, el clic es ese punto. */
export const PointMarker = memo(function PointMarker({
  lat,
  lng,
  icon,
  title,
  subtitle,
  kind,
  id,
  actions,
  zIndexOffset,
}: PointMarkerProps) {
  const map = useMap();
  const position = useMemo<L.LatLngTuple>(() => [lat, lng], [lat, lng]);
  const handlers = useMemo<L.LeafletEventHandlerFnMap>(() => {
    // Abre su ficha; sin ficha (calidad del aire) no hace nada. El globo se
    // queda: con el dedo es lo que muestra el toque (map-tooltip.ts).
    const open = () => {
      const current = actions.current;
      if (kind === 'planner') current.onSelect({ kind });
      else if (kind) current.onSelect({ kind, id });
    };
    const show = () => {
      if (actions.current.pick) return;
      // Un paradero (Cerca de ti) lleva su pictograma, como en las paradas de las líneas.
      const mark = kind === 'stop' ? ({ kind: 'pictogram', id: 'paradero' } as const) : undefined;
      const lines = kind === 'stop' ? linesAtStop(id) : undefined;
      showMapTooltip(map, position, { primary: title, secondary: subtitle, mark, lines }, 'feature', { onTap: open });
    };
    return {
      click: (e) => {
        const current = actions.current;
        if (current.pick) {
          hideMapTooltip(map);
          current.onPick({ lat: e.latlng.lat, lng: e.latlng.lng });
          return;
        }
        // Un segundo toque sobre el mismo marcador no trae mouseover: el
        // preclick de este clic cerró el globo y aquí vuelve.
        if (mapTouchActive(map)) show();
        open();
      },
      mouseover: show,
      mouseout: () => leaveMapTooltip(map, 'feature'),
    };
  }, [map, position, title, subtitle, kind, id, actions]);
  return (
    <Marker position={position} icon={icon} eventHandlers={handlers} keyboard={false} zIndexOffset={zIndexOffset} />
  );
});

/** Marcador que no recibe eventos: el clic pasa a lo que haya debajo (paradero, línea, mapa). */
const StaticMarker = memo(function StaticMarker({
  lat,
  lng,
  icon,
  zIndexOffset,
}: {
  lat: number;
  lng: number;
  icon: L.DivIcon;
  zIndexOffset?: number;
}) {
  const position = useMemo<L.LatLngTuple>(() => [lat, lng], [lat, lng]);
  return <Marker position={position} icon={icon} interactive={false} keyboard={false} zIndexOffset={zIndexOffset} />;
});

/** HTML del pin de "Cerca de ti" (también la muestra de la leyenda). */
function nearbyStopIcon(minutes: number): L.DivIcon {
  return cachedIcon(`nearby|${minutes}`, () =>
    L.divIcon({
      className: 'nearby-stop-wrap',
      html: nearbyStopPinHtml(minutes),
      iconSize: [58, 22],
      iconAnchor: [8, 11],
    }),
  );
}

/**
 * Paraderos de "Cerca de ti": el punto sobre el paradero y, al lado, los
 * minutos a pie; tocarlo abre sus llegadas. Están aunque ninguna de sus
 * líneas esté en el mapa.
 */
export const NearbyStopPins = memo(function NearbyStopPins({
  nearby,
  actions,
}: {
  nearby: NearbyState;
  actions: RefObject<MapActions>;
}) {
  return (
    <>
      {nearby.stops.map(({ stop, meters }) => {
        const minutes = walkingMinutes(meters);
        return (
          <PointMarker
            key={stop.id}
            lat={stop.lat}
            lng={stop.lng}
            icon={nearbyStopIcon(minutes)}
            title={stop.name ?? 'Paradero'}
            subtitle={`Cerca de ti · ${walkLabel(meters)}`}
            kind="stop"
            id={stop.id}
            actions={actions}
            zIndexOffset={400}
          />
        );
      })}
    </>
  );
});

/** El establecimiento de Salud o Educación con la ficha abierta (los centros de atracción tienen su pin). */
function SelectedPlaceMarker({ placeId }: { placeId: string }) {
  const { place } = usePlace(placeId);
  if (!place || place.source === 'poi' || place.source === 'airport') return null;
  const icon =
    place.source === 'health'
      ? layerPlaceIcon('health', HEALTH_COLOR)
      : layerPlaceIcon(
          'education',
          SCHOOL_COLOR[place.source === 'school' ? 'school' : place.source === 'kindergarten' ? 'kindergarten' : place.education.kind],
        );
  return <StaticMarker lat={place.lat} lng={place.lng} icon={icon} zIndexOffset={500} />;
}

function layerPlaceIcon(kind: 'health' | 'education', color: string): L.DivIcon {
  return cachedIcon(`place|${kind}|${color}`, () =>
    L.divIcon({
      className: 'poi-marker-wrap',
      html: layerPlacePinHtml(kind, color),
      iconSize: [22, 22],
      iconAnchor: [11, 11],
    }),
  );
}

/** Paradero abierto: siempre marcado, aunque ninguno de sus recorridos esté en el mapa. */
function SelectedStopMarker({ stopId }: { stopId: string }) {
  const stop = STOPS.find((s) => s.id === stopId) ?? GTFS_STOPS.find((p) => p.id === stopId);
  if (!stop) return null;
  return <StaticMarker lat={stop.lat} lng={stop.lng} icon={stopIcon()} zIndexOffset={500} />;
}

const MIDPOINT_PATH_OPTIONS: L.PathOptions = {
  color: '#7C3AED',
  weight: 4,
  opacity: 0.85,
  dashArray: '6 6',
  lineCap: 'round',
  interactive: false,
};

/** A y B se tocan para volver al planificador (no quedan como pines mudos). */
const PlannerPins = memo(function PlannerPins({
  a,
  b,
  midpoint,
  actions,
}: {
  a: LatLng | null;
  b: LatLng | null;
  midpoint: RoutingResult | null;
  actions: RefObject<MapActions>;
}) {
  return (
    <>
      {midpoint && midpoint.path.length >= 2 && (
        <Polyline positions={midpoint.path} pathOptions={MIDPOINT_PATH_OPTIONS} />
      )}
      {midpoint && (
        <StaticMarker lat={midpoint.midpoint[0]} lng={midpoint.midpoint[1]} icon={pinIcon('M')} zIndexOffset={800} />
      )}
      {a && (
        <PointMarker
          lat={a.lat}
          lng={a.lng}
          icon={pinIcon('A')}
          title="Origen (A) del planificador"
          subtitle="Ver el planificador"
          kind="planner"
          id="a"
          actions={actions}
          zIndexOffset={900}
        />
      )}
      {b && (
        <PointMarker
          lat={b.lat}
          lng={b.lng}
          icon={pinIcon('B')}
          title="Destino (B) del planificador"
          subtitle="Ver el planificador"
          kind="planner"
          id="b"
          actions={actions}
          zIndexOffset={900}
        />
      )}
    </>
  );
});

const AirQualityMarkers = memo(function AirQualityMarkers({
  stations,
  actions,
}: {
  stations: readonly AirQualityStation[];
  actions: RefObject<MapActions>;
}) {
  return (
    <>
      {stations.map((s) => {
        const cat = categorize(s.pm25);
        const pm = s.pm25 != null && Number.isFinite(s.pm25) ? ` · PM2,5 ${Math.round(s.pm25)} µg/m³` : '';
        return (
          <PointMarker
            key={s.id}
            lat={s.lat}
            lng={s.lng}
            icon={aqIcon(s.pm25)}
            title={s.name}
            subtitle={`${s.comuna} · ${cat.label}${pm}`}
            kind={null}
            id={s.id}
            actions={actions}
          />
        );
      })}
    </>
  );
});

interface MapMarkersProps {
  selection: Selection | null;
  layers: MapLayersState;
  airQuality: readonly AirQualityStation[];
  planner: { a: LatLng | null; b: LatLng | null; midpoint: RoutingResult | null };
  actions: RefObject<MapActions>;
}

export const MapMarkers = memo(function MapMarkers({ selection, layers, airQuality, planner, actions }: MapMarkersProps) {
  const selectedTerminal = selection?.kind === 'terminal' ? selection.id : null;
  const selectedPoi = selection?.kind === 'poi' ? selection.id : null;
  const terminals = useMemo(
    () => (layers.terminals ? TERMINALS : TERMINALS.filter((t) => t.id === selectedTerminal)),
    [layers.terminals, selectedTerminal],
  );
  const pois = useMemo(
    () => (layers.pois ? POIS : POIS.filter((p) => p.id === selectedPoi)),
    [layers.pois, selectedPoi],
  );
  return (
    <>
      {terminals.map((t) => (
        <PointMarker
          key={t.id}
          lat={t.lat}
          lng={t.lng}
          icon={terminalIcon(t.id === selectedTerminal)}
          title={t.name}
          subtitle="Terminal · ver detalles"
          kind="terminal"
          id={t.id}
          actions={actions}
        />
      ))}
      {/* El aeropuerto va con los terminales y con los centros de atracción. */}
      {(layers.terminals || layers.pois || selectedPoi === AIRPORT.id) && (
        <PointMarker
          lat={AIRPORT.lat}
          lng={AIRPORT.lng}
          icon={airportIcon(selectedPoi === AIRPORT.id)}
          title={AIRPORT.name}
          subtitle="Aeropuerto · ver cómo llegar en micro"
          kind="poi"
          id={AIRPORT.id}
          actions={actions}
        />
      )}
      {pois.map((p) => (
        <PointMarker
          key={p.id}
          lat={p.lat}
          lng={p.lng}
          icon={poiIcon(p.category, p.id === selectedPoi)}
          title={p.name}
          subtitle={`${POI_LABEL[p.category]} · ver cómo llegar`}
          kind="poi"
          id={p.id}
          actions={actions}
        />
      ))}
      {layers.airQuality && <AirQualityMarkers stations={airQuality} actions={actions} />}
      {selection?.kind === 'stop' && <SelectedStopMarker stopId={selection.id} />}
      {selectedPoi && <SelectedPlaceMarker key={selectedPoi} placeId={selectedPoi} />}
      <PlannerPins a={planner.a} b={planner.b} midpoint={planner.midpoint} actions={actions} />
    </>
  );
});
