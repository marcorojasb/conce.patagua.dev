// Clics y puntero del mapa que no son de una capa de Leaflet:
// - Eligiendo un punto del planificador, todo clic sobre el mapa es ese punto:
//   se captura antes que Leaflet (fase de captura en el contenedor) y no abre
//   nada más, ni línea, ni paradero, ni micro. Cursor en cruz y sin tooltips.
// - Fuera de eso, un clic sobre una micro (canvas sin eventos) la elige; si no
//   hay micro bajo el dedo, Leaflet lo maneja como siempre. El radio holgado
//   del dedo (vehicle-hit-grid.ts) vale solo donde no hay nada más: con una
//   línea, tramo o paradero del canvas compartido bajo el dedo (lo marca
//   `leaflet-interactive`), la micro gana solo con el radio del mouse, el de
//   la insignia. Si no, tocar un tramo de velocidad abría la micro de al lado
//   (20 px son ~380 m con zoom 13) y su globo se veía un instante.
// - Puntero sobre una micro: el tooltip compartido, una vez por cuadro. Al
//   elegirla queda su globo (con el dedo hasta tocar otro lugar del mapa) y la
//   sigue mientras avanza; se cierra si deja de dibujarse por más de un momento
//   (VEHICLE_GONE_GRACE_MS).
// - Salir del mapa: Leaflet no avisa el 'mouseout' del mapa cuando el puntero
//   sale desde el canvas compartido (que casi lo cubre todo), y el globo de una
//   micro o de un parque quedaba pegado al irse a un panel. Se avisa aquí.
// - Toque contra arrastre: el mismo umbral que el arrastre del mapa de Leaflet
//   (suma de |dx| y |dy|), más holgado con el dedo. Con los 3 px de Leaflet, un
//   dedo que se corría 4 px movía el mapa y el toque no abría nada (el globo sí
//   aparecía, por el mouseover emulado).
// Los marcadores DOM, los popups, los controles y el globo se manejan solos:
// sus clics se ignoran aquí.

import L from 'leaflet';
import {
  hideMapTooltip,
  initMapTooltip,
  leaveMapTooltip,
  mapTooltipKey,
  moveMapTooltip,
  setMapTooltipEnabled,
  showMapTooltip,
} from '@/components/map/map-tooltip';
import type { MapTooltipContent } from '@/components/map/tooltip-content';
import type { DrawnVehicle } from '@/components/map/vehicle-canvas-layer';
import type { LatLng, MapVehicle } from '@/types/ui-contracts';

const IGNORED_TARGETS = '.leaflet-marker-pane, .leaflet-popup-pane, .leaflet-tooltip-pane, .leaflet-control-container';
/** Movimiento (|dx| + |dy|, px) desde el que un toque o clic es un arrastre. */
export const TAP_SLOP_PX = { touch: 10, mouse: 3 } as const;
/**
 * Una micro que deja de dibujarse un momento no cierra su globo: al elegir una
 * micro que se veía por la ficha de un paradero, sale de las llegadas del
 * paradero y vuelve con las de su línea cuando llegan (un segundo o menos), con
 * el mismo id. Si no vuelve en este tiempo, se cierra.
 */
export const VEHICLE_GONE_GRACE_MS = 3000;

/**
 * Globo de una micro: «[201] a Concepción» con sus atributos, el estado del
 * dato (en vivo, viejo o según el programa) y al final los detalles.
 */
export function vehicleTooltipContent(vehicle: MapVehicle): MapTooltipContent {
  const { destination, status, note, detail } = vehicle.tooltip;
  const gps = vehicle.kind === 'gps';
  return {
    mark: { kind: 'route', code: vehicle.code, color: vehicle.color },
    primary: destination ?? '',
    to: destination != null,
    // Una estimación de Horario nunca lleva atributos del bus (no los sabe).
    universalAccess: gps && vehicle.universalAccess === true,
    electric: gps && vehicle.electric === true,
    middle: { text: status, tone: gps ? (vehicle.stale ? 'stale' : 'live') : 'estimate', ...(note ? { note } : {}) },
    ...(detail ? { secondary: detail } : {}),
  };
}

