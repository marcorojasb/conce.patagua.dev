// Leyenda del mapa: qué significa cada símbolo y las líneas que hay en el mapa
// (trazo, código y nombre, como la leyenda de siempre). Todo se dibuja con
// map-swatches.tsx, el mismo código (o el mismo HTML de los pines) que pinta
// el mapa: la muestra es el símbolo. Las micros van primero (la del modo
// activo de "Micros en el mapa", de cerca y de lejos): que una estimada no es
// GPS tiene que verse sin desplazar. Después, las claves de cada capa
// temática mientras está encendida (la última prendida arriba), y al final
// los símbolos de siempre y las líneas, tras su propio botón, plegado (en
// escritorio ya están en la barra).
//
// Abierta de entrada solo en escritorio ancho (≥ 1024 px) y compacta (~180 px
// de alto): abierta con todo tapaba el doble de mapa que la del original y,
// en modo GPS, justo las micros de la vista inicial.

import { useId, useState, useSyncExternalStore, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { AccessSymbol } from '@/components/access-symbol';
import { ElectricSymbol } from '@/components/brand/pictogram';
import { RouteBadge } from '@/components/route-badge';
import { CYCLEWAY_KIND_STYLE } from '@/components/cycleways-layer';
import { GREEN_KIND_STYLE } from '@/components/greenspace-layer';
import { HEALTH_KIND_LABEL, HEALTH_KINDS, healthMarkerStyle } from '@/components/health-layer';
import { nearbyStopPinHtml, POI_LABEL, poiPinHtml, terminalPinHtml } from '@/components/map/map-markers';
import { airportPinHtml } from '@/components/map/pin-html';
import {
  CircleMarkerSwatch,
  LineSwatch,
  PinSwatch,
  StopSwatch,
  TrailSwatch,
  VehicleDotSwatch,
  VehicleSwatch,
  type VehicleSymbol,
} from '@/components/map/map-swatches';
import { rechargeCenterPinHtml, rechargePointStyle } from '@/components/recharge-layer';
import { useDetourDrawings } from '@/components/service-notice';
import { SCHOOL_KIND_LABEL, schoolMarkerStyle } from '@/components/schools-layer';
import { useSpeedsSnapshot, type SpeedsSnapshot } from '@/components/speeds-layer';
import { FUTURE_MODE_LABEL, FUTURE_PROJECTS, type FutureProjectMode } from '@/data/future-projects';
import { INTERURBAN_CORRIDORS } from '@/data/interurban-corridors';
import { ROUTES_BY_ID, useRoutesVersion } from '@/data/routes';
import type { SchoolKind } from '@/data/schools.generated';
import { categorize } from '@/hooks/use-air-quality';
import { useCurrentTheme } from '@/hooks/use-theme';
import { SPEED_LEVEL_LABEL, SPEED_LEVELS } from '@/lib/bus-speeds';
import { chileClock } from '@/lib/chile-time';
import {
  CORRIDOR_COLOR,
  CORRIDOR_LINE,
  COVERAGE_BINS,
  COVERAGE_OPACITY,
  DETOUR_STYLE,
  FUTURE_LINE,
  futureLineColor,
  MAP_THEME,
  RURAL_COLOR,
  RURAL_LINE,
  SEVERITY_COLOR,
  SPEED_COLOR,
  TRAFFIC_COLOR,
  UNDERSERVED_MIN_M,
  type TrafficLevel,
} from '@/lib/map-theme';
import { blendOver } from '@/lib/color-vision';
import type { DetourDrawing } from '@/lib/detour-map';
import { displayRouteColor } from '@/lib/route-colors';
import { routeOneWayDestination, routePillCode, routeShortName } from '@/lib/route-labels';
import { ToDestination } from '@/components/to-destination';
import { LG_QUERY, matchesMedia } from '@/lib/breakpoints';
import { belowParaderosZoom, subscribeMapViewport } from '@/lib/map-viewport';
import { MAP_LAYERS, type MapLayerKey } from '@/lib/map-layers';
import { formatServiceClock } from '@/lib/stop-services';
import { cn } from '@/lib/utils';
import { VEHICLE_STYLE, type MapLegendProps } from '@/types/ui-contracts';
import type { PoiCategory, Route, Theme } from '@/types/transport';

const CYCLEWAY_KINDS = Object.values(CYCLEWAY_KIND_STYLE);
/** Modos con algún tramo futuro, en el orden de los datos: una fila de la leyenda por modo. */
const FUTURE_MODES = [...new Set<FutureProjectMode>(FUTURE_PROJECTS.map((p) => p.mode))];
const BIOTREN_IDS = new Set(['bt-l1', 'bt-l2']);
/** Filas de líneas antes de "+ N más" (como la leyenda original): la leyenda no tapa medio mapa. */
const LINES_MAX = 6;
const POI_CATEGORIES: PoiCategory[] = ['hospital', 'university', 'college', 'mall'];
const SCHOOL_KINDS: SchoolKind[] = ['kindergarten', 'school', 'college', 'university'];
/** Un valor de PM2,5 por tramo de la escala (categorize) y su rango: buena, regular, alerta, preemergencia, emergencia. */
const AIR_SAMPLES: Array<[number, string]> = [
  [25, 'hasta 50'],
  [60, '51 a 79'],
  [90, '80 a 109'],
  [130, '110 a 169'],
  [200, '170 o más'],
];
/** Niveles de la capa Tráfico, de más lento a menos (a flujo normal no se pinta). */
const TRAFFIC_ROWS: Array<[TrafficLevel, string]> = [
  ['jammed', 'Muy lento o detenido'],
  ['slow', 'Lento'],
  ['slower', 'Algo más lento que lo normal'],
  ['closed', 'Calle cortada'],
];
/** Muestra de micro de 24 px: la estimada queda de Ø18 (en el mapa, Ø20 a zoom 13). */
const VEHICLE_SWATCH_PX = 24;

/** Pin A del planificador, como en el mapa (mismo token --origin). */
function PlannerPinSwatch() {
  return (
    <svg viewBox="0 0 20 20" aria-hidden className="size-5 shrink-0 rounded-md bg-map-land">
      <circle cx="10" cy="10" r="7" fill="hsl(var(--origin))" stroke="hsl(var(--background))" strokeWidth="2" />
      <text
        x="10"
        y="13.5"
        textAnchor="middle"
        fontSize="9"
        fontWeight="700"
        fill="#ffffff"
        className="font-sans"
      >
        A
      </text>
    </svg>
  );
}

function Row({
  swatch,
  children,
  narrow = false,
  ...data
}: { swatch: ReactNode; children: ReactNode; narrow?: boolean } & Record<`data-${string}`, string>) {
  return (
    <li className="flex min-h-6 items-center gap-2 py-0.5" {...data}>
      <span className={cn('flex shrink-0 items-center justify-center gap-1', narrow ? 'w-6' : 'w-10')}>{swatch}</span>
      <span className="min-w-0 text-balance leading-tight">{children}</span>
    </li>
  );
}

function GroupTitle({ children }: { children: ReactNode }) {
  return <li className="pb-1 pt-2 text-nota font-semibold text-foreground">{children}</li>;
}

/** Cuándo cerró la medición que está en el mapa, o que no hay tramos medidos. */
function speedsNote(snapshot: SpeedsSnapshot | null): string | null {
  if (!snapshot) return null;
  const window = snapshot.windowMinutes === 60 ? 'la última hora' : `los últimos ${snapshot.windowMinutes} min`;
  if (snapshot.segments === 0) return `Sin tramos medidos en ${window}`;
  const count = `${snapshot.segments.toLocaleString('es-CL')} ${snapshot.segments === 1 ? 'tramo' : 'tramos'} en ${window}`;
  if (snapshot.generatedAt == null) return count;
  return `${count} · medición de las ${formatServiceClock(chileClock(new Date(snapshot.generatedAt)).minutes)}`;
}

function SpeedsLegend({ theme, title }: { theme: Theme; title: string }) {
  const note = speedsNote(useSpeedsSnapshot());
  return (
    <>
      <GroupTitle>{title}</GroupTitle>
      {SPEED_LEVELS.map((level) => (
        <Row
          key={level}
          swatch={<LineSwatch color={SPEED_COLOR[theme][level]} weight={4} height={10} cap="round" casing={false} />}
          data-legend-symbol={`speed-${level}`}
        >
          {SPEED_LEVEL_LABEL[level]}
        </Row>
      ))}
      <Row
        swatch={<LineSwatch color={SPEED_COLOR[theme][2]} weight={4} width={30} height={10} cap="round" casing={false} dash="4 10" />}
        data-legend-symbol="speed-lone"
      >
        Línea cortada: la midió una sola micro
      </Row>
      {note && (
        <li className="py-0.5 text-nota leading-tight text-muted-foreground" data-legend-speeds-note="">
          {note}
        </li>
      )}
    </>
  );
}

/** Las claves de los desvíos dibujados (detour-layer.tsx): por dónde van solo si alguno trae la calle, las puntas si se saben. */
function DetourRows({ drawings, theme }: { drawings: readonly DetourDrawing[]; theme: Theme }) {
  const colors = MAP_THEME[theme];
  const { skipped, street, stop, end } = DETOUR_STYLE;
  return (
    <>
      <GroupTitle>Desvíos</GroupTitle>
      <Row
        swatch={<LineSwatch color={colors.muted} dash={skipped.dash} weight={skipped.weight} cap="butt" width={32} height={10} />}
        data-legend-symbol="detour-skipped"
      >
        Recorrido por donde no están pasando
      </Row>
      {drawings.some((d) => d.streets.length > 0) && (
        <Row swatch={<LineSwatch color={colors.stale} weight={street.weight} width={32} height={10} />} data-legend-symbol="detour-street">
          Por dónde van <span className="text-muted-foreground">(según el GPS)</span>
        </Row>
      )}
      <Row
        swatch={
          <CircleMarkerSwatch
            style={{ radius: stop.radius, weight: stop.weight, color: colors.casing, fillColor: colors.muted, fillOpacity: 1 }}
          />
        }
        data-legend-symbol="detour-stop"
      >
        Paradero por donde no pasan
      </Row>
      {drawings.some((d) => d.ends.length > 0) && (
        <Row
          swatch={
            <CircleMarkerSwatch style={{ radius: end.radius, weight: end.weight, color: colors.casing, fillColor: colors.stale, fillOpacity: 1 }} />
          }
          data-legend-symbol="detour-end"
        >
          Donde dejan y retoman el recorrido
        </Row>
      )}
    </>
  );
}

/** Abierta de entrada solo con lugar de sobra: entre 768 y 1024 px tapaba un cuarto del mapa. */
function isWideDesktop(): boolean {
  return matchesMedia(LG_QUERY, true);
}

// Las líneas se abren a pedido (abiertas, en el teléfono la leyenda tapaba
// medio mapa); lo elegido se recuerda mientras dure la visita.
let linesOpenChoice = false;

/** Micro de cerca (insignia, como a zoom 13) y de lejos (punto, zoom ≤ 12), las dos con el código del mapa. */
function VehicleRow({ kind, children }: { kind: VehicleSymbol; children: ReactNode }) {
  return (
    <Row
      data-legend-symbol={kind === 'gpsStale' ? 'gps-stale' : kind}
      swatch={
        <>
          <VehicleSwatch kind={kind} size={VEHICLE_SWATCH_PX} />
          <VehicleDotSwatch kind={kind} />
        </>
      }
    >
      {children}
    </Row>
  );
}

/**
 * "Líneas en el mapa · N": un botón que despliega las filas (sin acción:
 * elegir una línea se hace en la barra o en el mapa).
 */
function LineRows({ routes }: { routes: readonly Route[] }) {
  const theme = useCurrentTheme();
  const [open, setOpen] = useState(linesOpenChoice);
  const listId = useId();
  const toggle = () => {
    linesOpenChoice = !open;
    setOpen(!open);
  };
  return (
    <>
      <li className="pt-0.5">
        <button
          type="button"
          onClick={toggle}
          aria-expanded={open}
          aria-controls={open ? listId : undefined}
          className="-mx-1 flex min-h-10 w-[calc(100%+0.5rem)] items-center justify-between gap-2 rounded-md px-1 text-left text-detalle font-medium text-muted-foreground transition-colors hover:text-foreground focus-ring md:min-h-7"
        >
          <span>
            Líneas en el mapa · <span className="tabular-nums">{routes.length}</span>
          </span>
          <ChevronDown className={cn('size-3.5 shrink-0 transition-transform', !open && '-rotate-90')} />
        </button>
      </li>
      {open && (
        <li id={listId}>
          <ul>
            <LineList routes={routes} theme={theme} />
          </ul>
        </li>
      )}
    </>
  );
}

function LineList({ routes, theme }: { routes: readonly Route[]; theme: Theme }) {
  return (
    <>
      {routes.slice(0, LINES_MAX).map((route) => (
        <li key={route.id} data-legend-line={route.id} className="flex min-h-5 items-center gap-2">
          <span className="flex w-6 shrink-0 items-center justify-center">
            <LineSwatch color={displayRouteColor(route.color, theme)} />
          </span>
          <RouteBadge code={routePillCode(route)} color={route.color} size="sm" className="min-w-12" />
          <span className="min-w-0 truncate">
            {routeOneWayDestination(route) ? <ToDestination destination={routeOneWayDestination(route)!} /> : routeShortName(route)}
          </span>
        </li>
      ))}
      {routes.length > LINES_MAX && (
        <li className="min-h-5 pt-0.5 text-muted-foreground">+ {routes.length - LINES_MAX} más</li>
      )}
    </>
  );
}

type LayerKeyBlock = (props: { layers: MapLegendProps['layers']; theme: Theme; title: string }) => ReactNode;

/**
 * Claves de las capas temáticas, una por capa encendida, en el orden del
 * panel Capas (map-layers.ts) y con su mismo nombre. Las capas de puntos de
 * transporte (paraderos, terminales, corredores, tramos futuros) van arriba,
 * con los demás símbolos.
 */
const LAYER_KEYS: Partial<Record<MapLayerKey, LayerKeyBlock>> = {
  speeds: ({ theme, title }) => <SpeedsLegend theme={theme} title={title} />,
  traffic: ({ theme, title }) => (
    <>
      <GroupTitle>{title}</GroupTitle>
      {TRAFFIC_ROWS.map(([level, text]) => (
        <Row
          key={level}
          swatch={<LineSwatch color={TRAFFIC_COLOR[theme][level]} dash={level === 'closed' ? '3 2' : undefined} weight={3} casing={false} />}
          data-legend-symbol={`traffic-${level}`}
        >
          {text}
        </Row>
      ))}
    </>
  ),
  airQuality: ({ title }) => (
    <>
      <GroupTitle>{title}</GroupTitle>
      {AIR_SAMPLES.map(([pm, range]) => {
        const category = categorize(pm);
        return (
          <Row
            key={category.level}
            swatch={<span aria-hidden className="size-3 shrink-0 rounded-full" style={{ background: category.color }} />}
            data-legend-symbol={`air-${category.level}`}
          >
            {category.label} <span className="text-muted-foreground">· {range}</span>
          </Row>
        );
      })}
    </>
  ),
  coverage: ({ layers, theme, title }) => {
    const bins =
      layers.coverageThreshold === 'underserved' ? COVERAGE_BINS.filter((b) => b.min >= UNDERSERVED_MIN_M) : COVERAGE_BINS;
    return (
      <>
        <GroupTitle>{title}</GroupTitle>
        {bins.map((bin) => (
          <Row
            key={bin.label}
            swatch={
              <span
                aria-hidden
                className="h-3 w-5 shrink-0 rounded-sm"
                // El color mezclado con la tierra, como se ve en el mapa.
                style={{ background: blendOver(SEVERITY_COLOR[theme][bin.level], MAP_THEME[theme].land, COVERAGE_OPACITY) }}
              />
            }
            data-legend-symbol={`coverage-${bin.level}`}
          >
            {bin.label}
          </Row>
        ))}
      </>
    );
  },
  recharge: ({ title }) => (
    <>
      <GroupTitle>{title}</GroupTitle>
      <Row swatch={<PinSwatch html={rechargeCenterPinHtml()} />} data-legend-symbol="recharge-center">
        Centro de atención (venta, recarga y reclamos)
      </Row>
      <Row swatch={<CircleMarkerSwatch style={rechargePointStyle(true)} />} data-legend-symbol="recharge-sells">
        Comercio que vende y recarga la tarjeta
      </Row>
      <Row swatch={<CircleMarkerSwatch style={rechargePointStyle(false)} />} data-legend-symbol="recharge-point">
        Comercio de recarga
      </Row>
    </>
  ),
  cycleways: ({ theme, title }) => (
    <>
      <GroupTitle>{title}</GroupTitle>
      {CYCLEWAY_KINDS.map((kind) => (
        <Row
          key={kind.label}
          swatch={<LineSwatch color={MAP_THEME[theme].cycleway} dash={kind.dash} weight={kind.weight} casing={false} />}
        >
          {kind.label}
        </Row>
      ))}
    </>
  ),
  pois: ({ title }) => (
    <>
      <GroupTitle>{title}</GroupTitle>
      <li>
        <ul className="grid grid-cols-2 gap-x-2">
          {POI_CATEGORIES.map((category) => (
            <Row key={category} swatch={<PinSwatch html={poiPinHtml(category, false)} />} narrow>
              {POI_LABEL[category]}
            </Row>
          ))}
        </ul>
      </li>
    </>
  ),
  health: ({ title }) => (
    <>
      <GroupTitle>{title}</GroupTitle>
      {HEALTH_KINDS.map((kind) => (
        <Row key={kind} swatch={<CircleMarkerSwatch style={healthMarkerStyle(kind)} />} data-legend-symbol={`health-${kind}`}>
          {HEALTH_KIND_LABEL[kind]}
        </Row>
      ))}
    </>
  ),
  schools: ({ title }) => (
    <>
      <GroupTitle>{title}</GroupTitle>
      <li>
        <ul className="grid grid-cols-2 gap-x-2">
          {SCHOOL_KINDS.map((kind) => (
            <Row key={kind} swatch={<CircleMarkerSwatch style={schoolMarkerStyle(kind)} />} narrow>
              {SCHOOL_KIND_LABEL[kind]}
            </Row>
          ))}
        </ul>
      </li>
    </>
  ),
  // Una sola clave: sin título, como un símbolo más.
  greenspace: () => (
    <Row
      swatch={
        <span
          aria-hidden
          className="h-3 w-5 shrink-0 rounded-sm border"
          style={{ background: GREEN_KIND_STYLE.park.fill, borderColor: GREEN_KIND_STYLE.park.stroke }}
        />
      }
    >
      Área verde
    </Row>
  ),
};

/** Las capas encendidas que tienen clave en la leyenda, en el orden del registro. */
function keyedLayers(layers: MapLegendProps['layers']): MapLayerKey[] {
  return MAP_LAYERS.filter((layer) => LAYER_KEYS[layer.key] && layers[layer.key]).map((layer) => layer.key);
}

function LayerKeys({ order, layers, theme }: { order: readonly MapLayerKey[]; layers: MapLegendProps['layers']; theme: Theme }) {
  return order.map((key) => {
    const Block = LAYER_KEYS[key];
    const layer = MAP_LAYERS.find((l) => l.key === key);
    if (!Block || !layer || !layers[key]) return null;
    return <Block key={key} layers={layers} theme={theme} title={layer.legendTitle ?? layer.label} />;
  });
}

export function MapLegend({ micros, layers, collapsed, plannerPoints = false, nearby = false, lines, detourView = null }: MapLegendProps) {
  const theme = useCurrentTheme();
  // Las micros GTFS llegan en un chunk diferido: al llegar se resuelven sus ids.
  useRoutesVersion();
  // Abierta o plegada a gusto; con una superficie encima se pliega sola y se
  // puede abrir un momento (al cerrar la superficie vuelve a lo elegido).
  const [expanded, setExpanded] = useState(isWideDesktop);
  const [peek, setPeek] = useState(false);
  const [wasCollapsed, setWasCollapsed] = useState(collapsed);
  if (collapsed !== wasCollapsed) {
    setWasCollapsed(collapsed);
    setPeek(false);
  }
  // Las claves de capa van arriba, la recién prendida primero (antes quedaban
  // al fondo, bajo el tope de alto, y había que bajar para ver su escala), y
  // prender una capa con clave abre la leyenda (revisión general, 8-12-2026).
  const keyed = keyedLayers(layers);
  const [keyOrder, setKeyOrder] = useState<MapLayerKey[]>(keyed);
  const [keyedSeen, setKeyedSeen] = useState(keyed.join(' '));
  if (keyed.join(' ') !== keyedSeen) {
    const added = keyed.filter((key) => !keyOrder.includes(key));
    setKeyedSeen(keyed.join(' '));
    setKeyOrder([...added, ...keyOrder.filter((key) => keyed.includes(key))]);
    if (added.length > 0 && !collapsed) setExpanded(true);
  }
  const open = collapsed ? peek : expanded;
  const toggle = () => (collapsed ? setPeek((v) => !v) : setExpanded((v) => !v));
  // Los desvíos que dibuja el mapa, solo con la leyenda abierta (si no, ni se calculan).
  const detours = useDetourDrawings(open ? detourView : null);

  const routes = (lines ?? []).map((id) => ROUTES_BY_ID.get(id)).filter((r): r is Route => r != null);
  const biotren = routes.find((r) => BIOTREN_IDS.has(r.id));
  // El aro de la parada es el de la línea que se pinta encima: la muestra usa
  // la última del orden de pintado (o la gris de ejemplo sin líneas).
  const top = routes.at(-1);
  // La capa Paraderos viene encendida pero no dibuja nada lejos (bajo zoom 14):
  // su punto entra a la leyenda cuando se ve en el mapa.
  const paraderosFar = useSyncExternalStore(subscribeMapViewport, belowParaderosZoom, belowParaderosZoom);

  return (
    <section
      aria-label="Leyenda del mapa"
      data-legend-mode={micros}
      // Sin overflow-hidden: recortaba el anillo de foco del botón. En
      // escritorio, 15 rem (la del original medía ~10): más angosta que la
      // columna de "Micros en el mapa".
      className={cn('surface-control text-nota', open && 'w-[min(20rem,calc(100vw-4.5rem))] md:w-60')}
    >
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        className={cn(
          'flex min-h-10 w-full items-center justify-between gap-3 px-3 text-left text-cuerpo font-medium text-foreground transition-colors hover:text-foreground focus-ring md:min-h-8',
          open ? 'rounded-t-lg' : 'rounded-lg',
        )}
      >
        Leyenda
        <ChevronDown className={cn('size-3.5 transition-transform', !open && '-rotate-90')} />
      </button>
      {open && (
        <ul className="thin-scroll max-h-[40vh] overflow-y-auto rounded-b-lg border-t px-3 py-1.5">
          {micros === 'schedule' && (
            <VehicleRow kind="estimate">
              {VEHICLE_STYLE.estimate.label} <span className="whitespace-nowrap text-muted-foreground">(no es GPS)</span>
            </VehicleRow>
          )}
          {micros === 'gps' && (
            <>
              <VehicleRow kind="gps">
                {VEHICLE_STYLE.gps.label}
                {/* Los dos atributos en una línea: una línea más pasa el tope de área de los controles. */}
                <span className="flex flex-wrap items-center gap-x-1 text-muted-foreground" data-legend-attributes>
                  <span className="flex items-center gap-0.5" data-legend-symbol="access">
                    <AccessSymbol className="size-3" /> acceso universal
                  </span>
                  <span className="flex items-center gap-0.5" data-legend-symbol="electric">
                    <ElectricSymbol className="size-3" /> eléctrica
                  </span>
                </span>
              </VehicleRow>
              <VehicleRow kind="gpsStale">
                {VEHICLE_STYLE.gpsStale.label}
                {/* En la misma fila: una más pasa el tope de área de los controles. */}
                <span className="flex items-center gap-1 text-muted-foreground" data-legend-symbol="gps-ahead">
                  <TrailSwatch />
                  {VEHICLE_STYLE.gpsAhead.label}
                </span>
              </VehicleRow>
            </>
          )}
          {detours.length > 0 && <DetourRows drawings={detours} theme={theme} />}
          <LayerKeys order={keyOrder} layers={layers} theme={theme} />
          {(keyOrder.length > 0 || detours.length > 0) && <GroupTitle>Recorridos y paraderos</GroupTitle>}
          {routes.length === 0 && <Row swatch={<LineSwatch />}>Recorrido (color de la línea)</Row>}
          <Row swatch={<StopSwatch color={top && displayRouteColor(top.color, theme)} />} data-legend-symbol="stop">
            Paradero <span className="text-muted-foreground">(aro de su línea)</span>
          </Row>
          {biotren && (
            <Row swatch={<StopSwatch station color={displayRouteColor(biotren.color, theme)} />}>Estación del Biotrén</Row>
          )}
          {layers.paraderos && !paraderosFar && (
            <Row swatch={<StopSwatch layer />} data-legend-symbol="paradero-layer">
              Paradero de la capa Paraderos
            </Row>
          )}
          {layers.terminals && (
            <Row swatch={<PinSwatch html={terminalPinHtml(false)} />} data-legend-symbol="terminal">
              Terminal de buses
            </Row>
          )}
          {(layers.terminals || layers.pois) && (
            <Row swatch={<PinSwatch html={airportPinHtml(false)} />} data-legend-symbol="airport">
              Aeropuerto
            </Row>
          )}
          {layers.corridors && INTERURBAN_CORRIDORS.length > 0 && (
            <Row
              swatch={
                <LineSwatch
                  color={CORRIDOR_COLOR[theme]}
                  dash={CORRIDOR_LINE.dash}
                  weight={CORRIDOR_LINE.weight}
                  cap="butt"
                  casing={false}
                  width={32}
                />
              }
              data-legend-symbol="corridor"
            >
              Bus interurbano privado <span className="text-muted-foreground">(sin horario, trazado aproximado)</span>
            </Row>
          )}
          {layers.rural && (
            <Row
              swatch={
                <LineSwatch
                  color={RURAL_COLOR[theme]}
                  dash={RURAL_LINE.dash}
                  weight={RURAL_LINE.weight}
                  cap="round"
                  casing={false}
                  width={32}
                />
              }
              data-legend-symbol="rural"
            >
              Bus rural subsidiado <span className="text-muted-foreground">(trazado aproximado)</span>
            </Row>
          )}
          {layers.future &&
            FUTURE_MODES.map((mode) => (
              <Row
                key={mode}
                swatch={
                  <LineSwatch
                    color={futureLineColor(mode, theme)}
                    dash={FUTURE_LINE.dash}
                    weight={FUTURE_LINE.weight}
                    cap="butt"
                    casing={false}
                    width={32}
                  />
                }
                data-legend-symbol={`future-${mode}`}
              >
                Tramo futuro (proyecto)
                {FUTURE_MODES.length > 1 && <span className="text-muted-foreground"> · {FUTURE_MODE_LABEL[mode]}</span>}
              </Row>
            ))}
          {nearby && (
            <Row swatch={<PinSwatch html={nearbyStopPinHtml(3)} scale={0.7} />} data-legend-symbol="nearby">
              Paradero cerca de ti (minutos a pie)
              {micros !== 'off' && <span className="text-muted-foreground">; destacadas, las micros que vienen</span>}
            </Row>
          )}
          {plannerPoints && (
            <Row swatch={<PlannerPinSwatch />} data-legend-symbol="planner">
              Origen (A) y destino (B) del planificador
            </Row>
          )}
          {routes.length > 0 && <LineRows routes={routes} />}
        </ul>
      )}
    </section>
  );
}
