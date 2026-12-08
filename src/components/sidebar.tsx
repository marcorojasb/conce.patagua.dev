// Barra de recorridos (manual: /wiki/sistema-grafico-interfaz, «Barra de
// recorridos»). De arriba abajo: el título, el buscador y los filtros de la
// lista; «En el mapa», lo que está dibujado, en insignias que se quitan con la
// «x»; y el catálogo por medio (Biotrén, interurbanos por corredor, micros por
// línea), con filas de línea del sistema y una casilla por fila para dejarla o
// sacarla del mapa. Tocar una fila abre su ficha.

import { memo, useCallback, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { ChevronRight, LayoutGrid, RotateCcw, Search, X } from 'lucide-react';
import { Checkbox, type CheckboxState } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import { SectionLabel } from '@/components/ui/section-label';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { StatusDot } from '@/components/ui/status-dot';
import { Switch } from '@/components/ui/switch';
import { Pictogram } from '@/components/brand/pictogram';
import { LINE_ROW_CONTAINER, LineRowContent } from '@/components/line-row';
import { RouteBadge } from '@/components/route-badge';
import { useRoutesVersion } from '@/data/routes';
import { isRouteOperatingNow } from '@/lib/operating-hours';
import {
  groupByCorridor,
  groupByLine,
  groupDetail,
  isInterurban,
  rankRoutes,
  routeDirectionsLabel,
  routeLineName,
  routePillCode,
  routeShortName,
  searchGroups,
  type GroupSearchResult,
  type RouteGroup,
} from '@/lib/route-labels';
import { cn } from '@/lib/utils';
import type { Route } from '@/types/transport';
import type { SidebarProps } from '@/types/ui-contracts';

type ListFilter = 'all' | 'micro' | 'interurban' | 'biotren';

// Cada medio con su pictograma; «Todos» con la grilla, que no es un medio.
const FILTERS: Array<{ value: ListFilter; label: string; icon: ReactNode }> = [
  { value: 'all', label: 'Todos', icon: <LayoutGrid /> },
  { value: 'micro', label: 'Micros', icon: <Pictogram kind="micro" /> },
  { value: 'interurban', label: 'Interurbanos', icon: <Pictogram kind="interurbano" /> },
  { value: 'biotren', label: 'Biotrén', icon: <Pictogram kind="biotren" /> },
];

/** "En el mapa" muestra hasta aquí sin pedirlo: cuatro renglones de insignias. */
const ON_MAP_CHIPS = 16;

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
  'inline-flex min-h-10 min-w-10 items-center gap-1 rounded-sm text-[12px] font-medium text-muted-foreground underline-offset-2 hover:text-foreground hover:underline focus-ring md:min-h-0 md:min-w-0';
const FOOTER_LINK =
  'inline-flex min-h-10 min-w-10 items-center justify-center rounded-sm hover:text-foreground focus-ring md:min-h-0 md:min-w-0';
// Fila con acción: el fondo al pasar el puntero sobresale 8 px a la izquierda,
// así el texto queda alineado con el título de la sección (como ListRow).
const ROW_BUTTON =
  '-ml-2 flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-md px-2 py-1.5 text-left transition-colors duration-150 hover:bg-muted/60 focus-ring motion-reduce:transition-none md:min-h-10';

// react-doctor-disable-next-line react-doctor/no-giant-component -- La barra lateral junta buscador, filtros y las secciones de la lista; partirla solo reparte el mismo estado en más props.
export function Sidebar({
  open,
  onClose,
  routes,
  visibleRouteIds,
  hiddenByFilter,
  isDefaultLines,
  onToggleVisible,
  onSetVisible,
  onRestoreDefault,
  onClearAll,
  selectedRouteId,
  onSelectRoute,
  onlyOperatingNow,
  onToggleOnlyOperatingNow,
  onOpenPlanner,
  onOpenSources,
}: SidebarProps) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<ListFilter>('all');
  const [showAllOnMap, setShowAllOnMap] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const operatingId = useId();
  // Quitar algo de "En el mapa" desmonta el botón pulsado; el foco vuelve a la
  // sección para no caer en <body>.
  const onMapRef = useRef<HTMLElement>(null);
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
  const sections = useMemo((): Catalog => {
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
  }, [matching, onlyOperatingNow]);
  const matchingCount = routeCount(matching);
  const filteredCount = routeCount(sections);

  // Todo lo que está en el mapa, en orden de agregado; las que "Operando
  // ahora" saca del dibujo se listan igual, atenuadas.
  const onMap = useMemo(() => {
    void routesVersion;
    const byId = new Map(routes.map((r) => [r.id, r]));
    return visibleRouteIds.map((id) => byId.get(id)).filter((r): r is Route => !!r);
  }, [routes, visibleRouteIds, routesVersion]);
  const offScheduleCount = onMap.filter((r) => hiddenByFilter.has(r.id)).length;
  const onMapShown = showAllOnMap ? onMap : onMap.slice(0, ON_MAP_CHIPS);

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

  const routeItem = (route: Route, look: Pick<RouteItemProps, 'detail' | 'named'> = {}) => (
    <RouteItem
      key={route.id}
      route={route}
      visible={visibleSet.has(route.id)}
      selected={selectedRouteId === route.id}
      {...look}
      onSelect={onSelectRoute}
      onToggleVisible={onToggleVisible}
    />
  );

  // Un grupo con su encabezado o, buscando, si solo calzan recorridos
  // sueltos, sus filas con el nombre de la línea en la insignia ("10A/N ·
  // Vía Láctea"); en un interurbano, también su operador.
  const groupItems = (group: ListGroup) =>
    searching && !group.match ? (
      group.routes.map((route) =>
        routeItem(route, { named: true, detail: group.kind === 'corridor' ? groupDetail(group) : undefined }),
      )
    ) : (
      <RouteGroupItem
        key={group.key}
        group={group}
        expanded={isOpen(group)}
        visibleCount={group.routes.filter((r) => visibleSet.has(r.id)).length}
        onToggleExpanded={toggleGroup}
        onSetVisible={onSetVisible}
      >
        {/* La 50 trae dos empresas en sus letreros: cada fila dice la suya. */}
        {group.routes.map((route) => routeItem(route, { detail: group.operators.length > 1 ? route.operator : undefined }))}
      </RouteGroupItem>
    );

  const removeFromOnMap = useCallback(
    (id: string) => {
      onToggleVisible(id);
      onMapRef.current?.focus();
    },
    [onToggleVisible],
  );

  const clearSearch = () => {
    setQuery('');
    // El botón desaparece al vaciar: el foco vuelve al buscador.
    searchRef.current?.focus();
  };

  return (
    <>
      {open && (
        // Para el puntero: con teclado se cierra con la «x» del título o Escape.
        <button
          type="button"
          tabIndex={-1}
          aria-hidden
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
          <div className="space-y-2.5 border-b px-3 pb-3 pt-2.5">
            <div className="flex min-h-7 items-center justify-between gap-2">
              <h2 className="text-[15px] font-semibold leading-tight">Recorridos</h2>
              <button
                type="button"
                onClick={onClose}
                aria-label="Cerrar recorridos"
                className="-mr-2 grid size-10 place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground focus-ring md:hidden"
              >
                <X className="size-[18px]" />
              </button>
            </div>
            <div className="relative">
              <Search className="pointer-events-none absolute inset-y-0 left-2.5 my-auto size-3.5 text-muted-foreground" />
              <Input
                ref={searchRef}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Número, empresa o destino"
                aria-label="Buscar recorrido por número, empresa o destino"
                className={cn('pl-8', query ? 'pr-10 md:pr-8' : 'pr-3')}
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
            {/* Cada opción crece desde su ancho natural: a partes iguales
                "Interurbanos" no cabe en la barra. */}
            <SegmentedControl
              variant="toggle"
              size="sm"
              label="Filtrar la lista"
              value={filter}
              options={FILTERS}
              onChange={setFilter}
              className="[&>button]:flex-auto"
            />
            {/* El punto verde de cada fila es esto: queda explicado en el rótulo. */}
            <div className="flex min-h-10 items-center gap-2 md:min-h-8">
              <span aria-hidden className="grid w-4 shrink-0 place-items-center">
                <StatusDot on label="Operando ahora" />
              </span>
              <label htmlFor={operatingId} className="flex min-h-10 flex-1 cursor-pointer items-center text-[13px] font-medium md:min-h-8">
                Operando ahora
              </label>
              {onlyOperatingNow && (
                <span className="shrink-0 text-[12px] tabular-nums text-muted-foreground">
                  {filteredCount} de {matchingCount}
                </span>
              )}
              <Switch id={operatingId} checked={onlyOperatingNow} onCheckedChange={onToggleOnlyOperatingNow} />
            </div>
          </div>

          <ScrollArea className="min-w-0 flex-1 scroll-fade-y">
            <div className="min-w-0 space-y-5 px-3 pb-4 pt-3">
              {!searching && (
                <section aria-label="En el mapa" ref={onMapRef} tabIndex={-1} className="outline-none">
                  <SectionLabel aside={offScheduleCount > 0 ? `${offScheduleCount} fuera de horario` : undefined}>
                    En el mapa · {onMap.length}
                  </SectionLabel>
                  {onMap.length > 0 ? (
                    <ul className="flex flex-wrap gap-1.5">
                      {onMapShown.map((route) => (
                        <OnMapChip
                          key={route.id}
                          route={route}
                          selected={selectedRouteId === route.id}
                          offSchedule={hiddenByFilter.has(route.id)}
                          onSelect={onSelectRoute}
                          onRemove={removeFromOnMap}
                        />
                      ))}
                    </ul>
                  ) : (
                    <p className="text-[13px] leading-snug text-muted-foreground">
                      Ninguna línea. Marca la casilla de un recorrido para dibujarlo.
                    </p>
                  )}
                  {(onMap.length > 0 || !isDefaultLines) && (
                    <div className="mt-1 flex flex-wrap gap-x-4 md:mt-2 md:gap-y-1">
                      {onMap.length > ON_MAP_CHIPS && (
                        <button
                          type="button"
                          onClick={() => setShowAllOnMap((v) => !v)}
                          aria-expanded={showAllOnMap}
                          className={TEXT_BUTTON}
                        >
                          {showAllOnMap ? 'Mostrar menos' : `Mostrar las ${onMap.length}`}
                        </button>
                      )}
                      {onMap.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            onClearAll();
                            onMapRef.current?.focus();
                          }}
                          className={TEXT_BUTTON}
                        >
                          Quitar todo
                        </button>
                      )}
                      {!isDefaultLines && (
                        <button
                          type="button"
                          onClick={() => {
                            onRestoreDefault();
                            onMapRef.current?.focus();
                          }}
                          className={TEXT_BUTTON}
                        >
                          <RotateCcw className="size-3" aria-hidden />
                          Restaurar vista inicial
                        </button>
                      )}
                    </div>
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
                  <ul className="divide-y">
                    {sections.biotren.map((route) => routeItem(route, searching ? { named: true } : { detail: route.operator }))}
                  </ul>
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
                  <ul className="divide-y">{sections.interurban.map(groupItems)}</ul>
                </section>
              )}

              {sections.micro.length > 0 && (
                <section aria-label="Micros urbanas">
                  <SectionLabel icon={<Pictogram kind="micro" />} aside={sections.micro.reduce((n, g) => n + g.routes.length, 0)}>
                    Micros urbanas
                  </SectionLabel>
                  <ul className="divide-y">{sections.micro.map(groupItems)}</ul>
                </section>
              )}
            </div>
          </ScrollArea>

          <div className="flex items-center justify-between gap-3 whitespace-nowrap border-t px-3 py-0.5 text-[11px] text-muted-foreground md:py-2.5 md:text-[12px]">
            <div className="flex items-center gap-3">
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
            <a
              href="https://github.com/marcorojasb/conce.patagua.dev"
              target="_blank"
              rel="noopener noreferrer"
              className={FOOTER_LINK}
            >
              Código abierto
            </a>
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
      ? <>Ningún recorrido que coincida con «{query}» opera ahora ({matchingCount} fuera de horario).</>
      : <>Ningún recorrido{kind ? ` de ${kind}` : ''} opera ahora ({matchingCount} fuera de horario).</>;
  } else if (query) {
    text = <>Ningún recorrido{kind ? ` de ${kind}` : ''} coincide con «{query}».</>;
  } else {
    text = <>No hay recorridos de {kind ?? 'este tipo'}.</>;
  }
  const action = cn(TEXT_BUTTON, 'text-foreground underline');
  return (
    <div className="space-y-2 rounded-md border border-dashed px-3 py-4 text-center text-[13px] text-muted-foreground">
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

interface OnMapChipProps {
  route: Route;
  selected: boolean;
  /** En el mapa pero fuera del dibujo por "Operando ahora". */
  offSchedule: boolean;
  onSelect: (id: string) => void;
  onRemove: (id: string) => void;
}

/**
 * Una línea dibujada: su insignia (solo el código: van varias en un renglón),
 * que abre la ficha, y la «x», que la saca del mapa. Fuera de horario, con
 * borde punteado y atenuada: está elegida pero no se dibuja.
 */
const OnMapChip = memo(function OnMapChip({ route, selected, offSchedule, onSelect, onRemove }: OnMapChipProps) {
  const code = routePillCode(route);
  const name = routeShortName(route);
  return (
    <li
      className={cn(
        'flex items-stretch rounded-md border bg-card',
        selected && 'border-foreground',
        offSchedule && 'border-dashed',
      )}
      data-off-schedule={offSchedule || undefined}
    >
      <button
        type="button"
        onClick={() => onSelect(route.id)}
        aria-current={selected ? 'true' : undefined}
        title={offSchedule ? `${name} · fuera de horario, no se dibuja` : name}
        className={cn(
          'flex min-h-10 items-center rounded-l-md py-1 pl-[3px] pr-0.5 transition-colors hover:bg-muted/60 focus-ring md:min-h-8',
          offSchedule && 'opacity-60',
        )}
      >
        <RouteBadge code={code} color={route.color} size="sm" />
        <span className="sr-only">
          {' '}
          {name}
          {offSchedule ? ', fuera de horario' : ''}
        </span>
      </button>
      <button
        type="button"
        onClick={() => onRemove(route.id)}
        aria-label={`Quitar ${code} del mapa`}
        title="Quitar del mapa"
        className="grid w-9 place-items-center rounded-r-md text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground focus-ring md:w-5"
      >
        <X className="size-3.5" />
      </button>
    </li>
  );
});

interface RouteItemProps {
  route: Route;
  visible: boolean;
  selected: boolean;
  /**
   * Fuera de su línea (resultado suelto de una búsqueda, o el Biotrén al
   * buscar): la insignia lleva el nombre de la línea («10A/N · Vía Láctea»).
   */
  named?: boolean;
  /** Segunda línea: el operador, si la insignia no lo dice (Biotrén, la 50, interurbanos sueltos). */
  detail?: string;
  onSelect: (id: string) => void;
  onToggleVisible: (id: string) => void;
}

/**
 * Fila de un recorrido: la fila de línea del sistema, con la insignia (el
 * letrero, «10A/N») y el nombre corto con sus destinos en el mismo orden
 * («Centinela ↔ Los Bloques»), el punto de «Operando ahora» y, aparte, la
 * casilla que la deja o la saca del mapa. Tocar la fila abre su ficha.
 */
const RouteItem = memo(function RouteItem({ route, visible, selected, named = false, detail, onSelect, onToggleVisible }: RouteItemProps) {
  const operating = isRouteOperatingNow(route);
  return (
    <li className={cn('flex min-w-0 items-center gap-1', LINE_ROW_CONTAINER)}>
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
          name={shortName(route)}
          wrapName
          lineName={named ? routeLineName(route) : undefined}
          // Sobre el fondo de la fila elegida el gris secundario no llega a 4,5:1.
          detail={detail && <span className={cn('truncate', selected && 'text-foreground/70')}>{detail}</span>}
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

interface RouteGroupItemProps {
  group: RouteGroup;
  /** Solo las líneas se pliegan; los corredores interurbanos van siempre abiertos. */
  expanded: boolean;
  visibleCount: number;
  onToggleExpanded: (key: string) => void;
  onSetVisible: (ids: readonly string[], visible: boolean) => void;
  children: ReactNode;
}

/**
 * Encabezado de una línea: su número como va en la micro, en una insignia
 * neutra (el color es de cada recorrido), y la empresa, que es como la
 * nombra la gente ("14 Chiguayante Sur"); debajo, de qué comuna a qué comuna
 * llega. Los corredores interurbanos dicen su destino y su operador. La
 * casilla pone o saca la línea entera; a medias si solo hay algunos
 * recorridos en el mapa.
 */
function RouteGroupItem({ group, expanded, visibleCount, onToggleExpanded, onSetVisible, children }: RouteGroupItemProps) {
  const line = group.kind === 'line';
  const total = group.routes.length;
  const state: CheckboxState = visibleCount === 0 ? false : visibleCount === total ? true : 'mixed';
  const detail = groupDetail(group);
  const detailId = useId();
  // Al pasar el puntero, lo que no cabe: todas las comunas y cuántos recorridos tiene.
  const fullDetail = [group.communes.join(', ') || detail, recorridos(total)].join(' · ');
  const heading = (
    <>
      {group.number && (
        <span
          aria-hidden
          className="inline-flex min-w-9 shrink-0 items-center justify-center rounded-md border bg-muted px-1.5 py-0.5 font-mono text-xs font-medium tabular-nums text-foreground"
        >
          {group.number}
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold leading-5">{group.name}</span>
        <span id={detailId} className="block truncate text-[12px] leading-4 text-muted-foreground">
          {detail}
        </span>
      </span>
      {/* En la línea la cuenta va en el aria-label del botón; el corredor no tiene botón. */}
      {!line && visibleCount > 0 && <span className="sr-only">, {visibleCount} en el mapa</span>}
    </>
  );
  return (
    <li className="min-w-0">
      <div role={line ? undefined : 'group'} aria-label={line ? undefined : `Interurbanos de ${group.name}`}>
        <div className="flex min-w-0 items-center gap-1">
          {line ? (
            <button
              type="button"
              onClick={() => onToggleExpanded(group.key)}
              aria-expanded={expanded}
              // Como lo escribe la prensa: "línea 14 Chiguayante Sur".
              aria-label={`Línea ${group.number} ${group.name}, ${recorridos(total)}${
                visibleCount > 0 ? `, ${visibleCount} en el mapa` : ''
              }`}
              // El aria-label tapa el contenido: las comunas que se ven van como descripción.
              aria-describedby={detailId}
              title={fullDetail}
              className={ROW_BUTTON}
            >
              <ChevronRight
                aria-hidden
                className={cn(
                  'size-4 shrink-0 text-muted-foreground transition-transform duration-150 motion-reduce:transition-none',
                  expanded && 'rotate-90',
                )}
              />
              {heading}
            </button>
          ) : (
            <div className="flex min-h-11 min-w-0 flex-1 items-center gap-2 py-1.5 md:min-h-10" title={fullDetail}>
              {heading}
            </div>
          )}
          {/* Un corredor de un solo recorrido (Santa Juana) no repite la casilla de su fila. */}
          {(line || total > 1) && (
            <Checkbox
              checked={state}
              onCheckedChange={(checked) => onSetVisible(group.routes.map((r) => r.id), checked)}
              aria-label={
                line
                  ? `Ver toda la línea ${group.number} ${group.name} en el mapa`
                  : `Ver todos los interurbanos de ${group.name} en el mapa`
              }
              title={state === true ? 'Quitar del mapa' : 'Mostrar en el mapa'}
            />
          )}
        </div>
        {(expanded || !line) && <ul className="mb-1.5 ml-2 border-l pl-2">{children}</ul>}
      </div>
    </li>
  );
}
