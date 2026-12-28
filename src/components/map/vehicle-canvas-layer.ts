// Micros del mapa en un canvas propio, encima de trazados y paraderos y debajo
// de los marcadores (panel vehiclePane, z 450). Antes cada micro era un
// marcador DOM con transición CSS: con 20 líneas, 2.400 capas de composición
// movidas cada segundo y el mapa trabado al arrastrar.
//
// - Una sola fuente (VehicleFeed, map-vehicle-feed.ts): las micros con GPS y,
//   en los sentidos sin GPS, estimadas. Ocultar las micros la quita y borra
//   lo dibujado en el acto.
// - Cada dibujo recorta por lat/lng antes de proyectar, ordena (atenuadas,
//   viejas, normales, foco) y pinta en lotes según el zoom, con las formas y
//   los colores del tema de vehicle-symbol.ts (setTheme redibuja).
// - El código (zoom ≥ 15) va en Roboto Condensed 700, la letra de la insignia:
//   al terminar de cargar la fuente se rehacen los sprites, que pudieron
//   pintarse con la de respaldo.
// - Mientras el mapa se arrastra no se redibuja (el canvas se mueve con él): se
//   guarda lo último y se dibuja al terminar. Leaflet vacía el canvas tras
//   moveend, zoomend y viewreset y llama a _draw, que aquí dibuja las micros.
// - Mientras hace zoom (pellizco, vuelo, botones) se redibuja en cada cuadro,
//   al zoom del momento: las micros no se estiran ni se ponen borrosas
//   (live-zoom.ts). Si el aparato no alcanza, menos seguido.
// - Al soltar un arrastre (sin cambio de zoom) el canvas no se reubica en el
//   mismo toque: lo dibujado sigue en su lugar (se movió con el mapa) y se
//   reubica y redibuja después del siguiente cuadro pintado. Así soltar el
//   mapa no espera a las miles de micros; solo el borde recién descubierto
//   queda sin ellas un instante. Un zoom o un viewreset sí es inmediato.
// - Solo las micros con GPS y solo desde zoom 16 se interpola el avance entre
//   actualizaciones (≤ 30 fps, durante 1 s, para lo que ya estaba dibujado):
//   llegan cada 30 s y saltarían. Las estimadas se recalculan cada segundo:
//   interpolarlas dejaba una animación que nunca paraba (CPU y batería) y las
//   hacía parecer GPS. Por eso la interpolación arranca solo cuando cambia
//   alguna micro con GPS; el tic de las estimadas no la reinicia.
// - El canvas no recibe eventos (pointer-events: none): clic y puntero los
//   resuelve map-interaction.ts con hitTest sobre una grilla de 32 px que el
//   dibujo llena con lo que ocupa cada micro.
// - Tras cada dibujo deja conteos en atributos data-* del canvas (pruebas y
//   benchmark): data-mode («on» u «off»), data-vehicles, data-estimated, data-gps,
//   data-stale, data-drawn, data-ahead (con estela) y, con "Cerca de ti" en
//   el mapa, data-coming.
// - Una micro con GPS que avanzó desde su último reporte (gps-ahead.ts) lleva
//   una estela punteada desde ese reporte, debajo de las micros.
// - Con "Cerca de ti" y sin foco de selección, destaca las micros que vienen a
//   sus paraderos y atenúa las demás (src/lib/nearby-approach.ts).

import L from 'leaflet';
import { FramePace, isArriving } from '@/components/map/live-zoom';
import { VEHICLE_CODE_FONT, vehicleDiameterForZoom } from '@/components/map/vehicle-symbol';
import {
  clearSprites,
  cullVehicles,
  drawVehicleItems,
  focusIndex,
  lodForZoom,
  setSpriteScale,
  sortForDraw,
  vehicleEmphasis,
  type DrawItem,
  type FocusIndex,
  type VehicleLod,
} from '@/components/map/vehicle-draw';
import { hitRadiusPx, VehicleHitGrid } from '@/components/map/vehicle-hit-grid';
import { approachEmphasis, type Approach } from '@/lib/nearby-approach';
import type { MapFocus, MapVehicle, VehicleFeed } from '@/types/ui-contracts';
import type { Theme } from '@/types/transport';

