import type { ComponentType, SVGProps } from 'react';

export type RouteTypeId = 'micro' | 'biotren';

export interface RouteType {
  id: RouteTypeId;
  label: string;
  short: string;
  description: string;
  /** Pictograma del modo (src/brand/pictograms.ts). */
  Icon: ComponentType<SVGProps<SVGSVGElement>>;
}

export interface WikidataEnrichment {
  openedYear?: number;
  imageUrl?: string;
  wikipediaEs?: string;
}

export interface Stop {
  id: string;
  name: string;
  lat: number;
  lng: number;
  ref?: string;
  /** OSM wikidata Q-id (only set for stations with one tagged). */
  wikidata?: string;
  /** OSM wheelchair=* value. */
  wheelchair?: 'yes' | 'limited' | 'no';
  /** OSM tactile_paving=yes presence. */
  tactilePaving?: boolean;
}

export interface StopWithRoutes extends Stop {
  routes: string[];
}

export type LatLngTuple = [number, number];

/**
 * Un sentido de un recorrido, ya resuelto contra los paraderos. Los micros
 * GTFS traen uno o dos (direction_id 0/1); Biotrén no tiene.
 */
export interface RouteDirection {
  directionId: 0 | 1;
  /** Letrero oficial completo del sentido ("Vía Láctea 10P - Leonera"). */
  headsign: string;
  /** Código que muestra la micro en este sentido ("10P"). */
  variant?: string;
  /** Destino corto sacado del letrero ("Leonera"). */
  destination?: string;
  path: LatLngTuple[];
  stops: Stop[];
  /** Ventanas de salida de un sentido sin frecuencia (ver BusRouteDirection). */
  serviceWindows?: ServiceSpans;
}

/**
 * Tramos del día con algún viaje programado en curso, por día de la semana
 * (0 = lunes … 6 = domingo). Cada tramo es [inicio, fin] en minutos desde la
 * medianoche del día de servicio; `fin` puede pasar de 1440 si el último
 * viaje termina de madrugada.
 */
export type ServiceSpan = [startMin: number, endMin: number];
export type ServiceSpans = ServiceSpan[][];

export interface Route {
  id: string;
  code: string;
  name: string;
  type: RouteTypeId;
  /** Color de identidad en tema claro (route-colors.ts da el de cada tema). */
  color: string;
  /**
   * `route_color` del GTFS cuando la identidad curada lo reemplaza
   * (interurbanos): es el que se exporta como dato oficial.
   */
  officialColor?: string;
  operator: string;
  headway: string;
  hours: string;
  /**
   * Paraderos que atiende el recorrido en cualquier sentido: primero los del
   * primer sentido en orden, luego los que solo toca el otro. El orden por
   * sentido está en `directions[].stops`.
   */
  stops: Stop[];
  /** Trazado completo para dibujar: ida seguida del regreso cuando hay dos sentidos. */
  path: LatLngTuple[];
  directions?: RouteDirection[];
  /** Tramos con servicio programado; sin este dato la ruta no se da por operando. */
  serviceSpans?: ServiceSpans;
  /**
   * Tramos de un feriado en los recorridos con lista del operador (que manda
   * en `serviceSpans` todos los días): los de la lista de los festivos o, si
   * algún sentido no la tiene, los del programa del GTFS.
   */
  holidaySpans?: ServiceSpans;
  /**
   * Etiqueta de red de servicio (ej.: "GTFS Gran Concepción",
   * "Interurbano Tomé"). Sirve para diferenciar urbanos de interurbanos.
   */
  network?: string;
  /**
   * Si el trazado proviene de una descripción digitalizada y no de un
   * shape GTFS verificado. Bubble-up desde `BusRoute.digitized`.
   */
  digitized?: boolean;
}

export interface MapCenter {
  lat: number;
  lng: number;
}

export interface Terminal {
  id: string;
  osmId: number;
  name: string;
  lat: number;
  lng: number;
  network?: string;
  operator?: string;
}

export interface Paradero {
  id: string;
  osmId?: number;
  source?: 'gtfs' | 'osm';
  sourceId?: string;
  name?: string;
  lat: number;
  lng: number;
  operator?: string;
  shelter?: boolean;
  ref?: string;
}

/**
 * Coverage grid cell: paradero-density measurement for a 300 × 300 m square
 * of metro area. `[lat, lng, distanceToNearestParaderoMeters]`. Used by the
 * "Distancia al paradero" layer.
 */
export type CoverageCell = [number, number, number];

/**
 * Per-route schedule: 7 buckets keyed by day of week (0=Monday, ..., 6=Sunday).
 * Each bucket is a flat list of trips, each encoded as
 * `[startMinutesFromMidnight, durationMinutes]`. Used by the simulated-vehicles
 * layer to project where a bus *should* be right now according to its
 * scheduled trip; not real GPS.
 */
