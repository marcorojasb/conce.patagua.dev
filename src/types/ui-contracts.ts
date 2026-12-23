// Contratos entre los cuatro paquetes del refactor del visor: navegación y
// estado (App), dibujo del mapa, micros con GPS y etiquetas, y superficies (fichas,
// paneles, barra lateral). Solo tipos y constantes, sin lógica: cada paquete
// implementa o consume estas formas sin importar código de los otros. Se crea
// tal cual en todos los paquetes y ninguno lo edita por su cuenta.

import type { ReactNode } from 'react';
import type { LiveArrivalsSnapshot } from '@/hooks/use-live-arrivals';
import type { LayerLoadStatus, LayerStatusControls } from '@/lib/layer-load-status';
import type { FareKind } from '@/lib/fares';
import type { RouteMode } from '@/lib/route-labels';
import type { JourneyOrder } from '@/lib/journey-order';
import type { JourneyClock, PlannerWhen } from '@/lib/journey-when';
import type { Journey, JourneyPlan } from '@/lib/journeys';
import type { RoutingResult } from '@/lib/routing';
import type { TravelTimes } from '@/realtime/travel-times';
import type { LiveFailure } from '@/realtime/live-arrivals';
import type { RouteGpsStatus } from '@/realtime/route-vehicles';
import type { Approach } from '@/lib/nearby-approach';
import type { DetourView } from '@/lib/detour-map';
import type { NearbyState } from '@/lib/nearby';
import type {
  AirQualityStation,
  FlyToToken,
  LatLngTuple,
  Route,
  StopWithRoutes,
  Terminal,
  Theme,
} from '@/types/transport';

// ── Estado de la vista (dueño: paquete A) ───────────────────────────────────

export type DirectionId = 0 | 1;
export type RouteTab = 'info' | 'recorrido' | 'horarios';

/** Lo que muestra la ficha. `stop` cubre paradas de recorrido y paraderos GTFS (mismo id). */
export type Selection =
  | { kind: 'route'; id: string; dir: DirectionId | null; tab: RouteTab }
  | { kind: 'stop'; id: string }
  | { kind: 'terminal'; id: string }
  | { kind: 'poi'; id: string }
  | { kind: 'corridor'; id: string }
  | { kind: 'project'; id: string }
  /** Bus rural subsidiado, por su código de licitación (`CTR0402`). */
  | { kind: 'rural'; id: string };

export type ToolId = 'planner' | 'card' | 'operators' | 'quality' | 'export' | 'wallpaper';
/** `notices`: la ficha de avisos de servicio (desvíos), que abre el chip del mapa. */
export type PanelId = ToolId | 'sources' | 'notices';

/**
 * Micros en el mapa: a la vista ('on') u ocultas. A la vista van las con GPS
 * y, solo en los sentidos donde el GPS de verdad no está, estimadas
 * (src/realtime/gps-coverage.ts).
 */
export type MicrosMode = 'on' | 'off';
/** Micros de las líneas en el mapa o de toda la red. */
export type SimulationScope = 'visible' | 'all';
export type CoverageThreshold = 'all' | 'underserved';

export interface LatLng {
  lat: number;
  lng: number;
}

export interface MapLayersState {
  paraderos: boolean;
  terminals: boolean;
  pois: boolean;
  airQuality: boolean;
  coverage: boolean;
  coverageThreshold: CoverageThreshold;
  cycleways: boolean;
  greenspace: boolean;
  schools: boolean;
  /** Hospitales, urgencias y atención primaria (Minsal). */
  health: boolean;
  corridors: boolean;
  /** Centros de atención y comercios de recarga del pago electrónico (BusApp). */
  recharge: boolean;
  /** Tramos futuros: proyectos con respaldo oficial que todavía no existen. */
  future: boolean;
  /** Calles más lentas que lo normal (TomTom), dentro del mapa base vectorial. */
  traffic: boolean;
  /** Velocidad de las micros por tramo en la última hora (recolector propio, GPS). */
  speeds: boolean;
  /** Buses rurales subsidiados (licitaciones de la DTPR), con trazado aproximado. */
  rural: boolean;
  /** Ferias libres (ODEPA): las de hoy destacadas, con el tramo de calle que ocupan. */
  ferias: boolean;
}

