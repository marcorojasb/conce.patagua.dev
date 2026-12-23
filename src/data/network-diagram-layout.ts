// Trazado del plano esquemático de la red (/wiki/plano-red-gran-concepcion):
// dónde va cada lugar clave y cada estación en una grilla, con tramos solo a
// 0, 45 y 90 grados. Esto es lo dibujado a mano; qué tramos se dibujan y
// cuántos recorridos urbanos lleva cada uno sale del GTFS
// (scripts/build-network-diagram.ts → network-diagram.generated.ts).
//
// Coordenadas `xy` en unidades de grilla (DIAGRAM_UNIT puntos). `at` y
// `radius` son el lugar real: un recorrido cuyo trazado pasa a menos de
// `radius` metros de `at` pasa por ese lugar. La costa y el río son
// referencias, también a 45 grados, no un mapa.

import type { BiobioBridgeId } from './biobio-bridges.ts';
import type { DiagramPlace } from '@/lib/network-diagram-edges';

/** Afiche A2 vertical (420 × 594 mm) en puntos. */
export const DIAGRAM_SIZE = { width: 1190, height: 1684 } as const;
export const DIAGRAM_UNIT = 14;
/** Franja del título arriba y de la fuente abajo, en unidades: el mapa va entre las dos. */
export const TOP = 10;
export const BOTTOM = 111;
/** Esquina de arriba a la izquierda de la leyenda, en tierra al este de Hualqui. */
export const LEGEND: GridPoint = [62.5, 68];
/** Insignias L1 y L2 sobre la línea, lejos de las estaciones. */
export const BIOTREN_BADGES: ReadonlyArray<{ line: 'L1' | 'L2'; xy: GridPoint }> = [
  { line: 'L1', xy: [30, 31] },
  { line: 'L1', xy: [39, 68] },
  { line: 'L2', xy: [17, 81] },
];

export type GridPoint = readonly [number, number];
export type LabelSide = 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'nw';

export interface DiagramNodeLayout extends DiagramPlace {
  name: string;
  xy: GridPoint;
  label: LabelSide;
  /** Corrimiento del rótulo, en unidades, cuando el lado solo no alcanza. */
  labelOffset?: GridPoint;
  /**
   * Lado del rótulo en el plano de un solo medio, si no es `label`: ahí el
   * lugar se nombra solo (en la red lo nombra su estación) y lo que lo rodea
   * cambia.
   */
  labelIn?: Partial<Record<'biotren' | 'urbanos' | 'interurbanos', LabelSide>>;
  /** Rótulo suelto en este punto (centrado), lejos de los tramos que salen del lugar. */
  labelAt?: GridPoint;
  /** Cruce sin rótulo ni disco: solo junta tramos. */
  junction?: boolean;
  /**
   * Lugar que se dibuja como un área (el centro de Concepción): un rectángulo
   * con su nombre adentro, en vez de un disco. Cada tramo llega por `ports`
   * (clave: el otro lugar), un punto adentro del rectángulo donde ese tramo
   * entra de verdad (o una estación del Biotrén, por su nombre); el
   * rectángulo tapa la punta. `streets`: nombres de las calles de sus
   * bordes, escritos por dentro (centro de la línea base).
   */
  area?: {
    rect: readonly [number, number, number, number];
    ports: Readonly<Record<string, GridPoint>>;
    streets: ReadonlyArray<{ text: string; xy: GridPoint }>;
  };
}

