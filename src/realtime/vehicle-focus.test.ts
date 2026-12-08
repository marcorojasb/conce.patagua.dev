import { describe, expect, it, vi } from 'vitest';
import { focusVehicleOnMap, isRequestedVehicle, subscribeVehicleFocus, type VehicleFocusRequest } from '@/realtime/vehicle-focus';
import type { MapVehicle } from '@/types/ui-contracts';

const request: VehicleFocusRequest = { id: '44A:I#RTZZ74', plate: 'RTZZ74', lat: -36.82, lng: -73.05, touch: false };
const vehicle = (id: string) => ({ id }) as MapVehicle;

describe('micro pedida desde la ficha del paradero', () => {
  it('la encuentra por id o, si su línea la trae con otro sentido, por patente', () => {
    expect(isRequestedVehicle(vehicle('44A:I#RTZZ74'), request)).toBe(true);
    expect(isRequestedVehicle(vehicle('44A:R#RTZZ74'), request)).toBe(true);
    expect(isRequestedVehicle(vehicle('44A:I#RTZZ75'), request)).toBe(false);
    // Sin patente (id del viaje), solo por id.
    const noPlate = { ...request, id: '44A:I#viaje-123', plate: null };
    expect(isRequestedVehicle(vehicle('44A:I#viaje-123'), noPlate)).toBe(true);
    expect(isRequestedVehicle(vehicle('44A:I#viaje-124'), noPlate)).toBe(false);
  });

  it('el pedido llega al mapa suscrito, y no después de desuscribirse', () => {
    const listener = vi.fn();
    const unsubscribe = subscribeVehicleFocus(listener);
    focusVehicleOnMap(request);
    unsubscribe();
    focusVehicleOnMap(request);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith(request);
  });
});
