// Buscador ⌘K: recorridos (también por la variante de un sentido, "30E"),
// lugares (centros de atracción y terminales), paraderos y artículos del wiki;
// sin escribir nada, los favoritos y los recientes. Se carga recién la primera vez que se abre
// (cmdk y el diálogo de Radix no van en el chunk inicial del visor); después
// queda montado y conserva lo escrito.

import { useMemo, useRef, useState, useSyncExternalStore, type ComponentProps, type ComponentType, type RefObject } from 'react';
import { AlertTriangle, BookOpen, CreditCard, Route as RouteIcon, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Kbd } from '@/components/ui/kbd';
import { LineLabel } from '@/components/line-row';
import { RouteAccessSymbol, useRecurrentAccess } from '@/components/route-access-mark';
import { cn } from '@/lib/utils';
import { StopRowContent } from '@/components/stop-row';
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandShortcut,
} from '@/components/ui/command';
import { findRoute, ROUTES, ROUTES_BY_ID, ROUTE_TYPES, STOPS, useRoutesVersion } from '@/data/routes';
import { useFavorites } from '@/components/favorite-button';
import { findStop } from '@/lib/stop-index';
import { getRecents, subscribeRecents } from '@/lib/recent-items';
import {
  directionCode,
  fold,
  isInterurban,
  rankRoutes,
  routeCodeKey,
  routeLiveryName,
  routePillCode,
  routeRowText,
} from '@/lib/route-labels';
import { openPanel } from '@/hooks/use-view-state';
import { searchStops, searchStopsByCode, stopLineRefs, type StopLineRef } from '@/lib/stop-search';
import { stopCode } from '@/lib/stop-lines';
import { PANEL_LABELS } from '@/lib/view-state';
import { ARTICLES } from '@/wiki/articles';
import type { Route, RouteDirection, StopWithRoutes } from '@/types/transport';
import type { HeaderProps, PanelId } from '@/types/ui-contracts';
import { Pictogram, TerminalPictogram } from '@/components/brand/pictogram';
import { AIRPORT } from '@/data/airport';
import { POI_CATEGORY_ICON, POI_CATEGORY_LABEL } from '@/components/poi-detail-sheet';
import { POIS } from '@/data/pois.generated';
import { TERMINALS } from '@/data/terminals.generated';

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
/** El medio en palabras, para buscar «micro», «interurbano» o «biotrén». */
function kindLabel(route: Route): string {
  return isInterurban(route) ? 'Interurbano' : ROUTE_TYPES[route.type].short;
}

/**
 * El medio a la derecha, solo de un interurbano: la insignia dice su corredor
 * («302 Lota»), no que es interurbano. De una micro o del Biotrén la insignia
 * ya lo dice: el pictograma lo repetía en cada fila.
 */
/** La fila de un recorrido, con el símbolo de acceso universal si sus micros lo tienen de forma recurrente. */
function RouteLabel({ route, ...props }: ComponentProps<typeof LineLabel> & { route: Route }) {
  const access = useRecurrentAccess(route.code);
  // A 14 px como en las otras listas (el buscador pone sus íconos a 16 px): el sentido de las filas sin él empieza a la misma altura.
  return <LineLabel {...props} routeMarks={access && <RouteAccessSymbol access={access} className="!size-3.5" />} />;
}

function RouteKind({ route }: { route: Route }) {
  if (!isInterurban(route)) return null;
  return (
    <CommandShortcut className="flex shrink-0 items-center gap-1">
      <Pictogram kind="interurbano" className="size-3.5" />
      {/* En el teléfono solo el pictograma: la insignia con el nombre ya ocupa un tercio de la fila. */}
      <span className="max-sm:sr-only">Interurbano</span>
    </CommandShortcut>
  );
}

// Bajo 640 px la paleta tapa la pantalla entera (sin el 18 % de arriba ni las
// esquinas) para que la lista use el alto que deja el teclado; solo aquí, no
// en ui/dialog. El flex en columna le pasa ese alto a la lista. Más ancha
// (un teléfono horizontal, 844×390) sigue al 18 % y no pasa del borde de
// abajo: la lista se acorta.
const PALETTE_LAYOUT =
  'flex max-h-[calc(82dvh-0.5rem)] flex-col [&>[cmdk-root]]:min-h-0 max-sm:inset-0 max-sm:h-dvh max-sm:max-h-none max-sm:max-w-none max-sm:translate-x-0 max-sm:rounded-none max-sm:border-0 max-sm:[&>[cmdk-root]]:flex-1';

