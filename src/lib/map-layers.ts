// Registro de las capas del mapa: una entrada por capa con su nombre, qué
// muestra, de dónde sale el dato, su parámetro en la URL y su grupo en el
// panel Capas. Lo leen la URL (view-state.ts), el panel Capas, la leyenda
// (orden y títulos), el estado de carga (use-map-layer-statuses.ts) y las
// herramientas que nombran capas (Exportar, Fondo de pantalla). El dibujo de
// cada capa sigue en su componente (conce-map.tsx). Sin Leaflet ni datos
// pesados: lo importa también la URL, que es pura.
//
// Una capa nueva: su clave en MapLayersState (ui-contracts.ts), su entrada
// aquí y en un grupo, y su componente en conce-map.tsx.

// Rutas relativas con extensión: view-state.ts lo importa y los smokes lo corren con Node.
import type { LoadableLayer, MapLayerControlProps, MapLayersState } from '@/types/ui-contracts';

export type MapLayerKey = Exclude<keyof MapLayersState, 'coverageThreshold'>;
export type MapLayerGroupId = 'transport' | 'street' | 'access' | 'places';
export type LayerCounts = MapLayerControlProps['counts'];

export interface MapLayerDef {
  key: MapLayerKey;
  /** `?<param>=1` en la URL (`=0` si viene encendida y se apaga). No cambiarlo: hay enlaces compartidos con él. */
  param: string;
  /** Encendida al abrir el visor sin nada en la URL. */
  onByDefault?: true;
  /** Nombre en el panel Capas (y nombre accesible de su interruptor). */
  label: string;
  /** Qué muestra, en una línea. */
  detail: string | ((counts: LayerCounts) => string);
  /** De dónde sale el dato y cada cuánto se renueva, si no es fijo. */
  source: string;
  /** Título de su bloque en la leyenda, si no es el nombre. */
  legendTitle?: string;
  /** Baja su dato al prenderla: el panel muestra carga, error y Reintentar. */
  load?: LoadableLayer | 'airQuality';
  /** Lo que dice la fila mientras carga. */
  loadingText?: string;
}

export interface MapLayerGroup {
  id: MapLayerGroupId;
  title: string;
  layers: readonly MapLayerKey[];
}

const count = (n: number) => n.toLocaleString('es-CL');

