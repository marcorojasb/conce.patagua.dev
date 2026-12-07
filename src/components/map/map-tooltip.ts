// Un solo tooltip para todo el mapa: trazados, paradas, paraderos, capas
// temáticas, marcadores y micros. Antes cada parada y cada micro traía el suyo
// (miles de L.Tooltip y, al abrirse, un reflow por cada uno). El contenido se
// arma con textContent, nunca con HTML: los nombres vienen de datasets externos.
//
// Formato común: línea principal en negrita y una secundaria apagada.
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

type TooltipSource = 'feature' | 'vehicle';

/** Marca del clic que repite una capa cuando se toca su globo. */
const FROM_TOOLTIP = 'fromMapTooltip';

/** Qué muestra el globo, para seguirlo (una micro que avanza) y para el toque sobre el globo. */
export interface MapTooltipOwner {
  /** Identifica lo señalado (una micro: su id); moveMapTooltip y mapTooltipKey lo usan. */
  key?: string;
  /** Con el dedo, tocar el globo hace esto (lo mismo que tocar lo señalado). */
  onTap?: () => void;
}

interface TooltipState {
  tooltip: L.Tooltip;
  primary: HTMLElement;
  secondary: HTMLElement;
  source: TooltipSource | null;
  enabled: boolean;
  /** El último pointerdown fue un dedo o un lápiz, no un mouse. */
  touching: boolean;
  /** Se abrió (o cambió) después del pointerdown de un toque: el clic de ese toque no lo cierra. */
  openedByTouch: boolean;
  key: string | null;
  onTap: (() => void) | null;
}

const states = new WeakMap<L.Map, TooltipState>();

function stateFor(map: L.Map): TooltipState {
  let state = states.get(map);
  if (state) return state;
  const content = document.createElement('div');
  content.className = 'map-tooltip';
  const primary = document.createElement('div');
  primary.className = 'map-tooltip-primary';
  const secondary = document.createElement('div');
  secondary.className = 'map-tooltip-secondary';
  content.append(primary, secondary);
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
    primary,
    secondary,
    source: null,
    enabled: true,
    touching: false,
    openedByTouch: false,
    key: null,
    onTap: null,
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
  map.on('preclick', () => {
    if (created.touching && !created.openedByTouch) hideMapTooltip(map);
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
  states.set(map, created);
  return created;
}

function setContent(state: TooltipState, primary: string, secondary: string | undefined): void {
  if (state.primary.textContent !== primary) state.primary.textContent = primary;
  const second = secondary ?? '';
  if (state.secondary.textContent !== second) state.secondary.textContent = second;
  state.secondary.hidden = second === '';
}

export function showMapTooltip(
  map: L.Map,
  latlng: L.LatLngExpression,
  primary: string,
  secondary?: string,
  source: TooltipSource = 'feature',
  owner: MapTooltipOwner = {},
): void {
  const state = stateFor(map);
  if (!state.enabled) return;
  if (state.source === 'vehicle' && source === 'feature') return;
  setContent(state, primary, secondary);
  state.source = source;
  state.key = owner.key ?? null;
  state.onTap = owner.onTap ?? null;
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
export function moveMapTooltip(
  map: L.Map,
  key: string,
  latlng: L.LatLngExpression,
  primary: string,
  secondary?: string,
): void {
  const state = states.get(map);
  if (!state || state.source === null || state.key !== key) return;
  setContent(state, primary, secondary);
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
  state.source = null;
  state.key = null;
  state.onTap = null;
  if (map.hasLayer(state.tooltip)) map.removeLayer(state.tooltip);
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
  text: (e: L.LeafletMouseEvent) => { primary: string; secondary?: string; at?: L.LatLngExpression },
  options: { sticky?: boolean } = {},
): void {
  stateFor(map);
  const show = (e: L.LeafletMouseEvent) => {
    const { primary, secondary, at } = text(e);
    const where = at ?? e.latlng;
    showMapTooltip(map, where, primary, secondary, 'feature', {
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
