// El zoom se dibuja cuadro a cuadro.
//
// Leaflet, mientras dura un zoom, solo estira por CSS lo último que dibujó y
// recién al terminar lo rehace: con los dedos puestos las micros, los
// paraderos y las líneas se veían al doble y borrosos, y al soltar saltaban a
// su tamaño. Las etiquetas (marcadores DOM) no, porque se reubican en cada
// cuadro. Aquí se redibuja todo en cada cuadro, con los símbolos y los grosores
// siempre de su tamaño:
//
// - installLiveZoom: el zoom animado (botones, rueda, doble toque y el final
//   del pellizco) deja de ser una transición CSS y pasa a ser una serie de
//   cuadros, como los de un pellizco o un vuelo. Hay un solo camino: el evento
//   `zoom`, y todas las capas (fondo, líneas, micros, marcadores) se mueven en
//   el mismo cuadro.
// - LiveCanvas: el canvas de líneas y paraderos (y el de cada panel con
//   trazados: desvíos, tacos, un viaje). En cada cuadro traza lo ya
//   proyectado con la escala del momento y grosor fijo, que es barato; cada
//   tanto, según lo que cueste, vuelve a proyectar y recortar.
// - FramePace: si el aparato no alcanza, se redibuja menos seguido y entremedio
//   se estira por CSS, como antes.

import L from 'leaflet';

declare module 'leaflet' {
  interface PathOptions {
    /**
     * Zoom desde el que se ve, también en medio de un gesto: LiveCanvas no lo
     * dibuja más lejos. Quien puso la capa la quita recién al terminar.
     */
    minZoom?: number;
  }
}

/** Lo que duraba la transición CSS de Leaflet. */
const ZOOM_ANIMATION_MS = 250;
/** Lo que cuesta un cuadro sin que se note. */
const FRAME_BUDGET_MS = 10;
/** Lo más que se estira sin volver a dibujar: con los dedos puestos, cuatro veces por segundo aunque sea caro. */
const MAX_REST_MS = 250;
/**
 * Cuánto se deja entre un dibujo y otro. Crece más rápido que el costo: uno de
 * 20 ms se nota poco y se repite pronto; uno de 60 traba el mapa.
 */
const restAfter = (cost: number) => (cost <= FRAME_BUDGET_MS ? 0 : Math.min(MAX_REST_MS, Math.max(cost * 1.5, (cost * cost) / 16)));
/** Un cuadro que llega más tarde que esto desde el dibujo anterior es un cuadro perdido. */
const LATE_FRAME_MS = 24;
/** Hasta cuándo se le nota a un dibujo del mapa base lo que tarda en pintarse. */
const SUSPECT_MS = 100;
/** Volver a proyectar: en cada cuadro si es así de barato; si no, a lo más cada REPROJECT_MIN_MS. */
const CHEAP_PROJECT_MS = 3;
const REPROJECT_MIN_MS = 120;

/**
 * Lo dispara el zoom animado justo antes de su último cuadro, con el zoom de
 * llegada: lo que dependa del zoom se deja listo ahí y se proyecta una vez.
 */
export const ZOOM_ARRIVE_EVENT = 'zoomarrive';
export interface ZoomArriveEvent extends L.LeafletEvent {
  zoom: number;
}

/** Lo que se usa de las tripas de L.Map (no está en los tipos públicos). */
interface MapInternals {
  /** Último cuadro del zoom animado (isArriving). */
  _arrivingZoom?: boolean;
  _mapPane?: HTMLElement;
  _animatingZoom?: boolean;
  /** A dónde va el zoom animado: las teselas (el mapa base sin WebGL) calculan con esto las que faltan. */
  _animateToCenter?: L.LatLng;
  _animateToZoom?: number;
  _move(center: L.LatLng, zoom: number, data?: object, suppressEvent?: boolean): MapInternals;
  _moveEnd(zoomChanged: boolean): MapInternals;
  _animateZoom(center: L.LatLng, zoom: number, startAnim: boolean, noUpdate?: boolean | number): void;
  _createRenderer(options?: L.RendererOptions): L.Renderer;
  touchZoom?: { _pinchStartLatLng?: L.LatLng };
}

/**
 * El último cuadro de un zoom animado: enseguida, en la misma tarea, llega el
 * moveend que deja todo dibujado. Dibujar también el cuadro era hacerlo dos veces.
 */