export interface MapInteractionHandlers {
  onPick: (point: LatLng) => void;
  /** La micro bajo el punto; `touch` agranda el radio (vehicle-hit-grid.ts). */
  hitVehicle: (containerPoint: L.Point, touch: boolean) => MapVehicle | null;
  /** Dónde quedó dibujada una micro en el último cuadro (null: no se dibujó). */
  drawnVehicle: (id: string) => DrawnVehicle | null;
  onSelectVehicle: (vehicle: MapVehicle) => void;
}

export interface MapInteraction {
  setPicking: (picking: boolean) => void;
  /**
   * Abre el globo de una micro pedida desde fuera del mapa (una llegada de la
   * ficha del paradero), como si se hubiera tocado: lo sigue mientras avanza.
   * `onClose`: cuando ese globo se cierra o pasa a otra cosa. Devuelve si lo
   * abrió (eligiendo un punto del planificador no hay globos).
   */
  showVehicle: (vehicle: MapVehicle, touch: boolean, onClose?: () => void) => boolean;
  /** Tras cada cuadro de micros: el globo de una micro la sigue o se cierra si ya no está. */
  followVehicleTooltip: () => void;
  detach: () => void;
}

interface DraggableInternals {
  _draggable?: { options: { clickTolerance: number } };
}

