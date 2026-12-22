// Un solo tooltip para todo el mapa: trazados, paradas, paraderos, capas
// temáticas, marcadores y micros. Antes cada parada y cada micro traía el suyo
// (miles de L.Tooltip y, al abrirse, un reflow por cada uno). El contenido lo
// arma tooltip-content.ts, con nodos y textContent, nunca con HTML.
//
// Formato común, de lo más a lo menos importante (MapTooltipContent): una
// línea principal en negrita, con una marca delante cuando la hay (la
// insignia de la línea, la muestra del tramo o el pictograma del paradero);
// una fila del medio a tamaño normal (el estado del dato de una micro, con su
// pictograma de en vivo, viejo o según horario); y una última apagada y chica.
// Así una micro se lee «[201] a Concepción» / «GPS hace 50 s» / «Patente …»
// sin crecer: antes era un párrafo en negrita de tres líneas.
//
// Una micro bajo el puntero tiene prioridad sobre el trazado de abajo; eligiendo
// un punto del planificador no se muestra nada (setMapTooltipEnabled).
//
// En el teléfono no hay "pasar por encima": el navegador emula el mouseover
// justo antes del clic del mismo toque. Reglas con el dedo:
// - El globo de lo que se toca se queda hasta tocar otro lugar del mapa, abra o
//   no una ficha. Leaflet cierra todo tooltip no `permanent` en el `preclick`
//   de cualquier clic, así que es `permanent` y el cierre por toque es propio.
// - Un segundo toque sobre lo mismo no trae mouseover nuevo (el navegador y el
//   canvas lo siguen dando por "encima"): el clic vuelve a abrir su globo
//   (bindMapTooltip y los marcadores), si no el `preclick` lo cerraba.
// - El globo se puede tocar: hace lo mismo que tocar lo que señala ("ver la
//   ficha", "ver llegadas"), o nada si no hay ficha. Antes el toque lo
//   atravesaba y caía en el mapa de arriba del dato, que lo cerraba.
// - Salir de lo señalado no lo cierra (leaveMapTooltip): esas salidas las
//   emula el navegador. Chrome en Android, justo después del clic, manda un
//   mouseout hacia la última posición del mouse (otro lugar de la página)
//   porque el globo que aparece cambia lo que hay bajo el dedo.
// Con el mouse lo manda el puntero: se abre al pasar y se cierra al salir.

import L from 'leaflet';
import { tooltipRows, type MapTooltipContent } from '@/components/map/tooltip-content';

type TooltipSource = 'feature' | 'vehicle';

/** Marca del clic que repite una capa cuando se toca su globo. */
const FROM_TOOLTIP = 'fromMapTooltip';

/** Qué muestra el globo, para seguirlo (una micro que avanza) y para el toque sobre el globo. */
export interface MapTooltipOwner {
  /** Identifica lo señalado (una micro: su id); moveMapTooltip y mapTooltipKey lo usan. */
  key?: string;
  /** Con el dedo, tocar el globo hace esto (lo mismo que tocar lo señalado). */
  onTap?: () => void;
  /**
   * Se abre desde fuera del mapa (una fila de la ficha): el toque no pasó por
   * el contenedor del mapa, así que se dice aquí si fue con el dedo. Con el
   * dedo queda como si se hubiera tocado la micro: hasta tocar otro lugar.
   */
  touch?: boolean;
  /**
   * Cuando el globo se cierra o pasa a señalar otra cosa (otra `key`). Un globo
   * que se vuelve a abrir sobre lo mismo sin `onClose` conserva el anterior.
   */
  onClose?: () => void;
}

interface TooltipState {
  tooltip: L.Tooltip;
  content: HTMLElement;
  /** Lo que muestra (JSON de MapTooltipContent): no se rehace si no cambió. */
  shown: string;
  source: TooltipSource | null;
  enabled: boolean;
  /** El último pointerdown fue un dedo o un lápiz, no un mouse. */
  touching: boolean;
  /** Se abrió (o cambió) después del pointerdown de un toque: el clic de ese toque no lo cierra. */
  openedByTouch: boolean;
  key: string | null;
  onTap: (() => void) | null;
  onClose: (() => void) | null;
  /** Un dedo apoyado sobre el globo: sus nodos no se rehacen hasta que se levanta. */
  pressed: boolean;
  /** Lo que llegó para mostrar mientras el dedo estaba apoyado. */
  pending: MapTooltipContent | null;
  /** El zoom se está animando: lo dibujado no está donde Leaflet lo busca. */
  zooming: boolean;
}

const states = new WeakMap<L.Map, TooltipState>();

