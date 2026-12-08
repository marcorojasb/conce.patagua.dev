// Pedirle al mapa que muestre una micro: tocar una llegada en la ficha del
// paradero lleva el mapa a esa micro y abre su globo (conce-map.tsx). La
// ficha no conoce el mapa: deja el pedido aquí y el mapa, suscrito, lo
// atiende. La posición que viaja es la de la llegada, por si el mapa todavía
// no la dibuja (va a la micro dibujada, que puede ir adelantada; gps-ahead.ts).

import type { MapVehicle } from '@/types/ui-contracts';

export interface VehicleFocusRequest {
  /** Id de la micro en el mapa (stopArrivalVehicleId). */
  id: string;
  /**
   * Su patente: si el reporte de su línea es más nuevo que el del paradero, el
   * mapa la dibuja con ese id, que puede traer el otro sentido de la fuente.
   */
  plate: string | null;
  /** Su último GPS según la llegada. */
  lat: number;
  lng: number;
  /** Con el dedo: el globo queda hasta tocar otro lugar del mapa. */
  touch: boolean;
}

/** La micro del mapa que se pidió: por id o, si no, por patente (los ids terminan en "#<patente>"). */
export function isRequestedVehicle(vehicle: MapVehicle, request: VehicleFocusRequest): boolean {
  return vehicle.id === request.id || (request.plate != null && vehicle.id.endsWith(`#${request.plate}`));
}

const listeners = new Set<(request: VehicleFocusRequest) => void>();

export function focusVehicleOnMap(request: VehicleFocusRequest): void {
  for (const listener of listeners) listener(request);
}

export function subscribeVehicleFocus(listener: (request: VehicleFocusRequest) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