export const DIAGRAM_NODES: DiagramNodeLayout[] = [
  // Concepción
  // El centro es un damero: no un punto. Se dibuja como el rectángulo entre
  // Los Carrera, Prat, Chacabuco y Paicaví (girado como todo el plano, que
  // lleva la línea del tren en vertical), con cada corredor entrando por
  // donde entra de verdad: 21 de Mayo por Prat al poniente, junto a la
  // estación del Biotrén; Paicaví, el camino a Penco y Collao por
  // la esquina de Paicaví con Los Carrera; Llacolén y Pedro de Valdivia por
  // el sur poniente.
  {
    id: 'centro',
    name: 'Concepción\ncentro',
    at: [-36.827, -73.0505],
    radius: 550,
    xy: [46, 61.4],
    label: 's',
    labelAt: [46, 61.1],
    area: {
      rect: [40.5, 56.8, 51.5, 65],
      ports: {
        'lorenzo-arenas': [42, 58],
        trebol: [50, 58],
        aeropuerto: [50, 58],
        'camino-penco': [50, 58],
        collao: [50, 58],
        'san-pedro': [41, 64],
        chiguayante: [41.5, 64],
        // La estación del Biotrén, al poniente de Prat.
        Concepción: [42, 61],
      },
      // Entre la entrada de 21 de Mayo y la de Paicaví.
      streets: [{ text: 'Los Carrera', xy: [45.5, 59.2] }],
    },
  },
  // Lorenzo Arenas y Hualpén quedan al poniente de la línea del tren, como
  // las calles por donde pasan las micros (Colón en Hualpén, 21 de Mayo).
  { id: 'lorenzo-arenas', name: 'Lorenzo\nArenas', at: [-36.8093, -73.0722], radius: 300, xy: [28, 49], label: 'e' },
  { id: 'colon-hualpen', name: 'Hualpén', at: [-36.7905, -73.0876], radius: 350, xy: [24, 45], label: 's' },
  { id: 'collao', name: 'Collao', at: [-36.818, -73.025], radius: 350, xy: [60, 58], label: 'n' },
  { id: 'camino-penco', name: 'Camino a Penco', at: [-36.793, -73.0252], radius: 350, xy: [56, 52], label: 'e', junction: true },
  { id: 'nonguen', name: 'Nonguén', at: [-36.84, -73.012], radius: 500, xy: [63, 65], label: 'e' },
  { id: 'palomares', name: 'Palomares', at: [-36.82, -72.99], radius: 700, xy: [68, 58], label: 'e' },
  // Autopista: el Trébol (paraderos por la Autopista y por Jorge Alessandri)
  // queda al norte del centro, por Paicaví, y el aeropuerto al norte del
  // Trébol, junto a la bahía: las micros llegan a la rotonda de su acceso.
  { id: 'trebol', name: 'Mall Plaza\nTrébol', at: [-36.7909, -73.0663], radius: 450, xy: [42, 45], label: 'se' },
  { id: 'aeropuerto', name: 'Aeropuerto\nCarriel Sur', at: [-36.779, -73.059], radius: 350, xy: [46, 41], label: 'n' },
  // Talcahuano y Hualpén
  { id: 'condores', name: 'Los Cóndores', at: [-36.761, -73.0905], radius: 400, xy: [33, 40], label: 'e', labelIn: { urbanos: 'nw' } },
  { id: 'higueras', name: 'Higueras', at: [-36.741, -73.099], radius: 400, xy: [33, 36], label: 'e' },
  { id: 'talcahuano', name: 'Talcahuano', at: [-36.716, -73.113], radius: 500, xy: [33, 29], label: 'e' },
  { id: 'san-vicente', name: 'San Vicente', at: [-36.721, -73.135], radius: 600, xy: [24, 27], label: 'n' },
  { id: 'tumbes', name: 'Caleta\nTumbes', at: [-36.64, -73.1], radius: 900, xy: [33, 15], label: 'w' },
  { id: 'hualpencillo', name: 'Hualpencillo', at: [-36.782, -73.111], radius: 500, xy: [19, 45], label: 'n' },
  { id: 'lenga', name: 'Caleta\nLenga', at: [-36.767, -73.17], radius: 700, xy: [11, 45], label: 'n' },
  // Penco y Tomé
  { id: 'penco', name: 'Penco', at: [-36.74, -72.993], radius: 600, xy: [62, 46], label: 'se' },
  { id: 'lirquen', name: 'Lirquén', at: [-36.714, -72.977], radius: 600, xy: [66, 42], label: 'e' },
  { id: 'tome', name: 'Tomé', at: [-36.62, -72.957], radius: 900, xy: [66, 26], label: 'e' },
  { id: 'dichato', name: 'Dichato', at: [-36.5545, -72.9397], radius: 900, xy: [66, 15], label: 'e' },
  // Chiguayante y Hualqui
  // Pedro de Valdivia va pegada a la línea del tren por el oriente y la cruza
  // en Chiguayante: de ahí a La Leonera las micros van entre la línea y el río.
  { id: 'chiguayante', name: 'Chiguayante', at: [-36.917, -73.0285], radius: 500, xy: [37, 77], label: 'e', labelIn: { urbanos: 'se' } },
  { id: 'leonera', name: 'La Leonera', at: [-36.95, -73.013], radius: 500, xy: [37, 85], label: 'e', labelIn: { urbanos: 'ne' } },
  { id: 'hualqui', name: 'Hualqui', at: [-36.974, -72.933], radius: 800, xy: [53, 90], label: 'e' },
  // San Pedro de la Paz
  { id: 'san-pedro', name: 'San Pedro\nde la Paz', at: [-36.8392, -73.0905], radius: 350, xy: [29, 64], label: 's', labelAt: [26.4, 67] },
  { id: 'diagonal', name: 'Diagonal Bío-Bío', at: [-36.837, -73.117], radius: 400, xy: [22, 64], label: 's', labelIn: { urbanos: 'n', interurbanos: 'w' } },
  { id: 'michaihue', name: 'Michaihue', at: [-36.844, -73.142], radius: 600, xy: [9, 64], label: 'n' },
  { id: 'san-pedro-costa', name: 'San Pedro\nde la Costa', at: [-36.856, -73.13], radius: 500, xy: [20, 71], label: 'se' },
  // Ruta 160
  { id: 'lomas-coloradas', name: 'Lomas Coloradas', at: [-36.882, -73.139], radius: 600, xy: [20, 75.5], label: 'e', labelIn: { interurbanos: 'w' } },
  { id: 'coronel', name: 'Coronel', at: [-37.025, -73.15], radius: 1200, xy: [20, 98.5], label: 'e' },
  { id: 'lota', name: 'Lota', at: [-37.088, -73.16], radius: 1200, xy: [20, 106], label: 'w' },
  // Camino a Santa Juana: el 201 va por la Ruta de la Madera, por la orilla
  // poniente y sur del Biobío, y para en Patagual, a la orilla frente a Hualqui.
  { id: 'patagual', name: 'Patagual', at: [-37.0093, -72.9878], radius: 400, xy: [48, 98], label: 'w' },
  { id: 'santa-juana', name: 'Santa Juana', at: [-37.174, -72.938], radius: 1500, xy: [48, 105], label: 'w' },
];