export const isArriving = (map: L.Map) => (map as unknown as MapInternals)._arrivingZoom === true;

/** Un zoom animado (botones, rueda, doble toque o el final de un pellizco): dura 250 ms y se sabe a dónde va. */
export const isAnimatingZoom = (map: L.Map) => (map as unknown as MapInternals)._animatingZoom === true;

/** Como un vuelo de Leaflet: las teselas se escalan en cada cuadro y se piden recién al llegar. */
const FLIGHT = { flyTo: true };

/** Parte rápido y frena al llegar, como la transición que reemplaza. */
const easeOut = (t: number) => 1 - (1 - t) ** 3;

/**
 * Centro del mapa a mitad de un zoom: el punto que no se mueve en la pantalla
 * (los dedos, el mouse) queda quieto todo el camino. `scale` es la escala desde
 * el inicio y `endScale`, la del final; las posiciones van en px del zoom 0.
 */
export function centerAlong(from: L.Point, to: L.Point, scale: number, endScale: number, progress: number): L.Point {
  const rest = 1 / scale;
  const restEnd = 1 / endScale;
  // Sin cambio de zoom (se soltó justo en un nivel): derecho de uno a otro.
  if (Math.abs(1 - restEnd) < 1e-9) return from.add(to.subtract(from).multiplyBy(progress));
  return from.multiplyBy(rest).add(to.subtract(from.multiplyBy(restEnd)).multiplyBy((1 - rest) / (1 - restEnd)));
}

/**
 * Al soltar un pellizco el zoom se acomoda al cuarto de nivel más cercano.
 * Leaflet lo hace desde el centro del mapa, y lo que se tenía entre los dedos
 * se corría hasta 20 px; así se queda donde estaba.
 */
function keepUnderFingers(map: L.Map, at: L.LatLng, zoom: number): L.LatLng {
  const fromCenter = map.latLngToContainerPoint(at).subtract(map.getSize().divideBy(2));
  return map.unproject(map.project(at, zoom).subtract(fromCenter), zoom);
}

/** Cambia la transición CSS del zoom animado por cuadros. `reduceMotion`: llega de una vez. */
export function installLiveZoom(map: L.Map, reduceMotion: () => boolean): () => void {
  const internals = map as unknown as MapInternals;
  let frame = 0;
  // Los trazados que van en su propio panel (desvíos, tacos, un viaje) también en un canvas de estos.
  internals._createRenderer = (options) => new LiveCanvas(options);
  internals._animateZoom = (target, zoom, _start, pinchSnap) => {
    if (!internals._mapPane) return;
    internals._animatingZoom = true;
    // Solo el final de un pellizco trae el cuarto argumento.
    const fingers = pinchSnap ? internals.touchZoom?._pinchStartLatLng : undefined;
    const center = fingers ? keepUnderFingers(map, fingers, zoom) : target;
    const startZoom = map.getZoom();
    const from = map.project(map.getCenter(), 0);
    const to = map.project(center, 0);
    const endScale = map.getZoomScale(zoom, startZoom);
    internals._animateToCenter = center;
    internals._animateToZoom = zoom;
    const arrive = () => {
      frame = 0;
      internals._animatingZoom = false;
      map.fire(ZOOM_ARRIVE_EVENT, { zoom });
      internals._arrivingZoom = true;
      internals._move(center, zoom);
      internals._arrivingZoom = false;
      internals._moveEnd(true);
    };
    if (reduceMotion()) {
      arrive();
      return;
    }
    let start = 0;
    const step = (now: number) => {
      if (!internals._mapPane) return;
      start ||= now;
      const t = (now - start) / ZOOM_ANIMATION_MS;
      if (t >= 1) {
        arrive();
        return;
      }
      frame = requestAnimationFrame(step);
      const progress = easeOut(t);
      const at = startZoom + (zoom - startZoom) * progress;
      internals._move(map.unproject(centerAlong(from, to, map.getZoomScale(at, startZoom), endScale, progress), 0), at, FLIGHT);
    };
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(step);
  };
  return () => {
    cancelAnimationFrame(frame);
    delete (internals as Partial<MapInternals>)._animateZoom;
    delete (internals as Partial<MapInternals>)._createRenderer;
  };
}

