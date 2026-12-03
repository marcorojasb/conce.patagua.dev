// Mapa del visor. Todo lo que es vector (trazados y paradas de recorrido,
// paraderos, cobertura, ciclovías, áreas verdes, educación) va en el único
// canvas del mapa (preferCanvas con un solo `renderer`, creado una vez): un
// solo canvas recibe los clics, así que tocar una línea funciona aunque se
// hayan encendido otras capas antes. Ese canvas acepta el toque a 8 px de la
// línea con puntero grueso (dedo) y a 3 px con mouse; se decide con
// `(pointer: coarse)` y no con L.Browser.touch, que es verdadero en todo
// navegador de escritorio con PointerEvent. Las micros van en su propio
// canvas sin eventos (vehicle-canvas-layer.ts) y quedan pocos marcadores DOM
// (map-markers.tsx). Colores y formas por tema: map-paint.ts y map-theme.ts.
//
// Zoom, encuadre y gestos no pasan por React: las capas escuchan a Leaflet y
// el encuadre se publica en map-viewport.ts. El componente está envuelto en
// memo y los callbacks se leen desde un ref, así una identidad nueva de un
// callback nunca rearma capas.

import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { MapContainer, TileLayer, useMap, ZoomControl } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { CONCE_CENTER, useRoutesVersion } from '@/data/routes';
import { CoverageLayer } from '@/components/coverage-layer';
import { CyclewaysLayer } from '@/components/cycleways-layer';
import { FutureProjectsLayer } from '@/components/future-projects-layer';
import { GreenspaceLayer } from '@/components/greenspace-layer';
import { InterurbanCorridorsLayer } from '@/components/interurban-corridors-layer';
import { ParaderosLayer } from '@/components/paraderos-layer';
import { RechargeLayer } from '@/components/recharge-layer';
import { SchoolsLayer } from '@/components/schools-layer';
import { MapMarkers, NearbyStopPins, type MapActions } from '@/components/map/map-markers';
import { RouteNetworkLayer } from '@/components/map/route-network-layer';
import { VehicleCanvasLayer } from '@/components/map/vehicle-canvas-layer';
import { attachMapInteraction, type MapInteraction } from '@/components/map/map-interaction';
import { centerOnPoint, coveredBySurface } from '@/components/map/map-cover';
import { MyLocationLayer } from '@/components/map/my-location-layer';
import { setMapViewport } from '@/lib/map-viewport';
import type { Approach } from '@/lib/nearby-approach';
import type { ConceMapProps, MapFocus, VehicleFeed } from '@/types/ui-contracts';
import type { FlyToToken, Theme } from '@/types/transport';

// Esri Gray Canvas. CARTO pasó sus basemaps a un modelo con API key en 2026:
// los tiles de `basemaps.cartocdn.com` siguen respondiendo 200 pero devuelven
// una imagen con marca de agua "API KEY REQUIRED", así que el mapa base quedaba
// inservible. Esri sirve la misma estética gris minimalista sin credenciales.
// La URL lleva {z}/{y}/{x} (y antes que x), al revés que el resto de los
// proveedores XYZ; leaflet la expande igual.
const TILE_URL = {
  light:
    'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}',
  dark: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
};
// Rótulos (calles, comunas, lugares) del mismo Gray Canvas, en su propia capa:
// la base no los trae al zoom de inicio y sin ellos cuesta ubicarse. Va sobre
// la base y bajo las líneas, que siguen mandando.
const LABELS_URL = {
  light:
    'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}',
  dark: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}',
};

// Esri corta los tiles reales en z16: más allá responde un placeholder, así que
// Leaflet tiene que sobreescalar el z16 en vez de pedir z17+.
const TILE_MAX_NATIVE_ZOOM = 16;
const TILE_MAX_ZOOM = 19;

