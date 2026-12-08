// Mapa base. Vectorial (MapLibre sobre teselas de OpenFreeMap, estilo en
// src/lib/basemap-style.ts): nítido a cualquier zoom y densidad de pantalla,
// con calles y barrios rotulados hasta el zoom 19. Va en el panel de teselas,
// bajo todo lo que dibuja el visor.
//
// Sin WebGL2 (navegadores viejos o con la aceleración apagada) o si el chunk
// de MapLibre no carga, queda el Gray Canvas de Esri en teselas: sin clave y
// con la misma estética, pero real solo hasta z16 (más cerca se sobreescala).
//
// La capa Tráfico (TomTom) se dibuja dentro del mapa vectorial: sin él no hay
// tráfico. Mientras se ve, la atribución lleva el aviso de TomTom, que sus
// términos piden no quitar.

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { TileLayer, useMap } from 'react-leaflet';
import type { Basemap } from '@/components/map/basemap-gl';
import type { Theme } from '@/types/transport';

export const MAP_MAX_ZOOM = 19;

// La URL de Esri lleva {z}/{y}/{x}: y antes que x.
const ESRI_URL = {
  light: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}',
  dark: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
};
const ESRI_LABELS_URL = {
  light:
    'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}',
  dark: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}',
};
const ESRI_MAX_NATIVE_ZOOM = 16;

// Atribución en dos partes: la corta siempre se ve; la larga se oculta por CSS
// en pantallas angostas para no partir en dos líneas el borde del mapa. El
// crédito completo de cada fuente está en "Fuentes de datos". El GTFS de DTPR
// no declara licencia: se cita la fuente sin atribuirle una.
const DATA_CREDIT = ' · GTFS Transapp y <a href="https://dtpr.gob.cl/">DTPR</a><span class="attr-long"> · itinerarios EFE</span>';
const ATTRIBUTION = {
  vector: `<a href="https://openfreemap.org/">OpenFreeMap</a> &copy; <a href="https://www.openmaptiles.org/">OpenMapTiles</a> &copy; <a href="https://www.openstreetmap.org/copyright">OSM</a>${DATA_CREDIT}`,
  raster: `&copy; <a href="https://www.openstreetmap.org/copyright">OSM</a> · <a href="https://www.esri.com/">Esri</a>, HERE, Garmin${DATA_CREDIT}`,
};
// El texto del aviso que da la Copyright API de TomTom ("© 1992 - <año> TomTom.").
const TRAFFIC_ATTRIBUTION = `Tráfico &copy; 1992-${new Date().getFullYear()} <a href="https://www.tomtom.com/">TomTom</a>`;

function supportsWebGL2(): boolean {
  try {
    return typeof WebGL2RenderingContext !== 'undefined' && document.createElement('canvas').getContext('webgl2') != null;
  } catch {
    return false;
  }
}

export function BasemapLayer({ theme, traffic }: { theme: Theme; traffic: boolean }) {
  const map = useMap();
  const [kind, setKind] = useState<'vector' | 'raster'>(() => (supportsWebGL2() ? 'vector' : 'raster'));
  const basemapRef = useRef<Basemap | null>(null);
  // Se leen al crear la capa (asíncrono); los cambios después van por setTheme y setTraffic.
  const themeRef = useRef(theme);
  const trafficRef = useRef(traffic);
  useLayoutEffect(() => {
    themeRef.current = theme;
    basemapRef.current?.setTheme(theme);
  }, [theme]);
  useLayoutEffect(() => {
    trafficRef.current = traffic;
    basemapRef.current?.setTraffic(traffic);
  }, [traffic]);

  useEffect(() => {
    if (kind !== 'vector') return undefined;
    let cancelled = false;
    import('@/components/map/basemap-gl')
      .then(({ addBasemap }) => {
        if (cancelled) return;
        const basemap = addBasemap(map, themeRef.current, trafficRef.current);
        if (basemap) basemapRef.current = basemap;
        else setKind('raster');
      })
      .catch(() => {
        if (!cancelled) setKind('raster');
      });
    return () => {
      cancelled = true;
      basemapRef.current?.remove();
      basemapRef.current = null;
    };
  }, [map, kind]);

  useEffect(() => {
    const control = map.attributionControl;
    if (!control) return undefined;
    control.addAttribution(ATTRIBUTION[kind]);
    return () => {
      control.removeAttribution(ATTRIBUTION[kind]);
    };
  }, [map, kind]);

  const showTraffic = traffic && kind === 'vector';
  useEffect(() => {
    const control = map.attributionControl;
    if (!control || !showTraffic) return undefined;
    control.addAttribution(TRAFFIC_ATTRIBUTION);
    return () => {
      control.removeAttribution(TRAFFIC_ATTRIBUTION);
    };
  }, [map, showTraffic]);

  // La hoja móvil y Capas se apoyan sobre la atribución (--sheet-bottom en
  // index.css). Cabe en una línea desde unos 320 px, pero en un teléfono
  // plegado o con otra letra se parte en dos: se mide en vez de suponerla.
  useEffect(() => {
    const container = map.attributionControl?.getContainer();
    if (!container) return undefined;
    const root = document.documentElement;
    const observer = new ResizeObserver(() => {
      root.style.setProperty('--map-attribution-block', `${container.offsetHeight}px`);
    });
    observer.observe(container);
    return () => {
      observer.disconnect();
      root.style.removeProperty('--map-attribution-block');
    };
  }, [map]);

  if (kind === 'vector') return null;
  return (
    <>
      <TileLayer key={theme} url={ESRI_URL[theme]} maxNativeZoom={ESRI_MAX_NATIVE_ZOOM} maxZoom={MAP_MAX_ZOOM} />
      <TileLayer
        key={`labels-${theme}`}
        url={ESRI_LABELS_URL[theme]}
        maxNativeZoom={ESRI_MAX_NATIVE_ZOOM}
        maxZoom={MAP_MAX_ZOOM}
        zIndex={2}
      />
    </>
  );
}