/**
 * Tramos de micros urbanas con menos recorridos que esto no se dibujan: el
 * plano muestra los corredores. Los de EXTRA_EDGES sí, porque llegan a un
 * lugar que si no quedaría suelto.
 */
export const MIN_CORRIDOR_ROUTES = 4;
export const EXTRA_EDGES: readonly string[] = ['talcahuano|tumbes', 'hualpencillo|lenga'];

/**
 * Quiebres de un tramo, de su primer lugar al segundo en el orden de la clave
 * (edgeKey: alfabético). Sin quiebres, el tramo va recto si puede o con un
 * solo quiebre: primero en diagonal y después recto.
 */
export const EDGE_BENDS: Record<string, readonly GridPoint[]> = {
  'condores|trebol': [[37, 40]],
  'centro|trebol': [[42, 50]],
  'collao|nonguen': [[63, 61]],
  'colon-hualpen|lorenzo-arenas': [[28, 45]],
  // Sube con las de Hualpén y cruza la línea del tren entre UTF Santa María y
  // Lorenzo Arenas, por debajo del rótulo de UTF.
  'lorenzo-arenas|trebol': [[28, 46], [41, 46]],
  'colon-hualpen|condores': [[26, 45], [29, 42], [31, 42]],
  // 21 de Mayo va entre la línea del tren y el río, y cruza la línea recién
  // antes de la estación Concepción para entrar al centro por Prat.
  'centro|lorenzo-arenas': [[35, 58], [28, 51]],
  'hualpencillo|lorenzo-arenas': [[19, 47], [21, 49]],
  'diagonal|san-pedro-costa': [[22, 69]],
  'michaihue|san-pedro-costa': [[9, 69], [11, 71]],
  'centro|chiguayante': [[41.5, 72.5]],
  'hualqui|leonera': [[42, 90]],
  'lorenzo-arenas|san-pedro': [[25, 52], [25, 64]],
  'diagonal|lorenzo-arenas': [[25, 64], [25, 52]],
  'patagual|san-pedro': [[48, 95], [47, 94], [33, 94], [31, 92], [31, 66]],
  'san-vicente|talcahuano': [[31, 27]],
};

