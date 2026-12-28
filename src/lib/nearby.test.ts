import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { dismissNearby, getNearby, subscribeNearby, walkLabel } from './nearby';
import { startMyLocation, stopMyLocation } from './my-location';

// Plaza de la Independencia, Concepción.
const PLAZA = { latitude: -36.8268, longitude: -73.0497 };

function fakeGeolocation() {
  let success: PositionCallback | null = null;
  return {
    geo: {
      watchPosition: vi.fn((ok: PositionCallback) => {
        success = ok;
        return 1;
      }),
      clearWatch: vi.fn(),
      getCurrentPosition: vi.fn(),
    },
    emit(latitude: number, longitude: number) {
      success?.({
        coords: { latitude, longitude, accuracy: 10, heading: null, speed: null, altitude: null, altitudeAccuracy: null },
        timestamp: Date.now(),
      } as GeolocationPosition);
    },
  };
}

describe('nearby', () => {
  let fake: ReturnType<typeof fakeGeolocation>;
  beforeEach(() => {
    fake = fakeGeolocation();
    vi.stubGlobal('navigator', { geolocation: fake.geo });
  });
  afterEach(() => {
    stopMyLocation();
    vi.unstubAllGlobals();
  });

  it('sin ubicación no hay nada; con ella, los paraderos más cercanos en orden', () => {
    expect(getNearby()).toBeNull();
    startMyLocation();
    fake.emit(PLAZA.latitude, PLAZA.longitude);
    const nearby = getNearby();
    expect(nearby?.stops.length).toBeGreaterThan(0);
    expect(nearby?.stops.length).toBeLessThanOrEqual(3);
    const meters = nearby!.stops.map((s) => s.meters);
    expect([...meters].sort((a, b) => a - b)).toEqual(meters);
    expect(meters[meters.length - 1]).toBeLessThanOrEqual(800);
  });

  it('la estación del Biotrén más cercana, a 1.500 m o menos', () => {
    startMyLocation();
    // En la Estación Concepción (L1 y L2).
    fake.emit(-36.8301581, -73.0610353);
    expect(getNearby()?.station?.station.name).toBe('Concepción');
    expect(getNearby()!.station!.meters).toBeLessThan(30);
    // Desde la Plaza de la Independencia, ~1,1 km: también Concepción.
    fake.emit(PLAZA.latitude, PLAZA.longitude);
    expect(getNearby()?.station?.station.name).toBe('Concepción');
    expect(getNearby()!.station!.meters).toBeGreaterThan(800);
    // En Pedro de Valdivia alto (cerro Caracol), a más de 2 km de toda estación: ninguna.
    fake.emit(-36.8432, -73.0335);
    expect(getNearby()?.station).toBeNull();
  });

  it('moverse dentro de la misma celda no cambia el estado ni avisa', () => {
    const listener = vi.fn();
    const unsubscribe = subscribeNearby(listener);
    startMyLocation();
    fake.emit(PLAZA.latitude, PLAZA.longitude);
    const first = getNearby();
    const calls = listener.mock.calls.length;
    fake.emit(PLAZA.latitude + 0.00001, PLAZA.longitude);
    expect(getNearby()).toBe(first);
    expect(listener.mock.calls.length).toBe(calls);
    unsubscribe();
  });

  it('fuera del Gran Concepción no hay paraderos cercanos', () => {
    startMyLocation();
    fake.emit(-33.45, -70.66);
    expect(getNearby()).toBeNull();
  });

  it('cerrarlo dura hasta el próximo encendido', () => {
    startMyLocation();
    fake.emit(PLAZA.latitude, PLAZA.longitude);
    dismissNearby();
    expect(getNearby()).toBeNull();
    stopMyLocation();
    startMyLocation();
    fake.emit(PLAZA.latitude, PLAZA.longitude);
    expect(getNearby()).not.toBeNull();
  });
});

describe('walkLabel', () => {
  it('redondea a 10 m, pasa a km desde 1 km y suma los minutos a pie', () => {
    expect(walkLabel(247)).toBe('250 m · 4 min a pie');
    expect(walkLabel(12)).toBe('10 m · 1 min a pie');
    expect(walkLabel(1_240)).toMatch(/^1,2 km · \d+ min a pie$/);
  });
});
