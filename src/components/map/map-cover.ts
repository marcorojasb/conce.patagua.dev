// Lo que tapan la superficie abierta, los controles de arriba a la izquierda y
// los botones de la derecha, y cómo centrar un punto en la parte del mapa que
// queda a la vista. Lo usan los vuelos pedidos por la navegación
// (conce-map.tsx) y "Mi ubicación".

import L from 'leaflet';
import { matchesMedia, SM_QUERY } from '@/lib/breakpoints';

// Lo que tapa la superficie abierta ([data-surface]: panel derecho en
// escritorio, hoja inferior en móvil) o, sin ella, «Cerca de ti» como hoja de
// abajo del teléfono ([data-map-sheet]), en px del contenedor del mapa. Al
// centrar se descuenta para que lo pedido quede en la parte visible. Si la
// superficie todavía no está en el DOM (se carga diferida), se usan las
// medidas de diseño, las mismas de FloatingInfoPanel (380 px de ancho, 420
// desde 1360): con otro ancho el encuadre cambiaba según cuánto tardara la
// ficha en cargar. Nunca más del 70 % del ancho ni del 80 % del alto: en un
// teléfono de 664 px, la hoja a la mitad y «Micros en el mapa» con dos filas
// tapan el 77 %, y con un tope menor la línea quedaba bajo la hoja.
const COVER_GAP_PX = 12;
const FALLBACK_PANEL = { right: 64, sheetRatio: 0.58, sheetBottom: 8 };

function fallbackPanelWidth(): number {
  return window.innerWidth >= 1360 ? 420 : 380;
}

