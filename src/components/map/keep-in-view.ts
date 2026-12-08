// Lo tocado en el mapa y su globo quedan a la vista cuando se abre su ficha.
//
// Elegir algo desde el mapa no mueve el mapa (select en use-view-state.ts), pero
// la ficha que se abre (hoja abajo en el teléfono, panel a la derecha en
// escritorio) puede caer encima de lo tocado: al tocar una micro abajo en el
// teléfono, la hoja tapaba la micro y su globo. Aquí, cuando la ficha termina
// de aparecer o de cambiar de altura, el mapa se corre lo justo para que lo
// tocado y su globo queden en lo que dejan libre la ficha, la columna de
// arriba a la izquierda y los botones de la derecha. Se corre:
// - al elegir algo con un toque o un clic en el mapa (no desde una lista o un
//   enlace: ahí ya vuela el mapa);
// - con el dedo, tras cada toque en el mapa con la ficha abierta (otra micro de
//   la misma línea no cambia la ficha) y cuando la hoja cambia de altura.
// Con el mouse el globo se va al salir de lo señalado: el mapa se corre solo
// si el panel tapa el punto del clic (el puntero quedó sobre el panel).
//
// Esperar a la ficha puede tomar más de un segundo (la hoja anima su altura y
// un equipo lento da pocos cuadros): mientras tanto, y hasta que termina de
// correrse, el contenedor del mapa lleva `data-keep-in-view`. Las matrices de
// toques lo esperan antes de apuntar a algo: si no, el mapa se corría bajo el
// dedo después de apuntar y el toque caía en otra cosa.

import L from 'leaflet';
import { mapTouchActive, openMapTooltip } from '@/components/map/map-tooltip';

/** Un rectángulo en px del contenedor del mapa. */
export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Aire entre lo que se deja a la vista y lo que tapa. */
const GAP_PX = 12;
/** Un toque o clic en el mapa así de reciente es el que eligió lo que se abrió. */
const SELECT_WINDOW_MS = 1500;
/** La hoja anima su altura 300 ms; más que esto, algo la sigue moviendo: se corre igual. */
const SETTLE_TIMEOUT_MS = 1500;
/** La ficha se carga diferida: la primera vez, con una red lenta, tarda. */
const SURFACE_TIMEOUT_MS = 4000;
/** Medio ancho de lo señalado bajo el globo (la insignia de una micro). */
const MARK_PX = 16;
/** Del punto al borde de abajo del globo (offset del L.tooltip de map-tooltip.ts y su flecha). */
const GLOBE_ABOVE_PX = 16;
/** Con el dedo y sin globo: el punto del toque y el lugar del globo encima. */
const CLICK_BOX = { side: 20, above: 70, below: 20 };
/** Lo que queda libre más chico que esto (la hoja completa) no vale una corrida. */
const MIN_FREE_PX = { x: 120, y: 60 };

const OBSTACLES = ['[data-surface]', '[data-map-overlay="top-left"]', '[data-map-rail]'];

/** En el contenedor del mapa: `pending` esperando la ficha, `panning` mientras el mapa se corre. */
export const KEEP_IN_VIEW_ATTR = 'data-keep-in-view';

function boxArea(b: Box): number {
  return Math.max(0, b.right - b.left) * Math.max(0, b.bottom - b.top);
}

/**
 * Lo que queda de `area` sin los `obstacles`: cada uno recorta el lado que
 * deja más mapa (la hoja, abajo; el panel y la columna de botones, a la
 * derecha; la columna de arriba, arriba en el teléfono).
 */
export function freeArea(area: Box, obstacles: readonly Box[], gap = GAP_PX): Box {
  let free = { ...area };
  for (const o of obstacles) {
    const overlaps = o.left < free.right && o.right > free.left && o.top < free.bottom && o.bottom > free.top;
    if (!overlaps) continue;
    const cuts: Box[] = [
      { ...free, top: Math.max(free.top, o.bottom + gap) },
      { ...free, bottom: Math.min(free.bottom, o.top - gap) },
      { ...free, left: Math.max(free.left, o.right + gap) },
      { ...free, right: Math.min(free.right, o.left - gap) },
    ];
    free = cuts.reduce((best, c) => (boxArea(c) > boxArea(best) ? c : best));
  }
  return free;
}

