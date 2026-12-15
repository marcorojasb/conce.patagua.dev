// Dónde vas arriba de la micro (o del tren) respecto de donde te bajas, para
// «Ir» paso a paso: tu posición se proyecta sobre el trazado del
// sentido (src/realtime/gps-ahead.ts) y se cuentan las paradas que quedan
// hasta la bajada. No usa el GPS de las micros ni sale del navegador: solo tu
// ubicación, en memoria (src/lib/trip-guide.ts).
//
// Un tramo del planificador puede ir en varias líneas juntas (las que suben y
// bajan en los mismos paraderos): se mide contra el trazado de cada una y
// vale el más cercano, así da igual en cuál te subiste.

import { DirectionTrack } from '@/realtime/gps-ahead';
import type { LatLngTuple, Stop } from '@/types/transport';

export const RIDE = {
  /** Más lejos que esto del trazado, no vas por el recorrido. */
  maxOffsetM: 150,
  /** Una ubicación menos precisa que esto no sirve para contar paradas. */
  maxAccuracyM: 100,
  /** Se avisa con la bajada a esta distancia o menos por el recorrido (o con la próxima parada, la bajada). */
  warnM: 300,
  /** A esto o menos de la bajada, ya llegaste. */
  arrivedM: 40,
  /** Junto a un paradero (a esto o menos) ese ya no cuenta entre los que quedan. */
  atStopM: 20,
  /** Antes de verte en el recorrido, desde cuántos metros antes de la subida se busca. */
  beforeBoardM: 1_000,
  /** Después de verte, cuánto puede volver atrás la posición (el GPS salta). */
  backM: 300,
  /** Más allá de la bajada no se busca: lo que sigue del recorrido no es tu viaje. */
  pastAlightM: 200,
} as const;

/** Un sentido con su subida y su bajada ubicadas en orden sobre el trazado. */
export interface RideTrack {
  track: DirectionTrack;
  /** Índices en `track.stopAlong`. */
  board: number;
  alight: number;
}

/** El sentido de una línea entre la subida y la bajada; null si alguna no está, o no en ese orden. */
export function rideTrack(
  path: readonly LatLngTuple[],
  stops: readonly Pick<Stop, 'id' | 'lat' | 'lng'>[],
  boardStopId: string,
  alightStopId: string,
): RideTrack | null {
  if (path.length < 2) return null;
  const track = new DirectionTrack(path, stops);
  const board = track.stopIds.indexOf(boardStopId);
  if (board < 0) return null;
  const alight = track.stopIds.indexOf(alightStopId, board + 1);
  return alight < 0 ? null : { track, board, alight };
}

export interface RideFix {
  lat: number;
  lng: number;
  /** Metros. */
  accuracy: number;
  /** Grados desde el norte; null quieto o sin brújula. */
  heading: number | null;
}

/** Dónde se te vio la última vez sobre el recorrido: en qué línea (índice) y a cuántos metros de su inicio. */
export interface RideLast {
  line: number;
  along: number;
}

export type RidePosition =
  | { kind: 'imprecise' }
  /** Lejos del trazado de todas las líneas. */
  | { kind: 'off' }
  | {
      kind: 'on';
      line: number;
      along: number;
      /** Paradas que quedan, con la bajada; 0 al llegar. */
      stopsLeft: number;
      /** Metros por el recorrido hasta la bajada. */
      metersLeft: number;
      /** La bajada es la próxima parada o queda a `warnM` o menos. */
      near: boolean;
      arrived: boolean;
    };

/**
 * ¿Ya vas arriba? Cuántos metros pasada la subida vas sobre el recorrido de
 * alguna de las líneas del tramo, si son `pastM` o más (y antes de pasar la
 * bajada), en su sentido; null si no: para «Ir», que así deja de esperar en
 * el paradero.
 */
export function rideBoardedAt(tracks: readonly RideTrack[], fix: RideFix, pastM: number): number | null {
  if (!(fix.accuracy <= RIDE.maxAccuracyM)) return null;
  let best: number | null = null;
  for (const { track, board, alight } of tracks) {
    const from = track.stopAlong[board];
    const projected = track.project(fix.lat, fix.lng, fix.heading, { from, to: track.stopAlong[alight] + RIDE.pastAlightM });
    if (!projected || !projected.aligned || projected.offset > RIDE.maxOffsetM) continue;
    const past = projected.along - from;
    if (past >= pastM && (best == null || past > best)) best = past;
  }
  return best;
}

/** Dónde vas respecto de la bajada, según tu ubicación. */
export function ridePosition(tracks: readonly RideTrack[], fix: RideFix, last: RideLast | null): RidePosition {
  if (!(fix.accuracy <= RIDE.maxAccuracyM)) return { kind: 'imprecise' };
  let found: { line: number; along: number; offset: number } | null = null;
  for (let line = 0; line < tracks.length; line++) {
    const { track, board, alight } = tracks[line];
    const mine = last?.line === line;
    const from = mine ? Math.max(0, last.along - RIDE.backM) : Math.max(0, track.stopAlong[board] - RIDE.beforeBoardM);
    const projected = track.project(fix.lat, fix.lng, fix.heading, { from, to: track.stopAlong[alight] + RIDE.pastAlightM });
    if (!projected) continue;
    // Entre dos igual de cerca, la línea en que ya ibas.
    const offset = projected.offset - (mine ? 1 : 0);
    if (!found || offset < found.offset) found = { line, along: projected.along, offset };
  }
  if (!found || found.offset > RIDE.maxOffsetM) return { kind: 'off' };
  const { track, alight } = tracks[found.line];
  const alightAlong = track.stopAlong[alight];
  const metersLeft = Math.max(0, alightAlong - found.along);
  if (found.along >= alightAlong - RIDE.arrivedM) {
    return { kind: 'on', line: found.line, along: found.along, stopsLeft: 0, metersLeft, near: false, arrived: true };
  }
  // La próxima parada: la primera más adelante que la de donde estás.
  let next = 0;
  while (next < alight && track.stopAlong[next] <= found.along + RIDE.atStopM) next++;
  const stopsLeft = alight - next + 1;
  return {
    kind: 'on',
    line: found.line,
    along: found.along,
    stopsLeft,
    metersLeft,
    near: stopsLeft <= 1 || metersLeft <= RIDE.warnM,
    arrived: false,
  };
}