/** El grupo de recorridos con las columnas de una lista de filas de línea (LINE_COLUMNS de ui/list). */
const ROUTE_GROUP =
  '[&_[cmdk-group-items]]:grid [&_[cmdk-group-items]]:grid-cols-[max-content_minmax(0,1fr)_auto] [&_[cmdk-group-items]]:gap-x-2';
/** Cada resultado toma esas columnas: la insignia y el nombre salen de LineLabel (`contents`) y el tipo va a la derecha. */
const ROUTE_ITEM = 'col-span-full grid grid-cols-subgrid';

/** Paraderos a la vista: más largos que eso piden otra palabra. */
const MAX_STOPS = 10;
const MAX_PLACES = 5;

type RecentRow = { kind: 'route'; route: Route } | { kind: 'stop'; stop: StopWithRoutes };

interface Place {
  kind: 'poi' | 'terminal';
  id: string;
  name: string;
  /** «Hospital», «Universidad», «Terminal». */
  label: string;
  Icon: ComponentType<{ className?: string }>;
}

interface Tool {
  panel: PanelId;
  /** Lo que se busca: nombre y palabras con que la gente pide la herramienta. */
  name: string;
  title: string;
  detail: string;
  Icon: ComponentType<{ className?: string }>;
}

// «tarjeta», «recarga», «tne» o «adulto mayor» no encontraban nada: la
// tarjeta y el planificador solo se abrían desde su botón. Mismos íconos
// que la columna de herramientas (floating-tools-panel).
const TOOLS: Tool[] = [
  {
    panel: 'card',
    name: 'tarjeta busapp buspay saldo recarga recargar pago pagar pasaje tarifa precio tne estudiante adulto mayor persona mayor',
    title: PANEL_LABELS.card,
    detail: 'Saldo, recarga y tarifas',
    Icon: CreditCard,
  },
  {
    panel: 'planner',
    name: 'planificador como llego ir viajar viaje desde hasta combinar',
    title: PANEL_LABELS.planner,
    detail: 'Qué micros van de A a B',
    Icon: RouteIcon,
  },
  {
    panel: 'notices',
    name: 'avisos desvio desvios corte cortes calle cortada no pasa taco tacos',
    title: PANEL_LABELS.notices,
    detail: 'Desvíos, tacos y líneas que no pasan',
    Icon: AlertTriangle,
  },
];
const MAX_TOOL_QUERY = 3;

const AirportPictogram = ({ className }: { className?: string }) => <Pictogram kind="aeropuerto" className={className} />;

const PLACES: Place[] = [
  { kind: 'poi', id: AIRPORT.id, name: AIRPORT.name, label: 'Aeropuerto', Icon: AirportPictogram },
  ...POIS.map((p) => ({ kind: 'poi' as const, id: p.id, name: p.name, label: POI_CATEGORY_LABEL[p.category], Icon: POI_CATEGORY_ICON[p.category] })),
  ...TERMINALS.map((t) => ({ kind: 'terminal' as const, id: t.id, name: t.name, label: 'Terminal', Icon: TerminalPictogram })),
];

