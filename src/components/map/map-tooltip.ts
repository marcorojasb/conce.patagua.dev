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
// justo antes del clic del mismo toque. Leaflet cierra todo tooltip no
// `permanent` en el `preclick` de cualquier clic, así que el que abría el toque
// se cerraba al instante (en iPhone se veía menos de lo que dura el
// desvanecido). Por eso es `permanent` y el cierre por clic es propio: con el
// mouse lo manda el puntero (mouseout), y un toque lo cierra salvo que lo haya
// abierto ese mismo toque (tocar otro lugar del mapa lo cierra).

import L from 'leaflet';

type TooltipSource = 'feature' | 'vehicle';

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
  };
  map.getContainer().addEventListener(
    'pointerdown',
    (e) => {
      created.touching = e.pointerType !== 'mouse';
      created.openedByTouch = false;
    },
    true,
  );
  map.on('preclick', () => {
    if (created.touching && !created.openedByTouch) hideMapTooltip(map);
  });
  states.set(map, created);
  return created;
}

export function showMapTooltip(
  map: L.Map,
  latlng: L.LatLngExpression,
  primary: string,
  secondary?: string,
  source: TooltipSource = 'feature',
): void {
  const state = stateFor(map);
  if (!state.enabled) return;
  if (state.source === 'vehicle' && source === 'feature') return;
  if (state.primary.textContent !== primary) state.primary.textContent = primary;
  const second = secondary ?? '';
  if (state.secondary.textContent !== second) state.secondary.textContent = second;
  state.secondary.hidden = second === '';
  state.source = source;
  if (state.touching) state.openedByTouch = true;
  state.tooltip.setLatLng(latlng);
  if (!map.hasLayer(state.tooltip)) state.tooltip.addTo(map);
}

/** Con `source`, solo lo cierra si lo abrió esa fuente (una micro no cierra el de un trazado y viceversa). */
export function hideMapTooltip(map: L.Map, source?: TooltipSource): void {
  const state = states.get(map);
  if (!state || state.source === null) return;
  if (source && state.source !== source) return;
  state.source = null;
  if (map.hasLayer(state.tooltip)) map.removeLayer(state.tooltip);
}

export function setMapTooltipEnabled(map: L.Map, enabled: boolean): void {
  const state = stateFor(map);
  state.enabled = enabled;
  if (!enabled) hideMapTooltip(map);
}

/** Enchufa el tooltip compartido a una capa de Leaflet (canvas o marcador). */
export function bindMapTooltip(
  layer: L.Layer,
  map: L.Map,
  text: (e: L.LeafletMouseEvent) => { primary: string; secondary?: string; at?: L.LatLngExpression },
  options: { sticky?: boolean } = {},
): void {
  const show = (e: L.LeafletMouseEvent) => {
    const { primary, secondary, at } = text(e);
    showMapTooltip(map, at ?? e.latlng, primary, secondary);
  };
  layer.on('mouseover', show);
  if (options.sticky) layer.on('mousemove', show);
  layer.on('mouseout', () => hideMapTooltip(map, 'feature'));
}
