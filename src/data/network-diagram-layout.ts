// Lugares del plano esquemático de la red (/wiki/plano-red-gran-concepcion)
// y piezas del afiche. Desde el 23-12-2026 el trazado no es a mano: el
// esqueleto de arterias y corredores, en una grilla de 8 direcciones, sale de
// scripts/diagram-layout/ (network-diagram-skeleton.generated.ts) y cada
// lugar clave es un nudo de ese esqueleto. Aquí queda solo dónde está cada
// lugar de verdad y cómo se llama; dónde va en el plano y de qué lado su
// rótulo lo decide el dibujo (src/brand/network-diagram.ts).
//
// `at` y `radius` son el lugar real (también los usa el plano sobre la ciudad,
// src/brand/network-map.ts); la puesta en el esqueleto usa `at`.

import type { DiagramPlace } from '@/lib/network-diagram-edges';

/** Afiche A2 vertical (420 × 594 mm) en puntos. */
export const DIAGRAM_SIZE = { width: 1190, height: 1684 } as const;
/** Lado de un cuadro de la grilla del esqueleto, en puntos. */
export const DIAGRAM_UNIT = 14;
/** La cabecera ocupa hasta esta fila de la grilla; el pie empieza en BOTTOM. */
export const TOP = 10;
export const BOTTOM = 111;

export type GridPoint = readonly [number, number];
export type LabelSide = 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'nw';

export interface DiagramPlaceLayout extends DiagramPlace {
  name: string;
  /** Cruce sin rótulo ni disco: solo junta tramos. */
  junction?: boolean;
}

// Cada lugar es donde las micros pasan o terminan de verdad: los que no son
// ciudades llevan el nombre con que las líneas anuncian su destino («Boca
// Sur», «Candelaria», «Km 10»…). Un interurbano termina en el lugar más cerca
// de su punta (network-diagram-data.ts).
export const DIAGRAM_NODES: DiagramPlaceLayout[] = [
  // Concepción
  // El centro es un damero, no un punto: su borde real (Los Carrera, Prat,
  // Chacabuco y Paicaví, `outline`) se dibuja como un área, con cada esquina
  // en el punto del esqueleto más cerca de ella.
  {
    id: 'centro',
    name: 'Concepción\ncentro',
    at: [-36.827, -73.0505],
    radius: 80,
    outline: [
      [-36.82688, -73.06075],
      [-36.8197, -73.0444],
      [-36.8268, -73.0399],
      [-36.834, -73.0562],
    ],
  },

  { id: 'lorenzo-arenas', name: 'Lorenzo\nArenas', at: [-36.8093, -73.0722], radius: 300 },
  { id: 'colon-hualpen', name: 'Hualpén', at: [-36.7905, -73.0876], radius: 350 },
  // Barrio Norte: donde terminan la 63 y el 201.
  { id: 'barrio-norte', name: 'Barrio\nNorte', at: [-36.8052, -73.039], radius: 400 },
  { id: 'santa-sabina', name: 'Santa\nSabina', at: [-36.7946, -73.0456], radius: 500 },
  { id: 'collao', name: 'Collao', at: [-36.818, -73.025], radius: 350 },
  { id: 'camino-penco', name: 'Camino a Penco', at: [-36.793, -73.0252], radius: 350, junction: true },
  { id: 'los-fresnos', name: 'Los Fresnos', at: [-36.8276, -73.0087], radius: 450 },
  { id: 'nonguen', name: 'Nonguén', at: [-36.84, -73.012], radius: 500 },
  { id: 'palomares', name: 'Palomares', at: [-36.82, -72.99], radius: 700 },
  // Ruta 148, en la villa Juan Riquelme: la 70 lo anuncia como «Km 10».
  { id: 'km-10', name: 'Km 10', at: [-36.8004, -72.9597], radius: 600 },
  // El Trébol tiene paraderos por la Autopista y por Jorge Alessandri; al
  // aeropuerto las micros llegan a la rotonda de su acceso.
  { id: 'trebol', name: 'Mall Plaza\nTrébol', at: [-36.7909, -73.0663], radius: 450 },
  { id: 'aeropuerto', name: 'Aeropuerto\nCarriel Sur', at: [-36.779, -73.059], radius: 350 },
  // Talcahuano y Hualpén. En el hospital terminan las 30.
  { id: 'condores', name: 'Los Cóndores', at: [-36.761, -73.0905], radius: 400 },
  { id: 'higueras', name: 'Higueras', at: [-36.741, -73.099], radius: 400 },
  { id: 'hospital-higueras', name: 'Hospital Las Higueras', at: [-36.7362, -73.1113], radius: 500 },
  { id: 'talcahuano', name: 'Talcahuano', at: [-36.716, -73.113], radius: 500 },
  { id: 'san-vicente', name: 'San Vicente', at: [-36.721, -73.135], radius: 600 },
  { id: 'tumbes', name: 'Caleta\nTumbes', at: [-36.64, -73.1], radius: 900 },
  { id: 'parque-empresarial', name: 'Parque\nEmpresarial', at: [-36.7684, -73.114], radius: 450 },
  { id: 'hualpencillo', name: 'Hualpencillo', at: [-36.782, -73.111], radius: 500 },
  { id: 'lenga', name: 'Caleta\nLenga', at: [-36.767, -73.17], radius: 700 },
  // Penco y Tomé
  { id: 'penco', name: 'Penco', at: [-36.74, -72.993], radius: 600 },
  // Cerro Verde Alto, en el cerro: donde termina la 17, no la carretera de abajo.
  { id: 'cerro-verde', name: 'Cerro Verde', at: [-36.7247, -72.99], radius: 300 },
  { id: 'lirquen', name: 'Lirquén', at: [-36.714, -72.977], radius: 600 },
  { id: 'tome', name: 'Tomé', at: [-36.62, -72.957], radius: 900 },
  { id: 'dichato', name: 'Dichato', at: [-36.5545, -72.9397], radius: 900 },
  // Chiguayante y Hualqui
  { id: 'lonco', name: 'Lonco', at: [-36.8658, -73.033], radius: 500 },
  { id: 'chiguayante', name: 'Chiguayante', at: [-36.917, -73.0285], radius: 500 },
  { id: 'leonera', name: 'La Leonera', at: [-36.95, -73.013], radius: 500 },
  { id: 'hualqui', name: 'Hualqui', at: [-36.974, -72.933], radius: 800 },
  // San Pedro de la Paz
  { id: 'san-pedro', name: 'San Pedro\nde la Paz', at: [-36.8392, -73.0905], radius: 350 },
  { id: 'diagonal', name: 'Diagonal Bío-Bío', at: [-36.837, -73.117], radius: 400 },
  { id: 'candelaria', name: 'Candelaria', at: [-36.826, -73.128], radius: 600 },
  { id: 'boca-sur', name: 'Boca Sur', at: [-36.8286, -73.1475], radius: 500 },
  { id: 'michaihue', name: 'Michaihue', at: [-36.844, -73.142], radius: 600 },
  { id: 'san-pedro-costa', name: 'San Pedro\nde la Costa', at: [-36.856, -73.13], radius: 500 },
  // Ruta 160
  { id: 'lomas-coloradas', name: 'Lomas Coloradas', at: [-36.882, -73.139], radius: 600 },
  { id: 'coronel', name: 'Coronel', at: [-37.025, -73.15], radius: 1200 },
  { id: 'lota', name: 'Lota', at: [-37.088, -73.16], radius: 1200 },
  // Camino a Santa Juana: el 201 para en Patagual, a la orilla frente a Hualqui.
  { id: 'patagual', name: 'Patagual', at: [-37.0093, -72.9878], radius: 400 },
  { id: 'santa-juana', name: 'Santa Juana', at: [-37.174, -72.938], radius: 1500 },
];

