// Trazado a mano del plano esquemático de los buses rurales subsidiados
// (src/brand/rural-diagram.ts): dónde va cada localidad, la costa, el río y
// la leyenda, en la misma grilla del plano de la red (unidades de 14 puntos,
// afiche A2 de 85 × 120). Qué localidades une cada servicio y en qué orden
// sale de las bases de licitación (src/data/rural-services.ts): acá solo va
// el dibujo. El plano no es a escala: las localidades conservan su posición
// relativa (norte arriba, la costa al poniente, el Biobío entre Hualqui y
// Santa Juana), pero los caseríos juntos se separan para que se lean, y las
// que las bases nombran sin ubicación en OpenStreetMap van en su orden entre
// las vecinas.

import type { GridPoint, LabelSide } from './network-diagram-layout.ts';

export interface RuralNodeLayout {
  /** Clave de RURAL_PLACES. */
  id: string;
  xy: GridPoint;
  label: LabelSide;
  /** El nombre con saltos de línea, si no cabe en una. */
  name?: string;
  /** Ciudad o pueblo cabecera: disco grande y nombre en negrita. */
  town?: boolean;
  /** Distancia del rótulo al disco, en puntos, si no es la de siempre (un nudo con muchos tramos). */
  gap?: number;
}

export const RURAL_DIAGRAM_NODES: RuralNodeLayout[] = [
  // Península de Hualpén y Talcahuano (CTR0222).
  { id: 'talcahuano', xy: [22, 17], label: 'e', town: true },
  { id: 'hualpen', xy: [22, 29], label: 'e', town: true },
  { id: 'caleta-chome', xy: [5, 29], label: 'n', name: 'Caleta\nChome' },
  { id: 'las-escaleras', xy: [8, 29], label: 's', name: 'Las\nEscaleras' },
  { id: 'lomas-de-hualpen', xy: [11, 29], label: 'n', name: 'Lomas de\nHualpén' },
  { id: 'hualpen-penuelas', xy: [14, 29], label: 's', name: 'Hualpén\nPeñuelas' },
  { id: 'santa-eloisa', xy: [17, 29], label: 'n', name: 'Santa\nEloísa' },
  { id: 'gualpen', xy: [19.5, 29], label: 's' },

  // Concepción a Florida por la ruta 148 (CTR0345: la ruta 2, nocturna, y la vuelta de la ruta 1).
  { id: 'concepcion', xy: [24, 38], label: 'w', town: true },
  { id: 'el-triangulo', xy: [27.5, 38], label: 's', name: 'El\nTriángulo' },
  { id: 'san-valentin', xy: [31, 38], label: 'n', name: 'San\nValentín' },
  { id: 'el-laurel', xy: [34.5, 38], label: 's', name: 'El\nLaurel' },
  { id: 'san-ignacio', xy: [38, 38], label: 'n', name: 'San\nIgnacio' },
  { id: 'santa-pilar', xy: [41.5, 38], label: 's', name: 'Santa\nPilar' },
  { id: 'constanza', xy: [45, 38], label: 'n' },
  { id: 'puente-seis', xy: [48.5, 38], label: 's', name: 'Puente\nSeis' },
  { id: 'villamavida', xy: [54.5, 38], label: 's' },
  { id: 'puente-siete', xy: [60, 38], label: 's', name: 'Puente\nSiete' },
  { id: 'san-miguel', xy: [64, 38], label: 'n', name: 'San\nMiguel' },
  { id: 'campo-lindo', xy: [68, 38], label: 's', name: 'Campo\nLindo' },
  { id: 'el-sauco', xy: [72.5, 38], label: 'n', name: 'El\nSauco' },
  { id: 'florida', xy: [78, 38], label: 's', town: true },

  // La vuelta de Puente Seis por Roa (CTR0345, ruta 1).
  { id: 'ponen', xy: [48.5, 33], label: 'w' },
  { id: 'nueva-esperanza', xy: [52.5, 29], label: 'nw', name: 'Nueva\nEsperanza' },
  { id: 'bodega', xy: [57, 29], label: 'n' },
  { id: 'roa', xy: [52.5, 24], label: 'w' },

  // Rahuil Alto a Florida (CTA0691).
  { id: 'rahuil-alto', xy: [75, 13], label: 'e', name: 'Rahuil\nAlto' },
  { id: 'granerillo', xy: [75, 19], label: 'e' },
  { id: 'trecacura', xy: [58, 24], label: 'n' },
  { id: 'manco', xy: [64, 24], label: 'n' },
  { id: 'panquehua', xy: [67.5, 27.5], label: 'ne' },
  { id: 'el-naranjo', xy: [71, 31], label: 'ne', name: 'El\nNaranjo' },
  { id: 'las-lajuelas', xy: [74.5, 34.5], label: 'ne', name: 'Las\nLajuelas' },

  // Hualqui a Talcamávida por la orilla oriente del Biobío (CTR0201).
  { id: 'hualqui', xy: [41, 47], label: 'e', town: true },
  { id: 'quilacoya', xy: [41, 52], label: 'e' },
  { id: 'unihue', xy: [41, 57], label: 'e' },
  { id: 'chanco', xy: [41, 61.5], label: 'e' },
  { id: 'talcamavida', xy: [41, 66], label: 'e' },

  // Lota y Coronel a Santa Juana por El Patagual (CTR0402).
  { id: 'lota', xy: [13, 62], label: 'e', town: true },
  { id: 'coronel', xy: [13, 52], label: 'n', town: true },
  { id: 'quetra', xy: [18, 52], label: 's' },
  { id: 'san-ricardo', xy: [22, 52], label: 'n', name: 'San\nRicardo' },
  { id: 'santa-rosa', xy: [26, 52], label: 's', name: 'Santa\nRosa' },
  { id: 'el-patagual', xy: [29.5, 52], label: 'n', name: 'El\nPatagual' },
  { id: 'pileo', xy: [33, 52], label: 'ne' },
  { id: 'colcura', xy: [33, 58], label: 'w' },
  { id: 'santa-juana', xy: [33, 72], label: 'w', town: true },

  // Santa Juana a Bajo La Huerta, por la orilla sur del Biobío (CTR0237).
  { id: 'tanahullin', xy: [43, 76], label: 's' },
  { id: 'el-venado', xy: [46, 73], label: 'n', name: 'El\nVenado' },
  { id: 'torre-dorada', xy: [52, 73], label: 'n', name: 'Torre\nDorada' },
  { id: 'curamavida', xy: [55, 76], label: 's' },
  { id: 'balseadero', xy: [60, 73], label: 'n' },
  { id: 'bajo-la-huerta', xy: [65, 76], label: 'e', name: 'Bajo La\nHuerta' },

  // Santa Juana a Espigado y los circuitos de Colico (CTR0238). Lo Martínez es
  // el nudo: llegan las rutas 1 a 3 por Curalí, las 4 a 6 directo desde Paso
  // Largo y salen los circuitos.
  { id: 'paso-largo', xy: [33, 77], label: 'e', name: 'Paso\nLargo' },
  { id: 'curali', xy: [30, 80], label: 'w' },
  { id: 'lo-martinez', xy: [33, 86], label: 'w', gap: 20 },
  { id: 'chacay', xy: [29, 90], label: 'nw' },
  { id: 'la-generala', xy: [25, 94], label: 'nw' },
  { id: 'espigado', xy: [21, 98], label: 'nw' },
  { id: 'los-cruceros', xy: [17, 102], label: 'w', name: 'Los\nCruceros' },
  { id: 'alto-cabrera', xy: [21, 103], label: 'e', name: 'Alto\nCabrera' },
  { id: 'paso-hondo', xy: [41, 82], label: 'nw', name: 'Paso\nHondo' },
  { id: 'tres-rosas', xy: [45, 82], label: 'e' },
  { id: 'colico-bajo', xy: [45, 86], label: 'e' },
  { id: 'colico-alto', xy: [45, 90], label: 'ne' },
  { id: 'palihue', xy: [53, 86], label: 'e' },
  { id: 'las-corrientes', xy: [53, 95], label: 'e', name: 'Las\nCorrientes' },
];