export const VEHICLE_PANE = 'vehiclePane';

export interface DrawnVehicle {
  vehicle: MapVehicle;
  lat: number;
  lng: number;
}
const VEHICLE_PANE_Z = '450';
const INTERPOLATE_MIN_ZOOM = 16;
const INTERPOLATE_MS = 1000;
const INTERPOLATE_FRAME_MS = 1000 / 30;
// Un gesto que nunca avisó su fin (zoom táctil cortado) no debe congelar las micros.
const STUCK_INTERACTION_MS = 4000;

/** Lo que usa esta capa de las tripas de L.Canvas (no está en los tipos públicos). */
interface CanvasInternals {
  _map?: L.Map & { _animatingZoom?: boolean };
  _ctx?: CanvasRenderingContext2D;
  _container?: HTMLCanvasElement;
  _bounds?: L.Bounds;
  _center?: L.LatLng;
  _zoom?: number;
  _postponeUpdatePaths?: boolean;
}

/** Los métodos de L.Canvas que aquí se reemplazan (no están en los tipos públicos). */
const canvasProto = L.Canvas.prototype as unknown as Record<'_reset' | '_onZoom', (this: L.Canvas) => void>;

/**
 * Píxeles por px CSS: los de la pantalla, hasta 3. Leaflet dibuja a 2x, y en un
 * teléfono de 3x el código de una micro (letra de 13 px) se veía más blando que
 * las etiquetas del lado.
 */
function pixelRatio(): number {
  const ratio = typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1;
  return ratio > 1 ? Math.min(3, Math.max(2, Math.ceil(ratio))) : 1;
}

interface Interpolation {
  from: Map<string, { lat: number; lng: number }>;
  start: number;
}

function sameFocus(a: FocusIndex | null, b: FocusIndex | null): boolean {
  if (a === b) return true;
  if (!a || !b || a.directionId !== b.directionId || a.ids.size !== b.ids.size) return false;
  for (const id of a.ids) if (!b.ids.has(id)) return false;
  return true;
}

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
}

export class VehicleCanvasLayer extends L.Canvas {
  private feed: VehicleFeed | null = null;
  private unsubscribe: (() => void) | null = null;
  private vehicles: readonly MapVehicle[] = [];
  /** Las micros con GPS de la última entrega (gpsChanged). */
  private gps = new Set<MapVehicle>();
  private focus: FocusIndex | null = null;
  private spotlight: string | null = null;
  /** "Cerca de ti": destaca las micros que vienen a sus paraderos (sin foco de selección). */
  private approach: Approach | null = null;
  private theme: Theme = 'light';
  /** Toda la red: puntos lejos y también a zoom 13 (lodForZoom). */
  private dense = false;
  private interactingSince = 0;
  private drawFrame = 0;
  private animFrame = 0;
  private lastAnimDraw = 0;
  private interpolation: Interpolation | null = null;
  /** Posición dibujada por id (GPS desde zoom 16, para interpolar desde ahí). */
  private drawnAt = new Map<string, { lat: number; lng: number }>();
  /** Las micros dibujadas en el último cuadro, donde quedaron (con la interpolación aplicada). */
  private drawn = new Map<string, DrawnVehicle>();
  /** Después de cada cuadro dibujado (el globo de una micro la sigue). */
  onDrawn: (() => void) | null = null;
  private readonly grid = new VehicleHitGrid<MapVehicle>();
  /** Nivel de detalle del último dibujo: decide el radio de toque. */
  private drawnLod: VehicleLod = 'full';
  /** Las que se dibujaron de su tamaño: tienen prioridad en el próximo cuadro (fitsWhole). */
  private whole: ReadonlySet<string> = new Set();

  private stats = '';
  /** Reubicación postergada tras soltar un arrastre (rAF + timeout). */
  private deferredFrame = 0;
  private deferredTimer = 0;
  private syncUpdate = false;
  private updatedOrigin: L.Point | null = null;
  private readonly pace = new FramePace({ lateFrames: false });
  /** En medio de un zoom: ya hubo un cuadro y falta el moveend. */
  private zooming = false;
  private catchUpTimer = 0;

  constructor() {
    super({ pane: VEHICLE_PANE, padding: 0.1 });
  }

