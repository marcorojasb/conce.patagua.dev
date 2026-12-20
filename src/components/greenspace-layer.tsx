// Parques, jardines, plazas, bosques y reservas (OSM): ~2.100 polígonos
// rellenos dentro del mapa base (la fuente `greenspace` de su estilo,
// src/lib/basemap-style.ts), sobre la tierra y bajo el agua, las calles y los
// rótulos: un parque se ve como en un plano, con sus calles y su nombre
// encima. Dos tonos y sin borde: parques, plazas y jardines más marcados;
// bosques y reservas, que son grandes, más suaves.
//
// Sin WebGL2, o con uno dibujado por software, no entran en el mapa base (ver
// useBasemap) y las áreas van en un canvas propio encima (panel
// greenspacePane), con los vértices empaquetados en Mercator normalizada
// (packed-polygons.ts): pasarlos a píxeles es una multiplicación al terminar
// cada movimiento o zoom.
//
// Nada de esto recibe eventos, así que nunca tapa los clics de líneas y
// paraderos. El nombre del área se muestra con el tooltip compartido al pasar
// el puntero, solo si no hay otra capa interactiva debajo (un trazado o una
// ciclovía mandan). El dataset se descarga recién la primera vez que se
// enciende la capa.

import { useEffect, useState } from 'react';
import { useMap } from 'react-leaflet';
import L from 'leaflet';
import type { FeatureCollection } from 'geojson';
import type { GreenKind, GreenSpace } from '@/data/greenspace.generated';
import type { LayerStatusControls } from '@/lib/layer-load-status';
import { useBasemap } from '@/components/map/basemap-layer';
import { leaveMapTooltip, mapTouchActive, showMapTooltip } from '@/components/map/map-tooltip';
import {
  mercatorU,
  mercatorV,
  packPolygons,
  polygonAt,
  polygonGrid,
  type PackedPolygons,
  type PolygonGrid,
} from '@/components/map/packed-polygons';
import { useCurrentTheme } from '@/hooks/use-theme';
import { MAP_THEME } from '@/lib/map-theme';
import type { Theme } from '@/types/transport';

const GREENSPACE_PANE = 'greenspacePane';
// Sobre la cobertura (350) y debajo de trazados y ciclovías (overlayPane, 400).
const GREENSPACE_PANE_Z = '360';
/** Encima del mapa base el relleno deja ver sus calles. */
const CANVAS_OPACITY = 0.8;
/** Vértices a menos de esto (px) del anterior no se dibujan: lejos, un parque son pocos píxeles. */
const MIN_STEP_PX = 0.75;

const WOODLAND_KINDS: ReadonlySet<GreenKind> = new Set(['forest', 'nature_reserve']);

const KIND_LABEL: Record<GreenKind, string> = {
  park: 'Parque',
  garden: 'Jardín',
  plaza: 'Plaza',
  forest: 'Bosque',
  nature_reserve: 'Reserva natural',
};

interface GreenData {
  items: readonly GreenSpace[];
  packed: PackedPolygons;
  grid: PolygonGrid;
  /** Bosques y reservas primero: un parque dentro de un bosque se pinta encima. */
  order: number[];
}

/** Las áreas como las pide el estilo del mapa base; se arman la primera vez que entran en él. */
let geojsonCache: FeatureCollection | null = null;
function greenspaceGeojson(data: GreenData): FeatureCollection {
  geojsonCache ??= {
    type: 'FeatureCollection',
    features: data.order.map((i) => ({
      type: 'Feature',
      properties: { woodland: WOODLAND_KINDS.has(data.items[i].kind) },
      geometry: { type: 'Polygon', coordinates: [data.items[i].ring.map(([lat, lng]) => [lng, lat])] },
    })),
  };
  return geojsonCache;
}

let dataPromise: Promise<GreenData> | null = null;
let dataCache: GreenData | null = null;
function loadGreenspace(): Promise<GreenData> {
  dataPromise ??= import('@/data/greenspace.generated').then((mod) => {
    const items = mod.GREEN_SPACES;
    const packed = packPolygons(items.map((g) => g.ring));
    const order = items.map((_, i) => i).sort((a, b) => Number(WOODLAND_KINDS.has(items[b].kind)) - Number(WOODLAND_KINDS.has(items[a].kind)));
    dataCache = { items, packed, grid: polygonGrid(packed), order };
    return dataCache;
  });
  return dataPromise;
}

