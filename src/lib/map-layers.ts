// Registro de las capas del mapa: una entrada por capa con su nombre, qué
// muestra, su parámetro en la URL y su grupo en el panel Capas. De dónde sale
// cada dato lo dice Fuentes de datos (data-sources-sheet.tsx), no cada fila. Lo leen la URL (view-state.ts), el panel Capas, la leyenda
// (orden y títulos), el estado de carga (use-map-layer-statuses.ts) y las
// herramientas que nombran capas (Exportar, Fondo de pantalla). El dibujo de
// cada capa sigue en su componente (conce-map.tsx). Sin Leaflet ni datos
// pesados: lo importa también la URL, que es pura.
//
// Una capa nueva: su clave en MapLayersState (ui-contracts.ts), su entrada
// aquí y en un grupo, y su componente en conce-map.tsx.

// Rutas relativas con extensión: view-state.ts lo importa y los smokes lo corren con Node.
import type { LoadableLayer, MapLayersState } from '@/types/ui-contracts';

export type MapLayerKey = Exclude<keyof MapLayersState, 'coverageThreshold'>;
export type MapLayerGroupId = 'transport' | 'street' | 'access' | 'places';

export interface MapLayerDef {
  key: MapLayerKey;
  /** `?<param>=1` en la URL (`=0` si viene encendida y se apaga). No cambiarlo: hay enlaces compartidos con él. */
  param: string;
  /** Encendida al abrir el visor sin nada en la URL. */
  onByDefault?: true;
  /** Nombre en el panel Capas (y nombre accesible de su interruptor). */
  label: string;
  /** Qué muestra, en un renglón corto: sin la fuente ni cómo se calcula. */
  detail: string;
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

const DEFS: Record<MapLayerKey, Omit<MapLayerDef, 'key'>> = {
  paraderos: {
    param: 'paraderos',
    label: 'Paraderos',
    // Aparecen desde zoom 14 (paraderos-layer.tsx): es lo que hay que saber si no se ven.
    detail: 'Se ven al acercar el mapa',
    onByDefault: true,
  },
  terminals: {
    param: 'terminales',
    label: 'Terminales',
    detail: 'Terminales de buses y aeropuerto',
  },
  corridors: {
    param: 'corredores',
    label: 'Corredores interurbanos',
    detail: 'Buses privados a Florida y Yumbel',
    load: 'corridors',
    loadingText: 'Cargando trazados…',
  },
  rural: {
    param: 'rurales',
    label: 'Buses rurales subsidiados',
    detail: 'Servicios licitados de la provincia',
    load: 'rural',
    loadingText: 'Cargando trazados…',
  },
  future: {
    param: 'futuros',
    label: 'Tramos futuros',
    detail: 'Proyectos aún sin construir',
    load: 'future',
    loadingText: 'Cargando trazados…',
  },
  speeds: {
    param: 'velocidad',
    label: 'Velocidad de las micros',
    detail: 'Km/h por tramo en la última hora',
    load: 'speeds',
    loadingText: 'Cargando velocidades…',
  },
  traffic: {
    param: 'trafico',
    label: 'Tráfico',
    // El aviso de TomTom va en la atribución del mapa mientras la capa se ve (basemap-layer.tsx).
    detail: 'Calles más lentas que lo normal',
  },
  ferias: {
    param: 'ferias',
    label: 'Ferias libres',
    // Las de hoy van destacadas: lo dice la leyenda.
    detail: 'Dónde y qué días se ponen',
    load: 'ferias',
    loadingText: 'Cargando ferias…',
  },
  airQuality: {
    param: 'aire',
    label: 'Calidad del aire',
    detail: 'PM2,5 por estación',
    legendTitle: 'Calidad del aire · PM2,5 en µg/m³',
    load: 'airQuality',
    loadingText: 'Cargando estaciones…',
  },
  coverage: {
    param: 'cobertura',
    label: 'Distancia al paradero',
    detail: 'Caminando por calles y veredas',
    load: 'coverage',
    loadingText: 'Cargando grilla…',
  },
  recharge: {
    param: 'recarga',
    label: 'Recarga BusApp',
    detail: 'Dónde comprar y cargar la tarjeta',
    load: 'recharge',
    loadingText: 'Cargando puntos de recarga…',
  },
  cycleways: {
    param: 'ciclovias',
    label: 'Ciclovías',
    detail: 'Segregadas, ciclobandas y compartidas',
    load: 'cycleways',
    loadingText: 'Cargando trazados…',
  },
  health: {
    param: 'salud',
    label: 'Salud',
    detail: 'Hospitales, urgencias y CESFAM',
    load: 'health',
    loadingText: 'Cargando establecimientos…',
  },
  pois: {
    param: 'pois',
    label: 'Centros de atracción',
    detail: 'Hospitales, universidades y malls',
  },
  schools: {
    param: 'educacion',
    label: 'Educación',
    detail: 'Colegios, jardines y universidades',
    load: 'schools',
    loadingText: 'Cargando establecimientos…',
  },
  greenspace: {
    param: 'verdes',
    label: 'Áreas verdes',
    detail: 'Parques, plazas y reservas',
    load: 'greenspace',
    loadingText: 'Cargando polígonos…',
  },
};

/** Grupos del panel Capas, en orden; cada capa está en uno solo. */
export const MAP_LAYER_GROUPS: readonly MapLayerGroup[] = [
  { id: 'transport', title: 'Transporte', layers: ['paraderos', 'terminals', 'corridors', 'rural', 'future'] },
  { id: 'street', title: 'Ahora en la calle', layers: ['speeds', 'traffic', 'ferias', 'airQuality'] },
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

/** Cuántas capas hay prendidas (el número del botón Capas). */
export function enabledLayerCount(layers: MapLayersState): number {
  return MAP_LAYERS.filter((layer) => layers[layer.key]).length;
}

/** Las de `onByDefault` encendidas (Paraderos) y el resto apagadas, con el umbral de la distancia al paradero de siempre. */
export const DEFAULT_LAYERS: MapLayersState = {
  ...(Object.fromEntries(MAP_LAYERS.map((layer) => [layer.key, layer.onByDefault === true])) as Record<MapLayerKey, boolean>),
  coverageThreshold: 'all',
};
