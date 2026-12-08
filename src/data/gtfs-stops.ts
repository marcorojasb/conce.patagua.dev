// Los paraderos del GTFS para la interfaz: los de gtfs-stops.generated.ts con
// el nombre arreglado de forma (tidyStopName: mayúsculas, «esq.», tildes de
// una lista y erratas comprobadas; cambia unos 1.500 de 2.208). La descarga
// de datos y la calidad de datos leen el generado tal cual, con el nombre de
// la fuente.
//
// Las dos «Parada ficticia» del GTFS son paraderos de verdad con el nombre
// mal puesto (micros paran ahí según el recorrido y el horario): llevan un
// nombre elegido a mano en STOP_NAME_BY_ID.

import { GTFS_STOPS as SOURCE_STOPS } from '@/data/gtfs-stops.generated';
import { tidyStopName } from '@/lib/stop-name';
import type { Paradero } from '@/types/transport';

/** Nombres por id, para los que el GTFS trae como «Parada ficticia». */
export const STOP_NAME_BY_ID: Readonly<Record<string, string>> = {
  // Ruta de la Madera entre Los Pinares y El Madrigal: solo la 201 hacia
  // Concepción. OSM marca un paradero sin nombre a menos de 60 m.
  'gtfs-stop-20306': 'Ruta de la Madera (hacia Concepción)',
  // Maipú en la Plaza Acevedo, junto al museo: el sentido hacia Collao y
  // Nonguén (22 recorridos y la 302/304) de «Museo Historia Natural» (35203).
  'gtfs-stop-20554367': 'Museo Historia Natural',
};

export const GTFS_STOPS: Paradero[] = SOURCE_STOPS.map((stop) => {
  if (!stop.name) return stop;
  const name = STOP_NAME_BY_ID[stop.id] ?? tidyStopName(stop.name);
  return name === stop.name ? stop : { ...stop, name };
});
