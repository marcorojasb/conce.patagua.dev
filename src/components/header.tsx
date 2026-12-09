import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { Github, Moon, PanelLeft, Search, Sun } from 'lucide-react';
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
  /** A la izquierda de la marca: la barra lateral en el visor, volver en el wiki. */
  leading: ReactNode;
  /** Empieza con «conce»: se escribe como el logotipo, «conce» en negrita y el resto en gris. */
  title: string;
  /**
   * Bajo sm, en lugar de `title`. En el wiki la marca entera no cabe junto a
   * «Índice»: a 390 px quedaba «conce.patag…» y a 280 px no quedaba nada.
   */
  phoneTitle?: string;
  /** El visor rotula la página con la marca; en el wiki el h1 es el del artículo. */
  titleAs?: 'h1' | 'div';
  subtitle: string;
  /** El wiki lo lleva en la cabecera; el visor, solo al pie de la barra («Código abierto»). */
  repoUrl?: string;
  repoLabel?: string;
  /** Sin el enlace al repositorio bajo sm (el wiki lo tiene en cada artículo: «Editar en GitHub»). */
  repoHiddenOnPhone?: boolean;
  theme: Theme;
  onToggleTheme: () => void;
  /** Ranura derecha, antes de GitHub y el tema (el buscador del visor). */
  children?: ReactNode;
}

/** «conce» en negrita y el resto del dominio en gris, como el logotipo (el nombre accesible no cambia). */
function logotypeTitle(title: string): ReactNode {
  if (!title.startsWith('conce')) return title;
  return (
    <>
      conce<span className="font-normal text-muted-foreground">{title.slice('conce'.length)}</span>
    </>
  );
}

/**
 * Encabezado común del visor y del wiki: misma altura, marca y botones. No
 * importa datos (ni `@/data/routes`) para no arrastrar el GTFS al wiki.
 */
export function AppHeader({
  leading,
  title,
  phoneTitle,
  titleAs: Title = 'div',
  subtitle,
  repoUrl,
  repoLabel,
  repoHiddenOnPhone = false,
  theme,
  onToggleTheme,
  children,
}: AppHeaderProps) {
  return (
    // Bajo 360 px, menos aire entre las piezas para que «conce.patagua.dev» quepa entero.
    <header className="relative z-30 flex h-12 shrink-0 items-center gap-1.5 border-b bg-background/95 px-2 max-[359px]:gap-1 max-[359px]:px-1.5 md:h-14 md:gap-3 md:px-4">
      {leading}

      <div className="flex min-w-0 items-center gap-2 max-[359px]:gap-1.5">
        <Isotipo className="size-8 shrink-0 md:size-9" />
        {/* Una sola línea aunque los botones aprieten. */}
        <div className="min-w-0 leading-tight">
          <Title className="truncate text-destacado font-semibold tracking-tight">
            {phoneTitle ? (
              <>
                <span className="sm:hidden">{phoneTitle}</span>
                <span className="max-sm:hidden">{logotypeTitle(title)}</span>
              </>
            ) : (
              logotypeTitle(title)
            )}
          </Title>
          <div className="hidden truncate text-nota text-muted-foreground md:block">{subtitle}</div>
        </div>
      </div>

      <div className="flex-1" />

      {children}

      {repoUrl && (
        <Tooltip content={repoLabel} side="bottom">
          <Button asChild variant="ghost" size="icon" className={cn('shrink-0', repoHiddenOnPhone && 'max-sm:hidden')}>
            <a href={repoUrl} target="_blank" rel="noopener noreferrer">
              <Github className="size-[18px]" aria-hidden />
              <span className="sr-only">{repoLabel} (abre en otra pestaña)</span>
            </a>
          </Button>
        </Tooltip>
      )}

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
          >
            <PanelLeft className="size-[18px]" />
          </Button>
        </Tooltip>
      }
      title="conce.patagua.dev"
      titleAs="h1"
      subtitle="Visor del Gran Concepción"
      // El repositorio va solo al pie de la barra lateral («Código abierto»): en la
      // cabecera repetía el enlace y a 360 px cortaba la marca en «conce.patagu…».
      theme={theme}
      onToggleTheme={onToggleTheme}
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
            searchButtonRef={searchButtonRef}
          />
        </Suspense>
      )}
    </AppHeader>
  );
}