/**
 * Cuándo conviene volver a dibujar durante un gesto: en todos los cuadros,
 * salvo que el último haya salido caro. Cuenta lo que tarda el dibujo mismo y
 * lo que se atrasa el cuadro siguiente, que es lo que tarda en pintarse. Si
 * recién dibujó `suspect` (el mapa base, lo más pesado), el atraso es suyo: así
 * las líneas siguen nítidas aunque el fondo no alcance. Con `lateFrames: false`
 * cuenta solo el dibujo: las micros son copias de sprites y nunca atrasan.
 */
export class FramePace {
  private readyAt = 0;
  private cost = 0;
  private drawnAt = -Infinity;
  private readonly suspect: FramePace | null;
  private readonly lateFrames: boolean;

  constructor({ suspect = null, lateFrames = true }: { suspect?: FramePace | null; lateFrames?: boolean } = {}) {
    this.suspect = suspect;
    this.lateFrames = lateFrames;
  }

  /** Empieza un gesto. Si cada dibujo se come un cuadro, uno corto (un botón) se hace entero estirando y se dibuja al llegar. */
  begin(now: number): void {
    this.readyAt = now + (this.cost > LATE_FRAME_MS ? ZOOM_ANIMATION_MS : restAfter(this.cost));
  }

  ready(now: number): boolean {
    return now >= this.readyAt;
  }

  /** Cuánto falta para que convenga dibujar otra vez. */
  wait(now: number): number {
    return Math.max(0, this.readyAt - now);
  }

  drew(start: number, end: number): void {
    this.drawnAt = start;
    this.spent(end, end - start);
    if (!this.lateFrames) return;
    requestAnimationFrame((next) => {
      const late = next - end;
      const blamed = this.suspect != null && start - this.suspect.drawnAt < SUSPECT_MS;
      if (late > LATE_FRAME_MS && !blamed) this.spent(next, end - start + late);
    });
  }

  private spent(now: number, cost: number): void {
    this.cost = cost;
    this.readyAt = now + restAfter(cost);
  }
}

/** El ritmo del mapa base (hay uno). */
export const basemapPace = new FramePace();

// ── Canvas de líneas y paraderos ────────────────────────────────────────────

/** Zoom y origen de px con que se proyectó o dibujó algo. */
interface View {
  zoom: number;
  origin: L.Point;
}

/** De las coordenadas proyectadas a las del cuadro. */
interface LiveTransform {
  scale: number;
  x: number;
  y: number;
}

interface PathInternals extends L.Path {
  _project(): void;
  _update(): void;
  _point?: L.Point;
  _radius?: number;
  /** Solo L.Circle: su radio va en metros y crece con el zoom. */
  _mRadius?: number;
  /**
   * Un punto (L.CircleMarker) con otra forma que el círculo, como el cuadrado
   * de un comercio de recarga: arma su camino centrado en `point`.
   */
  _traceShape?(ctx: CanvasRenderingContext2D, point: L.Point, radius: number): void;
  _empty(): boolean;
}

interface LiveCanvasInternals {
  options: L.RendererOptions;
  _map: L.Map & { _animatingZoom?: boolean };
  _ctx: CanvasRenderingContext2D;
  _container: HTMLCanvasElement;
  _layers: Record<string, PathInternals>;
  _bounds: L.Bounds;
  _center: L.LatLng;
  _zoom: number;
  _redrawBounds: L.Bounds | null;
  _redrawRequest: number | null;
  _postponeUpdatePaths?: boolean;
  _drawing: boolean;
  _fillStroke(ctx: CanvasRenderingContext2D, layer: L.Path): void;
  _clear(): void;
  _draw(): void;
  _pace: FramePace;
  _live: LiveTransform | null;
  /** En medio de un gesto: ya hubo un cuadro de zoom y falta el moveend. */
  _zooming: boolean;
  _projectedAt: View | null;
  _drawnAt: View | null;
  _projectedTime: number;
  _projectCost: number;
  _outdated: boolean;
  _catchUpTimer: number;
  _viewNow(): View;
  _frame(): void;
  _follow(): void;
  _catchUp(wait: number): void;
  _reproject(): void;
  _baseTransform(): [number, number, number, number, number, number];
}