const DEFS: Record<MapLayerKey, Omit<MapLayerDef, 'key'>> = {
  paraderos: {
    param: 'paraderos',
    label: 'Paraderos',
    // Aparecen desde zoom 14 (paraderos-layer.tsx); el número no le dice nada a quien usa el mapa.
    detail: (c) => `${count(c.paraderos)} con llegadas en vivo; se ven al acercar el mapa`,
    source: 'GTFS de Transapp',
    onByDefault: true,
  },
  terminals: {
    param: 'terminales',
    label: 'Terminales',
    detail: (c) => `${count(c.terminals)} terminales de buses y el aeropuerto`,
    source: 'OpenStreetMap',
  },
  corridors: {
    param: 'corredores',
    label: 'Corredores interurbanos',
    detail: 'Buses privados a Florida y Yumbel, trazado aproximado',
    source: 'wiki del visor y OpenStreetMap',
    load: 'corridors',
    loadingText: 'Cargando trazados…',
  },
  rural: {
    param: 'rurales',
    label: 'Buses rurales subsidiados',
    detail: '7 servicios licitados, trazado aproximado',
    source: 'licitaciones de la DTPR',
    load: 'rural',
    loadingText: 'Cargando trazados…',
  },
  future: {
    param: 'futuros',
    label: 'Tramos futuros',
    detail: 'Proyectos con respaldo oficial, aún sin construir',
    source: 'fuentes en cada ficha',
    load: 'future',
    loadingText: 'Cargando trazados…',
  },
  speeds: {
    param: 'velocidad',
    label: 'Velocidad de las micros',
    detail: 'Km/h por tramo en la última hora',
    source: 'GPS, medición propia',
    load: 'speeds',
    loadingText: 'Cargando velocidades…',
  },
  traffic: {
    param: 'trafico',
    label: 'Tráfico',
    // Desde el zoom TRAFFIC_MIN_MAP_ZOOM (traffic-tiles.ts), dicho sin el número.
    detail: 'Calles más lentas que lo normal; se ven al acercar el mapa',
    source: 'TomTom, cada 5 min',
    legendTitle: 'Tráfico (TomTom)',
  },
  airQuality: {
    param: 'aire',
    label: 'Calidad del aire',
    detail: 'PM2,5 por estación',
    source: 'SINCA, cada hora',
    legendTitle: 'Calidad del aire (PM2,5, µg/m³)',
    load: 'airQuality',
    loadingText: 'Cargando estaciones…',
  },
  coverage: {
    param: 'cobertura',
    label: 'Distancia al paradero',
    detail: 'Caminando por calles y veredas, no en línea recta',
    source: 'OpenStreetMap y GTFS',
    load: 'coverage',
    loadingText: 'Cargando grilla…',
  },
  recharge: {
    param: 'recarga',
    label: 'Recarga BusApp',
    detail: 'Dónde comprar y cargar la tarjeta',
    source: 'mibusapp.cl, cada noche',
    load: 'recharge',
    loadingText: 'Cargando puntos de recarga…',
  },
  cycleways: {
    param: 'ciclovias',
    label: 'Ciclovías',
    detail: 'Segregadas, ciclobandas y compartidas',
    source: 'OpenStreetMap',
    load: 'cycleways',
    loadingText: 'Cargando trazados…',
  },
  health: {
    param: 'salud',
    label: 'Salud',
    detail: 'Hospitales, urgencias (SAPU y SAR) y CESFAM',
    source: 'Minsal',
    load: 'health',
    loadingText: 'Cargando establecimientos…',
  },
  pois: {
    param: 'pois',
    label: 'Centros de atracción',
    detail: (c) => `${count(c.pois)} hospitales, universidades y malls`,
    source: 'OpenStreetMap',
  },
  schools: {
    param: 'educacion',
    label: 'Educación',
    detail: 'Colegios con su matrícula, jardines y universidades',
    source: 'Mineduc y OpenStreetMap',
    load: 'schools',
    loadingText: 'Cargando establecimientos…',
  },
  greenspace: {
    param: 'verdes',
    label: 'Áreas verdes',
    detail: 'Parques, plazas y reservas',
    source: 'OpenStreetMap',
    load: 'greenspace',
    loadingText: 'Cargando polígonos…',
  },
};

/** Grupos del panel Capas, en orden; cada capa está en uno solo. */
export const MAP_LAYER_GROUPS: readonly MapLayerGroup[] = [
  { id: 'transport', title: 'Transporte', layers: ['paraderos', 'terminals', 'corridors', 'rural', 'future'] },
  { id: 'street', title: 'Ahora en la calle', layers: ['speeds', 'traffic', 'airQuality'] },
  { id: 'access', title: 'Acceso', layers: ['coverage', 'recharge', 'cycleways'] },
  { id: 'places', title: 'Destinos', layers: ['health', 'schools', 'pois', 'greenspace'] },
];

/** Todas las capas en el orden del panel (también el de la URL y la leyenda). */
export const MAP_LAYERS: readonly MapLayerDef[] = MAP_LAYER_GROUPS.flatMap((group) =>
  group.layers.map((key) => ({ key, ...DEFS[key] })),
);

export const MAP_LAYER_BY_KEY: Readonly<Record<MapLayerKey, MapLayerDef>> = Object.fromEntries(
  MAP_LAYERS.map((layer) => [layer.key, layer]),
) as Record<MapLayerKey, MapLayerDef>;

/** Capas que bajan su dato al prenderlas, con su propio estado de carga. */
export const LOADABLE_LAYERS: readonly LoadableLayer[] = MAP_LAYERS.flatMap((layer) =>
  layer.load && layer.load !== 'airQuality' ? [layer.load] : [],
);

export function layerDetail(layer: MapLayerDef, counts: LayerCounts): string {
  return typeof layer.detail === 'function' ? layer.detail(counts) : layer.detail;
}

/** Cuántas capas hay prendidas (el número del botón Capas). */
export function enabledLayerCount(layers: MapLayersState): number {
  return MAP_LAYERS.filter((layer) => layers[layer.key]).length;
}

/** Las de `onByDefault` encendidas (Paraderos) y el resto apagadas, con el umbral de la distancia al paradero de siempre. */
export const DEFAULT_LAYERS: MapLayersState = {
  ...(Object.fromEntries(MAP_LAYERS.map((layer) => [layer.key, layer.onByDefault === true])) as Record<MapLayerKey, boolean>),
  coverageThreshold: 'all',
};
