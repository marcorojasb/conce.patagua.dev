// Trazado del plano de la red sobre la ciudad (src/brand/network-map.ts): la
// versión geográfica del plano esquemático. Acá va lo elegido a mano: el
// pliego, la lupa, dónde va el rótulo de cada lugar, qué calles llevan nombre
// y dónde, y la leyenda. Los lugares clave, sus nombres y radios son los del
// plano esquemático (network-diagram-layout.ts); los corredores salen del
// GTFS (scripts/build-network-map.ts → network-map.generated.ts) y la costa,
// el río y las calles de OpenStreetMap.

import type { LatLng, MapLens } from '@/lib/network-map-flow';

/** Afiche A1 vertical (594 × 841 mm) en puntos: el doble de superficie que el esquemático. */
export const MAP_SIZE = { width: 1684, height: 2384 } as const;

/** Franja del título arriba y de la fuente abajo, en puntos: el mapa va entre las dos. */
export const MAP_TOP = 190;
export const MAP_BOTTOM = 2270;

export const MAP_LENS: MapLens = {
  center: [-36.827, -73.0505],
  r0Km: 5,
  ptPerKm: 72,
  origin: [680, 1100],
};

/**
 * El damero del centro, de la estación (Prat) a Paicaví y de Los Carrera a
 * Chacabuco: en el plano general es una sola mancha (las micros usan casi
 * todas sus calles) y el detalle va en el recuadro.
 */
export const CENTRO_ZONE: readonly LatLng[] = [
  [-36.8268, -73.0614],
  [-36.82, -73.0436],
  [-36.8271, -73.0391],
  [-36.8345, -73.0567],
];

/** Recuadro del centro: esquina de arriba a la izquierda y tamaño en puntos, centro y escala. */
export const CENTRO_INSET = {
  at: [1150, 780] as const,
  size: [500, 560] as const,
  center: [-36.8274, -73.0515] as LatLng,
  ptPerKm: 200,
};

/** Corredores en el recuadro: grilla y radio en puntos (ahí cada calle va aparte). */
export const CENTRO_FLOW_CELL = 3;
export const CENTRO_FLOW_RADIUS = 4;

/**
 * Calles del recuadro con nombre: nombre de OSM y un punto a mitad de cuadra
 * donde va el rótulo. Las paralelas a Los Carrera y las perpendiculares van
 * en cuadras distintas para que los rótulos no se crucen.
 */
export const CENTRO_STREET_LABELS: ReadonlyArray<{ road: string; text: string; near: LatLng }> = [
  { road: 'Avenida Los Carrera', text: 'Los Carrera', near: [-36.82356, -73.05245] },
  { road: 'Maipú', text: 'Maipú', near: [-36.82676, -73.05715] },
  { road: 'Freire', text: 'Freire', near: [-36.82693, -73.0545] },
  { road: 'Barros Arana', text: 'Barros Arana', near: [-36.82865, -73.05555] },
  { road: "O'Higgins", text: "O'Higgins", near: [-36.82498, -73.04358] },
  { road: 'San Martín', text: 'San Martín', near: [-36.82808, -73.048] },
  { road: 'Avenida Chacabuco', text: 'Chacabuco', near: [-36.83268, -73.05307] },
  { road: 'Avenida Arturo Prat', text: 'Prat', near: [-36.83253, -73.05718] },
  { road: 'Rengo', text: 'Rengo', near: [-36.83037, -73.05049] },
  { road: 'Castellón', text: 'Castellón', near: [-36.82383, -73.0483] },
  { road: 'Tucapel', text: 'Tucapel', near: [-36.82777, -73.04424] },
  { road: 'Orompello', text: 'Orompello', near: [-36.82222, -73.04613] },
  { road: 'Avenida Paicaví', text: 'Paicaví', near: [-36.8185, -73.045] },
  { road: 'Avenida Pedro de Valdivia', text: 'Pedro de Valdivia', near: [-36.8392, -73.0546] },
  { road: 'Costanera', text: 'Costanera', near: [-36.8335, -73.0625] },
];

/** Referencias del recuadro (sin disco), en su lugar real. */
export const CENTRO_LANDMARKS: ReadonlyArray<{ text: string; at: LatLng }> = [
  { text: 'Plaza de la\nIndependencia', at: [-36.8271, -73.0501] },
  { text: 'Universidad de\nConcepción', at: [-36.8306, -73.042] },
];

/** Corredores: grilla y radio en puntos (ver network-map-flow.ts). */
export const FLOW_CELL = 5;
export const FLOW_RADIUS = 7;

export type LabelSide = 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'nw';

