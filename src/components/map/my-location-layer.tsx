// "Mi ubicación" en el mapa: el botón sobre el zoom (abajo a la derecha, donde
// se busca en cualquier mapa) y el punto con su círculo de precisión. El estado
// vive en src/lib/my-location.ts; aquí solo se dibuja y se mueve el mapa.
//
// Seguir: con la primera posición de cada encendido el mapa vuela al punto
// (zoom 16 o más). Después, mientras se sigue, el mapa se mueve solo cuando el
// punto se acerca al borde de lo que se ve (no en cada posición: el mapa no
// tiembla y la navegación no se entera). Arrastrar el mapa deja de seguir;
// el botón vuelve a centrar. Fuera del Gran Concepción no se vuela: App avisa.

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { useMap } from 'react-leaflet';
import L from 'leaflet';
import { Loader2, Locate, LocateFixed, LocateOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tooltip } from '@/components/ui/tooltip';
import { centerOnPoint, coveredBySurface, fitInVisibleArea, pointInVisibleArea } from '@/components/map/map-cover';
import {
  getMyLocation,
  inGranConcepcion,
  MY_LOCATION_ERROR_TEXT,
  setMyLocationFollow,
  startMyLocation,
  stopMyLocation,
  subscribeMyLocation,
  type MyLocationState,
} from '@/lib/my-location';
import { getNearby } from '@/lib/nearby';
import { matchesMedia, REDUCED_MOTION_QUERY } from '@/lib/breakpoints';
import { cn } from '@/lib/utils';

const FIRST_FIX_ZOOM = 16;
/**
 * Encuadre del punto con sus paraderos cercanos: a zoom 16 como el primer
 * vuelo de siempre (se ven las micros que vienen), o 15 si los paraderos no
 * caben.
 */
const NEARBY_FIT_ZOOM = { min: 15, max: FIRST_FIX_ZOOM };
/** Los botones de abajo (leyenda, zoom) y la columna de la derecha, que no cuentan como tapados. */
const NEARBY_FIT_CONTROLS_PX = 48;
/** Desde 640 px la tarjeta "Cerca de ti" alarga la columna de arriba: se descuenta hasta el 60 % del mapa (en el teléfono va abajo, como hoja). */
const NEARBY_FIT_MAX_TOP = 0.6;
/** Mientras se sigue, el mapa se mueve si el punto sale del 60 % central de lo visible. */
const FOLLOW_INSET = 0.2;
const ACCURACY_STYLE: L.CircleMarkerOptions = {
  color: '#2563eb',
  weight: 1,
  opacity: 0.5,
  fillColor: '#2563eb',
  fillOpacity: 0.1,
  interactive: false,
};

function useMyLocationState(): MyLocationState {
  return useSyncExternalStore(subscribeMyLocation, getMyLocation, getMyLocation);
}

function reduceMotion(): boolean {
  return matchesMedia(REDUCED_MOTION_QUERY);
}

const DOT_ICON = L.divIcon({
  className: 'my-location-wrap',
  html: '<div class="my-location-heading" hidden></div><div class="my-location-dot"></div>',
  iconSize: [18, 18],
  iconAnchor: [9, 9],
});

/** El punto, el círculo de precisión y el seguimiento. */
function MyLocationMarker({ surfaceOpen }: { surfaceOpen: boolean }) {
  const map = useMap();
  const loc = useMyLocationState();
  const surfaceOpenRef = useRef(surfaceOpen);
  useEffect(() => {
    surfaceOpenRef.current = surfaceOpen;
  }, [surfaceOpen]);
  const layersRef = useRef<{ circle: L.Circle; marker: L.Marker } | null>(null);
  const flownSessionRef = useRef(0);

  useEffect(() => {
    const circle = L.circle([0, 0], { ...ACCURACY_STYLE, radius: 1 });
    const marker = L.marker([0, 0], { icon: DOT_ICON, interactive: false, keyboard: false, zIndexOffset: 1000 });
    layersRef.current = { circle, marker };
    // Arrastrar es mirar otra parte: deja de seguir (el zoom no).
    const onDragStart = () => setMyLocationFollow(false);
    map.on('dragstart', onDragStart);
    return () => {
      map.off('dragstart', onDragStart);
      circle.remove();
      marker.remove();
      layersRef.current = null;
    };
  }, [map]);

  const { fix, follow, session } = loc;
  useEffect(() => {
    const layers = layersRef.current;
    if (!layers) return;
    if (!fix) {
      layers.circle.remove();
      layers.marker.remove();
      return;
    }
    const latlng = L.latLng(fix.lat, fix.lng);
    layers.circle.setLatLng(latlng).setRadius(Math.max(fix.accuracy, 1));
    layers.marker.setLatLng(latlng);
    if (!map.hasLayer(layers.circle)) layers.circle.addTo(map);
    if (!map.hasLayer(layers.marker)) layers.marker.addTo(map);
    const heading = layers.marker.getElement()?.querySelector<HTMLElement>('.my-location-heading');
    if (heading) {
      heading.hidden = fix.heading == null;
      if (fix.heading != null) heading.style.transform = `rotate(${Math.round(fix.heading)}deg)`;
    }

    if (!follow || !inGranConcepcion(fix.lat, fix.lng)) return;
    const covered = coveredBySurface(map, surfaceOpenRef.current);
    if (flownSessionRef.current !== session) {
      flownSessionRef.current = session;
      // Con "Cerca de ti" a la vista (misma posición, mismo render), el primer
      // vuelo muestra el punto y sus paraderos: los pines no quedan fuera.
      const nearby = surfaceOpenRef.current ? null : getNearby();
      if (nearby && nearby.stops.length > 0) {
        const bounds = L.latLngBounds([latlng, ...nearby.stops.map(({ stop }) => L.latLng(stop.lat, stop.lng))]);
        const fitCovered = coveredBySurface(map, false, NEARBY_FIT_MAX_TOP);
        fitCovered.right += NEARBY_FIT_CONTROLS_PX;
        fitCovered.bottom += NEARBY_FIT_CONTROLS_PX;
        fitInVisibleArea(map, bounds, fitCovered, NEARBY_FIT_ZOOM.min, NEARBY_FIT_ZOOM.max, reduceMotion());
      } else {
        centerOnPoint(map, fix.lat, fix.lng, Math.max(map.getZoom(), FIRST_FIX_ZOOM), covered, reduceMotion());
      }
    } else if (!pointInVisibleArea(map, map.latLngToContainerPoint(latlng), covered, FOLLOW_INSET)) {
      centerOnPoint(map, fix.lat, fix.lng, map.getZoom(), covered, reduceMotion());
    }
  }, [map, fix, follow, session]);

  return null;
}

