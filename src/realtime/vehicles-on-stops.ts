// Las micros del mapa sobre la lista de paraderos de un sentido («Recorrido»
// de la ficha de la línea): entre qué paraderos va cada una y qué tanto del
// tramo lleva, para dibujarla sobre la línea de la lista donde va. Son las
// mismas micros y posiciones que dibuja el mapa (mapVehicleFeed: las con GPS,
// adelantadas con la velocidad medida, y las estimadas de los sentidos sin
// GPS), proyectadas sobre el trazado del sentido con la regla con que el mapa
// las hace avanzar (gps-ahead.ts): una a más de AHEAD.maxOffsetM del trazado,
// o con el rumbo contrario, no va por su recorrido y no se ubica.

import { AHEAD, directionTrack } from '@/realtime/gps-ahead';
import type { RouteDirection, Stop } from '@/types/transport';
import type { MapVehicle } from '@/types/ui-contracts';

export interface VehicleOnStops {
  id: string;
  /** Como la dibuja el mapa: con GPS, con GPS viejo (anillo ámbar) o estimada. */
  symbol: 'gps' | 'gpsStale' | 'estimate';
  /** Paradero de la lista desde el que va (en la cabecera, el primero; en el terminal, el último). */
  stopIndex: number;
  /** Qué parte del tramo hasta el paradero siguiente lleva (0..1); 0 en el último paradero. */
  fraction: number;
}

/**
 * Las micros de un sentido ubicadas sobre `stops` (los paraderos de ese
 * sentido, en orden), de la que va más atrás a la que va más adelante.
 */
export function vehiclesOnStops(
  direction: RouteDirection,
  stops: readonly Pick<Stop, 'id'>[],
  vehicles: readonly MapVehicle[],
): VehicleOnStops[] {
  const track = directionTrack(direction);
  if (track.stopAlong.length < 2 || stops.length < 2) return [];
  // Paradero de la lista de cada paradero ubicado en el trazado, en orden (el trazado puede saltarse alguno).
  const listIndex: number[] = [];
  let from = 0;
  for (const id of track.stopIds) {
    const at = stops.findIndex((stop, i) => i >= from && stop.id === id);
    listIndex.push(at);
    if (at >= 0) from = at;
  }
  const out: Array<VehicleOnStops & { along: number }> = [];
  const lastTrack = track.stopAlong.length - 1;
  for (const vehicle of vehicles) {
    if (vehicle.directionId !== direction.directionId) continue;
    const projected = track.project(vehicle.lat, vehicle.lng, vehicle.bearing);
    if (!projected || projected.offset > AHEAD.maxOffsetM || !projected.aligned) continue;
    const segment = track.segmentAt(projected.along);
    let stopIndex: number;
    let fraction = 0;
    if (segment < 0) stopIndex = listIndex[0];
    else if (segment >= lastTrack) stopIndex = listIndex[lastTrack];
    else {
      const span = track.stopAlong[segment + 1] - track.stopAlong[segment];
      const part = span > 0 ? Math.min(1, Math.max(0, (projected.along - track.stopAlong[segment]) / span)) : 0;
      // Si el trazado no ubicó algún paradero de la lista entre estos dos, el tramo abarca varias filas: se reparte.
      const rows = Math.max(1, listIndex[segment + 1] - listIndex[segment]);
      const at = Math.min(rows - 1e-9, part * rows);
      stopIndex = listIndex[segment] + Math.floor(at);
      fraction = at - Math.floor(at);
    }
    if (stopIndex < 0) continue;
    const symbol = vehicle.kind === 'estimate' ? 'estimate' : vehicle.stale ? 'gpsStale' : 'gps';
    out.push({ id: vehicle.id, symbol, stopIndex, fraction, along: projected.along });
  }
  return out.sort((a, b) => a.along - b.along).map(({ along: _along, ...rest }) => rest);
}
