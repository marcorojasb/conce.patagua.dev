import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type MouseEvent as ReactMouseEvent,
} from 'react';
import { ArrowLeft, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { PlacePair } from '@/components/place-pair';
import { SHEET_TOOL, SheetContext, type SheetControls } from '@/components/sheet-context';
import { useMediaQuery } from '@/hooks/use-media-query';
import { matchesMedia, SM_QUERY } from '@/lib/breakpoints';
import { nextCompact, nextSnap, shownSnap, toggleSnap, type SheetSnap } from '@/lib/sheet-snap';
import { cn } from '@/lib/utils';
import type { FloatingInfoPanelProps } from '@/types/ui-contracts';

interface Props extends FloatingInfoPanelProps {
  /** El panel mide lo que su contenido, hasta el alto disponible (en el teléfono, hasta la media altura), en vez de ocuparlo todo. */
  fit?: boolean;
}

// La única superficie a la vista: panel a la derecha en escritorio, hoja
// inferior con tres alturas en móvil. "←" vuelve a la superficie anterior y
// "×" al mapa; Escape lo maneja la navegación (use-view-state), no el panel.

// Umbral de toque de iOS/Android (~10 px): un dedo que se corre un poco al
// tocar la "×" sigue siendo un toque, no un arrastre.
const DRAG_START_PX = 12;
const DRAG_MIN_HEIGHT_PX = 72;

// La hoja se apoya sobre la atribución del mapa (--sheet-bottom en index.css:
// su alto más el safe-area) en vez de taparla a medias; las alturas descuentan
// ese margen para que el borde de arriba quede donde estaba.
const SNAP_HEIGHT: Record<SheetSnap, string> = {
  // Asomada: solo el encabezado (título y acción principal), ~120 px.
  peek: 'h-auto max-h-[45dvh]',
  // Media: nunca más arriba que el riel derecho del mapa (encabezado 48 +
  // 8 + cinco botones de 40 con sus separaciones = 287 px, más 8 de aire ≈
  // 18,5rem desde arriba): una ficha que cortaba "Más herramientas" por la
  // mitad lo dejaba tocable solo en su parte de arriba. En pantallas bajas
  // (< ~480 px) eso la dejaba más baja que su encabezado: ahí manda el
  // contenido, con un piso de 15rem (sin pasar de 58dvh).
  half: 'h-[max(min(58dvh,calc(100dvh-18.5rem-var(--sheet-bottom))),min(58dvh,15rem))]',
  // Deja a la vista el header (h-12) más un respiro, también bajo un notch.
  full: 'h-[min(calc(90dvh+0.5rem-var(--sheet-bottom)),calc(100dvh-3.5rem-env(safe-area-inset-top)-var(--sheet-bottom)))]',
};
/** La media altura de una ficha corta (`fit`): lo que mide su contenido, con el tope de la media. */
const FIT_HALF_HEIGHT = 'h-auto max-h-[max(min(58dvh,calc(100dvh-18.5rem-var(--sheet-bottom))),min(58dvh,15rem))]';
/** Lo que queda sobre la hoja expandida a mano: el header (h-12) y 8 px. */
const DRAG_TOP_PX = 56;
/** Menos alto que esto a la vista para lo recién pedido: la hoja sube entera. */
const REVEAL_MIN_PX = 160;

const VIEWPORT = '[data-radix-scroll-area-viewport]';

/**
 * Borde de la zona fija de la ficha (`[data-scroll-edge]`): `data-scrolled`
 * cuando su área ya se bajó. Los bordes del área (`data-at-start`,
 * `data-at-end`) los marca el propio ScrollArea.
 */
function markScrolled(panel: HTMLElement, viewport: Element | null): void {
  const scrolled = String(viewport != null && viewport.scrollTop > 0);
  for (const zone of panel.querySelectorAll<HTMLElement>('[data-scroll-edge]')) {
    if (zone.dataset.scrolled !== scrolled) zone.dataset.scrolled = scrolled;
  }
}

/**
 * Alto de la primera línea de la cabecera, el del flotante de los íconos:
 * «Volver» (40 px, 28 en el computador), la insignia de una línea (30), el
 * eyebrow de texto (16) o el título (text-titulo leading-tight, 22,5). Con la hoja
 * asomada el eyebrow se esconde en el teléfono y la primera línea es el título.
 */
function firstLine(back: boolean, eyebrow: boolean, line: 'text' | 'badge', peek: boolean): string {
  if (back) return 'h-10 md:h-7';
  if (!eyebrow) return 'h-[22.5px]';
  return cn(line === 'badge' ? 'h-[30px]' : 'h-4', peek && 'max-sm:h-[22.5px]');
}

interface SheetDrag {
  pointerId: number;
  startY: number;
  startHeight: number;
  maxHeight: number;
  dragging: boolean;
}

export function FloatingInfoPanel({
  chrome,
  title,
  description,
  eyebrow,
  eyebrowLine = 'text',
  titleIcon,
  titleActions,
  actions,
  headerTools,
  children,
  className,
  contentClassName,
  // 380 px hasta 1280×720 inclusive (el mapa sigue usable con la barra lateral
  // abierta); 420 px desde pantallas más anchas.
  widthClassName = 'sm:w-[380px] min-[1360px]:w-[420px]',
  scroll = true,
  closeLabel = 'Cerrar',
  fit = false,
}: Props) {
  const panelRef = useRef<HTMLElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<SheetDrag | null>(null);
  const suppressClickRef = useRef(false);

  const dialogLabel = typeof title === 'string' ? title : 'Detalle';
  const [snap, setSnap] = useState<SheetSnap>('half');
  // Altura elegida a mano mientras la hoja está plegada; se olvida al desplegarse.
  const [collapsedSnap, setCollapsedSnap] = useState<SheetSnap | null>(null);
  if (!chrome.collapsed && collapsedSnap !== null) setCollapsedSnap(null);
  const shown = shownSnap(snap, chrome.collapsed, collapsedSnap);
  const peek = shown === 'peek';
  // Cabecera encogida al bajar por la ficha (solo la hoja del teléfono).
  const [compact, setCompact] = useState(false);
  const collapsibleRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // No modal: sin trampa de foco, pero el foco entra al panel para que un
    // lector de pantalla caiga en un diálogo con nombre y no en el mapa. Va al
    // panel y no a la "×": así no se dibuja el anillo de foco al abrir.
    panelRef.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    const panel = panelRef.current;
    if (!panel) return undefined;
    // Un solo listener en captura (el scroll no burbujea) para las áreas del
    // panel. Se marca el área que avisa y no la primera del panel: al cambiar
    // de pestaña la nueva avisa al montarse (ScrollArea) mientras la anterior
    // todavía puede estar en el DOM.
    const onScroll = (event: Event) => {
      const viewport = event.target;
      if (!(viewport instanceof Element) || !viewport.matches(VIEWPORT)) return;
      markScrolled(panel, viewport);
      if (matchesMedia(SM_QUERY)) return;
      const collapsible = collapsibleRef.current?.getBoundingClientRect().height ?? 0;
      setCompact((was) =>
        nextCompact(was, viewport.scrollTop, viewport.scrollHeight - viewport.clientHeight, collapsible),
      );
    };
    panel.addEventListener('scroll', onScroll, { capture: true, passive: true });
    markScrolled(panel, panel.querySelector(VIEWPORT));
    return () => panel.removeEventListener('scroll', onScroll, { capture: true });
  }, []);

  const applySnap = (next: SheetSnap | 'dismiss') => {
    if (next === 'dismiss') {
      if (chrome.back) chrome.back.onBack();
      else chrome.onClose();
    } else if (chrome.collapsed) setCollapsedSnap(next);
    else setSnap(next);
  };

  const resetSheetStyle = () => {
    sheetRef.current?.style.removeProperty('height');
    sheetRef.current?.style.removeProperty('transition');
  };

  const moveDrag = (pointerId: number, clientY: number, captureTarget: Element | null) => {
    const drag = dragRef.current;
    const sheet = sheetRef.current;
    if (!drag || drag.pointerId !== pointerId || !sheet) return;
    const dy = clientY - drag.startY;
    if (!drag.dragging) {
      if (Math.abs(dy) < DRAG_START_PX) return;
      drag.dragging = true;
      // La captura recién al confirmar el arrastre: capturar en pointerdown
      // redirigiría el clic de la "×" o de las acciones al contenedor.
      captureTarget?.setPointerCapture(pointerId);
    }
    // La hoja sigue al dedo sin transición; al soltar vuelve a la clase.
    sheet.style.transition = 'none';
    sheet.style.height = `${Math.min(drag.maxHeight, Math.max(DRAG_MIN_HEIGHT_PX, drag.startHeight - dy))}px`;
  };

  const endDrag = (pointerId: number, clientY: number) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== pointerId) return;
    dragRef.current = null;
    if (!drag.dragging) return;
    resetSheetStyle();
    const next = nextSnap(shown, clientY - drag.startY);
    // Solo se descarta el clic si el arrastre cambió algo; un arrastre corto
    // que vuelve a su alto deja pasar el toque.
    suppressClickRef.current = next !== shown;
    if (next !== shown) applySnap(next);
  };

  const onDragCancel = () => {
    dragRef.current = null;
    resetSheetStyle();
  };

  const onDragStart = (event: ReactPointerEvent<HTMLDivElement>) => {
    suppressClickRef.current = false;
    if (!event.isPrimary || event.button !== 0 || !sheetRef.current) return;
    // La hoja inferior solo existe bajo `sm`; desde ahí el panel flota a la
    // derecha y el gesto no aplica.
    if (matchesMedia(SM_QUERY)) return;
    if ((event.target as Element).closest('input, textarea, select')) return;
    dragRef.current = {
      pointerId: event.pointerId,
      startY: event.clientY,
      startHeight: sheetRef.current.getBoundingClientRect().height,
      // Sobre la atribución del mapa (bottom de la hoja), como la altura completa.
      maxHeight: window.innerHeight - DRAG_TOP_PX - parseFloat(getComputedStyle(sheetRef.current).bottom),
      dragging: false,
    };
    // El dedo queda capturado solo por el elemento que tocó; el mouse no: al
    // subir desde la manija (24 px, en el borde) sale de la zona antes del
    // umbral y sus movimientos irían al mapa. Se sigue desde window hasta soltar.
    if (event.pointerType === 'mouse') {
      const onMove = (e: PointerEvent) => moveDrag(e.pointerId, e.clientY, null);
      const onUp = (e: PointerEvent) => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        if (e.type === 'pointercancel') onDragCancel();
        else endDrag(e.pointerId, e.clientY);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    }
  };

  const onDragMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'mouse') return;
    moveDrag(event.pointerId, event.clientY, event.currentTarget);
  };

  const onDragEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'mouse') return;
    endDrag(event.pointerId, event.clientY);
  };

  // Un arrastre que empezó sobre un botón no debe terminar activándolo. Los
  // clics de teclado (detail 0) nunca vienen de un arrastre: no se tocan.
  const onDragClickCapture = (event: ReactMouseEvent) => {
    if (!suppressClickRef.current || event.detail === 0) return;
    suppressClickRef.current = false;
    event.preventDefault();
    event.stopPropagation();
  };

  // La hoja existe solo bajo `sm`; en escritorio la ficha no sabe de alturas.
  const isSheet = !useMediaQuery(SM_QUERY, false);
  // Una pestaña o un resultado recién pedido que quedaría bajo el borde sube
  // la hoja entera: con el encabezado de una ficha larga, la media altura de
  // un iPhone (664 px con las barras de Safari) no dejaba nada a la vista.
  const reveal = (content: Element | null, minPx = REVEAL_MIN_PX) => {
    if (matchesMedia(SM_QUERY) || shown === 'full') return;
    if (content && content.getBoundingClientRect().height >= minPx) return;
    applySnap('full');
  };
  const lower = () => {
    if (matchesMedia(SM_QUERY) || shown !== 'full') return false;
    applySnap('half');
    return true;
  };
  const revealRef = useRef(reveal);
  const lowerRef = useRef(lower);
  useEffect(() => {
    revealRef.current = reveal;
    lowerRef.current = lower;
  });
  const sheetControls = useMemo<SheetControls>(
    () => ({
      snap: isSheet ? shown : null,
      reveal: (content, minPx) => revealRef.current(content, minPx),
      lower: () => lowerRef.current(),
    }),
    [isSheet, shown],
  );

  const back = chrome.back;
  // En la asomada (solo móvil) el encabezado se reduce a título y acciones.
  const peekHidden = peek && 'max-sm:hidden';
  // Encogida (teléfono, bajando por la ficha): eyebrow y título, sin la
  // descripción ni las acciones, que vuelven al subir hasta arriba. Así el
  // contenido gana su alto: la cabecera de una línea ocupaba más de la mitad
  // de la hoja media.
  const compactShown = compact && isSheet && !peek;

  return (
    <div
      ref={sheetRef}
      data-surface={dialogLabel}
      data-snap={shown}
      className={cn(
        'pointer-events-none fixed inset-x-2 bottom-[var(--sheet-bottom)] z-30 sm:pb-[env(safe-area-inset-bottom)]',
        fit && shown === 'half' ? FIT_HALF_HEIGHT : SNAP_HEIGHT[shown],
        'transition-[height] duration-300 ease-out motion-reduce:transition-none',
        'sm:left-auto sm:right-[64px] sm:bottom-3 sm:top-16 sm:h-auto sm:max-h-none sm:transition-none',
        fit && 'sm:bottom-auto',
        widthClassName,
        className,
      )}
    >
      {/* Panel no modal y flotante sobre el mapa: ya gestiona foco inicial y
          aria-label. `<dialog>` no-modal exige show()/close() imperativos y
          trae layout propio (centrado, ::backdrop) que pelea con el
          posicionamiento absoluto y las animaciones. */}
      {/* react-doctor-disable-next-line react-doctor/prefer-html-dialog -- Migrar a <dialog> no es un reemplazo equivalente para paneles no modales ya accesibles. */}
      <section
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-label={dialogLabel}
        className={cn(
          // Columna explícita minmax(0,1fr): sin ella la columna implícita crece
          // hasta el ancho mínimo del contenido (textos truncados) y el panel se
          // desborda de lado.
          'surface-panel pointer-events-auto grid h-full max-h-[inherit] min-h-0 grid-cols-[minmax(0,1fr)] overflow-hidden outline-none animate-fade-in',
          peek ? 'grid-rows-[auto] sm:grid-rows-[auto_minmax(0,1fr)]' : 'grid-rows-[auto_minmax(0,1fr)]',
          // Con alto según contenido el tope va aquí (top-16 + 1 rem de respiro):
          // un max-height en % del contenedor no se resolvería contra un alto
          // automático, y la fila 1fr se achica hasta caber.
          fit && 'sm:max-h-[calc(100dvh-5rem)]',
        )}
      >
        {/* Zona de arrastre (manija + encabezado) de la hoja móvil. pan-x deja
            al navegador los desplazamientos horizontales de las acciones y nos
            entrega los verticales. */}
        <div
          className="relative touch-pan-x sm:touch-auto"
          onPointerDown={onDragStart}
          onPointerMove={onDragMove}
          onPointerUp={onDragEnd}
          onPointerCancel={onDragCancel}
          onClickCapture={onDragClickCapture}
        >
          <button
            type="button"
            onClick={() => applySnap(toggleSnap(shown))}
            aria-label={shown === 'full' ? 'Reducir panel' : 'Expandir panel'}
            aria-expanded={shown === 'full'}
            // Sobre el borde de la cabecera y no en un renglón propio: se dibuja de
            // 24 px (con el dedo, 44: la regla de index.css) y no le quita alto al
            // contenido. Los íconos de la cabecera van encima si se cruzan.
            className="absolute left-1/2 top-0 flex h-6 w-24 -translate-x-1/2 items-center justify-center rounded-md focus-ring sm:hidden"
          >
            <span className="h-1 w-10 rounded-full bg-muted-foreground/40" />
          </button>

          <div className={cn('px-5 pb-3 pt-7 sm:py-4', !peek && 'border-b', peek && 'sm:border-b')}>
            {/* La "×" (y los íconos de headerTools) flota arriba a la derecha:
                el eyebrow o "Volver" la rodean y el título, más abajo, usa todo
                el ancho. El flotante mide lo que la primera línea (Volver, el
                eyebrow o, con la hoja asomada, el título) y los botones, más
                altos, se centran en ella y sobresalen parejo arriba y abajo:
                así los íconos quedan a la altura del eyebrow, todos en una
                línea, sea cual sea su tamaño (40, 36 o 44 px con el dedo). Con
                márgenes negativos fijos (-mt-2 -mb-3) quedaban 4 a 6 px bajo
                el eyebrow, y uno más alto que los demás se descolgaba. */}
            <div className="flow-root">
              <div
                className={cn(
                  'relative z-10 float-right -mr-2.5 ml-3 flex items-center coarse:-mr-3',
                  firstLine(back != null, eyebrow != null, eyebrowLine, peek),
                )}
                data-sheet-tools
              >
                {headerTools && <div className={cn('flex items-center', peekHidden)}>{headerTools}</div>}
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={chrome.onClose}
                  aria-label={closeLabel}
                  className={SHEET_TOOL}
                >
                  <X className="size-5" />
                </Button>
              </div>
              {back && (
                <button
                  type="button"
                  onClick={back.onBack}
                  aria-label={`Volver a ${back.label}`}
                  className="relative z-10 -ml-1.5 mb-1 inline-flex h-10 max-w-full items-center gap-1 rounded-md px-1.5 text-detalle leading-4 font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-ring md:h-7"
                >
                  <ArrowLeft className="size-3.5 shrink-0" aria-hidden />
                  <span className="truncate">{back.label}</span>
                </button>
              )}
              {eyebrow && (
                <div
                  data-sheet-eyebrow
                  className={cn(
                    'mb-1 flex min-w-0 items-center gap-1.5 text-detalle leading-4 text-muted-foreground [&_svg]:size-3.5 [&_svg]:shrink-0',
                    peekHidden,
                  )}
                >
                  {eyebrow}
                </div>
              )}
              <div className={cn(titleActions && 'flex items-center gap-3')}>
                <h2
                  className={cn(
                    'min-w-0 font-display text-titulo font-semibold leading-tight tracking-tight text-foreground',
                    titleActions && 'flex-1 text-balance',
                    // Con las acciones al lado, el título ocupa hasta dos renglones y no se corta.
                    (peek || compactShown) && !titleActions && 'max-sm:truncate',
                  )}
                >
                  {titleIcon && (
                    <span aria-hidden className="mr-2 inline-flex align-[-3px] text-muted-foreground [&_svg]:size-[18px]">
                      {titleIcon}
                    </span>
                  )}
                  {typeof title === 'string' ? <PlacePair>{title}</PlacePair> : title}
                </h2>
                {titleActions}
              </div>
            </div>
            {(description || actions) && (
              // Se pliega con grid-rows 1fr → 0fr. El margen negativo con su
              // relleno deja dentro del recorte el anillo de foco y la zona de
              // 44 px de los botones.
              <div
                data-sheet-collapsible
                data-compact={compactShown}
                inert={compactShown}
                className="grid grid-rows-[1fr] transition-[grid-template-rows] duration-200 ease-out motion-reduce:transition-none data-[compact=true]:grid-rows-[0fr]"
              >
                <div ref={collapsibleRef} className="-mx-1.5 -mb-1.5 min-h-0 overflow-hidden px-1.5 pb-1.5">
                  {description && (
                    <div className={cn('mt-1 text-cuerpo leading-snug text-muted-foreground', peekHidden)}>
                      {description}
                    </div>
                  )}
                  {actions && <div className="mt-3">{actions}</div>}
                </div>
              </div>
            )}
          </div>
        </div>

        <div className={cn('min-h-0 min-w-0', peekHidden)}>
          <SheetContext.Provider value={sheetControls}>
            {scroll ? (
              <ScrollArea className="h-full min-h-0 scroll-fade-y">
                <div className={cn('space-y-4 px-5 py-4', contentClassName)}>{children}</div>
              </ScrollArea>
            ) : (
              <div className="h-full min-h-0">{children}</div>
            )}
          </SheetContext.Provider>
        </div>
      </section>
    </div>
  );
}