// 42 px con el borde, como los bloques del riel y el zoom de abajo.
const BTN_CLASS =
  'surface-control pointer-events-auto size-[42px] rounded-lg p-0 text-foreground md:size-[42px] [&_svg]:size-[18px]';
const BTN_ON = 'border-foreground bg-foreground text-background hover:bg-foreground/90 hover:text-background';

function LocateButton({ surfaceOpen }: { surfaceOpen: boolean }) {
  const map = useMap();
  const loc = useMyLocationState();
  const following = loc.status === 'on' && loc.follow;
  const label =
    loc.status === 'locating'
      ? 'Buscando tu ubicación… (toca para cancelar)'
      : loc.status === 'on'
        ? following
          ? 'Dejar de mostrar mi ubicación'
          : 'Centrar en mi ubicación'
        : 'Mostrar mi ubicación';
  const hint =
    loc.status === 'error' && loc.error
      ? `${MY_LOCATION_ERROR_TEXT[loc.error]}. Toca para reintentar.`
      : `${label} · no sale de este dispositivo`;

  const onClick = () => {
    if (loc.status === 'off' || loc.status === 'error') {
      startMyLocation(true);
    } else if (loc.status === 'locating' || following) {
      stopMyLocation();
    } else if (loc.fix) {
      setMyLocationFollow(true);
      if (inGranConcepcion(loc.fix.lat, loc.fix.lng)) {
        centerOnPoint(
          map,
          loc.fix.lat,
          loc.fix.lng,
          Math.max(map.getZoom(), FIRST_FIX_ZOOM),
          coveredBySurface(map, surfaceOpen),
          reduceMotion(),
        );
      }
    }
  };

  const Icon = loc.status === 'locating' ? Loader2 : loc.status === 'error' ? LocateOff : loc.status === 'on' ? LocateFixed : Locate;
  return (
    <Tooltip content={hint} side="left">
      <Button
        type="button"
        variant="ghost"
        size="icon"
        onClick={onClick}
        aria-label={label}
        aria-pressed={loc.status === 'on' || loc.status === 'locating'}
        data-my-location={loc.status}
        className={cn(BTN_CLASS, following && BTN_ON)}
      >
        <Icon className={cn(loc.status === 'locating' && 'animate-spin', loc.status === 'error' && 'text-stale')} />
      </Button>
    </Tooltip>
  );
}

/** Control de Leaflet abajo a la derecha (sobre el zoom, que se agrega antes) con el botón en un portal. */
function LocateControl({ surfaceOpen }: { surfaceOpen: boolean }) {
  const map = useMap();
  const [container, setContainer] = useState<HTMLElement | null>(null);
  useEffect(() => {
    const control = new L.Control({ position: 'bottomright' });
    control.onAdd = () => {
      const div = L.DomUtil.create('div', 'leaflet-control my-location-control');
      L.DomEvent.disableClickPropagation(div);
      L.DomEvent.disableScrollPropagation(div);
      return div;
    };
    control.addTo(map);
    setContainer(control.getContainer() ?? null);
    return () => {
      control.remove();
      setContainer(null);
    };
  }, [map]);
  return container ? createPortal(<LocateButton surfaceOpen={surfaceOpen} />, container) : null;
}

export function MyLocationLayer({ surfaceOpen }: { surfaceOpen: boolean }) {
  return (
    <>
      <LocateControl surfaceOpen={surfaceOpen} />
      <MyLocationMarker surfaceOpen={surfaceOpen} />
    </>
  );
}
