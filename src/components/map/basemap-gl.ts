// La capa MapLibre dentro de Leaflet, en su propio chunk (maplibre-gl pesa
// ~1 MB): basemap-layer.tsx la importa al montar el mapa y mientras tanto se ve
// la tierra del fondo. Leaflet sigue mandando en gestos, zoom y capas: el mapa
// GL no es interactivo y solo copia el encuadre.
//
// El puente es propio y se mueve en el mismo evento y el mismo cuadro que los
// canvas de recorridos, paraderos y micros (live-zoom.ts), para que el fondo y
// lo de encima vayan juntos:
// - Mientras dura un zoom (pellizco, botones, flyTo) se redibuja en cada
//   cuadro, si el aparato alcanza (FramePace). Si no, se redibuja cada tanto y
//   entremedio se escala y traslada por CSS con la misma cuenta de los canvas.
// - Al arrastrar se mueve con el mapa y se redibuja cada PAN_RENDER_MS, para
//   llenar los bordes.
// - Cada dibujo es de una vez: se reubica el contenedor, se mueve la cámara y
//   MapLibre dibuja en el acto (redraw), todo en la misma tarea. El navegador
//   nunca pinta el contenedor nuevo con el dibujo viejo ni al revés.
// Con @maplibre/maplibre-gl-leaflet, que se usaba antes, la cámara GL saltaba
// en cada evento pero MapLibre dibujaba uno o más cuadros después, mientras
// las capas de Leaflet ya estaban escaladas: en el celular, al pellizcar, las
// líneas se corrían respecto de las calles (hasta ~20 px medidos) y volvían a
// su lugar al soltar.
//
// El worker de MapLibre se sirve como archivo aparte (?url): por defecto lo
// busca junto a su propio módulo, que tras el empaquetado ya no existe.
//
// La capa Tráfico (TomTom) es parte del estilo: prenderla, apagarla o cambiar
// de tema es un setStyle que MapLibre aplica por diferencia, sin volver a
// pedir el mapa base. Sus teselas se vuelven a pedir cada TRAFFIC_REFRESH_MS
// solo si la pestaña se ve; MapLibre deja las viejas hasta que llegan.
// Distancia al paradero y Áreas verdes entran igual: sus zonas son una fuente más del estilo.

import L from 'leaflet';
import { basemapPace } from '@/components/map/live-zoom';
import { Map as GlMap, setWorkerUrl, type VectorTileSource } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import type { FeatureCollection } from 'geojson';
import { basemapStyle, COVERAGE_SOURCE, GREENSPACE_SOURCE, TRAFFIC_SOURCE, type BasemapCoverage } from '@/lib/basemap-style';
import { trafficTilesUrl } from '@/lib/traffic-tiles';
import type { Theme } from '@/types/transport';

setWorkerUrl(workerUrl);

/**
 * Al arrastrar, el fondo se redibuja a lo más cada esto; entremedio se mueve
 * con el resto del mapa (le sobra un 10 % por lado). 200 ms es lo mismo que
 * espera Leaflet para pedir teselas al arrastrar.
 */
const PAN_RENDER_MS = 200;
/** Lo que sobra por lado, como el padding de L.Canvas. */
const PADDING = 0.1;
/** Con 3x el canvas pesa el doble que con 2x y en pantalla no se nota. */
const MAX_PIXEL_RATIO = 2;
/** Cada cuánto se revisa si toca renovar las teselas de tráfico (cambian cada TRAFFIC_REFRESH_MS). */
const TRAFFIC_CHECK_MS = 60_000;

/** Lo que usa esta capa de las tripas de L.Map (no está en los tipos públicos). */
interface MapInternals {
  _getNewPixelOrigin(center: L.LatLng, zoom: number): L.Point;
}

export interface Basemap {
  setTheme: (theme: Theme) => void;
  setTraffic: (on: boolean) => void;
  /** Distancia al paradero: sus zonas, o null con la capa apagada. */
  setCoverage: (coverage: BasemapCoverage | null) => void;
  /** Áreas verdes: sus polígonos, o null con la capa apagada. */
  setGreenspace: (areas: FeatureCollection | null) => void;
  remove: () => void;
}

function trafficTilesNow(): string {
  return trafficTilesUrl(window.location.origin, Date.now());
}