export function attachMapInteraction(map: L.Map, handlers: MapInteractionHandlers): MapInteraction {
  const container = map.getContainer();
  let picking = false;
  let down: { x: number; y: number; touch: boolean } | null = null;
  let hoverFrame = 0;
  let lastMove: L.LeafletMouseEvent | null = null;
  let overVehicle = false;

  const setOverVehicle = (value: boolean) => {
    if (value === overVehicle) return;
    overVehicle = value;
    container.classList.toggle('is-over-vehicle', value);
  };

  const onPointerDown = (e: PointerEvent) => {
    const touch = e.pointerType === 'touch' || e.pointerType === 'pen';
    down = { x: e.clientX, y: e.clientY, touch };
    // El arrastre del mapa empieza con el mismo umbral (corre antes que el de
    // Leaflet: captura en el contenedor y pointerdown antes que touchstart).
    const draggable = (map.dragging as unknown as DraggableInternals)._draggable;
    if (draggable) draggable.options.clickTolerance = touch ? TAP_SLOP_PX.touch : TAP_SLOP_PX.mouse;
  };

  const showVehicle = (vehicle: MapVehicle, touch?: boolean, onClose?: () => void) => {
    const drawn = handlers.drawnVehicle(vehicle.id);
    showMapTooltip(
      map,
      drawn ? [drawn.lat, drawn.lng] : [vehicle.lat, vehicle.lng],
      vehicleTooltipContent(vehicle),
      'vehicle',
      { key: vehicle.id, onTap: () => handlers.onSelectVehicle(vehicle), ...(touch != null ? { touch } : {}), ...(onClose ? { onClose } : {}) },
    );
  };

  const onClick = (e: MouseEvent) => {
    const target = e.target instanceof Element ? e.target : null;
    if (target?.closest(IGNORED_TARGETS)) return;
    if (down) {
      const moved = Math.abs(e.clientX - down.x) + Math.abs(e.clientY - down.y);
      if (moved >= (down.touch ? TAP_SLOP_PX.touch : TAP_SLOP_PX.mouse)) return;
    }
    if (picking) {
      e.stopImmediatePropagation();
      e.preventDefault();
      const latlng = map.mouseEventToLatLng(e);
      handlers.onPick({ lat: latlng.lat, lng: latlng.lng });
      return;
    }
    const overFeature = target?.classList.contains('leaflet-interactive') === true;
    const vehicle = handlers.hitVehicle(map.mouseEventToContainerPoint(e), down?.touch === true && !overFeature);
    if (!vehicle) return;
    e.stopImmediatePropagation();
    // Queda el globo de la micro elegida, en lugar del del trazado de abajo. El
    // mousemove emulado del mismo toque dejó un cuadro pendiente que, con el
    // radio del mouse, podría no verla y cerrarlo: se cancela.
    if (hoverFrame) cancelAnimationFrame(hoverFrame);
    hoverFrame = 0;
    lastMove = null;
    handlers.onSelectVehicle(vehicle);
    showVehicle(vehicle);
  };

  const hover = () => {
    hoverFrame = 0;
    const e = lastMove;
    if (!e || picking) return;
    const vehicle = handlers.hitVehicle(e.containerPoint, false);
    setOverVehicle(vehicle != null);
    if (vehicle) showVehicle(vehicle);
    else leaveMapTooltip(map, 'vehicle');
  };

  const onMouseMove = (e: L.LeafletMouseEvent) => {
    lastMove = e;
    if (!hoverFrame && !picking) hoverFrame = requestAnimationFrame(hover);
  };

  const onMouseOut = () => {
    lastMove = null;
    setOverVehicle(false);
    leaveMapTooltip(map, 'vehicle');
  };

  const onLeaveContainer = (e: MouseEvent) => {
    const to = e.relatedTarget;
    if (to instanceof Node && container.contains(to)) return;
    // Solo desde lo que Leaflet no escucha (el canvas de vectores lo marca así);
    // desde lo demás ya avisa él.
    const silenced = (e.target as { _leaflet_disable_events?: boolean } | null)?._leaflet_disable_events === true;
    if (silenced) map.fire('mouseout', { originalEvent: e });
  };

  initMapTooltip(map);
  container.addEventListener('pointerdown', onPointerDown, true);
  container.addEventListener('click', onClick, true);
  container.addEventListener('mouseout', onLeaveContainer);
  map.on('mousemove', onMouseMove);
  map.on('mouseout', onMouseOut);

  let gone: { key: string; timer: ReturnType<typeof setTimeout> } | null = null;
  const clearGone = () => {
    if (gone) clearTimeout(gone.timer);
    gone = null;
  };
  const followVehicleTooltip = () => {
    const key = mapTooltipKey(map);
    if (key === null) {
      clearGone();
      return;
    }
    const drawn = handlers.drawnVehicle(key);
    if (drawn) {
      clearGone();
      moveMapTooltip(map, key, [drawn.lat, drawn.lng], vehicleTooltipContent(drawn.vehicle));
      return;
    }
    if (gone?.key === key) return;
    clearGone();
    gone = {
      key,
      timer: setTimeout(() => {
        gone = null;
        if (mapTooltipKey(map) === key && !handlers.drawnVehicle(key)) hideMapTooltip(map, 'vehicle');
      }, VEHICLE_GONE_GRACE_MS),
    };
  };

  return {
    followVehicleTooltip,
    showVehicle(vehicle, touch, onClose) {
      if (picking) return false;
      showVehicle(vehicle, touch, onClose);
      return true;
    },
    setPicking(next) {
      if (next === picking) return;
      picking = next;
      container.classList.toggle('is-picking', next);
      setMapTooltipEnabled(map, !next);
      if (next) setOverVehicle(false);
    },
    detach() {
      if (hoverFrame) cancelAnimationFrame(hoverFrame);
      clearGone();
      // Sin la capa de micros (apagadas u otra fuente), el globo de una no tiene a quién seguir.
      hideMapTooltip(map, 'vehicle');
      container.removeEventListener('pointerdown', onPointerDown, true);
      container.removeEventListener('click', onClick, true);
      container.removeEventListener('mouseout', onLeaveContainer);
      map.off('mousemove', onMouseMove);
      map.off('mouseout', onMouseOut);
      container.classList.remove('is-picking', 'is-over-vehicle');
      setMapTooltipEnabled(map, true);
    },
  };
}
