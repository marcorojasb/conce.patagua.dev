// Los paraderos del GTFS para la interfaz: los de gtfs-stops.generated.ts con
// el nombre arreglado de forma (tidyStopName: mayúsculas, «esq.», tildes de
// una lista y erratas comprobadas; cambia unos 1.500 de 2.208). La descarga
// de datos y la calidad de datos leen el generado tal cual, con el nombre de
// la fuente.
//
// Las «Parada ficticia» del GTFS (dos: Ruta de la Madera y Museo) son puntos
// de paso del horario, no paraderos: no se muestran en el mapa, el buscador
// ni la lista de paraderos de la línea (revisión general, 8-12-2026).

import { GTFS_STOPS as SOURCE_STOPS } from '@/data/gtfs-stops.generated';
import { tidyStopName } from '@/lib/stop-name';
import type { Paradero } from '@/types/transport';

const isTimingPoint = (stop: Paradero) => /\bparada ficticia\b/i.test(stop.name ?? '');

export const GTFS_STOPS: Paradero[] = SOURCE_STOPS.filter((stop) => !isTimingPoint(stop)).map((stop) => {
  if (!stop.name) return stop;
  const name = tidyStopName(stop.name);
  return name === stop.name ? stop : { ...stop, name };
});
