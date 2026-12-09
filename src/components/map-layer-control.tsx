// Columna de botones a la derecha del mapa: centrar, Capas, la guía de inicio
// ("?") y las herramientas. Capas es una ventanita no modal junto a la
// columna (en móvil, un panel abajo): no es una superficie, no toca la ficha
// abierta y se cierra con Escape, Atrás, "×" o tocando fuera. Las capas, sus
// grupos y lo que dice cada fila salen de src/lib/map-layers.ts. Las micros
// no están aquí: tienen su propio control sobre el mapa ("Micros en el mapa"),
// porque se ve una sola fuente a la vez.

import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  CarFront,
  CircleHelp,
  Construction,
  CreditCard,
  Download,
  Ellipsis,
  Gauge,
  GraduationCap,
  HeartPulse,
  ImageDown,
  Landmark,
  Layers2,
  Loader2,
  Route as RouteIcon,
  RotateCcw,
  Scan,
  Timer,
  Trees,
  Wind,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Pictogram } from '@/components/brand/pictogram';
import { Button } from '@/components/ui/button';
import { SegmentedControl, type SegmentedOption } from '@/components/ui/segmented-control';
import { SectionLabel } from '@/components/ui/section-label';
import { Switch } from '@/components/ui/switch';
import { Tooltip } from '@/components/ui/tooltip';
import { useWelcomeCard } from '@/components/welcome-card';
import { FUTURE_PROJECTS } from '@/data/future-projects';
import { INTERURBAN_CORRIDORS } from '@/data/interurban-corridors';
import { matchesMedia, SM_QUERY } from '@/lib/breakpoints';
import {
  enabledLayerCount,
  layerDetail,
  MAP_LAYER_BY_KEY,
  MAP_LAYER_GROUPS,
  MAP_LAYERS,
  type MapLayerDef,
} from '@/lib/map-layers';
import { cn } from '@/lib/utils';
import type { LayerLoadStatus } from '@/lib/layer-load-status';
import type { MapLayerControlProps, MapLayersState, ToolId } from '@/types/ui-contracts';

interface ToolButton {
  id: ToolId;
  label: string;
  Icon: LucideIcon;
}

const TOOLS: ToolButton[] = [
  { id: 'planner', label: 'Planificador', Icon: RouteIcon },
  { id: 'card', label: 'Tarjeta BusApp', Icon: CreditCard },
  { id: 'operators', label: 'Operadores', Icon: Building2 },
  { id: 'quality', label: 'Calidad de datos', Icon: Gauge },
  { id: 'export', label: 'Descargar datos', Icon: Download },
  { id: 'wallpaper', label: 'Fondo de pantalla', Icon: ImageDown },
];

// A la vista, lo de todos los días: el planificador y la tarjeta. Lo de
// nicho (operadores, calidad de datos, descargas, fondo) va al menú «Más
// herramientas», también en el computador: seis íconos fijos tapaban el mapa
// y competían con lo que se usa siempre (plan de unificación, PR 9). En el
// teléfono la tarjeta también va al menú: un botón más en la columna le
// quitaba 2,5 rem a la ficha (que deja libre la columna, floating-info-panel).
const SHOWN_TOOLS: readonly ToolId[] = ['planner', 'card'];
const PHONE_TOOL: ToolId = 'planner';
const PINNED_TOOLS = TOOLS.filter((t) => SHOWN_TOOLS.includes(t.id));
const OVERFLOW_TOOLS = TOOLS.filter((t) => t.id !== PHONE_TOOL);

// Riel: botones de 40 px agrupados en bloques (mapa / herramientas), como el
// zoom de Leaflet (index.css): una sola superficie por bloque, con líneas
// finas entre botones. Encendido (Capas abierta, herramienta a la vista) va
// invertido.
const GROUP_CLASS = 'surface-control pointer-events-auto flex flex-col';
const BTN_CLASS =
  'size-10 rounded-none p-0 text-foreground focus-visible:z-10 md:size-10 [&_svg]:size-[18px] [&+*]:border-t [&+*]:border-border/70';
const BTN_ON = 'bg-foreground text-background hover:bg-foreground/90 hover:text-background';

type CoverageThreshold = MapLayersState['coverageThreshold'];
const COVERAGE_OPTIONS: readonly SegmentedOption<CoverageThreshold>[] = [
  { value: 'all', name: 'Todas las zonas', label: 'Todas las zonas' },
  // El texto visible está dentro del nombre accesible.
  { value: 'underserved', name: 'Solo zonas mal servidas', label: 'Mal servidas' },
];