/** Rótulo de cada lugar clave (id de DIAGRAM_NODES): lado preferido; si pisa algo se prueba otro. */
export const MAP_PLACE_LABELS: Record<string, { side: LabelSide; dx?: number; dy?: number; hidden?: boolean }> = {
  centro: { side: 'e' },
  'lorenzo-arenas': { side: 'e' },
  'colon-hualpen': { side: 'w' },
  collao: { side: 'n' },
  'camino-penco': { side: 'e', hidden: true },
  nonguen: { side: 'e' },
  palomares: { side: 'e' },
  trebol: { side: 'e' },
  aeropuerto: { side: 'n' },
  condores: { side: 'w' },
  higueras: { side: 'e' },
  talcahuano: { side: 'e' },
  'san-vicente': { side: 'w' },
  tumbes: { side: 'w' },
  hualpencillo: { side: 'w' },
  lenga: { side: 'n' },
  penco: { side: 'e' },
  lirquen: { side: 'w' },
  tome: { side: 'e' },
  dichato: { side: 'e' },
  chiguayante: { side: 'e' },
  leonera: { side: 'e' },
  hualqui: { side: 'e' },
  'san-pedro': { side: 's' },
  diagonal: { side: 'n' },
  michaihue: { side: 'w' },
  'san-pedro-costa': { side: 'e' },
  'lomas-coloradas': { side: 'w' },
  coronel: { side: 'w' },
  lota: { side: 'w' },
  patagual: { side: 'e' },
  'santa-juana': { side: 'e' },
};

/**
 * Calles con nombre en el plano general: el nombre de OSM
 * (network-map-roads.generated.ts), el rótulo y un punto cerca de donde va;
 * el rótulo sigue la calle ahí.
 */
export const MAP_STREET_LABELS: ReadonlyArray<{ road: string; text: string; near: LatLng }> = [
  { road: 'Avenida Paicaví', text: 'Paicaví', near: [-36.8135, -73.0565] },
  { road: 'Autopista Concepción - Talcahuano', text: 'Autopista', near: [-36.773, -73.083] },
  { road: 'Avenida Costanera', text: 'Costanera', near: [-36.812, -73.083] },
  { road: 'Avenida Pedro de Valdivia', text: 'Pedro de Valdivia', near: [-36.86, -73.05] },
  { road: 'Ruta 160', text: 'Ruta 160', near: [-36.93, -73.145] },
  { road: 'Avenida Jorge Alessandri', text: 'Jorge Alessandri', near: [-36.79, -73.072] },
  { road: 'Avenida Colón', text: 'Colón', near: [-36.755, -73.1] },
  { road: 'Avenida 21 de Mayo', text: '21 de Mayo', near: [-36.815, -73.066] },
  { road: 'Camino a Penco', text: 'Camino a Penco', near: [-36.775, -73.015] },
  { road: 'Ruta de la Madera', text: 'Ruta de la Madera', near: [-36.95, -73.04] },
  { road: 'Ruta Interportuaria', text: 'Interportuaria', near: [-36.76, -73.07] },
];

/** Los puentes sobre el Biobío, de la desembocadura hacia arriba (como el esquemático). */
export const MAP_BRIDGES: ReadonlyArray<{ name: string; crossing: string; at: LatLng }> = [
  { name: 'Industrial', crossing: 'abrió en 2025', at: [-36.8234, -73.1355] },
  { name: 'Juan Pablo II', crossing: '201, 302, 304 y la 23AQ', at: [-36.8239, -73.0919] },
  { name: 'Ferroviario', crossing: 'Biotrén L2', at: [-36.8318, -73.0765] },
  { name: 'Llacolén', crossing: '18 recorridos', at: [-36.8341, -73.0787] },
  { name: 'Bicentenario', crossing: '23CH y 24TR', at: [-36.8403, -73.0705] },
];

/** Referencias sin disco (en cursiva gris), en su lugar real. */
export const MAP_LANDMARKS: ReadonlyArray<{ text: string; at: LatLng }> = [
  { text: 'Terminal\nde buses', at: [-36.8158, -73.0275] },
  { text: 'Península\nde Tumbes', at: [-36.665, -73.09] },
  { text: 'Península\nde Hualpén', at: [-36.785, -73.15] },
];

/** Esquina de arriba a la izquierda de la leyenda, en puntos, en tierra al este. */
export const MAP_LEGEND: readonly [number, number] = [1174, 270];
/** Clave de los puentes, debajo del recuadro del centro. */
export const MAP_BRIDGE_KEY: readonly [number, number] = [1174, 1440];