type CommandPaletteProps = Pick<HeaderProps, 'onSelectRoute' | 'onSelectStop' | 'onSelectPlace'> & {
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
  onSelectPlace,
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
  // Sin importar signos ni el orden de las palabras ("salas ohiggins").
  const allStopMatches = useMemo(() => {
    void routesVersion;
    if (!query.trim()) return STOPS.slice(0, 6);
    // El código de la ficha («38520», «P38520») antes que los nombres.
    const byCode = searchStopsByCode(STOPS, query);
    const byName = searchStops(STOPS, query).filter((stop) => !byCode.includes(stop));
    return byCode.concat(byName);
  }, [query, routesVersion]);
  const stopMatches = allStopMatches.slice(0, MAX_STOPS);
  // Con la misma búsqueda que los paraderos ("clinica biobio", "duoc").
  const placeMatches = useMemo(() => (query.trim() ? searchStops(PLACES, query).slice(0, MAX_PLACES) : []), [query]);
  const moreStops = allStopMatches.length - stopMatches.length;
  // Sin escribir nada, primero los favoritos (la estrella de cada ficha, en este navegador).
  const favorites = useFavorites();
  const favoriteItems = useMemo(() => {
    void routesVersion;
    if (q) return { routes: [] as Route[], stops: [] as StopWithRoutes[] };
    const routes = [
      ...new Set(
        favorites.lines.flatMap((code) => {
          const match = findRoute(code);
          return match ? [match.route] : [];
        }),
      ),
    ];
    const stops = favorites.stops.map((id) => findStop(id)).filter((stop): stop is StopWithRoutes => !!stop);
    return { routes, stops };
  }, [q, favorites, routesVersion]);
  // Después, lo abierto hace poco en esta pestaña (solo en memoria), sin repetir un favorito.
  const recents = useSyncExternalStore(subscribeRecents, getRecents, getRecents);
  const recentItems = useMemo((): RecentRow[] => {
    void routesVersion;
    if (q) return [];
    const favoriteRoutes = new Set(favoriteItems.routes.map((r) => r.id));
    const favoriteStops = new Set(favoriteItems.stops.map((s) => s.id));
    return recents.flatMap((item): RecentRow[] => {
      if (item.kind === 'route') {
        const route = ROUTES_BY_ID.get(item.id);
        return route && !favoriteRoutes.has(route.id) ? [{ kind: 'route', route }] : [];
      }
      const stop = findStop(item.id);
      return stop && !favoriteStops.has(stop.id) ? [{ kind: 'stop', stop }] : [];
    });
  }, [q, recents, favoriteItems, routesVersion]);
  const toolMatches = useMemo(() => (q.length >= MAX_TOOL_QUERY ? searchStops(TOOLS, query) : []), [q, query]);
  const wikiMatches = useMemo(
    () =>
      ARTICLES.filter(
        (a) =>
          !q ||
          fold(a.title).includes(q) ||
          fold(a.summary).includes(q) ||
          fold(a.slug).includes(q) ||
          a.keywords?.some((k) => k.startsWith(q) || q.includes(k)),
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
        placeholder="Recorrido, paradero o lugar"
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
          toolMatches.length === 0 &&
          placeMatches.length === 0 &&
          stopMatches.length === 0 &&
          wikiMatches.length === 0 && (
            <CommandEmpty>Sin resultados para «{query.trim()}».</CommandEmpty>
          )}
        {favoriteItems.routes.length + favoriteItems.stops.length > 0 && (
          <CommandGroup heading="Favoritos" className={ROUTE_GROUP} data-palette-favorites>
            {favoriteItems.routes.map((r) => (
              <CommandItem
                key={`fav-${r.id}`}
                value={`fav-route-${r.id}`}
                className={ROUTE_ITEM}
                onSelect={() => {
                  pick();
                  onSelectRoute(r.id);
                }}
              >
                <RouteLabel
                  route={r}
                  code={routePillCode(r)}
                  color={r.color}
                  {...routeRowText(r)}
                  livery={routeLiveryName(r)}
                  wrap
                  className="contents"
                />
                <RouteKind route={r} />
              </CommandItem>
            ))}
            {favoriteItems.stops.map((s) => (
              <CommandItem
                key={`fav-${s.id}`}
                value={`fav-stop-${s.id}`}
                onSelect={() => {
                  pick();
                  onSelectStop(s.id);
                }}
                className="col-span-full items-start"
              >
                <StopRowContent name={s.name} code={stopCode(s.id)} kind={stopKind(s)} lines={stopLines(s)} />
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        {recentItems.length > 0 && (
          <CommandGroup heading="Recientes" className={ROUTE_GROUP} data-palette-recents>
            {recentItems.map((item) =>
              item.kind === 'route' ? (
                <CommandItem
                  key={`recent-${item.route.id}`}
                  value={`recent-route-${item.route.id}`}
                  className={ROUTE_ITEM}
                  onSelect={() => {
                    pick();
                    onSelectRoute(item.route.id);
                  }}
                >
                  <RouteLabel
                    route={item.route}
                    code={routePillCode(item.route)}
                    color={item.route.color}
                    {...routeRowText(item.route)}
                    livery={routeLiveryName(item.route)}
                    wrap
                    className="contents"
                  />
                  <RouteKind route={item.route} />
                </CommandItem>
              ) : (
                <CommandItem
                  key={`recent-${item.stop.id}`}
                  value={`recent-stop-${item.stop.id}`}
                  onSelect={() => {
                    pick();
                    onSelectStop(item.stop.id);
                  }}
                  className="col-span-full items-start"
                >
                  <StopRowContent name={item.stop.name} code={stopCode(item.stop.id)} kind={stopKind(item.stop)} lines={stopLines(item.stop)} />
                </CommandItem>
              ),
            )}
          </CommandGroup>
        )}
        {toolMatches.length > 0 && (
          <CommandGroup heading="Herramientas">
            {toolMatches.map((t) => (
              <CommandItem
                key={t.panel}
                value={`tool-${t.panel}`}
                onSelect={() => {
                  pick();
                  openPanel(t.panel);
                }}
                className="items-start"
              >
                <t.Icon className="mt-0.5 size-[15px] shrink-0 text-muted-foreground" />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="font-medium">{t.title}</span>
                  <span className="text-balance text-nota text-muted-foreground">{t.detail}</span>
                </span>
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        {routeMatches.length > 0 && (
          // Las insignias del grupo, del ancho de la más ancha (LINE_COLUMNS): el sentido empieza a la misma altura.
          <CommandGroup heading="Recorridos" className={ROUTE_GROUP}>
            {routeMatches.map((r) => {
              const hit = variantHit(r, query);
              return (
                <CommandItem
                  key={r.id}
                  value={r.id}
                  className={ROUTE_ITEM}
                  onSelect={() => {
                    pick();
                    if (hit) onSelectRoute(r.id, hit.directionId);
                    else onSelectRoute(r.id);
                  }}
                >
                  <RouteLabel
                    route={r}
                    code={hit ? directionCode(r, hit.directionId) : routePillCode(r)}
                    color={r.color}
                    {...(hit ? { destination: hit.destination ?? hit.headsign } : routeRowText(r))}
                    livery={routeLiveryName(r)}
                    wrap
                    className={cn('contents', hit && 'font-medium')}
                  />
                  <RouteKind route={r} />
                </CommandItem>
              );
            })}
          </CommandGroup>
        )}
        {placeMatches.length > 0 && (
          <CommandGroup heading="Lugares">
            {placeMatches.map((p) => (
              <CommandItem
                key={p.id}
                value={`${p.kind}-${p.id}`}
                onSelect={() => {
                  pick();
                  onSelectPlace({ kind: p.kind, id: p.id });
                }}
                className="items-start"
              >
                <p.Icon className="mt-0.5 size-[15px] shrink-0 text-muted-foreground" />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="line-clamp-2 font-medium">{p.name}</span>
                  <span className="truncate text-nota text-muted-foreground">{p.label}</span>
                </span>
              </CommandItem>
            ))}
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
                className="items-start"
              >
                {/* La fila de paradero: el código y, debajo, los letreros que se detienen.
                    Los 50 nombres repetidos (uno por vereda) se distinguen por el sentido. */}
                <StopRowContent name={s.name} code={stopCode(s.id)} kind={stopKind(s)} lines={stopLines(s)} />
              </CommandItem>
            ))}
            {moreStops > 0 && (
              <p className="px-2 pb-1 pt-0.5 text-nota text-muted-foreground">
                {moreStops === 1 ? '1 paradero más' : `${moreStops} paraderos más`}
              </p>
            )}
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
      <div className="hidden items-center justify-between border-t px-3 py-2 text-nota text-muted-foreground [@media(hover:hover)]:flex">
        <div className="flex items-center gap-2">
          <KeyHint keys="↑↓" action="navegar" spoken="Flechas arriba y abajo para navegar" />
          <KeyHint keys="↵" action="abrir" spoken="Enter para abrir" />
        </div>
        <KeyHint keys="esc" action="cerrar" spoken="Escape para cerrar" />
      </div>
    </CommandDialog>
  );
}

/** Los letreros que se detienen en el paradero, con su color y sentido. */
/** Estación si para el Biotrén, como en la barra. */
function stopKind(stop: StopWithRoutes): 'estacion' | 'paradero' {
  return stop.routes.some((id) => ROUTES_BY_ID.get(id)?.type === 'biotren') ? 'estacion' : 'paradero';
}

function stopLines(stop: StopWithRoutes): StopLineRef[] {
  const routes = stop.routes.flatMap((id) => {
    const route = ROUTES_BY_ID.get(id);
    return route ? [route] : [];
  });
  return stopLineRefs(stop.id, routes);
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