/** Preferencias pegajosas: van en la URL con replace y Atrás/Adelante no las deshacen. */
export interface ViewPrefs {
  /** Códigos de recorrido ("30QE", "L1") en orden de agregado; null (sin `lineas=`) = ninguna. */
  lines: string[] | null;
  onlyOperating: boolean;
  micros: MicrosMode;
  scope: SimulationScope;
  layers: MapLayersState;
  planner: { a: LatLng | null; b: LatLng | null };
}

/** Capas transitorias de una entrada del historial: solo en history.state, nunca en la URL. */
export type Overlay = 'sidebar' | 'layers' | 'pick-a' | 'pick-b' | null;

export interface ViewState {
  selection: Selection | null;
  panel: PanelId | null;
  prefs: ViewPrefs;
  overlay: Overlay;
  /** Entradas del visor debajo de esta en el historial (0 = base). */
  depth: number;
  /** Nombre de la superficie anterior para el "←" ("30Q/E", "Planificador"); null si antes estaba el mapa solo. */
  backLabel: string | null;
}

/** De dónde vino una selección: con 'map' el mapa no se mueve; con 'list' o 'link' encuadra. */
export type SelectOrigin = 'map' | 'list' | 'link';

// ── Superficie (panel derecho en escritorio, hoja inferior en móvil; dueño: D) ──

export interface SurfaceChrome {
  /** "×": cierra toda superficie y vuelve al mapa. */
  onClose: () => void;
  /** "← {label}": un paso atrás. null sin superficie anterior. */
  back: { label: string; onBack: () => void } | null;
  /** Fuerza la altura "asomada" en móvil (eligiendo un punto, barra lateral abierta). */
  collapsed: boolean;
}

/** Marco común de toda superficie (FloatingInfoPanel). Su raíz lleva `data-surface` y `data-snap`. */
export interface FloatingInfoPanelProps {
  chrome: SurfaceChrome;
  title: ReactNode;
  description?: ReactNode;
  eyebrow?: ReactNode;
  actions?: ReactNode;
  /**
   * Íconos secundarios (favorito, Compartir, wiki, Reportar) arriba a la derecha,
   * antes de la "×"; se ocultan con la hoja asomada. Usan `SHEET_TOOL`.
   */
  headerTools?: ReactNode;
  /** El ícono delante del título (las herramientas: el mismo de su botón en la columna del mapa). */
  titleIcon?: ReactNode;
  /**
   * Hasta dos acciones al lado del título (`TitleActions`) y no en su fila: en una
   * ficha con pestañas, la fila de acciones más las pestañas dejaban el contenido
   * bajo el borde del teléfono.
   */
  titleActions?: ReactNode;
  /**
   * Qué hay en la primera línea del eyebrow: texto (16 px, por defecto) o la
   * insignia de una línea (30 px). Los íconos se centran en esa línea.
   */
  eyebrowLine?: 'text' | 'badge';
  /**
   * El dato de ahora en un renglón (la próxima llegada, si la línea anda): solo
   * con la hoja asomada en el teléfono, donde el contenido no se ve. A media
   * altura lo dice el contenido y no se repite.
   */
  summary?: ReactNode;
  children: ReactNode;
  className?: string;
  contentClassName?: string;
  widthClassName?: string;
  scroll?: boolean;
  /** Nombre accesible de la "×" (por defecto "Cerrar"). */
  closeLabel?: string;
}

// ── Micros en el mapa (estimadas: B; GPS: C; dibujo: B) ─────────────────────

export type VehicleKind = 'estimate' | 'gps';

