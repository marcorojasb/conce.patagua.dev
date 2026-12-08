// Los paraderos del GTFS para la interfaz: los de gtfs-stops.generated.ts con
// el nombre arreglado de forma (tidyStopName: mayúsculas, «esq.», tildes de
// una lista y erratas comprobadas; cambia unos 1.500 de 2.208). La descarga
// de datos y la calidad de datos leen el generado tal cual, con el nombre de
// la fuente.

import { GTFS_STOPS as SOURCE_STOPS } from '@/data/gtfs-stops.generated';
import { tidyStopName } from '@/lib/stop-name';
import type { Paradero } from '@/types/transport';

export const GTFS_STOPS: Paradero[] = SOURCE_STOPS.map((stop) => {
  if (!stop.name) return stop;
  const name = tidyStopName(stop.name);
  return name === stop.name ? stop : { ...stop, name };
});
