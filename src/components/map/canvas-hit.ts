// Qué recibe un toque o un clic en el canvas compartido de vectores: trazados,
// paradas, paraderos, tramos de velocidad, ciclovías, colegios, recarga.
//
// Leaflet se lo da a la capa de más arriba que lo contenga con su tolerancia
// (medio ancho más 8 px con el dedo, 3 px con el mouse). Así un trazado, que va
// encima, se llevaba los toques sobre el tramo de velocidad dibujado a su lado
// (a 4 px del eje): su globo se veía un instante y se abría la ficha del
// recorrido. Aquí:
// 1. Gana lo dibujado justo bajo el punto (sin tolerancia); si hay varias
//    cosas, la de más arriba, que es la que se ve.
// 2. Si nada está justo debajo, gana lo más cercano dentro de su tolerancia; a
//    igual distancia, lo de más arriba.
// El cursor, el mouseover y el clic usan la misma elección.
//
// Además, el hover de Leaflet atiende un mousemove cada 32 ms y descarta el
// resto, también el último: el mouse que se detenía sobre un trazado no abría
// su globo, y el que salía rápido a un lugar vacío lo dejaba pegado. Aquí el
// último descartado se atiende al terminar la espera.

import L from 'leaflet';
import { LiveCanvas } from '@/components/map/live-zoom';

export interface HitCandidate<T> {
  item: T;
  /** Distancia (px) del punto al borde de lo dibujado: 0 o menos, adentro. */
  distance: number;
}

/** El elegido entre candidatos en orden de dibujo (del fondo hacia arriba). */
export function pickHit<T>(candidates: readonly HitCandidate<T>[]): T | null {
  let inside: T | null = null;
  let near: HitCandidate<T> | null = null;
  for (const c of candidates) {
    if (c.distance <= 0) inside = c.item;
    else if (!near || c.distance <= near.distance) near = c;
  }
  return inside ?? near?.item ?? null;
}

interface PathInternals {
  _parts?: L.Point[][];
  _point?: L.Point;
  _radius?: number;
}

function strokeHalf(layer: L.Path): number {
  return layer.options.stroke === false ? 0 : (layer.options.weight ?? 3) / 2;
}

function insidePolygon(parts: L.Point[][], p: L.Point): boolean {
  let inside = false;
  for (const part of parts) {
    for (let j = 0, k = part.length - 1; j < part.length; k = j++) {
      const a = part[j];
      const b = part[k];
      if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
    }
  }
  return inside;
}

/** Distancia (px, coordenadas de capa) del punto al borde de lo que dibuja la capa; 0 o menos, adentro. */
export function drawnDistance(layer: L.Path, p: L.Point): number {
  const internals = layer as unknown as PathInternals;
  if (layer instanceof L.CircleMarker && internals._point) {
    return p.distanceTo(internals._point) - ((internals._radius ?? 0) + strokeHalf(layer));
  }
  const parts = internals._parts ?? [];
  const closed = layer instanceof L.Polygon;
  if (closed && layer.options.fill !== false && insidePolygon(parts, p)) return 0;
  let best = Infinity;
  for (const part of parts) {
    for (let j = closed ? 0 : 1, k = closed ? part.length - 1 : 0; j < part.length; k = j++) {
      best = Math.min(best, L.LineUtil.pointToSegmentDistance(p, part[k], part[j]));
    }
  }
  return best - strokeHalf(layer);
}

// ── Renderer ────────────────────────────────────────────────────────────────

interface DrawOrder {
  layer: L.Path;
  next: DrawOrder | null;
}

interface HitPath extends L.Path {
  _containsPoint(p: L.Point): boolean;
}

interface CanvasInternals {
  _map: L.Map & { _draggableMoved(layer: L.Layer): boolean };
  _drawFirst: DrawOrder | null;
  _container: HTMLCanvasElement;
  _hoveredLayer: L.Path | null;
  _mouseHoverThrottled: boolean;
  _pendingHover: MouseEvent | null;
  _fireEvent(layers: L.Layer[] | false, e: MouseEvent, type?: string): void;
  _handleMouseOut(e: MouseEvent): void;
  _onMouseMove(e: MouseEvent): void;
}

const leafletMouseOut = (L.Canvas.prototype as unknown as CanvasInternals)._handleMouseOut;

function hitLayer(renderer: CanvasInternals, point: L.Point, accept: (layer: L.Path) => boolean): L.Path | null {
  const candidates: HitCandidate<L.Path>[] = [];
  for (let order = renderer._drawFirst; order; order = order.next) {
    const layer = order.layer as HitPath;
    if (!layer.options.interactive || !layer._containsPoint(point) || !accept(layer)) continue;
    candidates.push({ item: layer, distance: drawnDistance(layer, point) });
  }
  return pickHit(candidates);
}

// Copias de Canvas._onClick y Canvas._handleMouseHover de Leaflet 1.9.4 con la
// elección de arriba en lugar de "la última que contiene el punto".
const HitCanvasClass = LiveCanvas.extend({
  _onClick(this: CanvasInternals, e: MouseEvent) {
    const map = this._map;
    const point = map.mouseEventToLayerPoint(e);
    const clickLike = e.type === 'click' || e.type === 'preclick';
    const layer = hitLayer(this, point, (l) => !clickLike || !map._draggableMoved(l));
    this._fireEvent(layer ? [layer] : false, e);
  },

  _handleMouseHover(this: CanvasInternals, e: MouseEvent, point: L.Point) {
    if (this._mouseHoverThrottled) {
      this._pendingHover = e;
      return;
    }
    const candidate = hitLayer(this, point, () => true);
    if (candidate !== this._hoveredLayer) {
      this._handleMouseOut(e);
      if (candidate) {
        L.DomUtil.addClass(this._container, 'leaflet-interactive');
        this._fireEvent([candidate], e, 'mouseover');
        this._hoveredLayer = candidate;
      }
    }
    this._fireEvent(this._hoveredLayer ? [this._hoveredLayer] : false, e);
    this._mouseHoverThrottled = true;
    setTimeout(() => {
      this._mouseHoverThrottled = false;
      const pending = this._pendingHover;
      this._pendingHover = null;
      // _onMouseMove vuelve a ubicar el punto (el mapa pudo moverse) y no hace
      // nada sin mapa, arrastrando o con el zoom animándose.
      if (pending) this._onMouseMove(pending);
    }, 32);
  },

  // El puntero salió del canvas: no queda nada pendiente que lo traiga de vuelta.
  _handleMouseOut(this: CanvasInternals, e: MouseEvent) {
    this._pendingHover = null;
    leafletMouseOut.call(this, e);
  },
});

/** El canvas de líneas y paraderos (LiveCanvas) con la elección de arriba para el cursor, el mouseover y el clic. */
export function hitCanvas(options: L.RendererOptions): L.Canvas {
  return new (HitCanvasClass as unknown as new (o: L.RendererOptions) => L.Canvas)(options);
}
