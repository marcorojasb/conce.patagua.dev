// La lista abierta de ferias libres que el visor publica en cada despliegue,
// `conce.patagua.dev/data/ferias.json` (la escribe scripts/build-ferias-json.ts
// en dist/data/ dentro de `npm run build`, nunca en el repo): las ferias de
// src/data/ferias.generated.ts tal cual, cada una con los paraderos que le
// quedan cerca. La baja el recolector (conce-velocidad) una vez al día para
// preguntar más seguido por los paraderos junto a las ferias de hoy, y sirve a
// cualquiera, con sus fuentes. Puro: ferias, fuente y paraderos entran como
// argumentos.

import type { Feria } from '@/data/ferias.generated';
import { FERIA_POINT_NEAR_M, feriaMeters } from '@/lib/ferias';

/** Cambia si cambia la forma del archivo. */
export const FERIAS_JSON_VERSION = 1;
/** Dónde queda en el sitio. */
export const FERIAS_JSON_PATH = '/data/ferias.json';
/**
 * Hasta cuántos metros de la feria van sus paraderos: el radio del visor sin
 * tramo (FERIA_POINT_NEAR_M), que también cubre el de con tramo; quien lo lea
 * elige su propio radio dentro de este.
 */
export const FERIAS_JSON_STOPS_M = FERIA_POINT_NEAR_M;

/** Los paraderos del visor llevan este prefijo; el archivo va con el stop_id del GTFS. */
const GTFS_STOP_PREFIX = 'gtfs-stop-';

export interface FeriaJson extends Feria {
  /** [stop_id del GTFS, metros a su tramo de calle o, sin tramo, a su punto], del más cercano. */
  stops: Array<[string, number]>;
}

export interface FeriasJson {
  version: typeof FERIAS_JSON_VERSION;
  /** Cómo se lee, para quien lo abra sin conocer el visor. */
  about: string;
  source: {
    name: string;
    page: string;
    /** La actualización que dice ODEPA («agosto 2025»). */
    updated: string;
    /** Cuándo el visor leyó a ODEPA. */
    fetchedAt: string;
    streets: string;
    stops: string;
  };
  stopsWithinM: number;
  ferias: FeriaJson[];
}

interface StopPoint {
  id: string;
  lat: number;
  lng: number;
}

/** Los paraderos a `maxM` o menos de la feria, del más cercano: [stop_id del GTFS, metros enteros]. */
export function feriaStops(
  feria: Pick<Feria, 'lat' | 'lng' | 'path'>,
  stops: readonly StopPoint[],
  maxM: number = FERIAS_JSON_STOPS_M,
): Array<[string, number]> {
  const near: Array<[string, number]> = [];
  for (const stop of stops) {
    if (!stop.id.startsWith(GTFS_STOP_PREFIX)) continue;
    const meters = feriaMeters([stop.lat, stop.lng], feria);
    if (meters <= maxM) near.push([stop.id.slice(GTFS_STOP_PREFIX.length), Math.round(meters)]);
  }
  return near.sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]));
}

/** El archivo entero: la fuente, cómo se lee y cada feria con sus paraderos. */
export function feriasJson(
  ferias: readonly Feria[],
  source: { page: string; updated: string; fetchedAt: string },
  stops: readonly StopPoint[],
): FeriasJson {
  return {
    version: FERIAS_JSON_VERSION,
    about:
      'Ferias libres del Gran Concepción con los paraderos de micro cercanos. days: 0 = lunes … 6 = domingo, ' +
      'hora de Chile (vacío si ODEPA no dice qué día); monthWeek: la semana del mes (1 = días 1 a 7) si no es de ' +
      'cada semana; opens y closes: minutos desde las 00:00 (null si ODEPA no da el horario); onStreet: en la calle; ' +
      'path: el tramo de calle que ocupa, [lat, lng] de esquina a esquina (null si no se ubicó); stops: [stop_id del ' +
      'GTFS, metros al tramo o, sin tramo, al punto], hasta stopsWithinM, del más cercano.',
    source: {
      name: 'ODEPA, Localizador Nacional de Ferias Libres',
      page: source.page,
      updated: source.updated,
      fetchedAt: source.fetchedAt,
      streets: '© OpenStreetMap contributors (ODbL)',
      stops: 'GTFS del Gran Concepción (conce.patagua.dev)',
    },
    stopsWithinM: FERIAS_JSON_STOPS_M,
    ferias: ferias.map((feria) => ({ ...feria, stops: feriaStops(feria, stops) })),
  };
}