export interface MapVehicle {
  /** Estable entre actualizaciones del mismo viaje o patente. */
  id: string;
  kind: VehicleKind;
  routeId: string;
  /** Sentido GTFS; null en Biotrén o si no se sabe. */
  directionId: DirectionId | null;
  lat: number;
  lng: number;
  /** Grados, 0 = N; null sin rumbo. */
  bearing: number | null;
  color: string;
  /** Letrero del sentido ("30E", "L1"). */
  code: string;
  /** Medio de su línea: el pictograma que lleva a media distancia (por omisión, micro urbana). */
  mode?: RouteMode;
  /** Solo GPS: posición con más de GPS_STALE_AFTER_MS. Siempre false en estimadas. */
  stale: boolean;
  /** Solo GPS: bus con acceso universal según la fuente; lleva el símbolo de accesibilidad a todo zoom. */
  universalAccess?: boolean;
  /** Solo GPS: bus eléctrico según la fuente; lleva el rayo en la esquina cuando la micro se dibuja como insignia. */
  electric?: boolean;
  /** Solo estimadas: fracción recorrida de su sentido (0..1), para saber si viene a un paradero. */
  progress?: number;
  /**
   * Solo GPS: metros que avanzó desde su último reporte a la velocidad medida
   * del tramo (src/realtime/gps-ahead.ts). Con esto la posición es estimada.
   */
  aheadM?: number;
  /** Solo GPS con aheadM: [lat, lng] del último reporte (sobre el trazado) a la posición estimada; se dibuja como estela. */
  trail?: ReadonlyArray<readonly [number, number]>;
  /** Lo que dice su globo, por filas (map-interaction.ts lo arma con la insignia de la línea). */
  tooltip: VehicleTooltip;
}

/**
 * Globo de una micro, de lo más a lo menos importante: «[201] a Concepción»,
 * el estado del dato y al final los detalles. Texto plano: el globo lo pone
 * con textContent.
 */
export interface VehicleTooltip {
  /** Destino del sentido («Concepción»): el globo lo dice «a Concepción». null si no se sabe. */
  destination: string | null;
  /** Estado del dato: «GPS hace 20 s» o «Estimada según el programa». */
  status: string;
  /** Lo que precisa el estado, apagado: «estimada ~210 m adelante», «en cabecera, sale 19:00». */
  note?: string;
  /** Última fila, chica y apagada: la patente. */
  detail?: string;
}

/**
 * Fuente de micros del mapa: las con GPS y, en los sentidos sin GPS,
 * estimadas (cada una con su `kind`). Quitarla borra lo dibujado.
 */
export interface VehicleFeed {
  /** Llama al listener en el acto con lo último y luego en cada actualización. */
  subscribe(listener: (vehicles: readonly MapVehicle[]) => void): () => void;
}

/**
 * Forma y rótulo de cada tipo de micro, compartidos por el canvas, la leyenda y
 * la interfaz. La dibuja vehicle-symbol.ts: siempre la misma gota del color de
 * su línea con la punta hacia donde va; llena con GPS, hueca la estimada y
 * desteñida con un punto ámbar la del dato viejo.
 */
export const VEHICLE_STYLE = {
  estimate: { shape: 'hollow', label: 'Micro estimada' },
  gps: { shape: 'filled', label: 'Micro con GPS en vivo' },
  gpsStale: { shape: 'faded-dot', label: 'GPS de hace más de 2 min' },
  /** Estela punteada desde el último GPS: la micro avanzó a la velocidad medida del tramo (gps-ahead.ts). */
  gpsAhead: { shape: 'dotted-trail', label: 'avance estimado' },
  dimmedAlpha: 0.25,
} as const;

// ── Mapa (dueño: B; lo usa A) ──────────────────────────────────────────────