// Solo si hay datos: hoy sí hay corredores sin GTFS (Florida y Yumbel) y tramos futuros.
const SHOWN_GROUPS = MAP_LAYER_GROUPS.map((group) => ({
  ...group,
  layers: group.layers
    .filter((key) => (key === 'corridors' ? INTERURBAN_CORRIDORS.length > 0 : key === 'future' ? FUTURE_PROJECTS.length > 0 : true))
    .map((key) => MAP_LAYER_BY_KEY[key]),
})).filter((group) => group.layers.length > 0);

const ALL_OFF: Partial<MapLayersState> = Object.fromEntries(MAP_LAYERS.map((layer) => [layer.key, false]));

function loadState(
  layer: MapLayerDef,
  status: MapLayerControlProps['status'],
): (LayerLoadStatus & { detail?: string }) | null {
  if (!layer.load) return null;
  if (layer.load === 'airQuality') {
    const air = status.airQuality;
    return {
      loading: air.loading,
      error: air.error,
      ready: !air.loading && !air.error && air.stations > 0,
      detail: air.stations > 0 ? `${air.stations.toLocaleString('es-CL')} estaciones SINCA` : undefined,
    };
  }
  return status[layer.load];
}

// Ícono de cada capa en el panel: el pictograma propio si es de transporte
// (paradero, terminal, bus interurbano, a pie, recarga, bicicleta) y el mismo
// Lucide del pin del mapa para lugares y servicios (Salud, Educación…).
const LAYER_ICON: Record<MapLayerDef['key'], ReactNode> = {
  paraderos: <Pictogram kind="paradero" />,
  terminals: <Pictogram kind="terminal" />,
  corridors: <Pictogram kind="interurbano" />,
  rural: <Pictogram kind="interurbano" />,
  future: <Construction />,
  speeds: <Timer />,
  traffic: <CarFront />,
  airQuality: <Wind />,
  coverage: <Pictogram kind="peaton" />,
  recharge: <Pictogram kind="recarga" />,
  cycleways: <Pictogram kind="bicicleta" />,
  health: <HeartPulse />,
  pois: <Landmark />,
  schools: <GraduationCap />,
  greenspace: <Trees />,
};

function LayerRow({
  layer,
  counts,
  layers,
  onLayersChange,
  status,
  onRetry,
}: { layer: MapLayerDef } & Pick<MapLayerControlProps, 'counts' | 'layers' | 'onLayersChange' | 'status' | 'onRetry'>) {
  const checked = layers[layer.key] === true;
  const load = loadState(layer, status);
  const loading = checked && !!load?.loading;
  const error = checked ? (load?.error ?? null) : null;
  // Qué muestra y de dónde sale; cargando o con error, solo eso.
  const detail = error
    ? 'No se pudo cargar'
    : loading && layer.loadingText
      ? layer.loadingText
      : `${checked && load?.detail ? load.detail : layerDetail(layer, counts)} · ${layer.source}`;
  return (
    <div data-layer={layer.key}>
      <label className="flex min-h-12 cursor-pointer items-center gap-3 px-2 py-2 text-cuerpo leading-5 transition-colors hover:bg-accent/50">
        <span aria-hidden className="flex size-4 shrink-0 items-center justify-center text-muted-foreground [&_svg]:size-4">
          {LAYER_ICON[layer.key]}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-balance font-medium leading-tight">{layer.label}</span>
          <span className="block text-nota leading-snug text-muted-foreground">{detail}</span>
        </span>
        {/* Estado de la descarga junto al interruptor: cargando, error o lista. */}
        {loading && <Loader2 aria-hidden className="size-3.5 shrink-0 animate-spin text-muted-foreground" />}
        {error && <AlertTriangle aria-hidden className="size-3.5 shrink-0 text-stale" />}
        {checked && load?.ready && !loading && !error && <CheckCircle2 aria-hidden className="size-3.5 shrink-0 text-live" />}
        <Switch checked={checked} onCheckedChange={(value) => onLayersChange({ [layer.key]: value })} aria-label={layer.label} />
      </label>
      {/* Fuera del <label>: dentro, el rótulo de la fila era su nombre y tocar la fila reintentaba en vez de apagar. */}
      {error && layer.load && (
        <button
          type="button"
          onClick={() => onRetry(layer.load!)}
          className="mb-2 ml-2 inline-flex min-h-10 items-center gap-1 rounded-md border bg-background px-2 text-nota font-medium text-foreground/75 transition-colors hover:bg-accent hover:text-foreground focus-ring md:min-h-7"
        >
          <RotateCcw aria-hidden className="size-3" />
          Reintentar
        </button>
      )}
      {layer.key === 'coverage' && checked && (
        <SegmentedControl
          variant="radio"
          size="sm"
          label="Qué zonas mostrar"
          value={layers.coverageThreshold}
          options={COVERAGE_OPTIONS}
          onChange={(value) => onLayersChange({ coverageThreshold: value })}
          className="mx-2 mb-2"
        />
      )}
    </div>
  );
}