  private get internals(): CanvasInternals {
    return this as unknown as CanvasInternals;
  }

  onAdd(map: L.Map): this {
    const pane = map.getPane(VEHICLE_PANE) ?? map.createPane(VEHICLE_PANE);
    pane.style.zIndex = VEHICLE_PANE_Z;
    pane.style.pointerEvents = 'none';
    setSpriteScale(pixelRatio());
    super.onAdd(map);
    const canvas = this.internals._container;
    if (canvas) {
      canvas.classList.add('vehicle-canvas');
      canvas.style.pointerEvents = 'none';
    }
    map.on('movestart zoomstart', this.onInteractStart);
    map.on('moveend zoomend', this.onInteractEnd);
    this.resubscribe();
    if (typeof document !== 'undefined' && document.fonts) {
      document.fonts
        .load(`700 13px ${VEHICLE_CODE_FONT}`)
        .then(() => {
          if (!this.internals._map) return;
          clearSprites();
          this.requestDraw();
        })
        .catch(() => {
          // Sin la fuente, los códigos quedan con la letra de respaldo.
        });
    }
    return this;
  }

  onRemove(map: L.Map): this {
    map.off('movestart zoomstart', this.onInteractStart);
    map.off('moveend zoomend', this.onInteractEnd);
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.cancelFrames();
    this.cancelDeferredUpdate();
    window.clearTimeout(this.catchUpTimer);
    super.onRemove(map);
    return this;
  }

  /** viewreset: el origen de píxeles cambia, se reubica en el acto. */
  _reset(): void {
    this.syncUpdate = true;
    try {
      canvasProto._reset.call(this);
    } finally {
      this.syncUpdate = false;
    }
  }

  /**
   * Leaflet reubica y vacía el canvas en cada moveend. Tras un arrastre puro
   * (mismo zoom y mismo origen de píxeles) se posterga hasta después del
   * próximo cuadro: lo dibujado sigue bien ubicado porque se movió con el mapa.
   */
  _update(): void {
    const { _map: map, _bounds: bounds, _zoom: zoom } = this.internals;
    if (!map) return;
    // El zoom animado termina en su propio moveend.
    if (map._animatingZoom && bounds) return;
    window.clearTimeout(this.catchUpTimer);
    const wasZooming = this.zooming;
    this.zooming = false;
    const pan =
      !this.syncUpdate &&
      !wasZooming &&
      !!bounds &&
      zoom === map.getZoom() &&
      this.updatedOrigin != null &&
      map.getPixelOrigin().equals(this.updatedOrigin);
    if (pan) {
      this.deferUpdate();
      return;
    }
    this.cancelDeferredUpdate();
    this.place(map);
    this.updatedOrigin = map.getPixelOrigin();
    // Con un viewreset en curso, _reset lo pide después.
    if (!this.internals._postponeUpdatePaths) this.drawNow();
  }

  /** Pone el canvas sobre lo que se ve (con su margen) y sus coordenadas en las de la capa. */
  private place(map: L.Map): void {
    const internals = this.internals;
    const canvas = internals._container;
    const ctx = internals._ctx;
    if (!canvas || !ctx) return;
    const padding = this.options.padding ?? 0.1;
    const view = map.getSize();
    const min = map.containerPointToLayerPoint(view.multiplyBy(-padding)).round();
    const size = view.multiplyBy(1 + 2 * padding).round();
    internals._bounds = L.bounds(min, min.add(size));
    internals._center = map.getCenter();
    internals._zoom = map.getZoom();
    const ratio = pixelRatio();
    setSpriteScale(ratio);
    // Cambiar el tamaño vacía el canvas y pide otra memoria: solo si cambió.
    if (canvas.width !== ratio * size.x || canvas.height !== ratio * size.y) {
      canvas.width = ratio * size.x;
      canvas.height = ratio * size.y;
      canvas.style.width = `${size.x}px`;
      canvas.style.height = `${size.y}px`;
    }
    ctx.setTransform(ratio, 0, 0, ratio, -ratio * min.x, -ratio * min.y);
    L.DomUtil.setPosition(canvas, min);
  }