function axisShift(lo: number, hi: number, boxLo: number, boxHi: number, margin: number): number {
  if (boxHi - boxLo > hi - lo - 2 * margin) return (lo + hi) / 2 - (boxLo + boxHi) / 2;
  if (boxLo < lo + margin) return lo + margin - boxLo;
  if (boxHi > hi - margin) return hi - margin - boxHi;
  return 0;
}

/** Cuánto mover `box` (px) para que quede dentro de `area` con `margin`; si no cabe, al medio. */
export function revealShift(area: Box, box: Box, margin = GAP_PX): { x: number; y: number } {
  return {
    x: Math.round(axisShift(area.left, area.right, box.left, box.right, margin)),
    y: Math.round(axisShift(area.top, area.bottom, box.top, box.bottom, margin)),
  };
}

function union(a: Box, b: Box): Box {
  return {
    left: Math.min(a.left, b.left),
    top: Math.min(a.top, b.top),
    right: Math.max(a.right, b.right),
    bottom: Math.max(a.bottom, b.bottom),
  };
}

const toContainer = (r: DOMRect, origin: DOMRect): Box => ({
  left: r.left - origin.left,
  top: r.top - origin.top,
  right: r.right - origin.left,
  bottom: r.bottom - origin.top,
});

/** Lo que dejan libre del mapa la ficha, la columna de arriba y los botones, en px del contenedor; null si es muy poco. */
function freeMapArea(container: HTMLElement): Box | null {
  const rect = container.getBoundingClientRect();
  const obstacles: Box[] = [];
  for (const selector of OBSTACLES) {
    const r = document.querySelector(selector)?.getBoundingClientRect();
    if (r && r.width > 0 && r.height > 0) obstacles.push(toContainer(r, rect));
  }
  const free = freeArea({ left: 0, top: 0, right: rect.width, bottom: rect.height }, obstacles);
  return free.right - free.left < MIN_FREE_PX.x || free.bottom - free.top < MIN_FREE_PX.y ? null : free;
}

/** El globo abierto y lo que señala, en px del contenedor. */
function globeBox(map: L.Map, globe: NonNullable<ReturnType<typeof openMapTooltip>>): Box {
  const at = map.latLngToContainerPoint(globe.latlng);
  const point = { left: at.x - MARK_PX, top: at.y - MARK_PX, right: at.x + MARK_PX, bottom: at.y + MARK_PX };
  return union(toContainer(globe.element.getBoundingClientRect(), map.getContainer().getBoundingClientRect()), point);
}

/**
 * Deja a la vista el globo abierto y lo que señala, con el dedo o con el
 * mouse: tras ir a una micro pedida desde la ficha (vehicle-focus.ts), el
 * globo puede quedar bajo el panel cuando lo libre del mapa es angosto
 * (centerOnPoint no descuenta más del 70 % del mapa). `minWidth`: el ancho
 * que puede llegar a tener el globo si su texto crece.
 */
export function revealOpenGlobe(map: L.Map, reduceMotion: boolean, minWidth = 0): void {
  const globe = openMapTooltip(map);
  const free = globe ? freeMapArea(map.getContainer()) : null;
  if (!globe || !free) return;
  // Por su tamaño y el punto, no por dónde está el nodo: justo tras un setView
  // sin animación Leaflet todavía no lo reubica.
  const at = map.latLngToContainerPoint(globe.latlng);
  const width = Math.max(globe.element.offsetWidth, minWidth);
  const box = {
    left: at.x - width / 2,
    right: at.x + width / 2,
    top: at.y - GLOBE_ABOVE_PX - globe.element.offsetHeight,
    bottom: at.y + MARK_PX,
  };
  const shift = revealShift(free, box);
  if (shift.x !== 0 || shift.y !== 0) map.panBy([-shift.x, -shift.y], { animate: !reduceMotion, duration: 0.3 });
}

export interface KeepInView {
  /** Se abrió una selección: si vino de un toque o clic reciente en el mapa, dejarla a la vista. */
  selected(): void;
  detach(): void;
}

