import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { Moon, PanelLeft, Search, Sun } from 'lucide-react';
import { BRAND_COLORS, ISOTIPO_BOUNDS } from '@/brand/isotipo';
import { BrandInsignia } from '@/components/brand/insignia';
import { Isotipo } from '@/components/brand/isotipo';
import { Button } from '@/components/ui/button';
import { Kbd } from '@/components/ui/kbd';
import { SEARCH_MODIFIER_KEY } from '@/lib/platform';
import { Separator } from '@/components/ui/separator';
import { Tooltip } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import type { Theme } from '@/types/transport';
import type { HeaderProps } from '@/types/ui-contracts';

// El buscador (cmdk + diálogo) se descarga la primera vez que se abre.
const CommandPalette = lazy(() => import('@/components/command-palette'));

interface AppHeaderProps {
  /** A la izquierda de la marca: la barra lateral en el visor; volver al visor y el índice en el wiki. */
  leading: ReactNode;
  /** La dirección de la página («conce.patagua.dev», «conce.patagua.dev/wiki»), bajo `section`. */
  title: string;
  /** Qué es la página, junto a la insignia: «Visor ciudadano», «Wiki». */
  section: string;
  /**
   * En el teléfono, `section` se lee junto a la insignia (el wiki: «Wiki»); si
   * no, solo la insignia, para que quepan el buscador y el tema.
   */
  sectionOnPhone?: boolean;
  /** El visor rotula la página con la marca; en el wiki el h1 es el del artículo. */
  titleAs?: 'h1' | 'div';
  theme: Theme;
  onToggleTheme: () => void;
  /** Ranura derecha, antes del tema (el buscador del visor). */
  children?: ReactNode;
  /** Detrás de un diálogo (la barra lateral en el teléfono). */
  inert?: boolean;
}

/**
 * Encabezado común del visor y del wiki: misma altura, marca y botones. Va en
 * tinta en los dos temas (clase `dark`: sus botones y su buscador toman los
 * tokens del tema oscuro), con la insignia «conce · Gran Concepción» como la de
 * una línea. No importa datos (ni `@/data/routes`) para no arrastrar el GTFS al
 * wiki. El repositorio no va aquí: va al pie de la barra («Código abierto»), en
 * los dos.
 */
export function AppHeader({
  leading,
  title,
  section,
  sectionOnPhone = false,
  titleAs: Title = 'div',
  theme,
  onToggleTheme,
  children,
  inert,
}: AppHeaderProps) {
  return (
    <header
      inert={inert}
      data-app-header
      className="dark relative z-30 flex h-12 shrink-0 items-center gap-1.5 border-b bg-background px-2 text-foreground max-[359px]:gap-1 max-[359px]:px-1.5 md:h-14 md:gap-3 md:px-4"
    >
      {leading}

      <Title className="flex min-w-0 items-center gap-2.5 max-[359px]:gap-1.5">
        <BrandInsignia dark className={cn('h-[26px] w-auto shrink-0 md:h-7', sectionOnPhone && 'max-[359px]:hidden')} />
        {/* Bajo 360 px la insignia y el nombre de la vista no caben junto a cuatro botones: va el isotipo, como manda el manual para lo chico. */}
        {sectionOnPhone && (
          <Isotipo
            viewBox={`${ISOTIPO_BOUNDS.x0} ${ISOTIPO_BOUNDS.y0} ${ISOTIPO_BOUNDS.x1 - ISOTIPO_BOUNDS.x0} ${ISOTIPO_BOUNDS.y1 - ISOTIPO_BOUNDS.y0}`}
            role="img"
            aria-hidden={false}
            aria-label="conce · Gran Concepción"
            className="hidden size-[26px] shrink-0 max-[359px]:block"
            style={{ color: BRAND_COLORS.turquesa }}
          />
        )}
        {/* Una sola línea, entera: nada se corta con «…» (bajo 360 px el wiki deja lugar con el isotipo). */}
        <span className={cn('min-w-0 leading-tight', !sectionOnPhone && 'max-md:sr-only')}>
          <span className="block whitespace-nowrap font-display text-destacado font-bold">{section}</span>
          <span className="hidden whitespace-nowrap text-nota text-muted-foreground md:block">{title}</span>
        </span>
      </Title>

      <div className="flex-1" />

      {children}

      <Tooltip content={theme === 'dark' ? 'Tema claro' : 'Tema oscuro'} side="bottom">
        <Button variant="ghost" size="icon" onClick={onToggleTheme} aria-label="Cambiar tema" className="shrink-0">
          {theme === 'dark' ? <Sun className="size-[18px]" /> : <Moon className="size-[18px]" />}
        </Button>
      </Tooltip>
    </header>
  );
}