function stateFor(map: L.Map): TooltipState {
  let state = states.get(map);
  if (state) return state;
  const content = document.createElement('div');
  content.className = 'map-tooltip';
  const tooltip = L.tooltip({
    direction: 'top',
    offset: [0, -10],
    opacity: 1,
    className: 'map-tooltip-wrap',
    permanent: true,
  });
  tooltip.setContent(content);
  const created: TooltipState = {
    tooltip,
    content,
    shown: '',
    source: null,
    enabled: true,
    touching: false,
    openedByTouch: false,
    key: null,
    onTap: null,
    onClose: null,
    pressed: false,
    pending: null,
    zooming: false,
  };
  map.getContainer().addEventListener(
    'pointerdown',
    (e) => {
      created.touching = e.pointerType !== 'mouse';
      created.openedByTouch = false;
    },
    true,
  );
  // Un mouse de verdad que se mueve (tablet o notebook con pantalla táctil)
  // vuelve a las reglas del mouse; los eventos de mouse emulados de un toque no
  // traen pointermove de tipo mouse.
  map.getContainer().addEventListener(
    'pointermove',
    (e) => {
      if (e.pointerType === 'mouse') created.touching = false;
    },
    true,
  );
  // Mientras dura un zoom (250 ms tras un doble toque o una rueda) todo se
  // mueve y no se busca qué hay bajo el dedo: un toque sobre la micro del globo
  // no la encontraba y caía en el mapa, que lo cerraba (un tercer toque
  // rápido). Se deja.
  map.on('zoomstart', () => {
    created.zooming = true;
  });
  // moveend: un vuelo que se corta con el dedo termina sin zoomend.
  map.on('zoomend moveend', () => {
    created.zooming = false;
  });
  map.on('preclick', () => {
    if (created.touching && !created.openedByTouch && !created.zooming) hideMapTooltip(map);
  });
  // Toques sobre el globo: se manejan desde el contenedor, en captura, y no
  // llegan al mapa (ni preclick ni el hover de micros o parques de debajo). Sin
  // listeners en el nodo del globo: en iPhone, contenido que aparece con el
  // mouseover emulado y responde a clics se toma por un menú y el toque se
  // queda en "pasar por encima" (no hay clic). touchstart y pointerdown siguen
  // de largo: un arrastre que empieza sobre el globo mueve el mapa. Tampoco
  // pasa el mouseout de lo tocado hacia el globo: el toque sobre el globo lo
  // emula y cerraría el globo antes de su clic.
  const onGlobeEvent = (e: Event) => {
    const el = tooltip.getElement();
    if (!el) return;
    const inGlobe = (n: EventTarget | null) => n instanceof Node && el.contains(n);
    const related = e.type === 'mouseout' && inGlobe((e as MouseEvent).relatedTarget);
    if (!inGlobe(e.target) && !related) return;
    e.stopPropagation();
    if (e.type === 'click') created.onTap?.();
  };
  for (const type of ['click', 'dblclick', 'mousedown', 'mouseup', 'mouseover', 'mousemove', 'mouseout']) {
    map.getContainer().addEventListener(type, onGlobeEvent, true);
  }
  // Un dedo que empieza sobre el globo: los touchmove van al nodo donde empezó
  // el toque y, si ese nodo sale del documento (el globo de una micro se rehace
  // cuando cambia su texto: «hace N s», «~190 m adelante»), no llegan al mapa y
  // el arrastre se corta a medio camino (Chrome en Android).
  // Mientras el dedo está apoyado el contenido nuevo espera (setContent).
  map.getContainer().addEventListener(
    'touchstart',
    (e) => {
      const el = tooltip.getElement();
      created.pressed = !!el && e.target instanceof Node && el.contains(e.target);
    },
    { capture: true, passive: true },
  );
  for (const type of ['touchend', 'touchcancel']) {
    map.getContainer().addEventListener(
      type,
      (e) => {
        if ((e as TouchEvent).touches.length === 0) releaseGlobe(created);
      },
      { capture: true, passive: true },
    );
  }
  states.set(map, created);
  return created;
}

function setContent(state: TooltipState, content: MapTooltipContent, source: TooltipSource): void {
  const shown = JSON.stringify(content);
  state.content.dataset.source = source;
  if (state.shown === shown) return;
  state.shown = shown;
  if (state.pressed) {
    state.pending = content;
    return;
  }
  state.content.replaceChildren(...tooltipRows(content));
}

/** El dedo se levantó (o el globo se cerró): muestra lo que quedó esperando. */
function releaseGlobe(state: TooltipState): void {
  state.pressed = false;
  if (!state.pending) return;
  state.content.replaceChildren(...tooltipRows(state.pending));
  state.pending = null;
}

export function showMapTooltip(
  map: L.Map,
  latlng: L.LatLngExpression,
  content: MapTooltipContent,
  source: TooltipSource = 'feature',
  owner: MapTooltipOwner = {},
): void {
  const state = stateFor(map);
  if (!state.enabled) return;
  if (state.source === 'vehicle' && source === 'feature') return;
  setContent(state, content, source);
  const key = owner.key ?? null;
  if (state.source === null || key !== state.key) {
    closeOwner(state);
    state.onClose = owner.onClose ?? null;
  } else if (owner.onClose) {
    state.onClose = owner.onClose;
  }
  state.source = source;
  state.key = key;
  state.onTap = owner.onTap ?? null;
  if (owner.touch != null) state.touching = owner.touch;
  if (state.touching) state.openedByTouch = true;
  state.tooltip.setLatLng(latlng);
  if (!map.hasLayer(state.tooltip)) state.tooltip.addTo(map);
  // Solo con el dedo: con el mouse el globo no recibe eventos (pasar sobre él
  // no debe tapar lo de abajo). Un globo sin nada que hacer (un parque) también
  // recibe el toque: si no, lo atraviesa y cae en el mapa, que lo cierra.
  state.tooltip.getElement()?.classList.toggle('is-tappable', state.touching);
}