export type LoadableLayer =
  | 'coverage'
  | 'cycleways'
  | 'greenspace'
  | 'schools'
  | 'health'
  | 'recharge'
  | 'future'
  | 'speeds'
  | 'rural'
  | 'corridors'
  | 'ferias';

export type MapTarget =
  | { kind: 'route'; id: string }
  | { kind: 'stop'; id: string }
  | { kind: 'terminal'; id: string }
  | { kind: 'poi'; id: string }
  | { kind: 'corridor'; id: string }
  | { kind: 'project'; id: string }
  | { kind: 'rural'; id: string }
  | { kind: 'vehicle'; routeId: string; directionId: DirectionId | null }
  /** Un pin A o B del planificador: abre el planificador. */
  | { kind: 'planner' };

/** Recorridos destacados: los demás (trazados, paradas y micros) se atenúan. */
export interface MapFocus {
  routeIds: readonly string[];
  /** Con un solo recorrido y un sentido elegido: solo ese trazado, sus paradas y sus micros. */
  directionId: DirectionId | null;
  /**
   * Recorridos de contexto: los que pasan por el paradero abierto cuando
   * ninguno está en tu mapa. Trazado fino, sin paradas ni micros, y sin
   * atenuar el resto (no son foco).
   */
  context?: readonly string[];
}

export interface ConceMapProps {
  theme: Theme;
  /** Recorridos dibujados como red (visibles y que pasan el filtro), en orden de agregado. */
  networkRouteIds: readonly string[];
  /** Se dibuja aunque no esté en networkRouteIds (capa de foco). */
  focus: MapFocus | null;
  selection: Selection | null;
  layers: MapLayersState;
  layerLoad: Record<LoadableLayer, LayerStatusControls>;
  layerRetryKeys: Record<LoadableLayer, number>;
  airQuality: readonly AirQualityStation[];
  /** null con las micros ocultas. */
  vehicleFeed: VehicleFeed | null;
  /** Estimadas de toda la red (miles): de lejos como puntos hasta zoom 13. */
  vehiclesDense?: boolean;
  /** `journey`: la opción abierta del planificador, que se dibuja con sus micros y caminatas. */
  planner: {
    a: LatLng | null;
    b: LatLng | null;
    midpoint: RoutingResult | null;
    journey: Journey | null;
    /** Los trechos a pie de `journey` por calles, en el orden de journeyGeometry; null: en recta. */
    walkPaths: LatLngTuple[][] | null;
  };
  /** Eligiendo un punto del planificador: todo clic en el mapa es ese punto. */
  pick: 'a' | 'b' | null;
  onPick: (point: LatLng) => void;
  flyTo: FlyToToken | null;
  /** Hay superficie abierta: al centrar se descuenta lo que tapa ([data-surface]). */
  surfaceOpen: boolean;
  /** "Cerca de ti" en el mapa: sus paraderos marcados y las micros que vienen destacadas. */
  nearby: NearbyState | null;
  approach: Approach | null;
  /** Qué desvíos se dibujan: los de la ficha que se mira (avisos, línea o paradero); null, ninguno. */
  detourView: DetourView | null;
  onSelect: (target: MapTarget) => void;
}

// ── Modo GPS (dueño: C; lo usa A) ───────────────────────────────────────────

export interface GpsModeOptions {
  enabled: boolean;
  /** Recorridos a consultar en orden de prioridad (el seleccionado lo antepone gpsServicesFor). */
  routes: readonly Route[];
  selectedRouteId: string | null;
  /** Llegadas del paradero abierto: sus micros con GPS se suman sin repetir patente. */
  stopLive: LiveArrivalsSnapshot | null;
}

