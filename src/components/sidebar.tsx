// Barra de recorridos (manual: /wiki/sistema-grafico-interfaz, «Anatomía de la
// barra de recorridos»). De arriba abajo: el buscador con «Ahora» (solo lo que
// opera) y el selector de medio; antes, si hay, «Favoritos» (líneas y
// paraderos con la estrella de su ficha, guardados en este navegador); un
// renglón «N en el mapa · Quitar todo» (apretado, el catálogo muestra solo lo
// dibujado: antes eran insignias que repetían las filas marcadas); y el
// catálogo por medio (Biotrén,
// interurbanos, micros por línea), con filas de línea del sistema y una
// casilla por fila para dejarla o sacarla del mapa. Tocar una fila abre su
// ficha.

import { memo, useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import { ChevronRight, Clock, LayoutGrid, Map as MapIcon, Search, X } from 'lucide-react';
import { Checkbox, type CheckboxState } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { List } from '@/components/ui/list';
import { ScrollArea } from '@/components/ui/scroll-area';
import { SectionLabel } from '@/components/ui/section-label';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { StatusDot } from '@/components/ui/status-dot';
import { Pictogram } from '@/components/brand/pictogram';
import { useFavorites } from '@/components/favorite-button';
import { LineRowContent, RouteMarks } from '@/components/line-row';
import { AccessSymbol } from '@/components/access-symbol';
import { RouteAccessSymbol, useLineAccessLabel, useRecurrentAccess } from '@/components/route-access-mark';
import { RouteBadge } from '@/components/route-badge';
import { StopRow } from '@/components/stop-row';
import { findRoute, ROUTES_BY_ID, useRoutesVersion } from '@/data/routes';
import { isRouteOperatingNow } from '@/lib/operating-hours';
import { useMeasuredServiceToday } from '@/realtime/measured-service';
import {
  groupByCorridor,
  groupByLine,
  groupDetail,
  isInterurban,
  lineLiveryName,
  rankRoutes,
  routeDirectionsLabel,
  routeLiveryName,
  routeOneWayDestination,
  routeOperatorNote,
  routePillCode,
  routeShortName,
  searchGroups,
  type GroupSearchResult,
  type RouteGroup,
} from '@/lib/route-labels';
import { findStop } from '@/lib/stop-index';
import { linesAtStop, stopCode } from '@/lib/stop-lines';
import { CONTACT_PAGE } from '@/lib/contact';
import { cn } from '@/lib/utils';
import type { Route, StopWithRoutes } from '@/types/transport';
import type { SidebarProps } from '@/types/ui-contracts';

type ListFilter = 'all' | 'micro' | 'interurban' | 'biotren';

// Cada medio con su pictograma; «Todos» con la grilla, que no es un medio.
const FILTERS: Array<{ value: ListFilter; label: string; icon: ReactNode }> = [
  { value: 'all', label: 'Todos', icon: <LayoutGrid /> },
  { value: 'micro', label: 'Micros', icon: <Pictogram kind="micro" /> },
  { value: 'interurban', label: 'Interurbanos', icon: <Pictogram kind="interurbano" /> },
  { value: 'biotren', label: 'Biotrén', icon: <Pictogram kind="biotren" /> },
];

type ListGroup = GroupSearchResult<Route>;

interface Catalog {
  biotren: Route[];
  interurban: ListGroup[];
  micro: ListGroup[];
}

const EMPTY_KEYS: ReadonlySet<string> = new Set();

const expandKey = (query: string, key: string) => (query ? `${query}\u0000${key}` : key);

function kindOf(route: Route): Exclude<ListFilter, 'all'> {
  if (route.type === 'biotren') return 'biotren';
  return isInterurban(route) ? 'interurban' : 'micro';
}

const routeCount = (catalog: Catalog) =>
  catalog.biotren.length + [...catalog.interurban, ...catalog.micro].reduce((n, g) => n + g.routes.length, 0);

const recorridos = (n: number) => `${n} ${n === 1 ? 'recorrido' : 'recorridos'}`;

/** "Centinela ↔ / Los Bloques" y no "Centinela ↔ Los / Bloques": la flecha va pegada al primer destino. */
const shortName = (route: Route) => routeShortName(route).replace(' ↔ ', ' ↔ ');

// En el teléfono el texto queda dentro de un objetivo táctil de 40 px.
const TEXT_BUTTON =
  'inline-flex min-h-10 min-w-10 items-center gap-1 rounded-sm text-detalle font-medium text-muted-foreground underline-offset-2 hover:text-foreground hover:underline focus-ring md:min-h-0 md:min-w-0';
const FOOTER_LINK =
  'inline-flex min-h-10 min-w-10 items-center justify-center rounded-sm hover:text-foreground focus-ring md:min-h-0 md:min-w-0';
// Lista de filas en columnas: insignia, texto, estado y casilla. Cada fila
// (subgrid) toma las columnas de la lista, así la insignia «como en la
// micro», que mide lo que su nombre, deja el texto de todas las filas
// alineado en la más ancha.
const ROW_COLUMNS = 'grid grid-cols-[max-content_minmax(0,1fr)_auto_auto] items-center gap-x-1.5';
const ROW_ITEM = 'col-span-full grid grid-cols-subgrid items-center';
// Fila con acción: el fondo al pasar el puntero sobresale 8 px a la izquierda,
// así el texto queda alineado con el título de la sección (como ListRow).
const ROW_BUTTON =
  '-ml-2 col-span-3 grid min-h-11 min-w-0 grid-cols-subgrid items-center rounded-md px-2 py-1.5 text-left transition-colors duration-150 hover:bg-muted/60 focus-ring motion-reduce:transition-none md:min-h-10 [&>[data-livery]]:justify-start';

// react-doctor-disable-next-line react-doctor/no-giant-component -- La barra lateral junta buscador, filtros y las secciones de la lista; partirla solo reparte el mismo estado en más props.
export function Sidebar({
  open,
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
  // Líneas abiertas a mano. Al buscar, la línea que calza por número o
  // empresa ya viene abierta, y lo que se abre o cierra vale solo para esa
  // búsqueda: la clave lleva lo buscado ("via lactea\u000010").
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(EMPTY_KEYS);

  // `ROUTES` se muta in-place cuando llega el chunk lazy de micros (misma
  // identidad de array), así que la señal real para recalcular es la versión.
  const routesVersion = useRoutesVersion();
  const visibleSet = useMemo(() => new Set(visibleRouteIds), [visibleRouteIds]);
  const q = query.trim();
  const searching = q.length > 0;

  // Catálogo con búsqueda y tipo, antes del filtro de horario: así se puede
  // decir "N de M" y por qué la lista quedó vacía. Micros por línea (empresa
  // y número) e interurbanos por corredor; la búsqueda deja la línea entera
  // si calza su número o su empresa, o solo los recorridos que calzan. El
  // calce (routeMatchScore) ordena solo dentro de cada sección.
  const matching = useMemo((): Catalog => {
    void routesVersion;
    const ofKind = (kind: Exclude<ListFilter, 'all'>) =>
      filter === 'all' || filter === kind ? routes.filter((r) => kindOf(r) === kind) : [];
    return {
      biotren: rankRoutes(ofKind('biotren'), q),
      interurban: searchGroups(groupByCorridor(ofKind('interurban')), q),
      micro: searchGroups(groupByLine(ofKind('micro')), q),
    };
  }, [routes, filter, q, routesVersion]);
  // Todo lo que está en el mapa, en orden de agregado; las que "Operando
  // ahora" saca del dibujo se listan igual.
  const onMap = useMemo(() => {
    void routesVersion;
    const byId = new Map(routes.map((r) => [r.id, r]));
    return visibleRouteIds.map((id) => byId.get(id)).filter((r): r is Route => !!r);
  }, [routes, visibleRouteIds, routesVersion]);
  const showOnlyOnMap = onlyOnMap && onMap.length > 0 && !searching;
  // «Operando ahora» suma las horas que mide el GPS: se rehace cuando llegan.
  const measuredToday = useMeasuredServiceToday();
  const sections = useMemo((): Catalog => {
    void measuredToday;
    if (showOnlyOnMap) {
      // Todo lo dibujado, de cualquier medio y aunque «Ahora» lo saque del dibujo.
      const ofKind = (kind: Exclude<ListFilter, 'all'>) => onMap.filter((r) => kindOf(r) === kind);
      return {
        biotren: ofKind('biotren'),
        interurban: searchGroups(groupByCorridor(ofKind('interurban')), ''),
        micro: searchGroups(groupByLine(ofKind('micro')), ''),
      };
    }
    if (!onlyOperatingNow) return matching;
    const operating = (groups: ListGroup[]) =>
      groups.flatMap((g) => {
        const routes = g.routes.filter((r) => isRouteOperatingNow(r));
        return routes.length > 0 ? [{ ...g, routes }] : [];
      });
    return {
      biotren: matching.biotren.filter((r) => isRouteOperatingNow(r)),
      interurban: operating(matching.interurban),
      micro: operating(matching.micro),
    };
  }, [matching, onlyOperatingNow, showOnlyOnMap, onMap, measuredToday]);
  const matchingCount = routeCount(matching);
  const filteredCount = routeCount(sections);

  const offScheduleCount = onMap.filter((r) => hiddenByFilter.has(r.id)).length;
  // Favoritos que existen en el visor (las micros, recién al llegar su chunk).
  const favorites = useFavorites();
  const favoriteRoutes = useMemo(() => {
    void routesVersion;
    const found = favorites.lines.flatMap((code) => {
      const match = findRoute(code);
      return match ? [match.route] : [];
    });
    return [...new Set(found)];
  }, [favorites.lines, routesVersion]);
  const favoriteStops = useMemo(() => {
    void routesVersion;
    return favorites.stops.map((id) => findStop(id)).filter((stop): stop is StopWithRoutes => !!stop);
  }, [favorites.stops, routesVersion]);
  const favoritesCount = favoriteRoutes.length + favoriteStops.length;

  const isOpen = (group: ListGroup) => (group.match === 'open') !== expanded.has(expandKey(q, group.key));
  const toggleGroup = useCallback(
    (key: string) =>
      setExpanded((cur) => {
        const next = new Set(cur);
        const k = expandKey(q, key);
        if (next.has(k)) next.delete(k);
        else next.add(k);
        return next;
      }),
    [q],
  );

  const removeDrawn = useCallback(
    (id: string) => {
      onToggleVisible(id);
      (onMap.length > 1 ? onMapRef.current : listRef.current)?.focus({ preventScroll: true });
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
        <button
          type="button"
          aria-label="Cerrar barra lateral"
          onClick={onClose}
          className="absolute inset-0 z-[35] bg-black/40 backdrop-blur-[1px] md:hidden"
        />
      )}
      <aside
        className={cn(
          'box-border flex h-full min-w-0 shrink-0 flex-col overflow-hidden border-r bg-background transition-all duration-200 ease-out',
          'absolute inset-y-0 left-0 z-[35] shadow-xl md:relative md:z-auto md:shadow-none',
          open
            ? 'w-[88vw] max-w-[340px] translate-x-0 md:w-[320px] md:max-w-[320px] lg:w-[340px] lg:max-w-[340px]'
            : 'w-0 max-w-0 -translate-x-full border-r-0 md:translate-x-0',
        )}
        data-state={open ? 'open' : 'closed'}
        aria-hidden={!open}
        aria-label="Recorridos"
      >
        <div
          className={cn(
            'flex h-full min-w-0 flex-col overflow-hidden transition-opacity',
            open ? 'opacity-100' : 'pointer-events-none hidden opacity-0',
          )}
        >
          <div className="space-y-2 border-b p-3">
            <div className="flex items-center gap-2">
              <div className="relative min-w-0 flex-1">
                <Search className="pointer-events-none absolute inset-y-0 left-2.5 my-auto size-3.5 text-muted-foreground" />
                <Input
                  ref={searchRef}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Línea o destino"
                  aria-label="Buscar recorrido por número, empresa o destino"
                  className={cn('pl-8', query ? 'pr-10 md:pr-8' : 'pr-2')}
                />
                {query && (
                  <button
                    type="button"
                    onClick={clearSearch}
                    aria-label="Borrar búsqueda"
                    className="absolute inset-y-0 right-0 my-auto grid size-10 place-items-center rounded-md text-muted-foreground hover:text-foreground focus-ring md:right-1.5 md:size-6"
                  >
                    <X className="size-3.5" />
                  </button>
                )}
              </div>
              {/* Filtro de la lista y del mapa, al lado del buscador: un botón que
                  queda apretado, no un renglón entero para un interruptor. */}
              <button
                type="button"
                onClick={onToggleOnlyOperatingNow}
                aria-pressed={onlyOperatingNow}
                aria-label="Operando ahora"
                title={onlyOperatingNow ? 'Mostrando solo lo que opera ahora' : 'Mostrar solo lo que opera ahora'}
                className={cn(
                  'flex h-10 shrink-0 items-center gap-1.5 rounded-md border px-2.5 text-cuerpo font-medium transition-colors duration-150 focus-ring motion-reduce:transition-none md:h-9',
                  onlyOperatingNow
                    ? 'border-foreground bg-foreground text-background'
                    : 'text-foreground/75 hover:bg-accent hover:text-foreground',
                )}
              >
                <Clock className="size-3.5 shrink-0" aria-hidden />
                Ahora
              </button>
            </div>
            {/* Cada opción crece desde su ancho natural: a partes iguales
                "Interurbanos" no cabe en la barra. */}
            <SegmentedControl
              variant="toggle"
              size="sm"
              label="Filtrar la lista"
              value={filter}
              options={FILTERS}
              onChange={(value) => {
                setFilter(value);
                setOnlyOnMap(false);
              }}
              className="[&>button]:flex-auto"
            />
          </div>

          <ScrollArea className="min-w-0 flex-1 scroll-fade-y">
            <div ref={listRef} tabIndex={-1} className="min-w-0 space-y-5 px-3 pb-4 pt-3 outline-none">
              {!searching && favoritesCount > 0 && (
                <section aria-label="Favoritos" data-favorites>
                  <SectionLabel
                    aside={
                      <span className="-my-3 flex md:my-0">
                        <button type="button" onClick={onClearFavorites} className={TEXT_BUTTON}>
                          Quitar todos
                        </button>
                      </span>
                    }
                  >
                    Favoritos · {favoritesCount}
                  </SectionLabel>
                  {favoriteRoutes.length > 0 && (
                    <ul className={cn(ROW_COLUMNS, 'divide-y')}>{favoriteRoutes.map((route) => routeItem(route))}</ul>
                  )}
                  {favoriteStops.length > 0 && (
                    <List className={cn(favoriteRoutes.length > 0 && 'border-t')}>
                      {favoriteStops.map((stop) => (
                        <StopRow
                          key={stop.id}
                          name={stop.name}
                          code={stopCode(stop.id)}
                          kind={stop.routes.some((id) => ROUTES_BY_ID.get(id)?.type === 'biotren') ? 'estacion' : 'paradero'}
                          lines={linesAtStop(stop.id)}
                          maxBadges={5}
                          onClick={() => onSelectStop(stop.id)}
                        />
                      ))}
                    </List>
                  )}
                </section>
              )}

              {!searching && (
                // Sin líneas en el mapa no hay renglón ni una nota que explique la casilla.
                <section
                  aria-label="En el mapa"
                  ref={onMapRef}
                  tabIndex={-1}
                  hidden={onMap.length === 0}
                  className="outline-none"
                  data-on-map={onMap.length}
                >
                  {onMap.length > 0 && (
                    <div className="flex items-center justify-between gap-2">
                      {/* Un filtro, como «Ahora»: apretado, el catálogo muestra solo lo dibujado. */}
                      <button
                        type="button"
                        onClick={() => setOnlyOnMap((v) => !v)}
                        aria-pressed={showOnlyOnMap}
                        title={showOnlyOnMap ? 'Mostrando solo las líneas del mapa' : 'Mostrar solo las líneas del mapa'}
                        className={cn(
                          'flex h-10 items-center gap-1.5 rounded-md border px-2.5 text-cuerpo font-medium tabular-nums transition-colors duration-150 focus-ring motion-reduce:transition-none md:h-8',
                          showOnlyOnMap
                            ? 'border-foreground bg-foreground text-background'
                            : 'text-foreground/75 hover:bg-accent hover:text-foreground',
                        )}
                      >
                        <MapIcon className="size-3.5 shrink-0" aria-hidden />
                        {onMap.length} en el mapa
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onClearAll();
                          setOnlyOnMap(false);
                          // El renglón se va con la última línea: el foco pasa a la lista.
                          listRef.current?.focus({ preventScroll: true });
                        }}
                        className={TEXT_BUTTON}
                      >
                        Quitar todo
                      </button>
                    </div>
                  )}
                  {offScheduleCount > 0 && (
                    <p className="mt-1.5 text-detalle leading-snug text-muted-foreground">
                      {offScheduleCount} fuera de horario
                    </p>
                  )}
                </section>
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

              {sections.biotren.length > 0 && (
                <section aria-label="Biotrén">
                  <SectionLabel icon={<Pictogram kind="biotren" />} aside={sections.biotren.length}>
                    Biotrén
                  </SectionLabel>
                  <ul className={cn(ROW_COLUMNS, 'divide-y')}>{sections.biotren.map((route) => routeItem(route))}</ul>
                </section>
              )}

              {sections.interurban.length > 0 && (
                <section aria-label="Interurbanos">
                  <SectionLabel
                    icon={<Pictogram kind="interurbano" />}
                    aside={sections.interurban.reduce((n, g) => n + g.routes.length, 0)}
                  >
                    Interurbanos
                  </SectionLabel>
                  {/* El corredor ya va en la insignia («401 · Tomé»): una fila por recorrido y, debajo, su operador si
                      dice algo más que la insignia («Transportes Tomé» bajo la 411 «Tomé – Dichato», no bajo «401 Tomé»). */}
                  <ul className={cn(ROW_COLUMNS, 'divide-y')}>
                    {sections.interurban.flatMap((group) => group.routes.map((route) => routeItem(route, routeOperatorNote(route) ?? undefined)))}
                  </ul>
                </section>
              )}

              {sections.micro.length > 0 && (
                <section aria-label="Micros urbanas">
                  <SectionLabel icon={<Pictogram kind="micro" />} aside={sections.micro.reduce((n, g) => n + g.routes.length, 0)}>
                    Micros urbanas
                  </SectionLabel>
                  <ul className={cn(ROW_COLUMNS, 'divide-y')}>{sections.micro.map(lineItems)}</ul>
                </section>
              )}
            </div>
          </ScrollArea>

          {/* Pasa a dos renglones si no cabe (barra de 282 px en un teléfono de 320). */}
          <div className="flex flex-wrap items-center justify-between gap-x-3 whitespace-nowrap border-t px-3 py-0.5 text-nota text-muted-foreground md:py-2.5 md:text-detalle">
            <div className="flex flex-wrap items-center gap-x-3">
              <button type="button" onClick={onOpenPlanner} className={FOOTER_LINK}>
                Planificador
              </button>
              <button type="button" onClick={onOpenSources} className={FOOTER_LINK}>
                Fuentes de datos
              </button>
              <a href="/wiki" className={FOOTER_LINK}>
                Wiki
              </a>
            </div>
            <div className="flex flex-wrap items-center gap-x-3">
              <a href={CONTACT_PAGE} className={FOOTER_LINK}>
                Contacto
              </a>
              <a
                href="https://github.com/marcorojasb/conce.patagua.dev"
                target="_blank"
                rel="noopener noreferrer"
                className={FOOTER_LINK}
              >
                Código abierto<span className="sr-only"> en GitHub (abre en otra pestaña)</span>
              </a>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
}

/** Lista vacía: dice qué la vació (búsqueda, tipo, horario) y cómo deshacerlo. */
function EmptyCatalog({
  query,
  kind,
  onlyOperatingNow,
  matchingCount,
  onClearFilter,
  onClearSearch,
  onClearKind,
}: {
  query: string;
  kind: string | null;
  onlyOperatingNow: boolean;
  /** Coincidencias sin el filtro de horario. */
  matchingCount: number;
  onClearFilter: () => void;
  onClearSearch: () => void;
  onClearKind: () => void;
}) {
  const byFilter = onlyOperatingNow && matchingCount > 0;
  let text: ReactNode;
  if (byFilter) {
    text = query
      ? <>Ningún recorrido que coincida con «{query}» opera ahora.</>
      : <>Ningún recorrido{kind ? ` de ${kind}` : ''} opera ahora.</>;
  } else if (query) {
    text = <>Ningún recorrido{kind ? ` de ${kind}` : ''} coincide con «{query}».</>;
  } else {
    text = <>No hay recorridos de {kind ?? 'este tipo'}.</>;
  }
  const action = cn(TEXT_BUTTON, 'text-foreground underline');
  return (
    <div className="space-y-2 rounded-md border border-dashed px-3 py-4 text-center text-cuerpo text-muted-foreground">
      <p>{text}</p>
      <div className="flex flex-wrap justify-center gap-x-3 gap-y-1">
        {onlyOperatingNow && (
          <button type="button" onClick={onClearFilter} className={action}>
            Quitar filtro
          </button>
        )}
        {query && (
          <button type="button" onClick={onClearSearch} className={action}>
            Borrar búsqueda
          </button>
        )}
        {kind && !byFilter && (
          <button type="button" onClick={onClearKind} className={action}>
            Ver todos los tipos
          </button>
        )}
      </div>
    </div>
  );
}

interface RouteItemProps {
  route: Route;
  visible: boolean;
  selected: boolean;
  /** Segunda línea: el operador de un interurbano (la insignia dice el corredor). */
  detail?: string;
  /** Bajo el encabezado de su línea, que ya la nombra: la insignia solo con el código. */
  inLine?: boolean;
  onSelect: (id: string) => void;
  onToggleVisible: (id: string) => void;
}

/**
 * Fila de un recorrido: la fila de línea del sistema, con la insignia con el
 * nombre de la línea («10A/N · Vía Láctea») y el nombre corto con sus
 * destinos en el mismo orden («Centinela ↔ Los Bloques»), el punto de
 * «Operando ahora» y, aparte, la casilla que la deja o la saca del mapa.
 * Tocar la fila abre su ficha.
 */
const RouteItem = memo(function RouteItem({ route, visible, selected, detail, inLine, onSelect, onToggleVisible }: RouteItemProps) {
  useMeasuredServiceToday();
  const operating = isRouteOperatingNow(route);
  const access = useRecurrentAccess(route.code);
  return (
    <li className={ROW_ITEM}>
      <button
        type="button"
        onClick={() => onSelect(route.id)}
        aria-current={selected ? 'true' : undefined}
        // "10A hacia Centinela, 10N hacia Los Bloques": lo que dice cada letrero.
        title={routeDirectionsLabel(route) ?? undefined}
        className={cn(ROW_BUTTON, selected && 'bg-accent hover:bg-accent')}
      >
        <LineRowContent
          code={routePillCode(route)}
          color={route.color}
          // Un solo sentido: «a Concepción», como junto a cualquier insignia; dos: sus puntas.
          destination={routeOneWayDestination(route) ?? undefined}
          name={routeOneWayDestination(route) ? undefined : shortName(route)}
          livery={inLine ? [] : routeLiveryName(route)}
          routeMarks={access && <RouteAccessSymbol access={access} />}
          // Sobre el fondo de la fila elegida el gris secundario no llega a 4,5:1.
          detail={detail && <span className={cn('min-w-0 text-balance', selected && 'text-foreground/70')}>{detail}</span>}
          trailing={<StatusDot on={operating} label={operating ? 'Operando ahora' : 'Fuera de horario ahora'} />}
        />
      </button>
      <Checkbox
        checked={visible}
        onCheckedChange={() => onToggleVisible(route.id)}
        aria-label={`Ver ${route.code} en el mapa`}
        title={visible ? 'Quitar del mapa' : 'Mostrar en el mapa'}
      />
    </li>
  );
});

interface LineGroupItemProps {
  group: RouteGroup;
  expanded: boolean;
  visibleCount: number;
  onToggleExpanded: (key: string) => void;
  onSetVisible: (ids: readonly string[], visible: boolean) => void;
  children: ReactNode;
}

/**
 * Encabezado de una línea de micros: la insignia de la línea entera, en gris
 * (sus recorridos tienen colores distintos), con su número y su nombre como
 * la nombra la gente («14 · Chiguayante Sur»); al lado, de qué comuna a qué
 * comuna llega y cuántos recorridos tiene. Se abre para ver sus recorridos.
 * La casilla pone o saca la línea entera; a medias si solo hay algunos
 * recorridos en el mapa.
 */
function LineGroupItem({ group, expanded, visibleCount, onToggleExpanded, onSetVisible, children }: LineGroupItemProps) {
  const total = group.routes.length;
  const state: CheckboxState = visibleCount === 0 ? false : visibleCount === total ? true : 'mixed';
  const detail = groupDetail(group);
  const accessLabel = useLineAccessLabel(group.routes.map((r) => r.code));
  return (
    <li className={ROW_ITEM}>
      <div className={ROW_ITEM}>
        <button
          type="button"
          onClick={() => onToggleExpanded(group.key)}
          aria-expanded={expanded}
          // Al pasar el puntero, lo que no cabe: todas las comunas.
          title={group.communes.join(', ') || undefined}
          className={ROW_BUTTON}
        >
          {/* El nombre es lo que se ve («Línea 14 Chiguayante Sur, Chiguayante ↔ Concepción, 3 recorridos»), así
              quien maneja por voz lo nombra como lo lee (WCAG 2.5.3). «Línea» y lo dibujado, solo para el lector. */}
          <span className="sr-only">Línea </span>
          <RouteBadge code={group.number ?? group.key} color="" livery={lineLiveryName(group)} neutral />
          {/* Al lado de la insignia, como en las filas de sus recorridos (RouteMarks). */}
          <span data-line-text className="flex min-w-0 items-center gap-1.5">
            {accessLabel && (
              <RouteMarks>
                <AccessSymbol className="size-3.5" label={accessLabel} />
              </RouteMarks>
            )}
            <span className="min-w-0">
              <span className="line-clamp-3 break-words text-balance text-cuerpo font-medium leading-5">
                <span className="sr-only">, </span>
                {detail}
              </span>
              <span className="block text-detalle leading-4 tabular-nums text-muted-foreground">
                <span className="sr-only">, </span>
                {recorridos(total)}
                {visibleCount > 0 && <span className="sr-only">, {visibleCount} en el mapa</span>}
              </span>
            </span>
          </span>
          {/* En la columna del estado de los recorridos: la insignia y el texto quedan alineados con los de ellos. */}
          <ChevronRight
            aria-hidden
            className={cn(
              'size-4 shrink-0 text-muted-foreground transition-transform duration-150 motion-reduce:transition-none',
              expanded && 'rotate-90',
            )}
          />
        </button>
        <Checkbox
          checked={state}
          onCheckedChange={(checked) => onSetVisible(group.routes.map((r) => r.id), checked)}
          aria-label={`Ver toda la línea ${group.number} ${group.name} en el mapa`}
          title={state === true ? 'Quitar del mapa' : 'Mostrar en el mapa'}
        />
      </div>
      {expanded && <ul className={cn(ROW_COLUMNS, 'col-span-full mb-1.5 ml-2 border-l pl-2')}>{children}</ul>}
    </li>
  );
}