/**
 * Lugares por donde los interurbanos pasan de largo. En la calle, los que van
 * a San Pedro y a Lota suben por 21 de Mayo hasta la rotonda junto a Lorenzo
 * Arenas y vuelven a bajar al puente Juan Pablo II: dibujados hasta el disco,
 * hacían una punta. Entre el primero y el último de `places` (en ese orden o
 * al revés) el interurbano va por `points`, sin tocar los del medio.
 */
export const INTERURBAN_BYPASSES: ReadonlyArray<{ places: readonly string[]; points: readonly GridPoint[] }> = [
  {
    places: ['centro', 'lorenzo-arenas', 'san-pedro'],
    points: [[42, 58], [35, 58], [28, 51], [26, 51], [25, 52], [25, 64], [29, 64]],
  },
  {
    places: ['centro', 'lorenzo-arenas', 'diagonal'],
    points: [[42, 58], [35, 58], [28, 51], [26, 51], [25, 52], [25, 64], [22, 64]],
  },
];

export interface BiotrenStationLayout {
  xy: GridPoint;
  label: LabelSide;
}

/** Estaciones por nombre (el de biotren.generated.ts). Concepción es de las dos líneas. */
export const BIOTREN_STATIONS: Record<string, BiotrenStationLayout> = {
  'Mercado de Talcahuano': { xy: [30, 29], label: 'w' },
  'El Arenal': { xy: [30, 33], label: 'w' },
  Higueras: { xy: [30, 36], label: 'w' },
  'Los Cóndores': { xy: [30, 40], label: 'w' },
  'UTF Santa María': { xy: [30, 44], label: 'e' },
  'Lorenzo Arenas': { xy: [30, 49], label: 'e' },
  Concepción: { xy: [39, 61], label: 'ne' },
  Chiguayante: { xy: [39, 77], label: 'e' },
  'Pedro Medina': { xy: [39, 79.5], label: 'e' },
  Manquimávida: { xy: [39, 82], label: 'e' },
  'La Leonera': { xy: [39, 85], label: 'ne' },
  Hualqui: { xy: [53, 88], label: 'e' },
  'Juan Pablo II': { xy: [29, 61], label: 'n' },
  'Diagonal Bío-Bío': { xy: [22, 61], label: 'nw' },
  Alborada: { xy: [17, 66.5], label: 'w' },
  'Costa Mar': { xy: [17, 69], label: 'w' },
  'El Parque': { xy: [17, 72.5], label: 'w' },
  'Lomas Coloradas': { xy: [17, 75.5], label: 'w' },
  'Cardenal Raúl Silva Henríquez': { xy: [17, 79], label: 'w' },
  'Hito Galvarino': { xy: [17, 83], label: 'w' },
  'Los Canelos': { xy: [17, 86.5], label: 'w' },
  Huinca: { xy: [17, 89.5], label: 'w' },
  'Cristo Redentor': { xy: [17, 92.5], label: 'w' },
  'Laguna Quiñenco': { xy: [17, 95.5], label: 'w' },
  Coronel: { xy: [17, 98.5], label: 'w' },
};