export interface GpsLineStatus {
  routeId: string;
  code: string;
  color: string;
  /**
   * 'live': alguna micro con GPS; 'estimated': sin GPS de verdad en algún
   * sentido (se dibujan estimadas); 'no-gps': sin micros con GPS, pero a esta
   * hora es lo normal entre viajes (nada se inventa); 'off': fuera de su
   * servicio medido; 'untracked': la fuente no la sigue (Biotrén, 302/304:
   * estimadas); 'unavailable': la consulta falló (estimadas).
   */
  status: RouteGpsStatus | 'untracked' | 'estimated' | 'off';
  /** Micros con GPS que el mapa dibuja de la línea. */
  vehicles: number;
  /** Estimadas que el mapa dibuja de la línea (sentidos sin GPS). */
  estimated?: number;
  /** De esas, las que no salen con lo medido en su sentido («sin medición»). */
  unmeasured?: number;
  /** 'no-gps' con micros listadas cuyo GPS pasó de 5 min: edad de la señal más reciente. */
  lastSignalAgeMs?: number;
}

export interface GpsModeView {
  active: boolean;
  loading: boolean;
  /** Falla de la consulta completa (no de una línea). */
  failure: LiveFailure | null;
  fetchedAt: number | null;
  lines: readonly GpsLineStatus[];
  /** Micros con GPS que dibuja el mapa. */
  vehicles: number;
  /** Estimadas que dibuja el mapa (sentidos sin GPS y líneas que la fuente no sigue). */
  estimated: number;
  /**
   * De esas, las que no salen con lo medido en su sentido (programa corregido
   * por la red, programa, itinerario o lista del operador).
   */
  unmeasured: number;
  stale: number;
  /** El GPS no está para nadie (la fuente no responde o el recolector no lo recibe): todo va estimado. */
  sourceDown: boolean;
}

// ── Controles sobre el mapa (dueño: C; los usa A) ───────────────────────────

/** Las puertas del mapa vacío (src/components/start-points.tsx). */
export interface StartActions {
  /** Abre la barra de recorridos; sin ella, la barra ya está a la vista. */
  onOpenLines?: () => void;
  onShowStops: () => void;
  onOpenPlanner: () => void;
  /** Las micros de toda la red; sin ella, ya están puestas. */
  onShowAll?: () => void;
  onSelectRoute: (id: string) => void;
  onSelectStop: (id: string) => void;
}

export interface MicrosControlProps {
  mode: MicrosMode;
  onModeChange: (mode: MicrosMode) => void;
  scope: SimulationScope;
  onScopeChange: (scope: SimulationScope) => void;
  gps: GpsModeView;
  /** Por dónde partir mientras no hay líneas en el mapa; sin ella (una ficha o la tarjeta de inicio a la vista), la barra no va. */
  start?: StartActions;
  /**
   * Solo la fila de las cifras, sin el resto ni los avisos: en un teléfono
   * con una ficha abierta queda poco mapa a la vista.
   */
  compact?: boolean;
  /** "Reintentar" cuando no cargaron los horarios de las micros estimadas. */
  onRetrySchedule?: () => void;
  /** Recorrido elegido: en modo compacto se dice si él no tiene GPS. */
  selectedRouteId?: string | null;
  /**
   * Detalle por línea plegado (se puede abrir a mano): con una ficha abierta
   * en escritorio o con avisos debajo, la lista larga taparía el mapa.
   */
  detailCollapsed?: boolean;
  /** Abre la ficha de avisos desde la fila de avisos de la barra; sin ella no va la fila. */
  onOpenNotices?: () => void;
}

export interface MapLegendProps {
  micros: MicrosMode;
  layers: MapLayersState;
  /** Plegada (solo el botón) mientras hay una superficie abierta. */
  collapsed: boolean;
  /** Hay puntos A o B del planificador en el mapa. */
  plannerPoints?: boolean;
  /** Están los pines de "Cerca de ti". */
  nearby?: boolean;
  /** Ids de los recorridos en el mapa, en orden de pintado. Sin ella la leyenda no lista líneas. */
  lines?: readonly string[];
  /** Los desvíos que dibuja el mapa (ConceMapProps.detourView): sus claves entran si hay alguno dibujado. */
  detourView?: DetourView | null;
}

