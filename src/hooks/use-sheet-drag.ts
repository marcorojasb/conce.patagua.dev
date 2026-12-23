import {
  useEffect,
  useRef,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react';

// Arrastre vertical de una hoja de abajo del teléfono: la hoja sigue al dedo
// sin transición y, al soltar, quien la usa decide a qué altura queda. Lo usan
// las fichas (FloatingInfoPanel) y «Cerca de ti».

/** Umbral de toque de iOS/Android (~10 px): un dedo que se corre un poco al tocar un botón sigue siendo un toque. */
const DRAG_START_PX = 12;
const DRAG_MIN_HEIGHT_PX = 72;

interface SheetDragOptions {
  sheetRef: RefObject<HTMLElement | null>;
  /** ¿Hay hoja que arrastrar ahora? (bajo `sm`; en escritorio el gesto no aplica). */
  enabled: () => boolean;
  /** Alto máximo mientras se arrastra, medido al empezar. */
  maxHeight: (sheet: HTMLElement) => number;
  /** Al soltar tras un arrastre (dy > 0 es hacia abajo). Devuelve si la altura cambió: así el toque que lo terminó no se cuenta como clic. */
  onRelease: (dy: number) => boolean;
}

interface Drag {
  pointerId: number;
  startY: number;
  startHeight: number;
  maxHeight: number;
  dragging: boolean;
}

export interface SheetDragHandlers {
  onPointerDown: (event: ReactPointerEvent<HTMLElement>) => void;
  onPointerMove: (event: ReactPointerEvent<HTMLElement>) => void;
  onPointerUp: (event: ReactPointerEvent<HTMLElement>) => void;
  onPointerCancel: () => void;
  onClickCapture: (event: ReactMouseEvent) => void;
}

/** Manejadores para la zona de arrastre (manija y encabezado) de una hoja. */
export function useSheetDrag(options: SheetDragOptions): SheetDragHandlers {
  const dragRef = useRef<Drag | null>(null);
  const suppressClickRef = useRef(false);
  // Lo último de quien la usa: el arrastre con el mouse sigue desde window y
  // no debe quedarse con la altura del render en que empezó.
  const optionsRef = useRef(options);
  useEffect(() => {
    optionsRef.current = options;
  });

  const resetStyle = () => {
    const sheet = optionsRef.current.sheetRef.current;
    sheet?.style.removeProperty('height');
    sheet?.style.removeProperty('transition');
  };

  const move = (pointerId: number, clientY: number, captureTarget: Element | null) => {
    const drag = dragRef.current;
    const sheet = optionsRef.current.sheetRef.current;
    if (!drag || drag.pointerId !== pointerId || !sheet) return;
    const dy = clientY - drag.startY;
    if (!drag.dragging) {
      if (Math.abs(dy) < DRAG_START_PX) return;
      drag.dragging = true;
      // La captura recién al confirmar el arrastre: capturar en pointerdown
      // redirigiría el clic de la "×" o de las acciones al contenedor.
      captureTarget?.setPointerCapture(pointerId);
    }
    // La hoja sigue al dedo sin transición; al soltar vuelve a su clase.
    sheet.style.transition = 'none';
    sheet.style.height = `${Math.min(drag.maxHeight, Math.max(DRAG_MIN_HEIGHT_PX, drag.startHeight - dy))}px`;
  };

  const end = (pointerId: number, clientY: number) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== pointerId) return;
    dragRef.current = null;
    if (!drag.dragging) return;
    resetStyle();
    // Solo se descarta el clic si el arrastre cambió algo; un arrastre corto
    // que vuelve a su alto deja pasar el toque.
    suppressClickRef.current = optionsRef.current.onRelease(clientY - drag.startY);
  };

  const cancel = () => {
    dragRef.current = null;
    resetStyle();
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLElement>) => {
    suppressClickRef.current = false;
    const sheet = optionsRef.current.sheetRef.current;
    if (!event.isPrimary || event.button !== 0 || !sheet || !optionsRef.current.enabled()) return;
    if ((event.target as Element).closest('input, textarea, select')) return;
    dragRef.current = {
      pointerId: event.pointerId,
      startY: event.clientY,
      startHeight: sheet.getBoundingClientRect().height,
      maxHeight: optionsRef.current.maxHeight(sheet),
      dragging: false,
    };
    // El dedo queda capturado solo por el elemento que tocó; el mouse no: al
    // subir desde la manija (24 px, en el borde) sale de la zona antes del
    // umbral y sus movimientos irían al mapa. Se sigue desde window hasta soltar.
    if (event.pointerType === 'mouse') {
      const onMove = (e: PointerEvent) => move(e.pointerId, e.clientY, null);
      const onUp = (e: PointerEvent) => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        if (e.type === 'pointercancel') cancel();
        else end(e.pointerId, e.clientY);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    }
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLElement>) => {
    if (event.pointerType === 'mouse') return;
    move(event.pointerId, event.clientY, event.currentTarget);
  };

  const onPointerUp = (event: ReactPointerEvent<HTMLElement>) => {
    if (event.pointerType === 'mouse') return;
    end(event.pointerId, event.clientY);
  };

  // Un arrastre que empezó sobre un botón no debe terminar activándolo. Los
  // clics de teclado (detail 0) nunca vienen de un arrastre: no se tocan.
  const onClickCapture = (event: ReactMouseEvent) => {
    if (!suppressClickRef.current || event.detail === 0) return;
    suppressClickRef.current = false;
    event.preventDefault();
    event.stopPropagation();
  };

  return { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: cancel, onClickCapture };
}