/** Rótulo de una estación en varias líneas. */
export const STATION_LABEL_TEXT: Record<string, string> = {
  'Cardenal Raúl Silva Henríquez': 'Cardenal Raúl\nSilva Henríquez',
  'Juan Pablo II': 'Juan\nPablo II',
  'Lorenzo Arenas': 'Lorenzo\nArenas',
  'Mercado de Talcahuano': 'Mercado de\nTalcahuano',
  'UTF Santa María': 'UTF\nSanta María',
};

/** Quiebres de cada línea del Biotrén entre dos estaciones seguidas (clave «A>B» en el orden de la línea). */
export const BIOTREN_BENDS: Record<string, readonly GridPoint[]> = {
  'Lorenzo Arenas>Concepción': [[30, 51], [39, 60]],
  'La Leonera>Hualqui': [[42, 88]],
  'Diagonal Bío-Bío>Alborada': [[21, 61], [17, 65]],
};

/** Combinaciones: un lugar clave junto a una estación, unidos por un trazo corto. */
export const INTERCHANGES: ReadonlyArray<{ node: string; station: string }> = [
  { node: 'lorenzo-arenas', station: 'Lorenzo Arenas' },
  { node: 'centro', station: 'Concepción' },
  { node: 'condores', station: 'Los Cóndores' },
  { node: 'higueras', station: 'Higueras' },
  { node: 'talcahuano', station: 'Mercado de Talcahuano' },
  { node: 'chiguayante', station: 'Chiguayante' },
  { node: 'leonera', station: 'La Leonera' },
  { node: 'hualqui', station: 'Hualqui' },
  { node: 'san-pedro', station: 'Juan Pablo II' },
  { node: 'diagonal', station: 'Diagonal Bío-Bío' },
  { node: 'lomas-coloradas', station: 'Lomas Coloradas' },
  { node: 'coronel', station: 'Coronel' },
];

export interface WaterLayout {
  /** Mar y bahías: polígonos. */
  sea: ReadonlyArray<readonly GridPoint[]>;
  /** Río Biobío: línea central y ancho en unidades. */
  river: { line: readonly GridPoint[]; width: number };
  labels: ReadonlyArray<{ text: string; xy: GridPoint; rotate?: number }>;
  /** Los puentes sobre el Biobío, de la desembocadura hacia arriba. */
  bridges: readonly BridgeLayout[];
}

export interface BridgeLayout {
  /** El puente (biobio-bridges.ts): nombre y quiénes lo cruzan, contados con el GTFS al armar el plano. */
  id: BiobioBridgeId;
  /** Centro del cruce, sobre el eje del río. */
  xy: GridPoint;
  /** Cómo corre el río en el cruce: el tablero va de orilla a orilla, atravesado. */
  river: 'h' | 'v';
  /** Centro del número, en el agua al lado del cruce (no encima de las líneas que lo cruzan). */
  marker: GridPoint;
}