export function attachKeepInView(map: L.Map, reduceMotion: () => boolean): KeepInView {
  const container = map.getContainer();
  let lastDown: { at: number; latlng: L.LatLng } | null = null;
  let frame = 0;
  let moving = false;
  /** Cada corrida nueva (o cancelada) deja sin efecto el fin de la anterior. */
  let run = 0;

  const cancel = () => {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    run += 1;
    container.removeAttribute(KEEP_IN_VIEW_ATTR);
  };
  const finish = (token: number) => {
    if (token === run) container.removeAttribute(KEEP_IN_VIEW_ATTR);
  };

  /** Corre el mapa si hace falta; true si quedó corriéndose (con animación). */
  const reveal = (clicked: L.LatLng | null): boolean => {
    if (moving || (map as unknown as { _animatingZoom?: boolean })._animatingZoom) return false;
    const free = freeMapArea(container);
    if (!free) return false;
    let box: Box;
    const globe = openMapTooltip(map);
    if (!mapTouchActive(map)) {
      // Con el mouse, solo si el panel tapa el punto del clic: correr el mapa
      // bajo un puntero quieto le saca lo señalado y su globo se va.
      if (!clicked) return false;
      const at = map.latLngToContainerPoint(clicked);
      if (at.x >= free.left && at.x <= free.right && at.y >= free.top && at.y <= free.bottom) return false;
      box = { left: at.x - MARK_PX, top: at.y - MARK_PX, right: at.x + MARK_PX, bottom: at.y + MARK_PX };
    } else if (globe) {
      box = globeBox(map, globe);
    } else if (clicked) {
      const at = map.latLngToContainerPoint(clicked);
      box = { left: at.x - CLICK_BOX.side, top: at.y - CLICK_BOX.above, right: at.x + CLICK_BOX.side, bottom: at.y + CLICK_BOX.below };
    } else {
      return false;
    }
    const shift = revealShift(free, box);
    if (shift.x === 0 && shift.y === 0) return false;
    map.panBy([-shift.x, -shift.y], { animate: !reduceMotion(), duration: 0.3 });
    // Sin animación (o un salto más grande que el mapa) ya terminó: moveend fue en el acto.
    return moving;
  };

  /** Espera a que la ficha aparezca y deje de cambiar de tamaño, y corre el mapa. */
  const schedule = (clicked: L.LatLng | null) => {
    cancel();
    const token = run;
    container.setAttribute(KEEP_IN_VIEW_ATTR, 'pending');
    const started = performance.now();
    let shown = 0;
    let last = '';
    let still = 0;
    const step = () => {
      frame = 0;
      const r = document.querySelector('[data-surface]')?.getBoundingClientRect();
      const now = performance.now();
      if (!r) {
        // Sin ficha a la vista no hay nada que esquivar todavía.
        if (now - started < SURFACE_TIMEOUT_MS) frame = requestAnimationFrame(step);
        else finish(token);
        return;
      }
      shown ||= now;
      const shape = `${r.left},${r.top},${r.width},${r.height}`;
      still = shape === last ? still + 1 : 0;
      last = shape;
      if ((still >= 3 && now - shown > 120) || now - shown > SETTLE_TIMEOUT_MS) {
        if (reveal(clicked)) {
          container.setAttribute(KEEP_IN_VIEW_ATTR, 'panning');
          map.once('moveend', () => finish(token));
        } else {
          finish(token);
        }
        return;
      }
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
  };

  // Un toque nuevo en el mapa (un arrastre que empieza) gana a lo pendiente.
  const onPointerDown = (e: PointerEvent) => {
    cancel();
    lastDown = { at: performance.now(), latlng: map.mouseEventToLatLng(e) };
  };
  // En captura del documento: el clic de una micro no sigue de largo al mapa.
  const onClick = (e: MouseEvent) => {
    const target = e.target instanceof Node ? e.target : null;
    if (!target || !container.contains(target) || !mapTouchActive(map)) return;
    if (target instanceof Element && target.closest('.leaflet-control-container')) return;
    if (document.querySelector('[data-surface]')) schedule(null);
  };
  const onSnap = new MutationObserver((records) => {
    if (!records.some((r) => r.target instanceof Element && r.target.hasAttribute('data-surface'))) return;
    if (mapTouchActive(map) && openMapTooltip(map)) schedule(null);
  });
  const onMoveStart = () => {
    moving = true;
  };
  const onMoveEnd = () => {
    moving = false;
  };

  container.addEventListener('pointerdown', onPointerDown, true);
  document.addEventListener('click', onClick, true);
  onSnap.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['data-snap'] });
  map.on('movestart', onMoveStart);
  map.on('moveend', onMoveEnd);

  return {
    selected() {
      if (!lastDown || performance.now() - lastDown.at > SELECT_WINDOW_MS) return;
      schedule(lastDown.latlng);
    },
    detach() {
      cancel();
      container.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('click', onClick, true);
      onSnap.disconnect();
      map.off('movestart', onMoveStart);
      map.off('moveend', onMoveEnd);
    },
  };
}