// Atribución en dos partes: la corta siempre se ve; la larga se oculta por
// CSS en pantallas angostas para no partir en dos líneas el borde del mapa.
// El crédito completo de cada fuente está en "Fuentes de datos". El GTFS de
// DTPR no declara licencia: se cita la fuente sin atribuirle una.
const ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OSM</a> · <a href="https://www.esri.com/">Esri</a>, HERE, Garmin · GTFS <a href="https://dtpr.gob.cl/">DTPR</a><span class="attr-long"> · itinerarios EFE</span>';

const MAP_CENTER: L.LatLngTuple = [CONCE_CENTER.lat, CONCE_CENTER.lng];

function FlyToOnToken({ token, surfaceOpen }: { token: FlyToToken | null; surfaceOpen: boolean }) {
  const map = useMap();
  // Se lee al volar; que se abra o cierre la superficie no es motivo para volar.
  const surfaceOpenRef = useRef(surfaceOpen);
  useLayoutEffect(() => {
    surfaceOpenRef.current = surfaceOpen;
  }, [surfaceOpen]);
  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    let waitedForSurface = 0;
    // Respeta a quien pidió al sistema reducir el movimiento: sin animación.
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
    // flyTo anima desproyectando contra el tamaño del mapa: con el contenedor
    // todavía en 0×0 sale NaN y se cae todo. Se espera a que tenga tamaño y,
    // unos cuadros, a que la superficie diferida aparezca para medirla.
    const tryFly = () => {
      if (cancelled) return;
      const size = map.getSize();
      const surfacePending =
        surfaceOpenRef.current && !document.querySelector('[data-surface]') && waitedForSurface < 10;
      if (size.x === 0 || size.y === 0 || surfacePending) {
        waitedForSurface += 1;
        requestAnimationFrame(tryFly);
        return;
      }
      if (token.target.kind === 'view') {
        // Volver a un encuadre guardado: tal cual, sin descontar nada.
        const { lat, lng, zoom } = token.target;
        if (reduceMotion) map.setView([lat, lng], zoom, { animate: false });
        else map.flyTo([lat, lng], zoom, { duration: 0.7 });
        return;
      }
      const covered = coveredBySurface(map, surfaceOpenRef.current);
      if (token.target.kind === 'bounds') {
        const bounds = L.latLngBounds(token.target.path);
        const padding = {
          paddingTopLeft: L.point(60 + covered.left, 60 + covered.top),
          paddingBottomRight: L.point(60 + covered.right, 60 + covered.bottom),
        };
        if (reduceMotion) map.fitBounds(bounds, { ...padding, animate: false });
        else map.flyToBounds(bounds, { ...padding, duration: 0.7 });
        return;
      }
      centerOnPoint(map, token.target.lat, token.target.lng, token.target.zoom ?? map.getZoom(), covered, reduceMotion);
    };
    tryFly();
    return () => {
      cancelled = true;
    };
  }, [token, map]);
  return null;
}

// El contenedor del mapa cambia de ancho al abrir o cerrar la barra lateral
// (animado) y con el viewport. Leaflet cachea el tamaño: sin invalidateSize
// sigue dibujando para el tamaño viejo y sobra una franja sin pintar.
function MapAutoResize() {
  const map = useMap();
  useEffect(() => {
    let frame = 0;
    const observer = new ResizeObserver(() => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => map.invalidateSize());
    });
    observer.observe(map.getContainer());
    return () => {
      window.cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [map]);
  return null;
}

/** Publica el encuadre en map-viewport.ts (fuera de React) al cargar y tras cada movimiento o zoom. */
function MapViewportSync() {
  const map = useMap();
  useEffect(() => {
    const publish = () => {
      const b = map.getBounds();
      const c = map.getCenter();
      setMapViewport({
        bounds: [
          [b.getSouth(), b.getWest()],
          [b.getNorth(), b.getEast()],
        ],
        center: { lat: c.lat, lng: c.lng },
        zoom: map.getZoom(),
      });
    };
    publish();
    map.on('load moveend zoomend', publish);
    return () => {
      map.off('load moveend zoomend', publish);
    };
  }, [map]);
  return null;
}