/** Lo que usa esta capa de las tripas de L.Canvas (no está en los tipos públicos). */
interface CanvasInternals {
  _map?: L.Map;
  _ctx?: CanvasRenderingContext2D;
  _container?: HTMLCanvasElement;
  _bounds?: L.Bounds;
}

/** Las áreas encima del mapa base, donde no entran en él. */
class GreenspaceCanvas extends L.Canvas {
  constructor(
    private readonly data: GreenData,
    private readonly theme: Theme,
  ) {
    super({ pane: GREENSPACE_PANE, padding: 0.1 });
  }

  private get internals(): CanvasInternals {
    return this as unknown as CanvasInternals;
  }

  onAdd(map: L.Map): this {
    const pane = map.getPane(GREENSPACE_PANE) ?? map.createPane(GREENSPACE_PANE);
    pane.style.zIndex = GREENSPACE_PANE_Z;
    pane.style.pointerEvents = 'none';
    super.onAdd(map);
    const canvas = this.internals._container;
    if (canvas) {
      canvas.style.pointerEvents = 'none';
      canvas.style.opacity = String(CANVAS_OPACITY);
    }
    return this;
  }

  /** Leaflet llama a _draw al terminar cada movimiento o zoom (el canvas ya quedó limpio y en su lugar). */
  _draw(): void {
    const { _map: map, _ctx: ctx, _container: canvas, _bounds: bounds } = this.internals;
    if (!map || !ctx || !canvas || !bounds) return;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.restore();

    const scale = map.options.crs?.scale(map.getZoom()) ?? 256 * 2 ** map.getZoom();
    const origin = map.getPixelOrigin();
    // Lo que cubre el canvas, en Mercator normalizada.
    const minU = (bounds.min!.x + origin.x) / scale;
    const minV = (bounds.min!.y + origin.y) / scale;
    const maxU = (bounds.max!.x + origin.x) / scale;
    const maxV = (bounds.max!.y + origin.y) / scale;
    const { coords, starts, boxes } = this.data.packed;
    const colors = MAP_THEME[this.theme];

    for (const i of this.data.order) {
      if (boxes[i * 4] > maxU || boxes[i * 4 + 2] < minU || boxes[i * 4 + 1] > maxV || boxes[i * 4 + 3] < minV) continue;
      ctx.fillStyle = WOODLAND_KINDS.has(this.data.items[i].kind) ? colors.woodland : colors.park;
      ctx.beginPath();
      let lastX = NaN;
      let lastY = NaN;
      for (let k = starts[i]; k < starts[i + 1]; k++) {
        const x = coords[k * 2] * scale - origin.x;
        const y = coords[k * 2 + 1] * scale - origin.y;
        if (k === starts[i]) ctx.moveTo(x, y);
        else if (Math.abs(x - lastX) >= MIN_STEP_PX || Math.abs(y - lastY) >= MIN_STEP_PX) ctx.lineTo(x, y);
        else continue;
        lastX = x;
        lastY = y;
      }
      ctx.closePath();
      ctx.fill();
    }
  }
}

/**
 * El globo con el nombre del área bajo el puntero. No dibuja nada: es una
 * capa del mapa para que lo que esté mirando el mapa (las pruebas de toques)
 * pueda preguntarle con `areaAt` si en un punto hay un área verde.
 */
class GreenspaceHover extends L.Layer {
  private hoverFrame = 0;
  private lastMove: L.LeafletMouseEvent | null = null;
  private showing = false;

  constructor(private readonly data: GreenData) {
    super();
  }

  onAdd(map: L.Map): this {
    map.on('mousemove', this.onMove);
    map.on('mouseout', this.onOut);
    map.on('click', this.onClick);
    return this;
  }

