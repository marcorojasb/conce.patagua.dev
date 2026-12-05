// Buscador ⌘K: recorridos (también por la variante de un sentido, "30E"),
// paraderos y artículos del wiki. Se carga recién la primera vez que se abre
// (cmdk y el diálogo de Radix no van en el chunk inicial del visor); después
// queda montado y conserva lo escrito.

import { useMemo, useRef, useState, type RefObject } from 'react';
import { ArrowRight, BookOpen, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Kbd } from '@/components/ui/kbd';
import { RouteBadge } from '@/components/route-badge';
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandShortcut,
} from '@/components/ui/command';
import { ROUTES, ROUTES_BY_ID, ROUTE_TYPES, STOPS, useRoutesVersion } from '@/data/routes';
import {
  directionCode,
  fold,
  isInterurban,
  rankRoutes,
  routeCodeKey,
  routePillCode,
  routeShortName,
} from '@/lib/route-labels';
import { ARTICLES } from '@/wiki/articles';
import type { Route, RouteDirection } from '@/types/transport';
import type { HeaderProps } from '@/types/ui-contracts';
import { Pictogram } from '@/components/brand/pictogram';

/**
 * Sentido cuyo letrero es exactamente lo buscado ("30E" en la 30QE): el
 * resultado abre ese sentido. Si lo buscado es el código de la línea, o los
 * dos sentidos usan el mismo letrero, no se elige ninguno.
 */
function variantHit(route: Route, query: string): RouteDirection | null {
  const key = routeCodeKey(query);
  if (!key || routeCodeKey(route.code) === key) return null;
  const hits = (route.directions ?? []).filter((d) => d.variant && routeCodeKey(d.variant) === key);
  return hits.length === 1 ? hits[0] : null;
}

/** Rótulo a la derecha de cada recorrido, como las secciones de la barra lateral. */
function kindLabel(route: Route): string {
  return isInterurban(route) ? 'Interurbano' : ROUTE_TYPES[route.type].short;
}

// Bajo 640 px la paleta tapa la pantalla entera (sin el 18 % de arriba ni las
// esquinas) para que la lista use el alto que deja el teclado; solo aquí, no
// en ui/dialog. El flex en columna le pasa ese alto a la lista. Más ancha
// (un teléfono horizontal, 844×390) sigue al 18 % y no pasa del borde de
// abajo: la lista se acorta.
const PALETTE_LAYOUT =
  'flex max-h-[calc(82dvh-0.5rem)] flex-col [&>[cmdk-root]]:min-h-0 max-sm:inset-0 max-sm:h-dvh max-sm:max-h-none max-sm:max-w-none max-sm:translate-x-0 max-sm:rounded-none max-sm:border-0 max-sm:[&>[cmdk-root]]:flex-1';

type CommandPaletteProps = Pick<HeaderProps, 'onSelectRoute' | 'onSelectStop'> & {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** El botón de la cabecera: adónde vuelve el foco si no había otro al abrir. */
  searchButtonRef: RefObject<HTMLElement | null>;
};