export type ScheduledTrip = [number, number];

/** De qué sale una micro estimada: lo medido en su sentido, el programa corregido por la red o el programa. */
export type EstimateBasis = 'measured' | 'corrected' | 'program';
export type RouteSchedule = [
  ScheduledTrip[],
  ScheduledTrip[],
  ScheduledTrip[],
  ScheduledTrip[],
  ScheduledTrip[],
  ScheduledTrip[],
  ScheduledTrip[],
];

export type SimulationSourceKind = 'gtfs' | 'official' | 'operator' | 'community' | 'estimated';
export type SimulationConfidence = 'official' | 'operator' | 'community' | 'estimated';

export interface SimulatedVehicle {
  /** Stable id tied to `routeId|tripStartMin` so React keys/animations are stable per trip. */
  id: string;
  /** Internal schedule/pattern id. For GTFS this is equal to `routeId`. */
  scheduleId: string;
  routeId: string;
  directionLabel?: string;
  /** 0..1 fraction along the polyline. */
  progress: number;
  lat: number;
  lng: number;
  /** Bearing in degrees, 0=N, 90=E. */
  bearing: number;
  /** Minutes since the trip's scheduled start. */
  elapsedMin: number;
  /** Total scheduled minutes for this trip. */
  durationMin: number;
  /** Scheduled departure as minutes from midnight (for display). */
  startMin: number;
  sourceKind: SimulationSourceKind;
  confidence: SimulationConfidence;
  /**
   * Con qué sale (src/lib/measured-departures.ts): `measured`, con el
   * intervalo y la duración que midió el GPS en ese sentido; `corrected`, con
   * el programa corregido por lo que mide el GPS en la red; sin él, el
   * programa o el itinerario tal cual.
   */
  estimate?: EstimateBasis;
  sourceLabel?: string;
  sourceUrl?: string;
}

export interface BusRoute {
  id: string;
  osmId?: number;
  source?: 'gtfs' | 'osm';
  sourceId?: string;
  ref: string;
  name: string;
  operator?: string;
  network?: string;
  colour?: string;
  path: LatLngTuple[];
  /** Ordered paradero ids matched or loaded for this route at build time. */
  stopIds: string[];
  /**
   * Sentidos del recorrido según el GTFS oficial (direction_id). `path` y
   * `stopIds` de la ruta repiten el primero (el 0 cuando existe).
   */
  directions?: BusRouteDirection[];
  /** Tramos con viajes en curso por día, calculados desde stop_times. */
  serviceSpans?: ServiceSpans;
  /**
   * Marca rutas cuyo trazado fue digitalizado manualmente desde una
   * descripción oficial — no es un shape GTFS ni una relación route=bus
   * verificada. La UI usa esto para añadir una nota explícita
   * "Trazado aproximado, no oficial" en la sheet de detalle.
   */
  digitized?: boolean;
}

/** Un sentido de un recorrido GTFS. */
export interface BusRouteDirection {
  /** Sentido: 0 = ida ("I" en Transapp) y 1 = regreso ("R"). */
  directionId: 0 | 1;
  /** Letrero del sentido: "<operador> <variante> - <destino>", como el de la DTPR. */
  headsign: string;
  /** Código que muestra la micro en ese sentido (ej. "10P"), sacado del headsign. */
  variant?: string;
  /** Destino corto del headsign (ej. "Leonera"). */
  destination?: string;
  path: LatLngTuple[];
  /** Paraderos del sentido, en orden (los del GTFS de Transapp). */
  stopIds: string[];
  /**
   * Solo en los sentidos sin programa de la DTPR (las líneas nuevas de 2026):
   * a qué horas sale de su cabecera cada día (0 = lunes), del GTFS de
   * Transapp. No dice cada cuánto: el visor no les inventa salidas.
   */
  serviceWindows?: ServiceSpans;
}

export type PoiCategory = 'hospital' | 'university' | 'college' | 'mall';

export interface Poi {
  id: string;
  osmId: number;
  osmType: 'node' | 'way';
  name: string;
  category: PoiCategory;
  lat: number;
  lng: number;
}

export interface AirQualityStation {
  id: string;
  name: string;
  comuna: string;
  operator: string;
  lat: number;
  lng: number;
  pm25: number | null;
  pm10: number | null;
}

export type FlyToTarget =
  | { kind: 'bounds'; path: LatLngTuple[] }
  /** Punto que queda al centro de la parte del mapa que no tapa la ficha. */
  | { kind: 'point'; lat: number; lng: number; zoom?: number }
  /** Encuadre exacto (centro del mapa entero): volver a uno guardado. */
  | { kind: 'view'; lat: number; lng: number; zoom: number };

export interface FlyToToken {
  key: number;
  target: FlyToTarget;
}

export type Theme = 'light' | 'dark';