function RouteNetwork({
  networkRouteIds,
  focus,
  theme,
  actions,
}: {
  networkRouteIds: readonly string[];
  focus: MapFocus | null;
  theme: Theme;
  actions: RefObject<MapActions>;
}) {
  const map = useMap();
  // Las micros GTFS llegan en un chunk diferido: al llegar se dibujan los ids que faltaban.
  const routesVersion = useRoutesVersion();
  const layerRef = useRef<RouteNetworkLayer | null>(null);
  useEffect(() => {
    const layer = new RouteNetworkLayer(map, { onSelect: (target) => actions.current.onSelect(target) });
    layerRef.current = layer;
    return () => {
      layer.destroy();
      layerRef.current = null;
    };
  }, [map, actions]);
  useEffect(() => {
    const layer = layerRef.current;
    if (!layer) return undefined;
    return afterNextPaint(() => layer.update(networkRouteIds, focus, theme));
  }, [networkRouteIds, focus, theme, routesVersion]);
  return null;
}

/**
 * Corre `run` después del próximo cuadro pintado. Al encender una línea o
 * elegir un recorrido, el botón y la ficha se pintan primero y el canvas de
 * trazados (lo caro con muchas líneas: rasterizar cientos de trazados) se
 * redibuja en la tarea siguiente: el toque responde al tiro y el mapa llega
 * un cuadro después. Cambios seguidos se juntan: vale el último.
 */
function afterNextPaint(run: () => void): () => void {
  let timer = 0;
  const frame = requestAnimationFrame(() => {
    timer = window.setTimeout(run, 0);
  });
  return () => {
    cancelAnimationFrame(frame);
    window.clearTimeout(timer);
  };
}

function Vehicles({
  feed,
  dense,
  focus,
  approach,
  theme,
  picking,
  actions,
}: {
  feed: VehicleFeed | null;
  dense: boolean;
  focus: MapFocus | null;
  approach: Approach | null;
  theme: Theme;
  picking: boolean;
  actions: RefObject<MapActions>;
}) {
  const map = useMap();
  const layerRef = useRef<VehicleCanvasLayer | null>(null);
  const interactionRef = useRef<MapInteraction | null>(null);
  useEffect(() => {
    const layer = new VehicleCanvasLayer();
    layer.addTo(map);
    layerRef.current = layer;
    const interaction = attachMapInteraction(map, {
      onPick: (point) => actions.current.onPick(point),
      hitVehicle: (point, touch) => layer.hitTest(point, touch),
      onSelectVehicle: (vehicle) =>
        actions.current.onSelect({ kind: 'vehicle', routeId: vehicle.routeId, directionId: vehicle.directionId }),
    });
    interactionRef.current = interaction;
    return () => {
      interaction.detach();
      layer.remove();
      interactionRef.current = null;
      layerRef.current = null;
    };
  }, [map, actions]);
  // Antes que la fuente: lo primero que se dibuja ya lleva los colores del tema.
  useEffect(() => {
    layerRef.current?.setTheme(theme);
  }, [theme]);
  useEffect(() => {
    layerRef.current?.setDense(dense);
  }, [dense]);
  useEffect(() => {
    layerRef.current?.setFeed(feed);
  }, [feed]);
  useEffect(() => {
    layerRef.current?.setFocus(focus);
  }, [focus]);
  useEffect(() => {
    layerRef.current?.setApproach(approach);
  }, [approach]);
  useEffect(() => {
    interactionRef.current?.setPicking(picking);
  }, [picking]);
  return null;
}