  /** Un cuadro de zoom: se redibuja al zoom del momento o, si no alcanza el tiempo, se estira lo dibujado. */
  _onZoom(): void {
    // setView sin animación: viewreset lo rehace enseguida.
    if (this.internals._postponeUpdatePaths) {
      canvasProto._onZoom.call(this);
      return;
    }
    if (this.internals._map && isArriving(this.internals._map)) return;
    if (!this.zooming) {
      this.zooming = true;
      this.pace.begin(performance.now());
      this.cancelDeferredUpdate();
    }
    if (this.pace.ready(performance.now())) {
      this.drawZoomFrame();
      return;
    }
    canvasProto._onZoom.call(this);
    // Con los dedos quietos no llegan más cuadros: no se queda estirado.
    window.clearTimeout(this.catchUpTimer);
    this.catchUpTimer = window.setTimeout(this.drawZoomFrame, this.pace.wait(performance.now()));
  }

  private readonly drawZoomFrame = () => {
    const map = this.internals._map;
    if (!map || !this.zooming) return;
    window.clearTimeout(this.catchUpTimer);
    const start = performance.now();
    this.place(map);
    this.drawNow(start);
    this.pace.drew(start, performance.now());
  };

  private deferUpdate(): void {
    this.cancelDeferredUpdate();
    this.deferredFrame = requestAnimationFrame(() => {
      this.deferredFrame = 0;
      this.deferredTimer = window.setTimeout(() => {
        this.deferredTimer = 0;
        // Otro arrastre empezó: su moveend la vuelve a pedir.
        const map = this.internals._map;
        if (!map || this.isInteracting()) return;
        this.place(map);
        this.drawNow();
      }, 0);
    });
  }

  private cancelDeferredUpdate(): void {
    if (this.deferredFrame) cancelAnimationFrame(this.deferredFrame);
    if (this.deferredTimer) window.clearTimeout(this.deferredTimer);
    this.deferredFrame = 0;
    this.deferredTimer = 0;
  }

  /** Cambia la fuente: borra en el acto lo de la anterior y se suscribe a la nueva. */
  setFeed(feed: VehicleFeed | null): void {
    if (feed === this.feed) return;
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.cancelFrames();
    this.feed = feed;
    this.vehicles = [];
    this.gps = new Set();
    this.drawnAt.clear();
    this.drawNow();
    this.resubscribe();
  }

  /** Colores, filo y desteñido del dato viejo siguen al tema. */
  setTheme(theme: Theme): void {
    if (theme === this.theme) return;
    this.theme = theme;
    this.requestDraw();
  }

  setDense(dense: boolean): void {
    if (dense === this.dense) return;
    this.dense = dense;
    this.requestDraw();
  }

  setFocus(focus: MapFocus | null): void {
    const next = focusIndex(focus);
    if (sameFocus(next, this.focus)) return;
    this.focus = next;
    this.requestDraw();
  }

  setApproach(approach: Approach | null): void {
    if (approach === this.approach) return;
    this.approach = approach;
    this.requestDraw();
  }

  isInteracting(): boolean {
    return this.interactingSince > 0 && performance.now() - this.interactingSince < STUCK_INTERACTION_MS;
  }

  /**
   * Leaflet vacía el canvas y llama a _draw (desde _redraw) cada vez que lo
   * reubica: al terminar un arrastre o un zoom y en un viewreset (cuando el
   * redibujo queda postergado, después de un 'update'). Sin capas propias, aquí
   * se dibujan las micros; si no, un setView sin animación las borraría hasta
   * la próxima actualización de la fuente (30 s en GPS).
   */
  _draw(): void {
    this.drawNow();
  }

  /**
   * La micro que se pidió ver desde la ficha (vehicle-focus.ts), mientras su
   * globo está abierto: se dibuja destacada y encima de las demás aunque su
   * línea no esté en tu mapa, si no quedaba atenuada bajo otra.
   */
  setSpotlight(id: string | null): void {
    if (id === this.spotlight) return;
    this.spotlight = id;
    this.drawNow();
  }

  /** Una micro de la fuente actual, se dibuje o no (puede estar fuera de vista); null si no está. */
  findVehicle(matches: (vehicle: MapVehicle) => boolean): MapVehicle | null {
    return this.vehicles.find(matches) ?? null;
  }