/** El globo abierto: su nodo y el punto que señala (keep-in-view.ts lo deja a la vista), o null. */
export function openMapTooltip(map: L.Map): { element: HTMLElement; latlng: L.LatLng } | null {
  const state = states.get(map);
  if (!state || state.source === null || !map.hasLayer(state.tooltip)) return null;
  const element = state.tooltip.getElement();
  const latlng = state.tooltip.getLatLng();
  return element && latlng ? { element, latlng } : null;
}

/** La clave de lo que muestra el globo abierto (ver MapTooltipOwner), o null. */
export function mapTooltipKey(map: L.Map): string | null {
  const state = states.get(map);
  return state && state.source !== null ? state.key : null;
}

/**
 * Mueve y actualiza el globo si sigue mostrando `key` (una micro que avanzó o
 * trae datos nuevos). No cuenta como abierto por un toque: un redibujo entre
 * el pointerdown y el clic de un toque en otro lugar no debe salvarlo del cierre.
 */
export function moveMapTooltip(map: L.Map, key: string, latlng: L.LatLngExpression, content: MapTooltipContent): void {
  const state = states.get(map);
  if (!state || state.source === null || state.key !== key) return;
  setContent(state, content, state.source);
  state.tooltip.setLatLng(latlng);
}

/**
 * Prepara el globo del mapa (sus listeners) apenas se crea el mapa: si no, el
 * primer toque de la sesión no se veía como toque.
 */
export function initMapTooltip(map: L.Map): void {
  stateFor(map);
}

/** El último pointerdown sobre el mapa fue un dedo o un lápiz. */
export function mapTouchActive(map: L.Map): boolean {
  return states.get(map)?.touching === true;
}

/** Con `source`, solo lo cierra si lo abrió esa fuente (una micro no cierra el de un trazado y viceversa). */
export function hideMapTooltip(map: L.Map, source?: TooltipSource): void {
  const state = states.get(map);
  if (!state || state.source === null) return;
  if (source && state.source !== source) return;
  // Sacarlo del mapa saca también el nodo tocado: el touchend ya no llega al contenedor.
  releaseGlobe(state);
  state.source = null;
  state.key = null;
  state.onTap = null;
  if (map.hasLayer(state.tooltip)) map.removeLayer(state.tooltip);
  closeOwner(state);
}

function closeOwner(state: TooltipState): void {
  const done = state.onClose;
  state.onClose = null;
  done?.();
}

/**
 * Cierre por salir de lo señalado: un mouseout, o un mousemove que ya no lo
 * encuentra. Con el dedo no cuenta (ver arriba): el globo se va al tocar otro
 * lugar del mapa o con el globo de otra cosa. Devuelve si lo cerró.
 */
export function leaveMapTooltip(map: L.Map, source?: TooltipSource): boolean {
  if (states.get(map)?.touching) return false;
  hideMapTooltip(map, source);
  return true;
}

export function setMapTooltipEnabled(map: L.Map, enabled: boolean): void {
  const state = stateFor(map);
  state.enabled = enabled;
  if (!enabled) hideMapTooltip(map);
}

/**
 * Enchufa el tooltip compartido a una capa de Leaflet (canvas o marcador).
 * Con el dedo, el clic vuelve a abrir su globo (un segundo toque sobre lo mismo
 * no trae mouseover) y tocar el globo repite el clic de la capa, si lo escucha.
 */
export function bindMapTooltip(
  layer: L.Layer,
  map: L.Map,
  text: (e: L.LeafletMouseEvent) => MapTooltipContent & { at?: L.LatLngExpression },
  options: { sticky?: boolean } = {},
): void {
  stateFor(map);
  const show = (e: L.LeafletMouseEvent) => {
    const { at, ...content } = text(e);
    const where = at ?? e.latlng;
    showMapTooltip(map, where, content, 'feature', {
      onTap: () => layer.fire('click', { latlng: L.latLng(where), [FROM_TOOLTIP]: true }),
    });
  };
  layer.on('mouseover', show);
  if (options.sticky) layer.on('mousemove', show);
  layer.on('mouseout', () => leaveMapTooltip(map, 'feature'));
  layer.on('click', (e: L.LeafletMouseEvent) => {
    // El clic repetido desde el globo no trae la capa de origen (un grupo como
    // los tramos de velocidad no sabría cuál): el globo ya está bien.
    if (!(FROM_TOOLTIP in e) && mapTouchActive(map)) show(e);
  });
}
