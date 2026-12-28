// Barra de recorridos (manual: /wiki/sistema-grafico-interfaz, «Anatomía de la
// barra de recorridos»): buscador, favoritos, «N en el mapa · Quitar todo»
// (apretado, el catálogo muestra solo lo dibujado), el catálogo por medio con
// una casilla por fila para el mapa y, buscando, los paraderos que calzan.
// Tocar una fila abre su ficha. En el teléfono es un diálogo: lo de atrás
// queda inerte (App) y al cerrar el foco vuelve al botón de la barra.

import { useCallback, useMemo, useRef, useState } from 'react';
import { ScrollArea } from '@/components/ui/scroll-area';
import { escapeOnlyClosedHint } from '@/components/ui/tooltip';
import type { Route } from '@/types/transport';
import type { SidebarProps } from '@/types/ui-contracts';
import { cn } from '@/lib/utils';
import { CatalogSections, EmptyCatalog, LineGroupItem, RouteItem, useExpandedLines } from './catalog-section';
import { SidebarFooter } from './footer';
import { FavoritesSection, OnMapSection } from './on-map-section';
import { FILTERS, SearchBar } from './search-bar';
import { StopResults } from './search-results';
import type { ListFilter, ListGroup } from './shared';
import { useCatalog } from './use-catalog';
import { useDialogFocus } from './use-dialog-focus';

// El ancho de la barra, abierta o abriéndose: en el teléfono entra deslizándose
// y en el computador se destapa. Lo de adentro mide siempre lo mismo, así la
// lista se arma una vez y no en cada cuadro mientras se abre.
const PANEL_WIDTH = 'w-[88vw] max-w-[340px] md:w-[320px] lg:w-[340px]';