export interface MapNotice {
  id: number;
  text: string;
  action?: { label: string; run: () => void };
}

export interface MapHintsProps {
  /** Chip "Operando ahora · N ocultas · Quitar"; null sin el filtro. */
  operatingFilter: { hiddenCount: number; onClear: () => void } | null;
  /** Capa de paraderos encendida a mano en Capas: el chip se ve solo bajo zoom 14 (lo lee de map-viewport). */
  paraderosZoom: { onZoomIn: () => void } | null;
  pick: { target: 'a' | 'b'; onCancel: () => void } | null;
  /** Puntos A/B del planificador en el mapa con el planificador cerrado: "Ver" o "Quitar". */
  plannerPoints?: { onOpen: () => void; onClear: () => void } | null;
  notice: MapNotice | null;
  onDismissNotice: (id: number) => void;
}

export interface MapLayerControlProps {
  layers: MapLayersState;
  onLayersChange: (patch: Partial<MapLayersState>) => void;
  status: Record<LoadableLayer, LayerLoadStatus> & {
    airQuality: { stations: number; loading: boolean; error: string | null };
  };
  onRetry: (layer: LoadableLayer | 'airQuality') => void;
  layersOpen: boolean;
  onLayersOpenChange: (open: boolean) => void;
  onRecenter: () => void;
  activePanel: PanelId | null;
  onToggleTool: (tool: ToolId) => void;
}

export interface WelcomeCardProps {
  onSearch: () => void;
  start: StartActions;
  onDismiss: () => void;
}

// ── Superficies, barra lateral y buscador (dueño: D; los usa A) ─────────────

export interface SidebarProps {
  open: boolean;
  /** En el teléfono: un diálogo sobre el mapa (App deja inerte lo de atrás). */
  modal: boolean;
  onClose: () => void;
  routes: readonly Route[];
  /** En el mapa (sin aplicar el filtro de horario), en orden de agregado. */
  visibleRouteIds: readonly string[];
  /** De las visibles, las que "Operando ahora" saca del mapa. */
  hiddenByFilter: ReadonlySet<string>;
  onToggleVisible: (id: string) => void;
  onSetVisible: (ids: readonly string[], visible: boolean) => void;
  onClearAll: () => void;
  /** «Quitar todos» de Favoritos (con Deshacer). */
  onClearFavorites: () => void;
  selectedRouteId: string | null;
  onSelectRoute: (id: string) => void;
  onSelectStop: (id: string) => void;
  /** «+N paraderos»: el buscador del visor con lo escrito. */
  onSearchAll: (query: string) => void;
  onlyOperatingNow: boolean;
  onToggleOnlyOperatingNow: () => void;
  onOpenPlanner: () => void;
  onOpenSources: () => void;
}

export interface HeaderProps {
  theme: Theme;
  onToggleTheme: () => void;
  onToggleSidebar: () => void;
  /** Con la variante buscada ("30E") llega su sentido. */
  onSelectRoute: (id: string, directionId?: DirectionId) => void;
  onSelectStop: (id: string) => void;
  /** Un centro de atracción o una terminal elegidos en el buscador. */
  onSelectPlace: (place: { kind: 'poi' | 'terminal'; id: string }) => void;
  commandOpen: boolean;
  onCommandOpenChange: (open: boolean) => void;
  /** Lo que el buscador trae escrito al abrirse desde «+N paraderos» de la barra (otro objeto cada vez). */
  commandSeed: { query: string } | null;
  /** Con la barra abierta como diálogo en el teléfono. */
  inert?: boolean;
}

