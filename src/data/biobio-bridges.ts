// Los cinco puentes sobre el Biobío entre Concepción y San Pedro de la Paz,
// de la desembocadura hacia arriba, como los numeran los dos planos de la red
// (src/brand/network-diagram.ts y src/brand/network-map.ts). Qué recorridos
// cruza cada uno no se escribe a mano: lo cuentan los builds de los planos con
// los trazados del GTFS y el eje de cada puente (src/lib/bridge-crossings.ts).
//
// El eje va de orilla a orilla por el tablero de la calzada en OpenStreetMap
// (la vía `bridge=*` que nombra `osm`, sus dos puntas). El ferroviario no
// lleva micros: lo cruza la L2 del Biotrén y eso se dice tal cual.

import type { BridgeAxis } from '@/lib/bridge-crossings';

export type BiobioBridgeId = 'industrial' | 'juan-pablo-ii' | 'ferroviario' | 'llacolen' | 'bicentenario';

export interface BiobioBridge {
  id: BiobioBridgeId;
  name: string;
  /** Vía del tablero en OpenStreetMap. */
  osm: string;
  /** De orilla a orilla (norte a sur), por donde cruzan las micros. Sin eje, no se cuentan recorridos. */
  axis?: BridgeAxis;
  /** Qué dice la clave si no lo cruza ningún recorrido de micro (o es de otro medio). */
  otherwise: string;
}

export const BIOBIO_BRIDGES: readonly BiobioBridge[] = [
  {
    id: 'industrial',
    name: 'Industrial',
    osm: 'way/675098117',
    axis: [
      [-36.8047, -73.1281],
      [-36.8262, -73.1354],
    ],
    // Abrió en septiembre de 2025; ningún recorrido del GTFS de Transapp lo cruza.
    otherwise: 'abrió en 2025, sin micros',
  },
  {
    id: 'juan-pablo-ii',
    name: 'Juan Pablo II',
    // Lleva el nombre de la avenida (Jorge Alessandri) en OpenStreetMap.
    osm: 'way/417042295',
    axis: [
      [-36.8159, -73.0841],
      [-36.8316, -73.0994],
    ],
    otherwise: 'sin micros',
  },
  // El Nuevo Puente Bío-Bío, de la vía férrea: sin micros.
  { id: 'ferroviario', name: 'Ferroviario', osm: 'way/1121718484', otherwise: 'Biotrén L2' },
  {
    id: 'llacolen',
    name: 'Llacolén',
    osm: 'way/565218153',
    axis: [
      [-36.8306, -73.0697],
      [-36.8376, -73.0877],
    ],
    otherwise: 'sin micros',
  },
  {
    id: 'bicentenario',
    name: 'Bicentenario',
    osm: 'way/675095656',
    axis: [
      [-36.8382, -73.0657],
      [-36.8427, -73.0755],
    ],
    otherwise: 'sin micros',
  },
];

export function biobioBridge(id: BiobioBridgeId): BiobioBridge {
  const bridge = BIOBIO_BRIDGES.find((b) => b.id === id);
  if (!bridge) throw new Error(`Puente desconocido: ${id}`);
  return bridge;
}
