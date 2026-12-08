// Nombres de servicio de la fuente en vivo para cada sentido de un recorrido
// del visor. La fuente nombra cada sentido por separado, como el letrero de la
// micro: las urbanas con la variante ("20A" es el 20VA de regreso, "02CY" el
// 02C-Y) y las interurbanas y el Biobús con el sentido pegado ("401I",
// "201AUR", "B02R"). En "11R" o "63I" la última letra es parte de la
// variante, no el sentido. El GTFS de Transapp usa los mismos nombres.
//
// Imports relativos con extensión: scripts/sync-gtfs-official.ts carga este
// archivo con Node, sin el alias "@/", para casar los recorridos con ese GTFS.
import type { RouteDirection } from '../types/transport.ts';

export const SUFFIXED_SERVICE = /^(?:\d{3}|B\d{2})(?:AU)?$/;
export const SUFFIXED_WITH_DIRECTION = /^(?:\d{3}|B\d{2})(?:AU)?([IR])$/;

/**
 * Líneas del GTFS de DTPR que la fuente en vivo no sigue (Coronel–Lota: sus
 * paraderos existen pero sin recorridos, comprobado el 24-nov-2026; el GTFS de
 * Transapp tampoco las trae).
 */
const NOT_IN_LIVE_SOURCE = new Set(['302', '304']);

/**
 * Nombre en la fuente para un sentido de un recorrido del visor, o null si la
 * fuente no lo sigue. Sigue el orden de las letras del código, que es el que
 * usa la fuente y el que calza con las secuencias de paradas: en "23BS" la B
 * es el sentido 0 ("I") y la S el 1 ("R"). No se usa la variante del letrero
 * del GTFS de la DTPR porque en 02AD, 02KP y 23BS viene cruzada entre sentidos.
 */
export function visorServiceName(
  code: string,
  direction: Pick<RouteDirection, 'directionId'>,
): string | null {
  const base = code.toUpperCase().replace(/[\s-]+/g, '');
  const first = direction.directionId === 0;
  if (NOT_IN_LIVE_SOURCE.has(base)) return null;
  if (SUFFIXED_SERVICE.test(base)) return base + (first ? 'I' : 'R');
  if (/^\d{3}Y$/.test(base)) return base;
  // "02C-Y", "80J-Y": una sola variante con la Y pegada.
  if (/^\d{2}[A-Z]-Y$/i.test(code.trim().replace(/\s+/g, ''))) return base;
  const pair = /^(\d{2})([A-Z])([A-Z])$/.exec(base);
  if (pair) return pair[1] + (first ? pair[2] : pair[3]);
  return /^\d{2}[A-Z]$/.test(base) ? base : null;
}

/**
 * La 201-AU es la 201: son sus buses con acceso universal (MERGED_ROUTE_REFS
 * en scripts/lib/gtfs-transform.ts). La fuente los sigue como servicio aparte
 * ("201AUI", "201AUR").
 */
export const UNIVERSAL_ACCESS_SERVICE: Readonly<Record<string, string>> = { '201': '201AU' };

/** Nombres en la fuente para un sentido: el de la línea y, en la 201, el de sus buses con acceso universal. */
export function visorServiceNames(code: string, direction: Pick<RouteDirection, 'directionId'>): string[] {
  const name = visorServiceName(code, direction);
  if (!name) return [];
  const universal = UNIVERSAL_ACCESS_SERVICE[code.toUpperCase().replace(/[\s-]+/g, '')];
  return universal ? [name, universal + (direction.directionId === 0 ? 'I' : 'R')] : [name];
}

/**
 * Paraderos que la fuente renombró como "parada ficticia" (PF): mismo nombre
 * y a menos de 40 m del GTFS de DTPR, según la tabla de la fuente del
 * 21-nov-2026. El visor les deja el id del GTFS de la DTPR (enlaces viejos):
 * el sync lo usa al leer el GTFS de Transapp, que ya trae el código nuevo.
 */
export const STOP_CODE_RENAMED: Readonly<Record<string, string>> = {
  '38812': 'PF-00003',
  '39592': 'PF-00004',
  '40350': 'PF40350',
  '40545': 'PF40545',
  '42890': 'PF42890',
  '42898': 'PF42898',
};

/**
 * stopCode de la fuente para un paradero del visor: "P" + su stop_id ("37520"
 * → "P37520", "PV42001" → "PPV42001", "F-00001" → "PF-00001"), salvo los de
 * `STOP_CODE_RENAMED`. Fuera del GTFS (estaciones del Biotrén) no hay código.
 */
export function liveStopCode(stopId: string): string | null {
  const match = /^gtfs-stop-([A-Za-z0-9-]+)$/.exec(stopId);
  if (!match) return null;
  return STOP_CODE_RENAMED[match[1]] ?? `P${match[1]}`;
}