export interface RouteDetailSheetProps {
  chrome: SurfaceChrome;
  route: Route;
  tab: RouteTab;
  onTabChange: (tab: RouteTab) => void;
  /** null = ambos sentidos (así se dibuja). */
  directionId: DirectionId | null;
  onDirectionChange: (directionId: DirectionId | null) => void;
  /** Botón «Agregar al mapa» / «Quitar del mapa» y chip «Fuera de horario ahora» si el filtro la oculta. */
  membership: { onMap: boolean; hiddenByFilter: boolean; onAdd: () => void; onRemove: () => void };
  onFocusRoute: () => void;
  onSelectStop: (id: string) => void;
  /** "Dónde recargar" en Tarifa: enciende la capa Recarga BusApp. */
  onShowRecharge: () => void;
}

export interface StopDetailSheetProps {
  chrome: SurfaceChrome;
  stop: StopWithRoutes;
  live: LiveArrivalsSnapshot;
  micros: MicrosMode;
  /** Con las micros ocultas, tocar una llegada en vivo las muestra en el mapa. */
  onShowMicros: () => void;
  onSelectRoute: (id: string, directionId?: DirectionId) => void;
  /** "Al frente": abre el paradero del sentido contrario. */
  onSelectStop: (id: string) => void;
  /** "Salir desde aquí" / "Ir hasta aquí": abren el planificador con A o B puesto. */
  onPlanFrom: (point: LatLng) => void;
  onPlanTo: (point: LatLng) => void;
}

export interface TerminalDetailSheetProps {
  chrome: SurfaceChrome;
  terminal: Terminal;
  onFocus: () => void;
  /** Paraderos y recorridos cerca, como en la ficha de un lugar. */
  onSelectStop: (id: string) => void;
  onSelectRoute: (id: string) => void;
  /** «Salir desde aquí» / «Ir hasta aquí»: abre el planificador con la terminal como A o B. */
  onPlanFrom: (point: LatLng) => void;
  onPlanTo: (point: LatLng) => void;
}

export interface PoiDetailSheetProps {
  chrome: SurfaceChrome;
  /** Centro de atracción o establecimiento de Salud o Educación (src/lib/places.ts). */
  placeId: string;
  onFocus: () => void;
  onSelectStop: (id: string) => void;
  onSelectRoute: (id: string) => void;
  /** «Salir desde aquí» / «Ir hasta aquí»: abre el planificador con el lugar como A o B. */
  onPlanFrom: (point: LatLng) => void;
  onPlanTo: (point: LatLng) => void;
}

export interface CorridorDetailSheetProps {
  chrome: SurfaceChrome;
  corridorId: string;
  onFocus: () => void;
  /** Falló el trazado en el mapa: la ficha lo dice y ofrece reintentar. */
  traceError: boolean;
  onRetryTrace: () => void;
  /** Abre la ficha de un bus rural subsidiado que también llega al pueblo. */
  onSelectRural: (code: string) => void;
}

export interface FutureProjectSheetProps {
  chrome: SurfaceChrome;
  projectId: string;
  onFocus: () => void;
  /** No cargó la geometría de la capa: la ficha lo dice aunque Capas tenga la capa apagada. */
  traceError: boolean;
  onRetryTrace: () => void;
}

export interface RuralServiceSheetProps {
  chrome: SurfaceChrome;
  code: string;
  onFocus: () => void;
  /** No cargó el trazado: la ficha lo dice aunque Capas tenga la capa apagada. */
  traceError: boolean;
  onRetryTrace: () => void;
}

export interface DataSourcesSheetProps {
  chrome: SurfaceChrome;
}

/** De qué medición del GPS salen los minutos del planificador, para «Sobre estos datos». */
export type PlannerMeasurement = Pick<TravelTimes, 'generatedAt' | 'dayType' | 'days' | 'serviceDays'>;