  /** Una micro dibujada en el último cuadro y dónde quedó; null si no se dibujó (fuera de vista, oculta o ya no está). */
  drawnVehicle(id: string): DrawnVehicle | null {
    return this.drawn.get(id) ?? null;
  }

  /** La micro dibujada bajo un punto del contenedor del mapa o, si no, la más cercana dentro del radio de toque. */
  hitTest(containerPoint: L.Point, touch: boolean): MapVehicle | null {
    const map = this.internals._map;
    if (!map || this.isInteracting()) return null;
    const p = map.containerPointToLayerPoint(containerPoint);
    return this.grid.nearest(p.x, p.y, hitRadiusPx(this.drawnLod === 'mini', touch));
  }

  private resubscribe(): void {
    if (!this.feed || !this.internals._map || this.unsubscribe) return;
    this.unsubscribe = this.feed.subscribe(this.onVehicles);
  }

  /** De cerca se siguen las posiciones dibujadas: así se interpola el GPS (cada 30 s). */
  private interpolates(map: L.Map): boolean {
    return map.getZoom() >= INTERPOLATE_MIN_ZOOM;
  }

  /**
   * Si llegó alguna micro con GPS nueva o movida. Las del GPS son los mismos
   * objetos mientras no cambien (la fuente las rehace solo al llegar un
   * reporte o con el reloj de 5 s); las estimadas se rehacen cada segundo.
   */
  private gpsChanged(vehicles: readonly MapVehicle[]): boolean {
    let count = 0;
    let changed = false;
    for (const v of vehicles) {
      if (v.kind !== 'gps') continue;
      count += 1;
      if (!this.gps.has(v)) {
        changed = true;
        break;
      }
    }
    if (!changed && count === this.gps.size) return false;
    this.gps = new Set(vehicles.filter((v) => v.kind === 'gps'));
    return changed;
  }

  private readonly onVehicles = (vehicles: readonly MapVehicle[]) => {
    const previous = this.drawnAt;
    const gpsChanged = this.gpsChanged(vehicles);
    this.vehicles = vehicles;
    if (this.isInteracting()) return; // se dibuja al terminar el gesto
    const map = this.internals._map;
    if (gpsChanged && map && this.interpolates(map) && previous.size > 0 && !prefersReducedMotion()) {
      const from = new Map<string, { lat: number; lng: number }>();
      for (const v of vehicles) {
        if (v.kind !== 'gps') continue;
        const p = previous.get(v.id);
        if (p && (p.lat !== v.lat || p.lng !== v.lng)) from.set(v.id, p);
      }
      if (from.size > 0) {
        this.interpolation = { from, start: performance.now() };
        if (!this.animFrame) this.animFrame = requestAnimationFrame(this.animate);
        return;
      }
    }
    // Con una interpolación en curso, su próximo cuadro ya dibuja lo nuevo.
    if (this.interpolation) return;
    this.requestDraw();
  };

  private readonly onInteractStart = () => {
    this.interactingSince = performance.now();
    this.interpolation = null;
    if (this.animFrame) cancelAnimationFrame(this.animFrame);
    this.animFrame = 0;
  };

  private readonly onInteractEnd = () => {
    this.interactingSince = 0;
  };

  private readonly animate = (now: number) => {
    this.animFrame = 0;
    const interpolation = this.interpolation;
    if (!interpolation || this.isInteracting()) {
      this.interpolation = null;
      return;
    }
    if (now - this.lastAnimDraw >= INTERPOLATE_FRAME_MS - 1) {
      this.lastAnimDraw = now;
      this.drawNow(now);
    }
    if (now - interpolation.start < INTERPOLATE_MS) {
      this.animFrame = requestAnimationFrame(this.animate);
    } else {
      this.interpolation = null;
      this.drawNow();
    }
  };

  private requestDraw(): void {
    if (this.drawFrame || this.isInteracting()) return;
    this.drawFrame = requestAnimationFrame(() => {
      this.drawFrame = 0;
      if (!this.isInteracting()) this.drawNow();
    });
  }

  private cancelFrames(): void {
    if (this.drawFrame) cancelAnimationFrame(this.drawFrame);
    if (this.animFrame) cancelAnimationFrame(this.animFrame);
    this.drawFrame = 0;
    this.animFrame = 0;
    this.interpolation = null;
  }

