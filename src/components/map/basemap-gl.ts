// La capa MapLibre dentro de Leaflet, en su propio chunk (maplibre-gl pesa
// ~1 MB): basemap-layer.tsx la importa al montar el mapa y mientras tanto se ve
// la tierra del fondo. Leaflet sigue mandando en gestos, zoom y capas: el mapa
// GL no es interactivo y solo copia el encuadre (@maplibre/maplibre-gl-leaflet).
//
// El worker de MapLibre se sirve como archivo aparte (?url): por defecto lo
// busca junto a su propio módulo, que tras el empaquetado ya no existe.

import type L from 'leaflet';
import { setWorkerUrl, type Map as GlMap } from 'maplibre-gl';
import { MaplibreGL } from '@maplibre/maplibre-gl-leaflet';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { basemapStyle } from '@/lib/basemap-style';
import type { Theme } from '@/types/transport';

setWorkerUrl(workerUrl);

/**
 * Al arrastrar, el mapa GL se redibuja cada tanto y entremedio se mueve con el
 * resto del mapa (le sobra un 10 % por lado). 200 ms es lo mismo que espera
 * Leaflet para pedir teselas al arrastrar; redibujar cada 32 ms (lo que trae el
 * puente) cuesta un cuadro de canvas WebGL completo cada vez.
 */
const PAN_UPDATE_MS = 200;
/** Con 3x el canvas pesa el doble que con 2x y en pantalla no se nota. */
const MAX_PIXEL_RATIO = 2;

export interface Basemap {
  setTheme: (theme: Theme) => void;
  remove: () => void;
}

/** Agrega el mapa base al mapa de Leaflet; null si el navegador no pudo crear el contexto WebGL. */
export function addBasemap(map: L.Map, theme: Theme): Basemap | null {
  // updateInterval es del puente y sus tipos no lo declaran: va como objeto aparte.
  const options = {
    style: basemapStyle(theme),
    pixelRatio: Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO),
    attributionControl: false as const,
    refreshExpiredTiles: false,
    updateInterval: PAN_UPDATE_MS,
  };
  const layer = new MaplibreGL(options);
  try {
    layer.addTo(map);
  } catch {
    // onAdd ya colgó el contenedor del panel antes de fallar al crear el mapa GL.
    layer.getContainer()?.remove();
    return null;
  }
  // Es fondo: el mapa accesible es el de Leaflet, no un segundo "Map" en inglés.
  layer.getContainer().setAttribute('aria-hidden', 'true');
  const gl: GlMap = layer.getMaplibreMap();
  // Sin red o con una tesela rota queda la tierra de fondo: no hay nada que
  // avisar ni que ensuciar en la consola.
  gl.on('error', () => undefined);
  let current = theme;
  return {
    setTheme(next) {
      if (next === current) return;
      current = next;
      // Mismo origen de teselas en ambos temas: MapLibre solo cambia colores.
      gl.setStyle(basemapStyle(next));
    },
    remove() {
      map.removeLayer(layer);
    },
  };
}