  onRemove(map: L.Map): this {
    map.off('mousemove', this.onMove);
    map.off('mouseout', this.onOut);
    map.off('click', this.onClick);
    if (this.hoverFrame) cancelAnimationFrame(this.hoverFrame);
    this.lastMove = null;
    if (this.showing) leaveMapTooltip(map, 'feature');
    this.showing = false;
    return this;
  }

  /** El área verde que hay en ese punto, o −1. */
  areaAt(latlng: L.LatLng): number {
    return polygonAt(this.data.packed, this.data.grid, mercatorU(latlng.lng), mercatorV(latlng.lat));
  }

  private readonly onMove = (e: L.LeafletMouseEvent) => {
    this.lastMove = e;
    if (!this.hoverFrame) this.hoverFrame = requestAnimationFrame(this.hover);
  };

  // Con el dedo, el clic del toque vuelve a buscar el área: el globo de otra
  // cosa (una micro) tapaba el del mouseover emulado y el clic lo cerró.
  private readonly onClick = (e: L.LeafletMouseEvent) => {
    if (!mapTouchActive(this._map)) return;
    this.lastMove = e;
    this.hover();
  };

  private readonly onOut = () => {
    this.lastMove = null;
    if (this.showing) leaveMapTooltip(this._map, 'feature');
    this.showing = false;
  };

  private readonly hover = () => {
    this.hoverFrame = 0;
    const e = this.lastMove;
    const map = this._map;
    if (!e || !map) return;
    const target = e.originalEvent.target;
    // Un trazado, paradero o ciclovía bajo el puntero (el canvas compartido lo
    // marca como interactivo) o un marcador: su tooltip manda.
    if (
      target instanceof Element &&
      (target.classList.contains('leaflet-interactive') || target.closest('.leaflet-marker-pane, .leaflet-control-container'))
    ) {
      this.showing = false;
      return;
    }
    const i = this.areaAt(e.latlng);
    if (i < 0) {
      if (this.showing) leaveMapTooltip(map, 'feature');
      this.showing = false;
      return;
    }
    const g = this.data.items[i];
    const hectares = `${(g.areaM2 / 10_000).toFixed(1).replace('.', ',')} ha`;
    const primary = g.name ?? KIND_LABEL[g.kind];
    const secondary = g.name ? `${KIND_LABEL[g.kind]} · ${hectares}` : hectares;
    showMapTooltip(map, e.latlng, { primary, secondary });
    this.showing = true;
  };
}

interface Props {
  enabled: boolean;
  retryKey: number;
  loadStatus: LayerStatusControls;
}

export function GreenspaceLayer({ enabled, retryKey, loadStatus }: Props) {
  const map = useMap();
  const theme = useCurrentTheme();
  const basemap = useBasemap();
  const [data, setData] = useState<GreenData | null>(dataCache);

  useEffect(() => {
    if (!enabled) return undefined;
    if (data) {
      loadStatus.succeed();
      return undefined;
    }
    let cancelled = false;
    loadStatus.start();
    loadGreenspace().then(
      (loaded) => {
        if (!cancelled) setData(loaded);
      },
      (err: unknown) => {
        dataPromise = null;
        if (!cancelled) loadStatus.fail(err, 'No se pudo cargar áreas verdes');
      },
    );
    return () => {
      cancelled = true;
    };
  }, [enabled, data, loadStatus, retryKey]);

  useEffect(() => {
    if (!enabled || !data) return undefined;
    const hover = new GreenspaceHover(data).addTo(map);
    return () => {
      hover.remove();
    };
  }, [enabled, data, map]);

  // Dentro del mapa base: su estilo lleva las áreas mientras la capa esté encendida.
  useEffect(() => {
    basemap?.setGreenspace(enabled && data ? greenspaceGeojson(data) : null);
  }, [basemap, enabled, data]);
  useEffect(() => {
    if (!basemap) return undefined;
    return () => basemap.setGreenspace(null);
  }, [basemap]);

  // Donde no entran en el mapa base: un canvas encima.
  useEffect(() => {
    if (basemap !== null || !enabled || !data) return undefined;
    const canvas = new GreenspaceCanvas(data, theme).addTo(map);
    return () => {
      canvas.remove();
    };
  }, [basemap, enabled, data, map, theme]);

  return null;
}