export default function CommandPalette({
  open,
  onOpenChange,
  onSelectRoute,
  onSelectStop,
  searchButtonRef,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const setCommandOpen = onOpenChange;
  // Al cerrar sin elegir (Escape, fondo, «Cerrar buscador») el foco vuelve a
  // donde estaba al abrir, o al botón de la cabecera. Al elegir, la ficha que
  // se abre se queda con él.
  const opener = useRef<HTMLElement | null>(null);
  const picked = useRef(false);
  const pick = () => {
    picked.current = true;
    setCommandOpen(false);
    setQuery('');
  };

  // Todo se compara sin tildes ("Lirquén" = "lirquen") y la lista ya filtrada
  // es la que se muestra: cmdk no vuelve a filtrar (shouldFilter={false}).
  const q = fold(query.trim());
  // `ROUTES` y `STOPS` se mutan in-place cuando llega el chunk lazy de micros,
  // así que sin la versión en las deps el buscador queda indexando solo los
  // recorridos y paraderos del primer paint.
  const routesVersion = useRoutesVersion();
  // Del mejor calce al peor (routeMatchScore: "30" pone la línea 30 antes que
  // la 302); "micro", "interurbano" o "biotrén" agregan después los de ese tipo.
  const routeMatches = useMemo(() => {
    void routesVersion;
    const ranked = rankRoutes(ROUTES, q);
    const listed = new Set(ranked);
    return ranked.concat(ROUTES.filter((r) => !listed.has(r) && fold(kindLabel(r)).includes(q)));
  }, [q, routesVersion]);
  const stopMatches = useMemo(() => {
    void routesVersion;
    if (!q) return STOPS.slice(0, 6);
    return STOPS.filter((s) => fold(s.name).includes(q)).slice(0, 10);
  }, [q, routesVersion]);
  const wikiMatches = useMemo(
    () =>
      ARTICLES.filter(
        (a) =>
          !q ||
          fold(a.title).includes(q) ||
          fold(a.summary).includes(q) ||
          fold(a.slug).includes(q),
      ),
    [q],
  );

  return (
    <CommandDialog
      open={open}
      onOpenChange={setCommandOpen}
      shouldFilter={false}
      contentClassName={PALETTE_LAYOUT}
      onOpenAutoFocus={() => {
        picked.current = false;
        const active = document.activeElement;
        opener.current = active instanceof HTMLElement && active !== document.body ? active : null;
      }}
      onCloseAutoFocus={(event) => {
        event.preventDefault();
        if (picked.current) return;
        (opener.current?.isConnected ? opener.current : searchButtonRef.current)?.focus();
      }}
    >
      <CommandInput
        value={query}
        onValueChange={setQuery}
        placeholder="Buscar recorridos, paraderos…"
        className="max-sm:pr-10"
      />
      {/* A pantalla completa no queda fondo que tocar para salir. El Enter
          se queda en el botón: en la raíz de cmdk abriría el resultado activo. */}
      <Button
        type="button"
        variant="ghost"
        size="icon"
        onClick={() => setCommandOpen(false)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.stopPropagation();
        }}
        aria-label="Cerrar buscador"
        className="absolute right-0 top-0 text-muted-foreground hover:text-foreground sm:hidden"
      >
        <X className="size-5" />
      </Button>
      <CommandList className="min-h-0 max-sm:max-h-none max-sm:flex-1">
        {routeMatches.length === 0 &&
          stopMatches.length === 0 &&
          wikiMatches.length === 0 && (
            <CommandEmpty>Sin resultados.</CommandEmpty>
          )}
        {routeMatches.length > 0 && (
          <CommandGroup heading="Recorridos">
            {routeMatches.map((r) => {
              const hit = variantHit(r, query);
              return (
                <CommandItem
                  key={r.id}
                  value={r.id}
                  onSelect={() => {
                    pick();
                    if (hit) onSelectRoute(r.id, hit.directionId);
                    else onSelectRoute(r.id);
                  }}
                >
                  <RouteBadge code={hit ? directionCode(r, hit.directionId) : routePillCode(r)} color={r.color} />
                  {hit ? (
                    <span className="flex min-w-0 items-center gap-1">
                      <ArrowRight className="shrink-0 text-muted-foreground" aria-label="hacia" />
                      <span className="truncate font-medium">{hit.destination ?? hit.headsign}</span>
                    </span>
                  ) : (
                    <span className="truncate">{routeShortName(r)}</span>
                  )}
                  <CommandShortcut>{kindLabel(r)}</CommandShortcut>
                </CommandItem>
              );
            })}
          </CommandGroup>
        )}
        {stopMatches.length > 0 && (
          <CommandGroup heading="Paraderos">
            {stopMatches.map((s) => (
              <CommandItem
                key={s.id}
                value={s.id}
                onSelect={() => {
                  pick();
                  onSelectStop(s.id);
                }}
              >
                <Pictogram kind="paradero" className="size-[15px] text-muted-foreground" />
                <span className="min-w-0 truncate font-medium">{s.name}</span>
                <CommandShortcut className="max-w-[45%] shrink-0 truncate font-mono text-[11px]">
                  {s.routes
                    .flatMap((rid) => {
                      const route = ROUTES_BY_ID.get(rid);
                      return route ? [routePillCode(route)] : [];
                    })
                    .join(' · ')}
                </CommandShortcut>
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        {wikiMatches.length > 0 && (
          <CommandGroup heading="Wiki">
            {wikiMatches.map((a) => (
              <CommandItem
                key={a.slug}
                value={`wiki-${a.slug}`}
                onSelect={() => {
                  pick();
                  // Navegación interna al wiki: usar mismo patrón que
                  // WikiLinkButton (anchor href) para que respete history
                  // y service worker / preloading del browser.
                  window.location.assign(`/wiki/${a.slug}`);
                }}
              >
                <BookOpen className="size-[15px] text-muted-foreground" />
                <span className="font-medium">{a.title}</span>
              </CommandItem>
            ))}
          </CommandGroup>
        )}
      </CommandList>
      <div className="hidden items-center justify-between border-t px-3 py-2 text-[11px] text-muted-foreground [@media(hover:hover)]:flex">
        <div className="flex items-center gap-2">
          <KeyHint keys="↑↓" action="navegar" spoken="Flechas arriba y abajo para navegar" />
          <KeyHint keys="↵" action="abrir" spoken="Enter para abrir" />
        </div>
        <KeyHint keys="esc" action="cerrar" spoken="Escape para cerrar" />
      </div>
    </CommandDialog>
  );
}

/** La tecla y la acción a la vista; el lector de pantalla oye la frase (↑↓ y ↵ no se leen bien). */
function KeyHint({ keys, action, spoken }: { keys: string; action: string; spoken: string }) {
  return (
    <span className="flex items-center gap-2" data-key-hint>
      <span aria-hidden className="contents">
        <Kbd>{keys}</Kbd>
        {action}
      </span>
      <span className="sr-only">{spoken}</span>
    </span>
  );
}