function MapContent(props: ConceMapProps) {
  const {
    theme,
    networkRouteIds,
    focus,
    selection,
    layers,
    layerLoad,
    layerRetryKeys,
    airQuality,
    vehicleFeed,
    vehiclesDense = false,
    planner,
    pick,
    flyTo,
    surfaceOpen,
    nearby,
    approach,
  } = props;
  const actions = useRef<MapActions>({ pick, onPick: props.onPick, onSelect: props.onSelect });
  useLayoutEffect(() => {
    actions.current = { pick, onPick: props.onPick, onSelect: props.onSelect };
  }, [pick, props.onPick, props.onSelect]);
  const plannerPoints = useMemo(
    () => ({ a: planner.a, b: planner.b, midpoint: planner.midpoint }),
    [planner.a, planner.b, planner.midpoint],
  );
  const selectedStopId = selection?.kind === 'stop' ? selection.id : null;
  const selectedCorridorId = selection?.kind === 'corridor' ? selection.id : null;
  const selectedProjectId = selection?.kind === 'project' ? selection.id : null;

  return (
    <>
      <MapViewportSync />
      <MapAutoResize />
      <FlyToOnToken token={flyTo} surfaceOpen={surfaceOpen} />
      <CoverageLayer
        enabled={layers.coverage}
        threshold={layers.coverageThreshold}
        retryKey={layerRetryKeys.coverage}
        loadStatus={layerLoad.coverage}
      />
      <GreenspaceLayer enabled={layers.greenspace} retryKey={layerRetryKeys.greenspace} loadStatus={layerLoad.greenspace} />
      <CyclewaysLayer enabled={layers.cycleways} retryKey={layerRetryKeys.cycleways} loadStatus={layerLoad.cycleways} />
      <SchoolsLayer enabled={layers.schools} retryKey={layerRetryKeys.schools} loadStatus={layerLoad.schools} />
      <FutureProjectsLayer
        enabled={layers.future}
        selectedId={selectedProjectId}
        retryKey={layerRetryKeys.future}
        loadStatus={layerLoad.future}
        actions={actions}
      />
      <RouteNetwork networkRouteIds={networkRouteIds} focus={focus} theme={theme} actions={actions} />
      <ParaderosLayer
        enabled={layers.paraderos}
        selectedId={selectedStopId}
        dim={focus != null && focus.routeIds.length > 0}
        theme={theme}
        actions={actions}
      />
      <InterurbanCorridorsLayer enabled={layers.corridors} selectedId={selectedCorridorId} actions={actions} />
      <RechargeLayer
        enabled={layers.recharge}
        retryKey={layerRetryKeys.recharge}
        loadStatus={layerLoad.recharge}
        actions={actions}
      />
      <MapMarkers selection={selection} layers={layers} airQuality={airQuality} planner={plannerPoints} actions={actions} />
      {nearby && <NearbyStopPins nearby={nearby} actions={actions} />}
      <Vehicles
        feed={vehicleFeed}
        dense={vehiclesDense}
        focus={focus}
        approach={approach}
        theme={theme}
        picking={pick != null}
        actions={actions}
      />
      <MyLocationLayer surfaceOpen={surfaceOpen} />
    </>
  );
}

/** Tolerancia de toque del canvas de vectores: más holgada con el dedo. */
function canvasTolerance(): number {
  return typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches ? 8 : 3;
}

export const ConceMap = memo(function ConceMap(props: ConceMapProps) {
  const [renderer] = useState(() => L.canvas({ tolerance: canvasTolerance() }));
  return (
    <MapContainer
      center={MAP_CENTER}
      zoom={13}
      zoomControl={false}
      attributionControl
      preferCanvas
      renderer={renderer}
      className="absolute inset-0"
    >
      <TileLayer
        key={props.theme}
        url={TILE_URL[props.theme]}
        attribution={ATTRIBUTION}
        maxNativeZoom={TILE_MAX_NATIVE_ZOOM}
        maxZoom={TILE_MAX_ZOOM}
      />
      <TileLayer
        key={`labels-${props.theme}`}
        url={LABELS_URL[props.theme]}
        maxNativeZoom={TILE_MAX_NATIVE_ZOOM}
        maxZoom={TILE_MAX_ZOOM}
        zIndex={2}
      />
      <ZoomControl position="bottomright" />
      <MapContent {...props} />
    </MapContainer>
  );
});