export const WATER: WaterLayout = {
  sea: [
    // Océano Pacífico, bahía de San Vicente y golfo de Arauco, de la península de Tumbes a Lota.
    [
      [0, 10],
      [25, 10],
      [25, 25],
      [22, 28],
      [10, 40],
      [7, 43],
      [7, 89],
      [12, 94],
      [12, 111],
      [0, 111],
    ],
    // Bahía de Concepción.
    [
      [36, 10],
      [64, 10],
      [64, 39],
      [60, 43],
      [56, 43],
      [50, 37],
      [38, 37],
      [36, 35],
    ],
  ],
  river: {
    // Codos a 45°: el de arriba deja lugar a 21 de Mayo entre el río y la L1.
    line: [
      [50, 111],
      [50, 94],
      [48, 92],
      [35, 92],
      [33, 90],
      [33, 60],
      [30, 57],
      [7, 57],
    ],
    width: 2,
  },
  labels: [
    { text: 'Océano Pacífico', xy: [3.5, 75], rotate: -90 },
    { text: 'Bahía de\nConcepción', xy: [49.5, 18] },
    { text: 'Bahía de\nSan Vicente', xy: [10, 31] },
    { text: 'Golfo de\nArauco', xy: [6, 102] },
    { text: 'Río Biobío', xy: [33, 84], rotate: -90 },
  ],
  // Cada cruce va donde el plano dibuja ese cruce (los interurbanos por el
  // Juan Pablo II, la L2 por el ferroviario, las micros urbanas del centro a
  // San Pedro por Llacolén), en el orden real del río; quiénes cruzan cada
  // uno lo cuenta el build con los trazados del GTFS (bridge-crossings.ts).
  bridges: [
    { id: 'industrial', xy: [15, 57], river: 'h', marker: [13.6, 57] },
    { id: 'juan-pablo-ii', xy: [25, 57], river: 'h', marker: [23.4, 57] },
    { id: 'ferroviario', xy: [33, 61], river: 'v', marker: [33, 62.25] },
    { id: 'llacolen', xy: [33, 64], river: 'v', marker: [33, 65.5] },
    { id: 'bicentenario', xy: [33, 69], river: 'v', marker: [33, 70.4] },
  ],
};

/**
 * Referencias de la ciudad que no son lugares clave (no se mide qué micros
 * pasan): rótulos en cursiva gris, sin disco. `anchor` como en SVG; sin él,
 * centrado.
 */
export const LANDMARKS: ReadonlyArray<{ text: string; xy: GridPoint; anchor?: 'start' | 'middle'; near?: string }> = [
  // El terminal de buses interurbanos queda en Collao, junto al estadio.
  // Junto a Collao: en el plano del Biotrén, sin micros, no va.
  { text: 'Terminal de buses', xy: [62.4, 56.3], anchor: 'start', near: 'collao' },
  { text: 'Universidad de\nConcepción', xy: [56.6, 64.6] },
  { text: 'Península\nde Tumbes', xy: [29.5, 19] },
  { text: 'Península\nde Hualpén', xy: [13.5, 50.5] },
];

/** Clave de los puentes: su título va a la altura del primero de la leyenda, entre la L1 y la leyenda. */
export const BRIDGE_KEY: GridPoint = [50.3, 68];

/** Flecha del norte, en el mar (centro de la flecha). */
export const NORTH_ARROW: GridPoint = [4, 15];

/**
 * Nombres de calles y rutas sobre un tramo (clave de edgeKey), a la altura `t`
 * de su segmento más largo; a la izquierda del sentido de lectura, o a la
 * derecha con `right`.
 */
export const STREET_LABELS: ReadonlyArray<{ edge: string; text: string; t?: number; right?: boolean }> = [
  // Del lado del oriente: al poniente está la L1, pegada.
  { edge: 'centro|chiguayante', text: 'Pedro de Valdivia', t: 0.77 },
  { edge: 'patagual|san-pedro', text: 'Ruta de la Madera', t: 0.5, right: true },
  { edge: 'higueras|talcahuano', text: 'Colón', t: 0.5 },
  { edge: 'condores|trebol', text: 'Autopista', t: 0.33 },
  { edge: 'centro|trebol', text: 'Paicaví', t: 0.5 },
  { edge: 'centro|lorenzo-arenas', text: '21 de Mayo', t: 0.74, right: true },
  { edge: 'camino-penco|penco', text: 'Camino a Penco', t: 0.72 },
  { edge: 'coronel|lomas-coloradas', text: 'Ruta 160', t: 0.5 },
];
