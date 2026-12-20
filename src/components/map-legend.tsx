// Leyenda del mapa: qué significa cada símbolo y las líneas que hay en el mapa
// (trazo, código y nombre, como la leyenda de siempre). Todo se dibuja con
// map-swatches.tsx, el mismo código (o el mismo HTML de los pines) que pinta
// el mapa: la muestra es el símbolo, directo sobre la ficha y centrada en una
// columna pareja. Cada fila nombra su símbolo y nada más, sin paréntesis ni
// aclaraciones. Una capa que ordena de bien a mal (velocidad, Tráfico,
// distancia al paradero) no gasta una fila por nivel: va en una sola regla
// con sus cortes debajo (`ScaleRamp`). Las micros van primero (con GPS y
// estimada, de cerca y de lejos). Después, las claves de
// cada capa temática mientras está encendida (la última prendida arriba), y
// al final los símbolos de siempre y las líneas, tras su propio botón,
// plegado (en escritorio ya están en la barra).
//
// Abierta de entrada solo en escritorio ancho (≥ 1024 px) y compacta (~180 px
// de alto): abierta con todo tapaba el doble de mapa que la del original y,
// justo las micros de la vista inicial.

import { useId, useState, useSyncExternalStore, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { AccessSymbol } from '@/components/access-symbol';
import { ElectricSymbol } from '@/components/brand/pictogram';
import { RouteBadge } from '@/components/route-badge';
import { ScaleRamp, type ScaleStep } from '@/components/ui/scale-ramp';
import { CYCLEWAY_KIND_STYLE } from '@/components/cycleways-layer';
import { feriaOtherDayStyle, feriaPinHtml } from '@/components/ferias-layer';
import { HEALTH_KIND_LABEL, HEALTH_KINDS, healthMarkerStyle } from '@/components/health-layer';
import { nearbyStopPinHtml, POI_LABEL, poiPinHtml, terminalPinHtml } from '@/components/map/map-markers';
import { airportPinHtml } from '@/components/map/pin-html';
import {
  BareSwatches,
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
import { useTacoDrawings } from '@/hooks/use-anomalies';
import { SCHOOL_KIND_LABEL, schoolMarkerStyle } from '@/components/schools-layer';
import { useSpeedsSnapshot, type SpeedsSnapshot } from '@/components/speeds-layer';
import { FUTURE_MODE_LABEL, FUTURE_PROJECTS, type FutureProjectMode } from '@/data/future-projects';
import { INTERURBAN_CORRIDORS } from '@/data/interurban-corridors';
import { ROUTES_BY_ID, useRoutesVersion } from '@/data/routes';
import type { SchoolKind } from '@/data/schools.generated';
import { categorize } from '@/hooks/use-air-quality';
import { useCurrentTheme } from '@/hooks/use-theme';
import { SPEED_BREAKS, SPEED_LEVEL_LABEL, SPEED_LEVELS } from '@/lib/bus-speeds';
import { tacoView } from '@/lib/anomalies';
import { chileClock } from '@/lib/chile-time';
import {
  CORRIDOR_COLOR,
  CORRIDOR_LINE,
  COVERAGE_BINS,
  COVERAGE_OPACITY,
  DETOUR_STYLE,
  FERIA_COLOR,
  FERIA_STYLE,
  FUTURE_LINE,
  futureLineColor,
  MAP_THEME,
  OFFICIAL_COLOR,
  OFFICIAL_STYLE,
  RURAL_COLOR,
  RURAL_LINE,
  SEVERITY_COLOR,
  SPEED_COLOR,
  TACO_STYLE,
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
/**
 * Niveles de la capa Tráfico, de más lento a menos (a flujo normal no se
 * pinta): el nombre completo y el corto que va bajo su paso en la regla.
 */
const TRAFFIC_STEPS: Array<[Exclude<TrafficLevel, 'closed'>, string, string]> = [
  ['jammed', 'Muy lento o detenido', 'Muy lento'],
  ['slow', 'Lento', 'Lento'],
  ['slower', 'Algo más lento que lo normal', 'Algo lento'],
];
/** Muestra de micro de 24 px: la estimada queda de Ø18 (en el mapa, Ø20 a zoom 13). */
const VEHICLE_SWATCH_PX = 24;
/** Ancho de toda muestra de línea de la leyenda: 24 px de trazo, lo que necesitan dos guiones del más largo. */
const LINE_SWATCH_PX = 32;

/** «200 m», «1 km»: un corte de la escala de distancia. */
const cutMeters = (meters: number) => (meters < 1000 ? `${meters} m` : `${meters / 1000} km`);

/** Pin A del planificador, como en el mapa (mismo token --origin). */
function PlannerPinSwatch() {
  return (
    <svg viewBox="0 0 20 20" aria-hidden className="size-5 shrink-0">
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

/** Muestra de una capa de áreas: un rectángulo del color con que se pinta en el mapa. */
function AreaSwatch({ color }: { color: string }) {
  return <span aria-hidden className="h-3 w-5 shrink-0 rounded-sm" style={{ background: color }} />;
}

/** Título de un grupo, con una línea fina que lo separa del anterior; `aside`, la unidad de su escala («km/h»). */
function GroupTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <li className="flex items-baseline justify-between gap-2 pb-1 pt-2 text-nota font-semibold text-foreground [&:not(:first-child)]:mt-1.5 [&:not(:first-child)]:border-t">
      <span className="min-w-0">{children}</span>
      {aside && <span className="shrink-0 font-normal text-muted-foreground">{aside}</span>}
    </li>
  );
}

/** Una escala en una regla (`ScaleRamp`), a todo el ancho de la leyenda. */
function ScaleRow(props: Parameters<typeof ScaleRamp>[0]) {
  return (
    <li className="pb-1 pt-0.5">
      <ScaleRamp {...props} />
    </li>
  );
}

/** Cuándo cerró la medición que está en el mapa, o que no hay tramos medidos. */
function speedsNote(snapshot: SpeedsSnapshot | null): string | null {
  if (!snapshot) return null;
  if (snapshot.segments === 0) {
    const window = snapshot.windowMinutes === 60 ? 'la última hora' : `los últimos ${snapshot.windowMinutes} min`;
    return `Sin tramos medidos en ${window}`;
  }
  if (snapshot.generatedAt == null) return null;
  return `Medido a las ${formatServiceClock(chileClock(new Date(snapshot.generatedAt)).minutes)}`;
}

function SpeedsLegend({ theme, title }: { theme: Theme; title: string }) {
  const note = speedsNote(useSpeedsSnapshot());
  // En el orden del eje: de la más lenta (el paso más oscuro) a la más rápida, con los km/h de cada corte debajo.
  const steps: ScaleStep[] = [...SPEED_LEVELS]
    .reverse()
    .map((level) => ({ color: SPEED_COLOR[theme][level], name: SPEED_LEVEL_LABEL[level], symbol: `speed-${level}` }));
  const cuts = [null, ...[...SPEED_BREAKS].reverse().map(String), null];
  return (
    <>
      <GroupTitle aside="km/h">{title}</GroupTitle>
      <ScaleRow steps={steps} cuts={cuts} />
      <Row
        swatch={<LineSwatch color={SPEED_COLOR[theme][2]} weight={4} width={LINE_SWATCH_PX} height={10} cap="round" casing={false} dash="4 10" />}
        data-legend-symbol="speed-lone"
      >
        Medido por una sola micro
      </Row>
      {note && (
        <li className="py-0.5 text-nota leading-tight text-muted-foreground" data-legend-speeds-note="">
          {note}
        </li>
      )}
    </>
  );
}

/**
 * Las claves de los desvíos dibujados (detour-layer.tsx): cada una si hay algo
 * así dibujado (por dónde van solo si alguno trae la calle, las puntas si se
 * saben). Con solo cortes avisados, sin desvío, el grupo es el de los cortes.
 */
function DetourRows({ drawings, theme }: { drawings: readonly DetourDrawing[]; theme: Theme }) {
  const colors = MAP_THEME[theme];
  const { skipped, street, stop, end } = DETOUR_STYLE;
  const detours = drawings.some((d) => d.skipped.length > 0 || d.streets.length > 0 || d.stops.length > 0);
  return (
    <>
      <GroupTitle>{detours ? 'Desvíos' : 'Cortes avisados'}</GroupTitle>
      {drawings.some((d) => d.skipped.length > 0) && (
        <Row
          swatch={<LineSwatch color={colors.muted} dash={skipped.dash} weight={skipped.weight} cap="butt" width={LINE_SWATCH_PX} height={10} />}
          data-legend-symbol="detour-skipped"
        >
          Recorrido por donde no están pasando
        </Row>
      )}
      {drawings.some((d) => d.streets.length > 0) && (
        <Row swatch={<LineSwatch color={colors.stale} weight={street.weight} width={LINE_SWATCH_PX} height={10} />} data-legend-symbol="detour-street">
          Por dónde van
        </Row>
      )}
      {drawings.some((d) => d.stops.length > 0) && (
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
      )}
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
      {drawings.some((d) => d.feria) && (
        <Row
          swatch={
            drawings.some((d) => d.feria?.path) ? (
              <FeriaStreetSwatch theme={theme} />
            ) : (
              <CircleMarkerSwatch
                style={{ ...FERIA_STYLE.point, color: colors.casing, fillColor: FERIA_COLOR[theme], fillOpacity: 1 }}
              />
            )
          }
          data-legend-symbol="detour-feria"
        >
          Feria libre de hoy
        </Row>
      )}
      {drawings.some((d) => d.notice) && (
        <Row
          swatch={
            drawings.some((d) => d.notice && d.notice.lines.length > 0) ? (
              <LineSwatch
                color={OFFICIAL_COLOR[theme]}
                dash={OFFICIAL_STYLE.line.dash}
                weight={OFFICIAL_STYLE.line.weight}
                width={LINE_SWATCH_PX}
                height={10}
              />
            ) : (
              <CircleMarkerSwatch
                style={{ ...OFFICIAL_STYLE.point, color: colors.casing, fillColor: OFFICIAL_COLOR[theme], fillOpacity: 1 }}
              />
            )
          }
          data-legend-symbol="detour-notice"
        >
          Aviso oficial
        </Row>
      )}
    </>
  );
}

/** El tramo de calle de una feria de hoy: los puestos sobre su borde (ferias-layer.tsx y los desvíos). */
function FeriaStreetSwatch({ theme }: { theme: Theme }) {
  const { street } = FERIA_STYLE;
  return <LineSwatch color={FERIA_COLOR[theme]} dash={street.dash} weight={street.weight} cap="butt" width={LINE_SWATCH_PX} height={10} />;
}

/** Los tacos fuera de lo común que dibuja el mapa (anomaly-layer.tsx). */
function TacoRows({ theme }: { theme: Theme }) {
  return (
    <>
      <GroupTitle>Tacos</GroupTitle>
      <Row
        swatch={<LineSwatch color={SEVERITY_COLOR[theme][4]} weight={TACO_STYLE.weight} width={LINE_SWATCH_PX} height={12} />}
        data-legend-symbol="taco"
      >
        Fuera de lo común
      </Row>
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
      <ScaleRow
        steps={TRAFFIC_STEPS.map(([level, name]) => ({ color: TRAFFIC_COLOR[theme][level], name, symbol: `traffic-${level}` }))}
        captions={TRAFFIC_STEPS.map(([, , short]) => short)}
      />
      {/* No es un paso de la escala: es un estado, a trazos y en gris. */}
      <Row
        swatch={<LineSwatch color={TRAFFIC_COLOR[theme].closed} dash="3 2" weight={3} width={LINE_SWATCH_PX} casing={false} />}
        data-legend-symbol="traffic-closed"
      >
        Calle cortada
      </Row>
    </>
  ),
  ferias: ({ theme, title }) => (
    <>
      <GroupTitle>{title}</GroupTitle>
      <Row swatch={<PinSwatch html={feriaPinHtml()} />} data-legend-symbol="feria-today">
        Feria de hoy
      </Row>
      <Row swatch={<FeriaStreetSwatch theme={theme} />} data-legend-symbol="feria-street">
        Calle que ocupa hoy
      </Row>
      <Row swatch={<CircleMarkerSwatch style={feriaOtherDayStyle(theme)} />} data-legend-symbol="feria-other-day">
        Feria de otro día
      </Row>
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
    const underserved = layers.coverageThreshold === 'underserved';
    const bins = underserved ? COVERAGE_BINS.filter((b) => b.min >= UNDERSERVED_MIN_M) : COVERAGE_BINS;
    return (
      <>
        <GroupTitle>{title}</GroupTitle>
        <ScaleRow
          steps={bins.map((bin) => ({
            // El color mezclado con la tierra, como se ve en el mapa.
            color: blendOver(SEVERITY_COLOR[theme][bin.level], MAP_THEME[theme].land, COVERAGE_OPACITY),
            name: bin.label,
            symbol: `coverage-${bin.level}`,
          }))}
          // De más cerca a más lejos; con «mal servidas» la regla parte en su umbral, rotulado en la punta.
          cuts={[underserved ? cutMeters(bins[0].min) : null, ...bins.slice(0, -1).map((bin) => cutMeters(bin.max)), null]}
        />
      </>
    );
  },
  recharge: ({ title }) => (
    <>
      <GroupTitle>{title}</GroupTitle>
      <Row swatch={<PinSwatch html={rechargeCenterPinHtml()} />} data-legend-symbol="recharge-center">
        Centro de atención
      </Row>
      <Row swatch={<CircleMarkerSwatch style={rechargePointStyle(true)} />} data-legend-symbol="recharge-sells">
        Venta y recarga
      </Row>
      <Row swatch={<CircleMarkerSwatch style={rechargePointStyle(false)} />} data-legend-symbol="recharge-point">
        Solo recarga
      </Row>
    </>
  ),
  cycleways: ({ theme, title }) => (
    <>
      <GroupTitle>{title}</GroupTitle>
      {CYCLEWAY_KINDS.map((kind) => (
        <Row
          key={kind.label}
          swatch={<LineSwatch color={MAP_THEME[theme].cycleway} dash={kind.dash} weight={kind.weight} width={LINE_SWATCH_PX} casing={false} />}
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
  greenspace: ({ theme, title }) => (
    <>
      <GroupTitle>{title}</GroupTitle>
      <Row swatch={<AreaSwatch color={MAP_THEME[theme].park} />} data-legend-symbol="greenspace-park">
        Parque, plaza o jardín
      </Row>
      <Row swatch={<AreaSwatch color={MAP_THEME[theme].woodland} />} data-legend-symbol="greenspace-woodland">
        Bosque o reserva
      </Row>
    </>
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
  // Los desvíos y los tacos que dibuja el mapa, solo con la leyenda abierta (si no, ni se calculan).
  const detours = useDetourDrawings(open ? detourView : null);
  const tacos = useTacoDrawings(open ? tacoView(detourView, layers.speeds) : null);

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
        <BareSwatches>
        <ul className="thin-scroll max-h-[40vh] overflow-y-auto rounded-b-lg border-t px-3 py-1.5">
          {/* Las tres juntas: el mapa dibuja las con GPS y, donde no hay, estimadas. */}
          {micros === 'on' && (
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
              <VehicleRow kind="estimate">{VEHICLE_STYLE.estimate.label}</VehicleRow>
            </>
          )}
          {detours.length > 0 && <DetourRows drawings={detours} theme={theme} />}
          {tacos.length > 0 && <TacoRows theme={theme} />}
          <LayerKeys order={keyOrder} layers={layers} theme={theme} />
          {(keyOrder.length > 0 || detours.length > 0 || tacos.length > 0) && <GroupTitle>Recorridos y paraderos</GroupTitle>}
          {routes.length === 0 && <Row swatch={<LineSwatch width={LINE_SWATCH_PX} />}>Recorrido</Row>}
          <Row swatch={<StopSwatch color={top && displayRouteColor(top.color, theme)} />} data-legend-symbol="stop">
            Paradero
          </Row>
          {biotren && (
            <Row swatch={<StopSwatch station color={displayRouteColor(biotren.color, theme)} />}>Estación del Biotrén</Row>
          )}
          {layers.paraderos && !paraderosFar && (
            <Row swatch={<StopSwatch layer />} data-legend-symbol="paradero-layer">
              Otros paraderos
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
                  width={LINE_SWATCH_PX}
                />
              }
              data-legend-symbol="corridor"
            >
              Bus interurbano privado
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
                  width={LINE_SWATCH_PX}
                />
              }
              data-legend-symbol="rural"
            >
              Bus rural subsidiado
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
                    width={LINE_SWATCH_PX}
                  />
                }
                data-legend-symbol={`future-${mode}`}
              >
                Tramo futuro
                {FUTURE_MODES.length > 1 && <span className="text-muted-foreground"> · {FUTURE_MODE_LABEL[mode]}</span>}
              </Row>
            ))}
          {nearby && (
            <Row swatch={<PinSwatch html={nearbyStopPinHtml(3)} scale={0.7} />} data-legend-symbol="nearby">
              Paradero cerca de ti, con los minutos a pie
            </Row>
          )}
          {plannerPoints && (
            <Row swatch={<PlannerPinSwatch />} data-legend-symbol="planner">
              Origen y destino del viaje
            </Row>
          )}
          {routes.length > 0 && <LineRows routes={routes} />}
        </ul>
        </BareSwatches>
      )}
    </section>
  );
}