/** Las capas por grupo (map-layers.ts), cada grupo con su título. */
function LayersPopover(props: Pick<MapLayerControlProps, 'counts' | 'layers' | 'onLayersChange' | 'status' | 'onRetry'>) {
  return (
    <div className="px-3 pb-2">
      {SHOWN_GROUPS.map((group) => (
        <div key={group.id} role="group" aria-label={group.title} data-layer-group={group.id}>
          <SectionLabel className="mb-0 px-2 pb-1 pt-4">{group.title}</SectionLabel>
          <div className="divide-y">
            {group.layers.map((layer) => (
              <LayerRow key={layer.key} layer={layer} {...props} />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/** Las opciones que se ven (la tarjeta está en el menú solo en el teléfono). */
function menuItems(menu: HTMLElement | null): HTMLElement[] {
  return Array.from(menu?.querySelectorAll<HTMLElement>('[role="menuitemradio"]') ?? []).filter((el) => el.getClientRects().length > 0);
}

/** Menú de las herramientas de nicho («Más herramientas»), en el teléfono y en el computador. */
function ToolsOverflowMenu({ activePanel, onSelect }: { activePanel: MapLayerControlProps['activePanel']; onSelect: (tool: ToolId) => void }) {
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();
  // La tarjeta está en el menú solo en el teléfono: encendida, «Más» se enciende solo ahí.
  const activeInMenu = OVERFLOW_TOOLS.some((t) => t.id === activePanel && !SHOWN_TOOLS.includes(t.id));
  const cardInMenu = activePanel === 'card';

  useEffect(() => {
    if (!open) return undefined;
    menuItems(menuRef.current)[0]?.focus();
    // En fase de captura: ningún stopPropagation del mapa impide que tocar fuera lo cierre.
    const onPointerDown = (event: PointerEvent) => {
      if (!wrapperRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, [open]);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!open) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        setOpen(true);
      }
      return;
    }
    if (event.key === 'Escape') {
      // El Escape es del menú: no cierra la superficie de abajo.
      event.preventDefault();
      setOpen(false);
      buttonRef.current?.focus();
      return;
    }
    if (event.key === 'Tab') {
      setOpen(false);
      return;
    }
    const items = menuItems(menuRef.current);
    if (items.length === 0) return;
    const current = items.indexOf(document.activeElement as HTMLElement);
    const next =
      event.key === 'ArrowDown'
        ? (current + 1) % items.length
        : event.key === 'ArrowUp'
          ? (current - 1 + items.length) % items.length
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? items.length - 1
              : -1;
    if (next === -1) return;
    event.preventDefault();
    items[next].focus();
  };

  return (
    // relative: el menú se abre junto a su botón (hacia arriba, sobre la ficha
    // que pueda haber abajo), no junto al primer botón de la columna.
    <div ref={wrapperRef} className="relative" onKeyDown={onKeyDown}>
      <Tooltip content="Más herramientas" side="left">
        <Button
          ref={buttonRef}
          type="button"
          variant="ghost"
          size="icon"
          onClick={() => setOpen((value) => !value)}
          aria-label="Más herramientas"
          aria-haspopup="menu"
          aria-expanded={open}
          aria-controls={open ? menuId : undefined}
          className={cn(BTN_CLASS, 'rounded-b-lg', (open || activeInMenu) && BTN_ON, !open && !activeInMenu && cardInMenu && 'max-sm:bg-foreground max-sm:text-background')}
        >
          <Ellipsis />
        </Button>
      </Tooltip>
      {open && (
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          aria-label="Más herramientas"
          className="surface-panel pointer-events-auto absolute bottom-0 right-full mr-2 w-56 p-1 animate-fade-in"
        >
          {OVERFLOW_TOOLS.map((t) => {
            const isActive = activePanel === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="menuitemradio"
                aria-checked={isActive}
                tabIndex={-1}
                onClick={() => {
                  buttonRef.current?.focus();
                  setOpen(false);
                  onSelect(t.id);
                }}
                className={cn(
                  'flex min-h-10 w-full items-center gap-3 rounded-md px-2.5 text-left text-cuerpo leading-5 outline-none transition-colors hover:bg-accent focus-visible:bg-accent focus-visible:ring-2 focus-visible:ring-ring',
                  SHOWN_TOOLS.includes(t.id) && 'sm:hidden',
                  isActive && 'bg-accent font-medium text-accent-foreground',
                )}
              >
                <t.Icon className="size-4 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1 truncate">{t.label}</span>
                {isActive && <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-foreground" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function MapLayerControl({
  counts,
  layers,
  onLayersChange,
  status,
  onRetry,
  layersOpen,
  onLayersOpenChange,
  onRecenter,
  activePanel,
  onToggleTool,
}: MapLayerControlProps) {
  const welcome = useWelcomeCard();
  const popoverId = useId();
  const layersButtonRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  // El foco estaba dentro de Capas: al cerrarla (Escape, ×, Atrás) vuelve al
  // botón que la abrió. Se anota al moverse el foco, porque al cerrar el nodo
  // ya salió del DOM y el foco quedó en <body>.
  const focusInsideRef = useRef(false);
  const closeRef = useRef(onLayersOpenChange);
  useEffect(() => {
    closeRef.current = onLayersOpenChange;
  }, [onLayersOpenChange]);
  // En escritorio, con una ficha abierta a la derecha, Capas se abre a su
  // izquierda en vez de taparla (si cabe); px desde el borde derecho del mapa.
  const [anchorRight, setAnchorRight] = useState<number | null>(null);

  const enabledCount = enabledLayerCount(layers);

  useLayoutEffect(() => {
    if (!layersOpen) return undefined;
    const place = () => {
      const popover = popoverRef.current;
      const parent = popover?.offsetParent?.getBoundingClientRect();
      const surface = document.querySelector('[data-surface]')?.getBoundingClientRect();
      if (!popover || !parent || !surface || surface.width === 0 || !matchesMedia(SM_QUERY)) {
        setAnchorRight(null);
        return;
      }
      const right = parent.right - surface.left + 8;
      const fits = surface.left > parent.left + parent.width / 2 && parent.width - right - 8 >= popover.offsetWidth;
      setAnchorRight(fits ? Math.round(right) : null);
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [layersOpen]);

  useEffect(() => {
    if (!layersOpen) return undefined;
    const popover = popoverRef.current;
    popover?.focus({ preventScroll: true });
    focusInsideRef.current = true;
    // Tocar fuera la cierra (en captura, antes que el mapa); el botón Capas se maneja solo.
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (popover?.contains(target) || layersButtonRef.current?.contains(target)) return;
      focusInsideRef.current = false;
      closeRef.current(false);
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      if (focusInsideRef.current) layersButtonRef.current?.focus({ preventScroll: true });
      focusInsideRef.current = false;
    };
  }, [layersOpen]);

  const closeLayers = () => {
    layersButtonRef.current?.focus({ preventScroll: true });
    onLayersOpenChange(false);
  };

  const onPopoverKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    // El Escape es de Capas: no cierra la ficha de abajo.
    event.preventDefault();
    closeLayers();
  };

  return (
    <>
      {/* Con «Más herramientas» abierto la columna sube sobre las fichas (z-30): en el
          computador el menú se abre sobre la ficha o el panel de al lado. */}
      <div
        data-map-rail
        className="pointer-events-none absolute right-2 top-2 z-20 flex flex-col items-end gap-2 has-[[role=menu]]:z-[37] md:right-3 md:top-3 md:gap-3"
      >
        <div className={GROUP_CLASS}>
          <Tooltip content="Centrar Gran Concepción" side="left">
            <Button type="button" variant="ghost" size="icon" onClick={onRecenter} aria-label="Centrar Gran Concepción" className={cn(BTN_CLASS, 'rounded-t-lg')}>
              {/* Cuatro esquinas: encuadrar el área. Un mapa doblado se leía como «ver el mapa». */}
              <Scan />
            </Button>
          </Tooltip>

          <Tooltip content="Capas del mapa" side="left">
            <Button
              ref={layersButtonRef}
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => onLayersOpenChange(!layersOpen)}
              aria-expanded={layersOpen}
              aria-controls={layersOpen ? popoverId : undefined}
              // El número del aro va también en el nombre: quien usa un lector
              // de pantalla o dicta «Capas del mapa 2» oye y dice lo que se ve.
              aria-label={enabledCount > 0 ? `Capas del mapa: ${enabledCount} ${enabledCount === 1 ? 'encendida' : 'encendidas'}` : 'Capas del mapa'}
              className={cn(BTN_CLASS, 'relative', layersOpen && BTN_ON)}
            >
              <Layers2 />
              {enabledCount > 0 && (
                // Aro del color de fondo: se separa del botón también cuando éste va invertido.
                <span className="absolute -right-1 -top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-foreground px-1 text-nota font-medium leading-none tabular-nums text-background ring-2 ring-background">
                  {enabledCount}
                </span>
              )}
            </Button>
          </Tooltip>

          <Tooltip content="Cómo usar el mapa" side="left">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={welcome.show}
              aria-label="Cómo usar el mapa"
              className={cn(BTN_CLASS, 'rounded-b-lg')}
            >
              <CircleHelp />
            </Button>
          </Tooltip>
        </div>

        <div className={GROUP_CLASS}>
          {PINNED_TOOLS.map((t, i) => {
            const isActive = activePanel === t.id;
            return (
              <Tooltip key={t.id} content={t.label} side="left">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => onToggleTool(t.id)}
                  aria-label={t.label}
                  aria-pressed={isActive}
                  className={cn(BTN_CLASS, i === 0 && 'rounded-t-lg', t.id !== PHONE_TOOL && 'hidden sm:inline-flex', isActive && BTN_ON)}
                >
                  <t.Icon />
                </Button>
              </Tooltip>
            );
          })}

          <ToolsOverflowMenu activePanel={activePanel} onSelect={onToggleTool} />
        </div>
      </div>

      {layersOpen && (
        // Fuera de la columna (z-20) para quedar sobre la ficha (z-30): en
        // escritorio junto a la columna (a la izquierda de la ficha si hay una
        // y cabe); en móvil, un panel abajo que no tapa la columna.
        <div
          ref={popoverRef}
          id={popoverId}
          role="dialog"
          aria-label="Capas del mapa"
          tabIndex={-1}
          onKeyDown={onPopoverKeyDown}
          onFocus={() => {
            focusInsideRef.current = true;
          }}
          onBlur={(event) => {
            focusInsideRef.current = event.currentTarget.contains(event.relatedTarget as Node | null);
          }}
          style={anchorRight != null ? { right: anchorRight } : undefined}
          className={cn(
            // En móvil deja libre la columna de botones de la derecha y, como
            // las fichas, se apoya sobre la atribución del mapa.
            'surface-panel fixed bottom-[var(--sheet-bottom)] left-2 right-[3.25rem] z-[36] flex max-h-[min(70dvh,36rem)] flex-col overflow-hidden outline-none animate-fade-in',
            'sm:absolute sm:bottom-auto sm:left-auto sm:top-2 sm:max-h-[calc(100%-1rem)] sm:w-[22rem] md:right-16 md:top-3 md:max-h-[calc(100%-1.5rem)]',
          )}
        >
          {/* Encabezado como el de las fichas: rótulo, título y "×". Sin manija:
              este panel no se arrastra (las fichas sí). */}
          <div className="flex items-start justify-between gap-3 border-b px-5 pb-3 pt-4 sm:py-4">
            <div className="min-w-0 flex-1">
              <div className="mb-1 flex items-center gap-1.5 text-detalle leading-4 text-muted-foreground [&_svg]:size-3.5 [&_svg]:shrink-0">
                <Layers2 aria-hidden />
                Mapa
              </div>
              <h2 className="text-titulo font-semibold leading-tight tracking-tight text-foreground">Capas</h2>
            </div>
            {enabledCount > 1 && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  // El botón desaparece: el foco queda en el panel y no en <body>.
                  popoverRef.current?.focus({ preventScroll: true });
                  onLayersChange(ALL_OFF);
                }}
                className="-mt-1 h-10 shrink-0 px-2 text-detalle text-muted-foreground hover:text-foreground md:h-8"
              >
                Apagar todas
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={closeLayers}
              aria-label="Cerrar capas"
              className="-mr-2.5 -mt-2 shrink-0 text-muted-foreground hover:text-foreground"
            >
              <X className="size-5" />
            </Button>
          </div>
          <div className="thin-scroll min-h-0 flex-1 overflow-y-auto">
            <LayersPopover
              counts={counts}
              layers={layers}
              onLayersChange={onLayersChange}
              status={status}
              onRetry={onRetry}
            />
          </div>
        </div>
      )}
    </>
  );
}
