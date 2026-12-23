// Mapa del visor. Todo lo que es vector (trazados y paradas de recorrido,
// paraderos, cobertura, ciclovías, áreas verdes, educación) va en el único
// canvas del mapa (preferCanvas con un solo `renderer`, creado una vez): un
// solo canvas recibe los clics, así que tocar una línea funciona aunque se
// hayan encendido otras capas antes. Ese canvas acepta el toque a 8 px de la
// línea con puntero grueso (dedo) y a 3 px con mouse; se decide con
// `(pointer: coarse)` y no con L.Browser.touch, que es verdadero en todo
// navegador de escritorio con PointerEvent. Las micros van en su propio
// canvas sin eventos (vehicle-canvas-layer.ts) y quedan pocos marcadores DOM
// (map-markers.tsx). Colores y formas por tema:
// vehicle-symbol.ts, map-paint.ts y map-theme.ts.
// Bajo todo va el mapa base vectorial, en su propio canvas WebGL sin eventos
// (map/basemap-layer.tsx).
//
// El zoom se dibuja cuadro a cuadro, con dedos, botones o rueda (map/live-zoom.ts).
// Zoom, encuadre y gestos no pasan por React: las capas escuchan a Leaflet y
// el encuadre se publica en map-viewport.ts. El componente está envuelto en
// memo y los callbacks se leen desde un ref, así una identidad nueva de un
// callback nunca rearma capas.

import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { MapContainer, useMap, ZoomControl } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { CONCE_CENTER, useRoutesVersion } from '@/data/routes';
import { CoverageLayer } from '@/components/coverage-layer';
import { CyclewaysLayer } from '@/components/cycleways-layer';
import { FeriasLayer } from '@/components/ferias-layer';
import { FutureProjectsLayer } from '@/components/future-projects-layer';
import { GreenspaceLayer } from '@/components/greenspace-layer';
import { HealthLayer } from '@/components/health-layer';
import { InterurbanCorridorsLayer } from '@/components/interurban-corridors-layer';
import { ParaderosLayer } from '@/components/paraderos-layer';
import { RechargeLayer } from '@/components/recharge-layer';
import { RuralServicesLayer } from '@/components/rural-services-layer';
import { SchoolsLayer } from '@/components/schools-layer';
import { SpeedsLayer } from '@/components/speeds-layer';
import { hitCanvas } from '@/components/map/canvas-hit';
import { installLiveZoom } from '@/components/map/live-zoom';
import { MapMarkers, NearbyStopPins, type MapActions } from '@/components/map/map-markers';
import { RouteNetworkLayer } from '@/components/map/route-network-layer';
import { VehicleCanvasLayer } from '@/components/map/vehicle-canvas-layer';
import { BasemapLayer, MAP_MAX_ZOOM } from '@/components/map/basemap-layer';
import { attachMapInteraction, type MapInteraction } from '@/components/map/map-interaction';
import { centerOnPoint, coveredByRail, coveredBySurface } from '@/components/map/map-cover';
import { attachKeepInView, revealOpenGlobe, type KeepInView } from '@/components/map/keep-in-view';
import { isRequestedVehicle, subscribeVehicleFocus } from '@/realtime/vehicle-focus';
import { MyLocationLayer } from '@/components/map/my-location-layer';
import { tacoView } from '@/lib/anomalies';
import { matchesMedia, REDUCED_MOTION_QUERY } from '@/lib/breakpoints';
import { AnomalyLayer } from '@/components/map/anomaly-layer';
import { DetourLayer } from '@/components/map/detour-layer';
import { JourneyLayer } from '@/components/map/journey-layer';
import { LineEndsLayer } from '@/components/map/line-ends-layer';
import { setMapViewport } from '@/lib/map-viewport';
import { selectionKey } from '@/lib/view-state';
import type { Approach } from '@/lib/nearby-approach';
import type { ConceMapProps, MapFocus, VehicleFeed } from '@/types/ui-contracts';
import type { FlyToToken, Theme } from '@/types/transport';