  private drawNow(now = performance.now()): void {
    const { _map: map, _ctx: ctx, _container: canvas } = this.internals;
    if (!map || !ctx || !canvas) return;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.restore();
    this.grid.clear();

    let estimated = 0;
    let gps = 0;
    let stale = 0;
    for (const v of this.vehicles) {
      if (v.kind === 'gps') gps += 1;
      else estimated += 1;
      if (v.stale) stale += 1;
    }

    const zoom = map.getZoom();
    const trackPositions = this.interpolates(map);
    const interpolation = trackPositions ? this.interpolation : null;
    const t = interpolation ? Math.min(1, (now - interpolation.start) / INTERPOLATE_MS) : 1;
    const bounds = map.getBounds().pad(0.1);
    const visible = cullVehicles(this.vehicles, {
      south: bounds.getSouth(),
      west: bounds.getWest(),
      north: bounds.getNorth(),
      east: bounds.getEast(),
    });
    const items: DrawItem[] = [];
    const drawn = new Map<string, DrawnVehicle>();
    const drawnAt = trackPositions ? new Map<string, { lat: number; lng: number }>() : this.drawnAt;
    if (!trackPositions) drawnAt.clear();
    const approach = this.focus ? null : this.approach;
    let coming = 0;
    let hidden = 0;
    for (const vehicle of visible) {
      const emphasis =
        vehicle.id === this.spotlight
          ? 'focus'
          : approach
            ? approachEmphasis(vehicle, approach)
            : vehicleEmphasis(vehicle, this.focus);
      if (emphasis === 'hidden') {
        hidden += 1;
        continue;
      }
      if (approach && emphasis === 'focus') coming += 1;
      let { lat, lng } = vehicle;
      const from = interpolation?.from.get(vehicle.id);
      if (from && t < 1) {
        lat = from.lat + (lat - from.lat) * t;
        lng = from.lng + (lng - from.lng) * t;
      }
      if (trackPositions) drawnAt.set(vehicle.id, { lat, lng });
      drawn.set(vehicle.id, { vehicle, lat, lng });
      const p = map.latLngToLayerPoint([lat, lng]);
      items.push({ vehicle, emphasis, x: p.x, y: p.y });
    }
    this.drawnAt = drawnAt;
    this.drawn = drawn;
    const sorted = sortForDraw(items);
    const lit = this.spotlight ? sorted.findIndex((item) => item.vehicle.id === this.spotlight) : -1;
    if (lit >= 0) sorted.push(...sorted.splice(lit, 1));
    this.drawnLod = lodForZoom(zoom, this.dense, this.vehicles.length);
    const diameter = vehicleDiameterForZoom(zoom);
    const { whole, trails } = drawVehicleItems(
      ctx,
      sorted,
      {
        lod: this.drawnLod,
        diameter,
        theme: this.theme,
        kept: this.whole,
        project: (lat, lng) => map.latLngToLayerPoint([lat, lng]),
      },
      this.grid,
    );
    this.whole = whole;

    const mode = this.feed ? 'on' : 'off';
    const comingStat = approach ? String(coming) : '';
    const stats = `${mode}|${this.vehicles.length}|${estimated}|${gps}|${stale}|${sorted.length}|${hidden}|${comingStat}|${trails}`;
    if (stats !== this.stats) {
      this.stats = stats;
      canvas.dataset.mode = mode;
      canvas.dataset.vehicles = String(this.vehicles.length);
      canvas.dataset.estimated = String(estimated);
      canvas.dataset.gps = String(gps);
      canvas.dataset.stale = String(stale);
      canvas.dataset.drawn = String(sorted.length);
      // Del encuadre, las que no se dibujan: otro sentido del elegido o de Cerca de ti que no vienen.
      canvas.dataset.hidden = String(hidden);
      // Micros con GPS dibujadas con estela: su posición está adelantada según la velocidad del tramo.
      canvas.dataset.ahead = String(trails);
      // Micros que vienen a "Cerca de ti" dibujadas ahora; sin el modo, no está.
      if (approach) canvas.dataset.coming = comingStat;
      else delete canvas.dataset.coming;
    }
    this.onDrawn?.();
  }
}