export interface PlannerPanelProps {
  a: LatLng | null;
  b: LatLng | null;
  pick: 'a' | 'b' | null;
  /** Las formas de ir de A a B (src/lib/journeys.ts), de la más rápida a la más lenta. */
  plan: JourneyPlan;
  /** La medición del GPS que usó la búsqueda; null sin ella (sin minutos). */
  measurement: PlannerMeasurement | null;
  /** «Ahora», «Salir a las…» o «Llegar a las…» (src/lib/journey-when.ts), solo en memoria. */
  when: PlannerWhen;
  onWhenChange: (when: PlannerWhen) => void;
  /** A qué hora salir y llegar con cada opción, por `journey.key` (sin minutos, ninguna). */
  clocks: ReadonlyMap<string, JourneyClock>;
  /** Buscar en todas las líneas y no solo en las del mapa. */
  searchAll: boolean;
  onSearchAllChange: (value: boolean) => void;
  /** Cómo se ordenan las opciones (src/lib/journey-order.ts). */
  order: JourneyOrder;
  onOrderChange: (order: JourneyOrder) => void;
  /** Para qué pasajero son los pasajes de las filas y del pase. */
  fareKind: FareKind;
  onFareKindChange: (kind: FareKind) => void;
  linesOnMap: number;
  onPick: (target: 'a' | 'b') => void;
  /** Pone A o B en la ubicación del usuario (la pide si está apagada). */
  onUseMyLocation: (target: 'a' | 'b') => void;
  onCancelPick: () => void;
  onClear: () => void;
  /**
   * Un punto escrito (paradero, lugar o esquina) con el nombre que se eligió:
   * el nombre vive solo en memoria y se muestra mientras el punto no cambie.
   */
  onChoosePoint: (target: 'a' | 'b', point: LatLng, label: string) => void;
  /** Lo que se eligió escribiendo, mientras A o B siguen ahí; null si no. */
  pointLabels: { a: string | null; b: string | null };
  /** Invierte A y B (con sus nombres). */
  onSwap: () => void;
  /** Abre la ficha del recorrido en el sentido del viaje. */
  onSelectRoute: (id: string, dir?: DirectionId) => void;
  /** «Llegadas en vivo en …»: abre la ficha del paradero donde se sube (push). */
  onSelectStop: (id: string) => void;
  /** Opción con el pase abierto (`Journey.key`): sigue abierta al volver de una ficha. */
  openTrip: string | null;
  onOpenTripChange: (key: string | null) => void;
  /** Cómo va dibujada la caminata de la opción abierta. */
  walkTrace: PlannerWalkTrace;
  /** Pide el trazado por calles (solo al apretar) o vuelve a la recta; ya pedido, no se pide otra vez. */
  onWalkTraceToggle: () => void;
  /** Lleva el mapa al trecho a pie N de la opción abierta (en el orden del pase), por calles si está trazado. */
  onShowWalk: (index: number) => void;
  /** «Ir»: sigue esa opción paso a paso sobre el mapa, con tu ubicación (src/lib/trip-guide.ts). */
  onGo: (journey: Journey) => void;
  midpoint: RoutingResult | null;
  midpointLoading: boolean;
  midpointError: string | null;
  onComputeMidpoint: () => void;
  onClearMidpoint: () => void;
}

/**
 * La caminata de la opción abierta en el mapa: en recta (sin pedir nada),
 * pidiéndola, por calles (trazada por routing.openstreetmap.de) o sin poder
 * trazarla (sigue en recta).
 */
export interface PlannerWalkTrace {
  state: 'straight' | 'loading' | 'streets' | 'error';
  error: string | null;
}

export interface FloatingToolsPanelProps {
  tool: ToolId;
  chrome: SurfaceChrome;
  planner: PlannerPanelProps;
  /** La casilla de un operador: pone o quita del mapa todos sus recorridos y deja el panel abierto (aviso con Deshacer). */
  onSetOperatorVisible: (operator: string, visible: boolean) => void;
  onSelectRoute: (id: string) => void;
  visibleRouteIds: readonly string[];
  theme: Theme;
  scope: SimulationScope;
  layers: MapLayersState;
  /** "Tarjeta BusApp": enciende la capa Recarga BusApp. */
  onShowRecharge: () => void;
}