const MAP_CENTER: L.LatLngTuple = [CONCE_CENTER.lat, CONCE_CENTER.lng];
// Más lejos que esto ya no se ve el Gran Concepción, sino la región entera.
const MAP_MIN_ZOOM = 8;
// Zoom en cuartos de nivel: el pellizco y el trackpad quedan donde se sueltan
// en vez de saltar al entero más cercano, y el encuadre de un recorrido calza
// más justo. Con el mapa base vectorial se ve nítido a cualquier zoom. Los
// botones y el teclado siguen avanzando un nivel entero.
const MAP_ZOOM_SNAP = 0.25;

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
    const reduceMotion = matchesMedia(REDUCED_MOTION_QUERY);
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
        // En el teléfono queda poco mapa a la vista: un margen más angosto (lo
        // justo para un pin) deja el recorrido o el viaje bastante más grande.
        const pad = size.x < 640 ? 32 : 60;
        const padding = {
          paddingTopLeft: L.point(pad + covered.left, pad + covered.top),
          // Los botones del mapa también tapan: en el teléfono no los cubre la hoja.
          paddingBottomRight: L.point(pad + Math.max(covered.right, coveredByRail(map)), pad + covered.bottom),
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

// Lo elegido con un toque o clic en el mapa no queda bajo su ficha
// (keep-in-view.ts). Desde una lista o un enlace la selección llega con un
// vuelo, que ya la encuadra.
function KeepSelectionInView({ selection, flyTo }: { selection: ConceMapProps['selection']; flyTo: FlyToToken | null }) {
  const map = useMap();
  const keeper = useRef<KeepInView | null>(null);
  useEffect(() => {
    const attached = attachKeepInView(map, () => matchesMedia(REDUCED_MOTION_QUERY));
    keeper.current = attached;
    return () => {
      attached.detach();
      keeper.current = null;
    };
  }, [map]);
  // Otra micro de la misma línea en el otro sentido también cambia la ficha.
  const key = selection?.kind === 'route' ? `${selectionKey(selection)}:${selection.dir ?? ''}` : selectionKey(selection);
  const flyKey = flyTo?.key ?? null;
  const last = useRef({ key, flyKey });
  useEffect(() => {
    const prev = last.current;
    last.current = { key, flyKey };
    if (key === null || key === prev.key || flyKey !== prev.flyKey) return;
    keeper.current?.selected();
  }, [key, flyKey]);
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

/**
 * Publica el encuadre en map-viewport.ts (fuera de React) al cargar y tras
 * cada movimiento o zoom. El zoom queda además en `data-zoom` del contenedor
 * para los smokes: con el mapa base vectorial ninguna tesela lo dice.
 */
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
      map.getContainer().dataset.zoom = String(map.getZoom());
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

/** Zoom mínimo al ir a una micro desde la ficha: el de una calle, donde se ve su insignia. */
const FOCUS_ZOOM = 16;
const FOCUS_RETRIES = 10;
const FOCUS_RETRY_MS = 200;
/**
 * Lo que llega a medir el globo de una micro («GPS hace 10 s · estimada ~100 m
 * adelante»): recién abierto puede ser más angosto y crecer con el dato
 * siguiente, y no debe quedar bajo el panel.
 */
const VEHICLE_GLOBE_MAX_PX = 260;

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
      drawnVehicle: (id) => layer.drawnVehicle(id),
      onSelectVehicle: (vehicle) =>
        actions.current.onSelect({ kind: 'vehicle', routeId: vehicle.routeId, directionId: vehicle.directionId }),
    });
    layer.onDrawn = interaction.followVehicleTooltip;
    interactionRef.current = interaction;
    // Una llegada tocada en la ficha del paradero: el mapa va a esa micro y abre
    // su globo. Recién cambiado a GPS, la micro puede tardar en llegar a la
    // capa: se espera un poco y, si no aparece, se va a su último GPS. Al
    // terminar el vuelo, el globo entero queda a la vista (keep-in-view.ts).
    let retry: ReturnType<typeof setTimeout> | null = null;
    let afterFlight: (() => void) | null = null;
    const stopFocus = () => {
      if (retry) clearTimeout(retry);
      retry = null;
      if (afterFlight) map.off('moveend', afterFlight);
      afterFlight = null;
    };
    // Quien toma el mapa (arrastre, rueda) gana: no se le corre al terminar.
    const container = map.getContainer();
    container.addEventListener('pointerdown', stopFocus, true);
    container.addEventListener('wheel', stopFocus, { capture: true, passive: true });
    const unsubscribeFocus = subscribeVehicleFocus((request) => {
      stopFocus();
      let tries = 0;
      const attempt = () => {
        retry = null;
        const vehicle = layer.findVehicle((candidate) => isRequestedVehicle(candidate, request));
        if (!vehicle && tries < FOCUS_RETRIES) {
          tries += 1;
          retry = setTimeout(attempt, FOCUS_RETRY_MS);
          return;
        }
        const at = vehicle ?? request;
        // Destacada hasta que su globo se cierre: su línea puede no estar en tu mapa.
        if (vehicle && interaction.showVehicle(vehicle, request.touch, () => layer.setSpotlight(null))) {
          layer.setSpotlight(vehicle.id);
        }
        const reduceMotion = matchesMedia(REDUCED_MOTION_QUERY);
        const done = () => {
          map.off('moveend', done);
          afterFlight = null;
          // Un cuadro después: sin animación, el globo todavía no se reubicó.
          requestAnimationFrame(() => revealOpenGlobe(map, reduceMotion, VEHICLE_GLOBE_MAX_PX));
        };
        afterFlight = done;
        // Sin animación, setView termina (moveend) antes de volver.
        map.on('moveend', done);
        const zoom = Math.max(map.getZoom(), FOCUS_ZOOM);
        centerOnPoint(map, at.lat, at.lng, zoom, coveredBySurface(map, true), reduceMotion);
      };
      attempt();
    });
    return () => {
      unsubscribeFocus();
      stopFocus();
      container.removeEventListener('pointerdown', stopFocus, true);
      container.removeEventListener('wheel', stopFocus, true);
      layer.onDrawn = null;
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

/** El zoom animado, cuadro a cuadro (live-zoom.ts); sin animación para quien pidió menos movimiento. */
function LiveZoom() {
  const map = useMap();
  useLayoutEffect(() => installLiveZoom(map, () => matchesMedia(REDUCED_MOTION_QUERY)), [map]);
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
    detourView,
  } = props;
  const actions = useRef<MapActions>({ pick, onPick: props.onPick, onSelect: props.onSelect });
  useLayoutEffect(() => {
    actions.current = { pick, onPick: props.onPick, onSelect: props.onSelect };
  }, [pick, props.onPick, props.onSelect]);
  const plannerPoints = useMemo(
    () => ({ a: planner.a, b: planner.b, midpoint: planner.midpoint }),
    [planner.a, planner.b, planner.midpoint],
  );
  // Los tacos fuera de lo común: con la capa de velocidad, todos; si no, los de lo que se mira.
  const tacoMapView = useMemo(() => tacoView(detourView, layers.speeds), [detourView, layers.speeds]);
  const selectedStopId = selection?.kind === 'stop' ? selection.id : null;
  const selectedCorridorId = selection?.kind === 'corridor' ? selection.id : null;
  const selectedProjectId = selection?.kind === 'project' ? selection.id : null;
  const selectedRuralCode = selection?.kind === 'rural' ? selection.id : null;

  return (
    <>
      <LiveZoom />
      <MapViewportSync />
      <MapAutoResize />
      <FlyToOnToken token={flyTo} surfaceOpen={surfaceOpen} />
      <KeepSelectionInView selection={selection} flyTo={flyTo} />
      <CoverageLayer
        enabled={layers.coverage}
        threshold={layers.coverageThreshold}
        retryKey={layerRetryKeys.coverage}
        loadStatus={layerLoad.coverage}
      />
      <GreenspaceLayer enabled={layers.greenspace} retryKey={layerRetryKeys.greenspace} loadStatus={layerLoad.greenspace} />
      <CyclewaysLayer enabled={layers.cycleways} retryKey={layerRetryKeys.cycleways} loadStatus={layerLoad.cycleways} />
      <SpeedsLayer enabled={layers.speeds} retryKey={layerRetryKeys.speeds} loadStatus={layerLoad.speeds} />
      <SchoolsLayer enabled={layers.schools} retryKey={layerRetryKeys.schools} loadStatus={layerLoad.schools} actions={actions} />
      <HealthLayer enabled={layers.health} retryKey={layerRetryKeys.health} loadStatus={layerLoad.health} actions={actions} />
      <FutureProjectsLayer
        enabled={layers.future}
        selectedId={selectedProjectId}
        retryKey={layerRetryKeys.future}
        loadStatus={layerLoad.future}
        actions={actions}
      />
      <RuralServicesLayer
        enabled={layers.rural}
        selectedCode={selectedRuralCode}
        retryKey={layerRetryKeys.rural}
        loadStatus={layerLoad.rural}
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
      <InterurbanCorridorsLayer
        enabled={layers.corridors}
        selectedId={selectedCorridorId}
        retryKey={layerRetryKeys.corridors}
        loadStatus={layerLoad.corridors}
        actions={actions}
      />
      <RechargeLayer
        enabled={layers.recharge}
        theme={theme}
        retryKey={layerRetryKeys.recharge}
        loadStatus={layerLoad.recharge}
        actions={actions}
      />
      <FeriasLayer enabled={layers.ferias} retryKey={layerRetryKeys.ferias} loadStatus={layerLoad.ferias} actions={actions} />
      <AnomalyLayer view={tacoMapView} theme={theme} />
      <DetourLayer view={detourView} theme={theme} />
      <JourneyLayer journey={planner.journey} walkPaths={planner.walkPaths} a={planner.a} b={planner.b} theme={theme} />
      <LineEndsLayer focus={focus} theme={theme} surfaceOpen={surfaceOpen} />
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

// En línea y no con clases: al iniciar, Leaflet le pone position: relative al
// contenedor si no lo ve absolute (_initLayout), y si la hoja de estilos aún no
// se aplicó (pasó en WebKit) el mapa queda con alto 0 dentro de <main>.
const MAP_BOX = { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 } as const;

export const ConceMap = memo(function ConceMap(props: ConceMapProps) {
  // Lo dibujado bajo el dedo gana sobre lo de más arriba (canvas-hit.ts).
  const [renderer] = useState(() => hitCanvas({ tolerance: canvasTolerance() }));
  return (
    <MapContainer
      center={MAP_CENTER}
      zoom={13}
      minZoom={MAP_MIN_ZOOM}
      maxZoom={MAP_MAX_ZOOM}
      zoomSnap={MAP_ZOOM_SNAP}
      zoomControl={false}
      attributionControl={false}
      preferCanvas
      renderer={renderer}
      style={MAP_BOX}
    >
      <BasemapLayer theme={props.theme} traffic={props.layers.traffic}>
        <MapContent {...props} />
      </BasemapLayer>
      <ZoomControl position="bottomright" zoomInTitle="Acercar el mapa" zoomOutTitle="Alejar el mapa" />
    </MapContainer>
  );
});