export function Header({
  theme,
  onToggleTheme,
  onToggleSidebar,
  onSelectRoute,
  onSelectStop,
  onSelectPlace,
  commandOpen,
  onCommandOpenChange,
  commandSeed,
  inert,
}: HeaderProps) {
  const setCommandOpen = onCommandOpenChange;
  // Montado desde la primera apertura: conserva lo escrito entre aperturas.
  const [paletteLoaded, setPaletteLoaded] = useState(commandOpen);
  if (commandOpen && !paletteLoaded) setPaletteLoaded(true);
  const searchButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        onCommandOpenChange(!commandOpen);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [commandOpen, onCommandOpenChange]);

  return (
    <AppHeader
      leading={
        <Tooltip content="Mostrar/ocultar barra lateral" side="bottom">
          <Button
            variant="ghost"
            size="icon"
            onClick={onToggleSidebar}
            aria-label="Mostrar u ocultar barra lateral"
            className="shrink-0"
            data-sidebar-toggle
          >
            <PanelLeft className="size-[18px]" />
          </Button>
        </Tooltip>
      }
      title="conce.patagua.dev"
      section="Visor ciudadano"
      titleAs="h1"
      // El repositorio va solo al pie de la barra lateral («Código abierto»): en la
      // cabecera repetía el enlace y a 360 px cortaba la marca en «conce.patagu…».
      theme={theme}
      onToggleTheme={onToggleTheme}
      inert={inert}
    >
      <button
        ref={searchButtonRef}
        type="button"
        onClick={() => setCommandOpen(true)}
        className="group relative flex size-10 shrink-0 items-center justify-center rounded-md text-cuerpo leading-5 text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-ring md:h-9 md:w-full md:max-w-[320px] md:justify-start md:gap-2 md:border md:bg-muted/40 md:px-3"
        aria-keyshortcuts="Meta+K Control+K"
        data-search-button
      >
        <Search aria-hidden className="size-[18px] md:size-[15px] md:opacity-70" />
        {/* El nombre sale de este texto (oculto a la vista en el teléfono): así calza con lo que se ve. */}
        <span className="sr-only md:not-sr-only md:truncate">Buscar recorrido o paradero</span>
        {/* El atajo ya va en aria-keyshortcuts: leído, «Ctrl K» se pegaría al nombre. */}
        <span aria-hidden className="ml-auto hidden items-center gap-1 md:flex">
          <Kbd>{SEARCH_MODIFIER_KEY}</Kbd>
          <Kbd>K</Kbd>
        </span>
      </button>

      <Separator orientation="vertical" className="mx-1 hidden h-6 md:block" />

      {paletteLoaded && (
        <Suspense fallback={null}>
          <CommandPalette
            open={commandOpen}
            onOpenChange={setCommandOpen}
            onSelectRoute={onSelectRoute}
            onSelectStop={onSelectStop}
            onSelectPlace={onSelectPlace}
            commandSeed={commandSeed}
            searchButtonRef={searchButtonRef}
          />
        </Suspense>
      )}
    </AppHeader>
  );
}