export interface Covered {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

/**
 * Lo que tapa "Micros en el mapa" y los avisos ([data-map-overlay], arriba a
 * la izquierda). En un teléfono ocupan casi todo el ancho: se descuenta por
 * arriba. En escritorio son una columna angosta que con el detalle GPS o la
 * tarjeta de inicio se alarga: se descuenta por el lado que quita menos mapa.
 */
function coveredByOverlay(rect: DOMRect, maxTop: number): Pick<Covered, 'top' | 'left'> {
  const overlay = document.querySelector('[data-map-overlay="top-left"]')?.getBoundingClientRect();
  if (!overlay || overlay.width === 0 || overlay.height === 0) return { top: 0, left: 0 };
  const width = overlay.right - rect.left + COVER_GAP_PX;
  const height = overlay.bottom - rect.top + COVER_GAP_PX;
  if (overlay.width > rect.width / 2 || height / rect.height <= width / rect.width) {
    return { top: Math.min(Math.max(0, height), rect.height * maxTop), left: 0 };
  }
  return { top: 0, left: Math.min(Math.max(0, width), rect.width * 0.4) };
}

/**
 * Lo que tapan los botones del mapa ([data-map-rail], arriba a la derecha),
 * contado desde el borde derecho. Al encuadrar un recorrido o un corredor su
 * extremo (y el pin del pueblo, centrado en él) no debe quedar bajo ellos.
 */
export function coveredByRail(map: L.Map): number {
  const rect = map.getContainer().getBoundingClientRect();
  const rail = document.querySelector('[data-map-rail]')?.getBoundingClientRect();
  if (!rail || rail.width === 0 || rail.height === 0) return 0;
  return Math.min(Math.max(0, rect.right - rail.left + COVER_GAP_PX), rect.width * 0.3);
}

/**
 * `maxTop`: tope de lo que se descuenta por arriba en el teléfono. El 35 % deja
 * mapa de sobra para centrar un punto; para encuadrar varios cerca del punto
 * propio ("Cerca de ti") se descuenta lo que de verdad tapa la columna.
 */
export function coveredBySurface(map: L.Map, surfaceOpen: boolean, maxTop = 0.35): Covered {
  const rect = map.getContainer().getBoundingClientRect();
  const { top, left } = coveredByOverlay(rect, maxTop);
  const clampRight = (v: number) => Math.min(Math.max(0, v), rect.width * 0.7 - left);
  const clampBottom = (v: number) => Math.min(Math.max(0, v), rect.height * 0.8 - top);
  if (!surfaceOpen) {
    // Sin ficha, en el teléfono puede ir «Cerca de ti» como hoja de abajo ([data-map-sheet]).
    const sheet = document.querySelector('[data-map-sheet]')?.getBoundingClientRect();
    const bottom = sheet && sheet.width > 0 && sheet.height > 0 ? clampBottom(rect.bottom - sheet.top + COVER_GAP_PX) : 0;
    return { top, right: 0, bottom, left };
  }
  const surface = document.querySelector('[data-surface]')?.getBoundingClientRect();
  if (surface && surface.width > 0 && surface.height > 0) {
    // Panel a la derecha (escritorio) u hoja abajo (móvil), según dónde quedó.
    if (surface.left > rect.left + rect.width / 2) {
      return { top, right: clampRight(rect.right - surface.left + COVER_GAP_PX), bottom: 0, left };
    }
    return { top, right: 0, bottom: clampBottom(rect.bottom - surface.top + COVER_GAP_PX), left };
  }
  if (matchesMedia(SM_QUERY)) {
    const panelLeft = window.innerWidth - FALLBACK_PANEL.right - fallbackPanelWidth() - COVER_GAP_PX;
    return { top, right: clampRight(rect.right - panelLeft), bottom: 0, left };
  }
  const sheetTop = window.innerHeight * (1 - FALLBACK_PANEL.sheetRatio) - FALLBACK_PANEL.sheetBottom;
  return { top, right: 0, bottom: clampBottom(rect.bottom - sheetTop), left };
}

/** Centra `lat,lng` en la parte visible (el centro se corre la mitad de lo tapado). */
export function centerOnPoint(
  map: L.Map,
  lat: number,
  lng: number,
  zoom: number,
  covered: Covered,
  reduceMotion: boolean,
): void {
  const center = map.unproject(
    map.project([lat, lng], zoom).add([(covered.right - covered.left) / 2, (covered.bottom - covered.top) / 2]),
    zoom,
  );
  if (reduceMotion) map.setView(center, zoom, { animate: false });
  else map.flyTo(center, zoom, { duration: 0.7 });
}

/** El punto (px del contenedor) cae dentro de la parte visible, achicada `inset` (0–0,5) por lado. */
export function pointInVisibleArea(map: L.Map, point: L.Point, covered: Covered, inset: number): boolean {
  const size = map.getSize();
  const left = covered.left;
  const right = size.x - covered.right;
  const top = covered.top;
  const bottom = size.y - covered.bottom;
  const dx = (right - left) * inset;
  const dy = (bottom - top) * inset;
  return point.x >= left + dx && point.x <= right - dx && point.y >= top + dy && point.y <= bottom - dy;
}

/**
 * Encuadra `bounds` en la parte visible, con el zoom entre `minZoom` y
 * `maxZoom` (como fitBounds de Leaflet, que no acepta zoom mínimo).
 */
export function fitInVisibleArea(
  map: L.Map,
  bounds: L.LatLngBounds,
  covered: Covered,
  minZoom: number,
  maxZoom: number,
  reduceMotion: boolean,
): void {
  const topLeft = L.point(covered.left + COVER_GAP_PX, covered.top + COVER_GAP_PX);
  const bottomRight = L.point(covered.right + COVER_GAP_PX, covered.bottom + COVER_GAP_PX);
  const zoom = Math.max(minZoom, Math.min(maxZoom, map.getBoundsZoom(bounds, false, topLeft.add(bottomRight))));
  const middle = map
    .project(bounds.getSouthWest(), zoom)
    .add(map.project(bounds.getNorthEast(), zoom))
    .divideBy(2)
    .add(bottomRight.subtract(topLeft).divideBy(2));
  const center = map.unproject(middle, zoom);
  if (reduceMotion) map.setView(center, zoom, { animate: false });
  else map.flyTo(center, zoom, { duration: 0.7 });
}

/** Cuánto lleva quieta la superficie antes de darla por acomodada. */
const SETTLED_MS = 120;

/**
 * Avisa cuando la superficie aparece, se va o termina de cambiar de tamaño (la
 * hoja que se arrastra, una ficha que carga): el mapa no se mueve, pero la
 * parte a la vista ya es otra.
 */
export function watchSurface(onSettled: () => void): () => void {
  let timer = 0;
  let watched: Element | null = null;
  const settle = () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(onSettled, SETTLED_MS);
  };
  const resize = new ResizeObserver(settle);
  const find = () => {
    const surface = document.querySelector('[data-surface]');
    if (surface === watched) return;
    resize.disconnect();
    watched = surface;
    if (surface) resize.observe(surface);
    else settle();
  };
  const appear = new MutationObserver(find);
  appear.observe(document.body, { subtree: true, childList: true });
  find();
  return () => {
    window.clearTimeout(timer);
    resize.disconnect();
    appear.disconnect();
  };
}