/**
 * Codos de un tramo entre dos localidades, del primero al segundo en orden
 * alfabético. Sin codos, el tramo va en diagonal y después recto.
 */
export const RURAL_EDGE_BENDS: Record<string, readonly GridPoint[]> = {
  'granerillo|roa': [[57.5, 19]],
  'bodega|puente-siete': [[60, 32]],
  'santa-juana|tanahullin': [[37, 76]],
  'balseadero|curamavida': [[58, 73]],
  'bajo-la-huerta|balseadero': [[62, 73]],
  'curali|lo-martinez': [[30, 83]],
  'lo-martinez|paso-hondo': [[37, 82]],
  'palihue|paso-hondo': [[53, 82], [51, 80], [43, 80]],
  'colico-alto|lo-martinez': [[37, 90]],
  'colico-alto|las-corrientes': [[50, 95]],
  'las-corrientes|lo-martinez': [[49, 99], [37, 99], [33, 95]],
};

export interface RuralWaterLayout {
  sea: ReadonlyArray<readonly GridPoint[]>;
  river: { line: readonly GridPoint[]; width: number };
  labels: ReadonlyArray<{ text: string; xy: GridPoint; rotate?: number }>;
}

export const RURAL_WATER: RuralWaterLayout = {
  sea: [
    // Océano Pacífico, bahía de San Vicente y golfo de Arauco.
    [
      [0, 10],
      [18, 10],
      [18, 22],
      [15, 25],
      [3, 25],
      [3, 42],
      [10, 42],
      [10, 64],
      [0, 74],
    ],
    // Bahía de Concepción.
    [
      [26, 10],
      [46, 10],
      [46, 26],
      [42, 30],
      [28, 30],
      [26, 28],
    ],
  ],
  river: {
    line: [
      [10, 43],
      [29, 43],
      [36.5, 50.5],
      [36.5, 65],
      [42.5, 71],
      [85, 71],
    ],
    width: 1.4,
  },
  labels: [
    { text: 'Bahía de\nConcepción', xy: [36, 18] },
    { text: 'Bahía de\nSan Vicente', xy: [9, 16] },
    { text: 'Golfo de\nArauco', xy: [5, 52] },
    { text: 'Río Biobío', xy: [36.5, 58], rotate: -90 },
  ],
};

/** Insignia del código de cada servicio, junto a una de sus cabeceras. */
export const RURAL_BADGES: Record<string, GridPoint> = {
  CTR0222: [4, 34.5],
  CTR0345: [16, 41],
  CTA0691: [77, 9],
  CTR0201: [42, 68.5],
  CTR0402: [15, 65],
  CTR0237: [67, 79],
  CTR0238: [24, 106],
};

/** Esquina de arriba a la izquierda de la leyenda. */
export const RURAL_LEGEND: GridPoint = [50, 44];

export const RURAL_NORTH_ARROW: GridPoint = [80, 106];