/** Ciudades: su rótulo va más grande. */
export const CITY_IDS: ReadonlySet<string> = new Set(['centro', 'talcahuano', 'colon-hualpen', 'penco', 'tome', 'chiguayante', 'hualqui', 'san-pedro', 'coronel', 'lota', 'santa-juana']);

/**
 * Nombres del agua, donde están de verdad: el dibujo los lleva al plano con
 * el mismo estiramiento que el esqueleto y los corre si pisan algo.
 */
export const WATER_LABELS: ReadonlyArray<{ text: string; at: readonly [number, number]; rotate?: number }> = [
  { text: 'Bahía de\nConcepción', at: [-36.67, -73.03] },
  { text: 'Bahía de\nSan Vicente', at: [-36.73, -73.17] },
  { text: 'Golfo de\nArauco', at: [-37.03, -73.25] },
  { text: 'Océano Pacífico', at: [-36.88, -73.24], rotate: -90 },
];

/**
 * Referencias de la ciudad que no son lugares clave (no se mide qué micros
 * pasan): rótulos en cursiva gris, sin disco, donde están de verdad. `near`:
 * solo en los planos que dibujan ese lugar.
 */
export const LANDMARKS: ReadonlyArray<{ text: string; at: readonly [number, number]; near?: string }> = [
  // El terminal de buses interurbanos queda en Collao, junto al estadio.
  { text: 'Terminal\nde buses', at: [-36.8125, -73.0275], near: 'collao' },
  { text: 'Universidad de\nConcepción', at: [-36.8295, -73.0365] },
  { text: 'Península\nde Tumbes', at: [-36.67, -73.105] },
  { text: 'Península\nde Hualpén', at: [-36.795, -73.165] },
];

/** Rótulo de una estación en varias líneas. */
export const STATION_LABEL_TEXT: Record<string, string> = {
  'Cardenal Raúl Silva Henríquez': 'Cardenal Raúl\nSilva Henríquez',
  'Diagonal Bío-Bío': 'Diagonal\nBío-Bío',
  'Juan Pablo II': 'Juan\nPablo II',
  'Lorenzo Arenas': 'Lorenzo\nArenas',
  'Mercado de Talcahuano': 'Mercado de\nTalcahuano',
  'UTF Santa María': 'UTF\nSanta María',
};
