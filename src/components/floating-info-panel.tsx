import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { PlacePair } from '@/components/place-pair';
import { SHEET_TOOL, SheetContext, type SheetControls } from '@/components/sheet-context';
import { useMediaQuery } from '@/hooks/use-media-query';
import { useMapSheetInset } from '@/hooks/use-map-sheet-inset';
import { useSheetDrag } from '@/hooks/use-sheet-drag';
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
 * Alto de la primera línea de la cabecera, el de la celda de los íconos:
 * «Volver» (40 px, 28 en el computador), la insignia de una línea (30), el
 * eyebrow de texto (16) o el título (text-titulo leading-tight, 22,5). Con la hoja
 * asomada el eyebrow se esconde en el teléfono y la primera línea es el título.
 */
function firstLine(back: boolean, eyebrow: boolean, line: 'text' | 'badge', peek: boolean): string {
  if (back) return 'h-10 md:h-7';
  if (!eyebrow) return 'h-[22.5px]';
  return cn(line === 'badge' ? 'h-[30px]' : 'h-4', peek && 'max-sm:h-[22.5px]');
}

export function FloatingInfoPanel({
  chrome,
  title,
  description,
  eyebrow,
  eyebrowLine = 'text',
  summary,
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

  const drag = useSheetDrag({
    sheetRef,
    // La hoja inferior solo existe bajo `sm`; desde ahí el panel flota a la
    // derecha y el gesto no aplica.
    enabled: () => !matchesMedia(SM_QUERY),
    // Sobre la atribución del mapa (bottom de la hoja), como la altura completa.
    maxHeight: (sheet) => window.innerHeight - DRAG_TOP_PX - parseFloat(getComputedStyle(sheet).bottom),
    onRelease: (dy) => {
      const next = nextSnap(shown, dy);
      if (next === shown) return false;
      applySnap(next);
      return true;
    },
  });

  // La hoja existe solo bajo `sm`; en escritorio la ficha no sabe de alturas.
  const isSheet = !useMediaQuery(SM_QUERY, false);
  // La leyenda y los botones de abajo del mapa van sobre la hoja, no a medias debajo.
  useMapSheetInset(sheetRef, isSheet);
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
          onPointerDown={drag.onPointerDown}
          onPointerMove={drag.onPointerMove}
          onPointerUp={drag.onPointerUp}
          onPointerCancel={drag.onPointerCancel}
          onClickCapture={drag.onClickCapture}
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
            {/* La "×" (y los íconos de headerTools) van arriba a la derecha, al
                lado de la primera línea (Volver, el eyebrow o, con la hoja
                asomada, el título); lo que sigue usa todo el ancho. Su celda
                mide lo que esa línea y los botones, más altos, se centran en
                ella y sobresalen parejo arriba y abajo: así los íconos quedan a
                la altura del eyebrow, todos en una línea, sea cual sea su
                tamaño (40, 36 o 44 px con el dedo). En una grilla y no flotando:
                junto a un flotante que cambia de alto, Safari deja el título
                angosto y la cabecera alta después de asomar la hoja. */}
            <div className="grid grid-cols-[minmax(0,1fr)_auto]">
              <div
                className={cn(
                  'relative z-10 col-start-2 row-start-1 -mr-2.5 ml-3 flex items-center coarse:-mr-3',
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
                  className="relative z-10 -ml-1.5 mb-1 inline-flex h-10 max-w-full items-center gap-1 justify-self-start rounded-md px-1.5 text-detalle leading-4 font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-ring md:h-7"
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
                    back && 'col-span-2',
                    peekHidden,
                  )}
                >
                  {eyebrow}
                </div>
              )}
              <div
                className={cn(
                  'min-w-0',
                  titleActions && 'flex items-center gap-3',
                  (back || eyebrow) && 'col-span-2',
                  // Asomada en el teléfono el eyebrow se esconde y el título queda en la primera línea.
                  peek && !back && 'max-sm:col-span-1',
                )}
              >
                <h2
                  className={cn(
                    'min-w-0 text-titulo font-semibold leading-tight tracking-tight text-foreground',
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
            {/* Asomada en el teléfono: el dato de ahora bajo el título, en un renglón (el contenido no se ve). */}
            {summary && peek && isSheet && (
              <div data-sheet-summary className="mt-1.5 min-w-0 text-cuerpo leading-5">
                {summary}
              </div>
            )}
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
