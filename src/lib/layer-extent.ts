// Capas de pocas cosas lejos unas de otras (corredores a Florida y Yumbel,
// buses rurales, tramos futuros): al encenderlas con el mapa en la ciudad no
// se ve ninguna y parece que la capa no hizo nada. Aquí, cuántas quedan
// enteras fuera de la vista y el encuadre de todas, con los datos curados
// (sin esperar el chunk de los trazados).

import { FUTURE_PROJECTS } from '@/data/future-projects';
import { corridorBounds, INTERURBAN_CORRIDORS } from '@/data/interurban-corridors';
import { ruralServiceBounds, RURAL_SERVICES } from '@/data/rural-services';
import type { MapBounds } from '@/lib/map-viewport';
import type { LatLngTuple } from '@/types/transport';

export type SparseLayer = 'corridors' | 'rural' | 'future';

export const SPARSE_LAYERS: readonly SparseLayer[] = ['corridors', 'rural', 'future'];

/** Cómo se cuentan sus elementos: uno, varios. */
const NOUNS: Record<SparseLayer, [string, string]> = {
  corridors: ['corredor', 'corredores'],
  rural: ['servicio rural', 'servicios rurales'],
  future: ['tramo futuro', 'tramos futuros'],
};

/** Los puntos de cada elemento de la capa (salida, paso y llegada; localidades; encuadre del proyecto). */
function itemsOf(layer: SparseLayer): LatLngTuple[][] {
  switch (layer) {
    case 'corridors':
      return INTERURBAN_CORRIDORS.map(corridorBounds);
    case 'rural':
      return RURAL_SERVICES.map(ruralServiceBounds);
    case 'future':
      return FUTURE_PROJECTS.map((p) => [...p.bounds]);
  }
}

/** El rectángulo de los puntos se cruza con la vista: algo del elemento se ve. */
function touchesView(points: readonly LatLngTuple[], [[south, west], [north, east]]: MapBounds): boolean {
  const lats = points.map((p) => p[0]);
  const lngs = points.map((p) => p[1]);
  return Math.min(...lats) <= north && Math.max(...lats) >= south && Math.min(...lngs) <= east && Math.max(...lngs) >= west;
}

export interface OutOfView {
  /** «2 corredores fuera de la vista». */
  text: string;
  /** Puntos de todos los elementos de la capa, para encuadrarlos. */
  path: LatLngTuple[];
}

/** Los elementos de la capa que no tocan la vista, o null si todos se ven. */
export function outOfView(layer: SparseLayer, view: MapBounds): OutOfView | null {
  const items = itemsOf(layer).filter((points) => points.length > 0);
  const hidden = items.filter((points) => !touchesView(points, view)).length;
  if (hidden === 0) return null;
  const [one, many] = NOUNS[layer];
  return { text: `${hidden} ${hidden === 1 ? one : many} fuera de la vista`, path: items.flat() };
}