export function Sidebar({
  open,
  modal,
  onClose,
  routes,
  visibleRouteIds,
  hiddenByFilter,
  onToggleVisible,
  onSetVisible,
  onClearAll,
  onClearFavorites,
  selectedRouteId,
  onSelectRoute,
  onSelectStop,
  onSearchAll,
  onlyOperatingNow,
  onToggleOnlyOperatingNow,
  onOpenPlanner,
  onOpenSources,
}: SidebarProps) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<ListFilter>('all');
  // «N en el mapa» apretado: el catálogo muestra solo lo dibujado.
  const [onlyOnMap, setOnlyOnMap] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  // Sacar una línea con «solo las del mapa» desmonta su fila; el foco vuelve
  // al renglón «N en el mapa» para no caer en <body>. Sin líneas ese renglón
  // no está: el foco pasa a la lista (no al buscador, que en el teléfono abre
  // el teclado).
  const onMapRef = useRef<HTMLElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const asideRef = useRef<HTMLElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  const visibleSet = useMemo(() => new Set(visibleRouteIds), [visibleRouteIds]);
  const q = query.trim();
  const searching = q.length > 0;
  const { sections, onMap, showOnlyOnMap, matchingCount, filteredCount, favoriteRoutes, favoriteStops } = useCatalog({
    routes,
    visibleRouteIds,
    filter,
    query: q,
    onlyOnMap,
    onlyOperatingNow,
  });
  const offScheduleCount = onMap.filter((r) => hiddenByFilter.has(r.id)).length;
  const dialog = modal && open;

  useDialogFocus(dialog, dialogRef, asideRef);

  const { isOpen, toggleGroup } = useExpandedLines(q);

  const removeDrawn = useCallback(
    (id: string) => {
      onToggleVisible(id);
      (onMap.length > 1 ? onMapRef.current : listRef.current)?.focus({
        preventScroll: true,
      });
    },
    [onToggleVisible, onMap.length],
  );

  const routeItem = (route: Route, detail?: string, inLine?: boolean) => (
    <RouteItem
      key={route.id}
      route={route}
      inLine={inLine}
      visible={visibleSet.has(route.id)}
      selected={selectedRouteId === route.id}
      detail={detail}
      onSelect={onSelectRoute}
      onToggleVisible={showOnlyOnMap ? removeDrawn : onToggleVisible}
    />
  );

  // Una línea con su encabezado o, buscando, si solo calzan recorridos
  // sueltos, sus filas solas: la insignia ya dice de qué línea son. Solo lo
  // del mapa, también las filas solas: así se ven todas sin abrir grupos.
  const lineItems = (group: ListGroup) =>
    showOnlyOnMap || (searching && !group.match) ? (
      group.routes.map((route) => routeItem(route))
    ) : (
      <LineGroupItem
        key={group.key}
        group={group}
        expanded={isOpen(group)}
        visibleCount={group.routes.filter((r) => visibleSet.has(r.id)).length}
        onToggleExpanded={toggleGroup}
        onSetVisible={onSetVisible}
      >
        {group.routes.map((route) => routeItem(route, undefined, true))}
      </LineGroupItem>
    );

  const clearSearch = () => {
    setQuery('');
    // El botón desaparece al vaciar: el foco vuelve al buscador.
    searchRef.current?.focus();
  };

  return (
    <>
      {open && (
        // Lo de atrás, oscurecido y entero (también la cabecera): tocarlo cierra la barra.
        // Para el teclado y el lector de pantalla cierra el botón de adentro del diálogo.
        <button
          type="button"
          tabIndex={-1}
          aria-hidden
          onClick={onClose}
          className="fixed inset-0 z-[35] bg-black/40 backdrop-blur-[1px] md:hidden"
        />
      )}
      <aside
        ref={asideRef}
        className={cn(
          'absolute inset-y-0 left-0 z-[35] h-full shrink-0 overflow-hidden bg-background duration-200 ease-out motion-reduce:transition-none md:relative md:z-auto',
          PANEL_WIDTH,
          // La visibilidad espera solo al cerrar: al abrir, el foco entra de inmediato.
          open
            ? 'shadow-xl transition-[width,transform] md:shadow-none'
            : 'pointer-events-none invisible -translate-x-full transition-[width,transform,visibility] md:w-0 md:translate-x-0 lg:w-0',
        )}
        data-state={open ? 'open' : 'closed'}
        aria-hidden={!open}
        aria-label="Recorridos"
      >
        <div
          ref={dialogRef}
          role={dialog ? 'dialog' : undefined}
          aria-modal={dialog || undefined}
          aria-label={dialog ? 'Recorridos' : undefined}
          tabIndex={dialog ? -1 : undefined}
          // El Escape de la navegación deja los diálogos en paz: este lo cierra él mismo.
          // Si de paso cerró un tooltip (el del botón de la barra, que queda abierto
          // detrás del diálogo), igual vale para cerrarla.
          onKeyDown={(e) => {
            if (dialog && e.key === 'Escape' && (!e.defaultPrevented || escapeOnlyClosedHint(e.nativeEvent))) {
              e.preventDefault();
              onClose();
            }
          }}
          className={cn(
            'flex h-full flex-col overflow-hidden border-r outline-none',
            PANEL_WIDTH,
            // Cerrada no se dibuja; donde el navegador lo sabe, recién cuando terminó de salir.
            !open && 'hidden transition-[display] duration-200 [transition-behavior:allow-discrete] motion-reduce:transition-none',
          )}
        >
          {dialog && (
            <button
              type="button"
              onClick={onClose}
              className="sr-only focus:not-sr-only focus:m-2 focus:rounded-md focus:border focus:px-3 focus:py-2 focus:text-cuerpo focus-ring"
            >
              Cerrar barra lateral
            </button>
          )}
          <SearchBar
            query={query}
            searchRef={searchRef}
            onQueryChange={setQuery}
            onClear={clearSearch}
            onlyOperatingNow={onlyOperatingNow}
            onToggleOnlyOperatingNow={onToggleOnlyOperatingNow}
            filter={filter}
            onFilterChange={(value) => {
              setFilter(value);
              setOnlyOnMap(false);
            }}
          />

          <ScrollArea className="min-w-0 flex-1 scroll-fade-y">
            <div ref={listRef} tabIndex={-1} className="min-w-0 space-y-5 px-3 pb-4 pt-3 outline-none">
              {!searching && favoriteRoutes.length + favoriteStops.length > 0 && (
                <FavoritesSection
                  routes={favoriteRoutes}
                  stops={favoriteStops}
                  routeItem={routeItem}
                  onSelectStop={onSelectStop}
                  onClear={onClearFavorites}
                />
              )}

              {!searching && (
                <OnMapSection
                  count={onMap.length}
                  offScheduleCount={offScheduleCount}
                  pressed={showOnlyOnMap}
                  sectionRef={onMapRef}
                  onTogglePressed={() => setOnlyOnMap((v) => !v)}
                  onClearAll={() => {
                    onClearAll();
                    setOnlyOnMap(false);
                    // El renglón se va con la última línea: el foco pasa a la lista.
                    listRef.current?.focus({ preventScroll: true });
                  }}
                />
              )}

              {filteredCount === 0 && (
                <EmptyCatalog
                  query={q}
                  kind={FILTERS.find((f) => f.value === filter && f.value !== 'all')?.label ?? null}
                  onlyOperatingNow={onlyOperatingNow}
                  matchingCount={matchingCount}
                  onClearFilter={onToggleOnlyOperatingNow}
                  onClearSearch={clearSearch}
                  onClearKind={() => setFilter('all')}
                />
              )}

              <CatalogSections sections={sections} routeItem={routeItem} lineItems={lineItems} />

              {searching && <StopResults query={q} onSelectStop={onSelectStop} onSearchAll={onSearchAll} />}
            </div>
          </ScrollArea>

          <SidebarFooter onOpenPlanner={onOpenPlanner} onOpenSources={onOpenSources} />
        </div>
      </aside>
    </>
  );
}
