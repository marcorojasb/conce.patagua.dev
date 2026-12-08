// Los paraderos del GTFS para la interfaz: los de gtfs-stops.generated.ts con
// el nombre arreglado de forma (tidyStopName: mayúsculas, «esq.», tildes de
// una lista y erratas comprobadas; cambia unos 1.500 de 2.208). La descarga
// de datos y la calidad de datos leen el generado tal cual, con el nombre de
// la fuente.
//
// Las dos «Parada ficticia» del GTFS: la del museo es un paradero de verdad
// con el nombre mal puesto (lleva uno elegido a mano en STOP_NAME_BY_ID); la
// de la Ruta de la Madera ya no existe (RETIRED_STOP_IDS).

import { GTFS_STOPS as SOURCE_STOPS } from '@/data/gtfs-stops.generated';
import { tidyStopName } from '@/lib/stop-name';
import type { Paradero } from '@/types/transport';

/**
 * Paraderos que el GTFS todavía trae pero ya no existen: no se muestran en el
 * mapa, el buscador ni la lista de paraderos de la línea. La 20306 («Ruta de
 * la Madera - Parada ficticia 1», solo la 201 hacia Concepción) era de una
 * población que ya no está y no tiene paradero (Holanda, 8-12-2026).
 */
export const RETIRED_STOP_IDS: ReadonlySet<string> = new Set(['gtfs-stop-20306']);

/** Nombres por id, para los que el GTFS trae con un nombre que no sirve. */
export const STOP_NAME_BY_ID: Readonly<Record<string, string>> = {
  // Maipú en la Plaza Acevedo, junto al museo: el sentido hacia Collao y
  // Nonguén (22 recorridos y la 302/304) de «Museo Historia Natural» (35203).
  'gtfs-stop-20554367': 'Museo Historia Natural',
};

export const GTFS_STOPS: Paradero[] = SOURCE_STOPS.filter((stop) => !RETIRED_STOP_IDS.has(stop.id)).map((stop) => {
  if (!stop.name) return stop;
  const name = STOP_NAME_BY_ID[stop.id] ?? tidyStopName(stop.name);
  return name === stop.name ? stop : { ...stop, name };
});