class BasemapGlLayer extends L.Layer {
  private theme: Theme;
  /** Plantilla de URL de las teselas de tráfico; null con la capa apagada. */
  private trafficTiles: string | null;
  private trafficTimer = 0;
  private coverage: BasemapCoverage | null = null;
  private greenspace: FeatureCollection | null = null;
  private container: HTMLDivElement | null = null;
  private gl: GlMap | null = null;
  /** Esquina superior izquierda del contenedor, en píxeles de mundo al zoom del último dibujo. */
  private drawnOrigin = L.point(0, 0);
  private drawnZoom = 0;
  private drawnSize = L.point(0, 0);
  private lastDraw = 0;
  private timer = 0;

  constructor(theme: Theme, traffic: boolean) {
    super();
    this.theme = theme;
    this.trafficTiles = traffic ? trafficTilesNow() : null;
  }

  get glMap(): GlMap | null {
    return this.gl;
  }

  onAdd(map: L.Map): this {
    const container = L.DomUtil.create('div', 'leaflet-gl-layer leaflet-zoom-animated', map.getPane('tilePane'));
    // Es fondo: el mapa accesible es el de Leaflet, no un segundo "Map" en inglés.
    container.setAttribute('aria-hidden', 'true');
    this.container = container;
    this.sizeContainer(map);
    const center = map.getCenter();
    try {
      this.gl = new GlMap({
        container,
        style: this.style(),
        center: [center.lng, center.lat],
        zoom: map.getZoom() - 1,
        pixelRatio: Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO),
        interactive: false,
        attributionControl: false,
        refreshExpiredTiles: false,
        // El tamaño lo pone draw(), en la misma tarea que la cámara.
        trackResize: false,
        // Leaflet ya acota el encuadre: MapLibre no debe corregirlo por su cuenta.
        transformConstrain: (lngLat, zoom) => ({ center: lngLat, zoom }),
      });
    } catch (error) {
      container.remove();
      this.container = null;
      throw error;
    }
    // Sin red o con una tesela rota queda la tierra de fondo: no hay nada que
    // avisar ni que ensuciar en la consola.
    this.gl.on('error', () => undefined);
    this.trafficTimer = window.setInterval(this.refreshTraffic, TRAFFIC_CHECK_MS);
    document.addEventListener('visibilitychange', this.refreshTraffic);
    this.draw();
    return this;
  }

  onRemove(): this {
    window.clearTimeout(this.timer);
    this.timer = 0;
    window.clearInterval(this.trafficTimer);
    this.trafficTimer = 0;
    document.removeEventListener('visibilitychange', this.refreshTraffic);
    this.gl?.remove();
    this.gl = null;
    this.container?.remove();
    this.container = null;
    return this;
  }

  getEvents(): Record<string, L.LeafletEventHandlerFn> {
    return {
      zoomstart: () => basemapPace.begin(performance.now()),
      move: this.onViewChange,
      zoom: this.onViewChange,
      // moveend llega tras zoomend y tras viewreset: un solo dibujo al final.
      moveend: this.draw,
      resize: this.draw,
    };
  }

  setTheme(theme: Theme): void {
    // Mismo origen de teselas en ambos temas: MapLibre solo cambia colores.
    this.theme = theme;
    this.gl?.setStyle(this.style());
  }

  setTraffic(on: boolean): void {
    if (on === (this.trafficTiles !== null)) return;
    this.trafficTiles = on ? trafficTilesNow() : null;
    this.gl?.setStyle(this.style());
  }

  setCoverage(coverage: BasemapCoverage | null): void {
    const before = this.coverage;
    if (before?.zones === coverage?.zones && before?.fromLevel === coverage?.fromLevel) return;
    this.coverage = coverage;
    this.restyleAreas();
  }

  setGreenspace(areas: FeatureCollection | null): void {
    if (this.greenspace === areas) return;
    this.greenspace = areas;
    this.restyleAreas();
  }

  /** Aplica el estilo y deja dicho en el contenedor qué capas de área lleva (lo leen los smokes). */
  private restyleAreas(): void {
    this.gl?.setStyle(this.style());
    const areas = [this.coverage && COVERAGE_SOURCE, this.greenspace && GREENSPACE_SOURCE].filter(Boolean).join(' ');
    this.container?.setAttribute('data-area-layers', areas);
  }

  private style() {
    return basemapStyle(this.theme, this.trafficTiles, this.coverage, this.greenspace);
  }

  /** Renueva las teselas de tráfico si cambió el período y la pestaña se ve. */
  private readonly refreshTraffic = () => {
    if (!this.trafficTiles || document.visibilityState !== 'visible') return;
    const next = trafficTilesNow();
    if (next === this.trafficTiles) return;
    this.trafficTiles = next;
    this.gl?.getSource<VectorTileSource>(TRAFFIC_SOURCE)?.setTiles([next]);
  };

  /** Un cuadro de zoom o de arrastre. */
  private readonly onViewChange = () => {
    const map = this._map;
    if (!map) return;
    const zooming = map.getZoom() !== this.drawnZoom;
    if (zooming && basemapPace.ready(performance.now())) {
      this.draw();
      return;
    }
    this.follow(map.getCenter(), map.getZoom());
    // Siempre en una tarea aparte: al cerrar un zoom llega moveend en la misma
    // tarea y dibuja una sola vez.
    if (!this.timer) {
      const now = performance.now();
      const wait = zooming ? basemapPace.wait(now) : Math.max(0, PAN_RENDER_MS - (now - this.lastDraw));
      this.timer = window.setTimeout(this.draw, wait);
    }
  };

  /** Escala y traslada el canvas ya dibujado para que calce con el encuadre (center, zoom). */
  private follow(center: L.LatLng, zoom: number): void {
    const map = this._map;
    if (!map || !this.container) return;
    const scale = map.getZoomScale(zoom, this.drawnZoom);
    const topLeft = this.drawnOrigin
      .multiplyBy(scale)
      .subtract((map as unknown as MapInternals)._getNewPixelOrigin(center, zoom));
    L.DomUtil.setTransform(this.container, topLeft, scale);
  }

  /** Reubica el contenedor, mueve la cámara y dibuja en el acto: el navegador pinta todo junto. */
  private readonly draw = () => {
    window.clearTimeout(this.timer);
    this.timer = 0;
    const map = this._map;
    const gl = this.gl;
    const container = this.container;
    if (!map || !gl || !container) return;
    const start = performance.now();
    this.lastDraw = start;
    const size = this.sizeContainer(map);
    const pad = size.subtract(map.getSize()).divideBy(2);
    const topLeft = map.containerPointToLayerPoint(pad.multiplyBy(-1)).round();
    L.DomUtil.setPosition(container, topLeft);
    // Al cerrar un zoom, el último cuadro ya lo dibujó como queda.
    const origin = topLeft.add(map.getPixelOrigin());
    if (map.getZoom() === this.drawnZoom && origin.equals(this.drawnOrigin) && size.equals(this.drawnSize)) return;
    if (!size.equals(this.drawnSize)) {
      this.drawnSize = size;
      gl.resize();
    }
    // El centro del contenedor, no el del mapa: así el redondeo de topLeft no corre el dibujo.
    const center = map.layerPointToLatLng(topLeft.add(size.divideBy(2)));
    const zoom = map.getZoom();
    gl.jumpTo({ center: [center.lng, center.lat], zoom: zoom - 1 });
    gl.redraw();
    this.drawnOrigin = origin;
    this.drawnZoom = zoom;
    basemapPace.drew(start, performance.now());
  };

  /** El contenedor cubre el mapa más PADDING por lado, en píxeles enteros. */
  private sizeContainer(map: L.Map): L.Point {
    const viewport = map.getSize();
    const pad = viewport.multiplyBy(PADDING).round();
    const size = viewport.add(pad.multiplyBy(2));
    if (this.container) {
      this.container.style.width = `${size.x}px`;
      this.container.style.height = `${size.y}px`;
    }
    return size;
  }
}

/** Agrega el mapa base al mapa de Leaflet; null si el navegador no pudo crear el contexto WebGL. */
export function addBasemap(map: L.Map, theme: Theme, traffic: boolean): Basemap | null {
  const layer = new BasemapGlLayer(theme, traffic);
  try {
    layer.addTo(map);
  } catch {
    return null;
  }
  let current = theme;
  return {
    setTheme(next) {
      if (next === current) return;
      current = next;
      layer.setTheme(next);
    },
    setTraffic(on) {
      layer.setTraffic(on);
    },
    setCoverage(coverage) {
      layer.setCoverage(coverage);
    },
    setGreenspace(areas) {
      layer.setGreenspace(areas);
    },
    remove() {
      map.removeLayer(layer);
    },
  };
}