type CanvasMethod = (this: LiveCanvasInternals, ...args: unknown[]) => void;
const proto = L.Canvas.prototype as unknown as Record<
  '_update' | '_reset' | '_onZoom' | '_onZoomEnd' | '_redraw' | '_updatePoly' | '_updateCircle' | '_fillStroke' | '_initPath' | '_updatePath',
  CanvasMethod
>;

const tooFar = (map: L.Map, layer: L.Path) => layer.options.minZoom != null && map.getZoom() < layer.options.minZoom;

const sameView = (a: View | null, b: View) => a != null && a.zoom === b.zoom && a.origin.equals(b.origin);

/** Un punto con su forma: el círculo de Leaflet o la de `_traceShape`. */
function drawPoint(renderer: LiveCanvasInternals, layer: PathInternals): void {
  if (!layer._traceShape) {
    proto._updateCircle.call(renderer, layer);
    return;
  }
  if (!renderer._drawing || layer._empty() || !layer._point) return;
  const ctx = renderer._ctx;
  ctx.beginPath();
  layer._traceShape(ctx, layer._point, layer._radius ?? 0);
  renderer._fillStroke(ctx, layer);
}

/** L.Canvas que se redibuja mientras dura el zoom. */
export const LiveCanvas = L.Canvas.extend({
  _viewNow(this: LiveCanvasInternals): View {
    return { zoom: this._map.getZoom(), origin: this._map.getPixelOrigin().clone() };
  },

  _update(this: LiveCanvasInternals) {
    // El zoom animado termina en su propio moveend.
    if (this._map._animatingZoom && this._bounds) return;
    window.clearTimeout(this._catchUpTimer);
    this._live = null;
    this._zooming = false;
    this._pace ??= new FramePace({ suspect: basemapPace });
    const view = this._viewNow();
    // Un vuelo cortado con el dedo termina en moveend sin zoomend: lo
    // proyectado quedaba en el zoom de antes.
    if (!this._postponeUpdatePaths && this._projectedAt && !sameView(this._projectedAt, view)) {
      for (const id in this._layers) this._layers[id]._project();
    }
    this._projectedAt = view;
    this._outdated = false;
    proto._update.call(this);
    this._drawnAt = view;
  },

  _onZoomEnd(this: LiveCanvasInternals) {
    proto._onZoomEnd.call(this);
    this._projectedAt = this._viewNow();
    this._outdated = false;
  },

  /** Un cuadro de zoom: pellizco, vuelo o zoom animado. */
  _onZoom(this: LiveCanvasInternals) {
    // setView sin animación: viewreset lo rehace todo enseguida.
    if (this._postponeUpdatePaths || !this._projectedAt || !this._drawnAt) {
      proto._onZoom.call(this);
      return;
    }
    if (isArriving(this._map)) return;
    const now = performance.now();
    if (!this._zooming) {
      this._zooming = true;
      this._projectedTime = now;
      this._pace.begin(now);
    }
    if (this._pace.ready(now)) this._frame();
    else this._follow();
  },

  _frame(this: LiveCanvasInternals) {
    window.clearTimeout(this._catchUpTimer);
    const start = performance.now();
    const view = this._viewNow();
    const wait = this._projectCost <= CHEAP_PROJECT_MS ? 0 : Math.max(REPROJECT_MIN_MS, this._projectCost * 6);
    const left = this._outdated ? 0 : this._projectedTime + wait - start;
    if (left <= 0) {
      this._reproject();
    } else {
      // Con los dedos quietos no llegan más cuadros: los bordes se completan igual.
      this._catchUp(left);
      const from = this._projectedAt!;
      const scale = this._map.getZoomScale(view.zoom, from.zoom);
      const shift = from.origin.multiplyBy(scale).subtract(view.origin);
      this._live = { scale, x: shift.x, y: shift.y };
    }
    L.DomUtil.setPosition(this._container, this._bounds.min!);
    this._ctx.setTransform(...this._baseTransform());
    this._redrawBounds = null;
    this._clear();
    this._draw();
    this._drawnAt = view;
    this._pace.drew(start, performance.now());
  },

  /** Entre un dibujo y otro, si el aparato no alcanza: lo dibujado, estirado. */
  _follow(this: LiveCanvasInternals) {
    const view = this._viewNow();
    const from = this._drawnAt!;
    const scale = this._map.getZoomScale(view.zoom, from.zoom);
    L.DomUtil.setTransform(this._container, this._bounds.min!.add(from.origin).multiplyBy(scale).subtract(view.origin), scale);
    // Con los dedos quietos no llegan más cuadros: no se queda estirado.
    this._catchUp(this._pace.wait(performance.now()));
  },

  _catchUp(this: LiveCanvasInternals, wait: number) {
    window.clearTimeout(this._catchUpTimer);
    this._catchUpTimer = window.setTimeout(() => {
      if (this._map && this._zooming) this._frame();
    }, wait);
  },

  /** Proyecta, recorta y simplifica todo al zoom del momento, sin tocar el tamaño del canvas. */
  _reproject(this: LiveCanvasInternals) {
    const start = performance.now();
    const map = this._map;
    const padding = this.options.padding ?? 0.1;
    const size = map.getSize();
    const min = map.containerPointToLayerPoint(size.multiplyBy(-padding)).round();
    this._bounds = L.bounds(min, min.add(size.multiplyBy(1 + padding * 2)).round());
    this._center = map.getCenter();
    this._zoom = map.getZoom();
    this._live = null;
    for (const id in this._layers) {
      this._layers[id]._project();
      this._layers[id]._update();
    }
    this._projectedAt = this._viewNow();
    this._outdated = false;
    this._projectedTime = performance.now();
    this._projectCost = this._projectedTime - start;
  },

  _baseTransform(this: LiveCanvasInternals) {
    const ratio = L.Browser.retina ? 2 : 1;
    const min = this._bounds.min!;
    return [ratio, 0, 0, ratio, -ratio * min.x, -ratio * min.y];
  },

  _redraw(this: LiveCanvasInternals) {
    if (!this._zooming) {
      proto._redraw.call(this);
      return;
    }
    // Un cambio de estilo en medio del gesto: el cuadro entero, con su escala.
    this._redrawRequest = null;
    this._redrawBounds = null;
    if (this._map && this._pace.ready(performance.now())) this._frame();
  },

  // Lo que se suma o cambia de forma en medio del gesto queda proyectado al zoom
  // del momento y lo demás no: en el próximo cuadro se proyecta todo.
  _initPath(this: LiveCanvasInternals, layer: L.Path) {
    if (this._zooming) this._outdated = true;
    proto._initPath.call(this, layer);
  },

  _updatePath(this: LiveCanvasInternals, layer: L.Path) {
    if (this._zooming) this._outdated = true;
    proto._updatePath.call(this, layer);
  },

  // El camino se arma con la escala del cuadro y se traza sin ella: el grosor y
  // los guiones no cambian.
  _updatePoly(this: LiveCanvasInternals, layer: L.Path, closed: boolean) {
    if (tooFar(this._map, layer)) return;
    const live = this._live;
    if (live) {
      const [ratio, , , , dx, dy] = this._baseTransform();
      this._ctx.setTransform(ratio * live.scale, 0, 0, ratio * live.scale, dx + ratio * live.x, dy + ratio * live.y);
    }
    proto._updatePoly.call(this, layer, closed);
    if (live) this._ctx.setTransform(...this._baseTransform());
  },

  _fillStroke(this: LiveCanvasInternals, ctx: CanvasRenderingContext2D, layer: L.Path) {
    if (this._live) ctx.setTransform(...this._baseTransform());
    proto._fillStroke.call(this, ctx, layer);
  },

  _updateCircle(this: LiveCanvasInternals, layer: PathInternals) {
    if (tooFar(this._map, layer)) return;
    const live = this._live;
    const point = layer._point;
    if (!live || !point) {
      drawPoint(this, layer);
      return;
    }
    const radius = layer._radius;
    layer._point = L.point(point.x * live.scale + live.x, point.y * live.scale + live.y);
    if (layer._mRadius != null && radius != null) layer._radius = radius * live.scale;
    drawPoint(this, layer);
    layer._point = point;
    layer._radius = radius;
  },
}) as unknown as typeof L.Canvas;

Object.assign(LiveCanvas.prototype, {
  _live: null,
  _zooming: false,
  _projectedAt: null,
  _drawnAt: null,
  _projectedTime: 0,
  // Sin medir: hasta la primera vez cuenta como caro.
  _projectCost: CHEAP_PROJECT_MS + 1,
  _outdated: false,
  _catchUpTimer: 0,
});
