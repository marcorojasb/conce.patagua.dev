import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getMyLocation,
  nextMyLocationFix,
  setMyLocationFollow,
  startMyLocation,
  stopMyLocation,
} from './my-location';

const CODES = { PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 } as const;

function fakeGeolocation() {
  let success: PositionCallback | null = null;
  let failure: PositionErrorCallback | null = null;
  const geo = {
    watchPosition: vi.fn((ok: PositionCallback, err?: PositionErrorCallback | null) => {
      success = ok;
      failure = err ?? null;
      return 7;
    }),
    clearWatch: vi.fn(),
    getCurrentPosition: vi.fn(),
  };
  return {
    geo,
    emit(lat: number, lng: number, extra: Partial<GeolocationCoordinates> = {}) {
      success?.({
        coords: { latitude: lat, longitude: lng, accuracy: 15, heading: null, speed: null, altitude: null, altitudeAccuracy: null, ...extra },
        timestamp: Date.now(),
      } as GeolocationPosition);
    },
    fail(code: 1 | 2 | 3) {
      failure?.({ code, message: '', ...CODES } as GeolocationPositionError);
    },
  };
}

describe('my-location', () => {
  let fake: ReturnType<typeof fakeGeolocation>;
  beforeEach(() => {
    fake = fakeGeolocation();
    vi.stubGlobal('navigator', { geolocation: fake.geo });
  });
  afterEach(() => {
    stopMyLocation();
    vi.unstubAllGlobals();
  });

  it('enciende, recibe posiciones y se apaga sin dejar la posición guardada', () => {
    startMyLocation();
    expect(getMyLocation()).toMatchObject({ status: 'locating', follow: true, fix: null });
    fake.emit(-36.827, -73.05, { heading: 90, speed: 3 });
    expect(getMyLocation()).toMatchObject({ status: 'on', fix: { lat: -36.827, lng: -73.05, accuracy: 15, heading: 90 } });
    stopMyLocation();
    expect(getMyLocation()).toMatchObject({ status: 'off', fix: null, follow: false });
    expect(fake.geo.clearWatch).toHaveBeenCalledWith(7);
  });

  it('sin velocidad no da rumbo', () => {
    startMyLocation();
    fake.emit(-36.8, -73.0, { heading: 45, speed: 0 });
    expect(getMyLocation().fix?.heading).toBeNull();
  });

  it('un permiso negado es error y deja de pedir', () => {
    startMyLocation();
    fake.fail(1);
    expect(getMyLocation()).toMatchObject({ status: 'error', error: 'denied', follow: false });
    expect(fake.geo.clearWatch).toHaveBeenCalled();
  });

  it('un timeout o una falta de señal con posición conocida no es error, y sigue pidiendo', () => {
    startMyLocation();
    fake.emit(-36.8, -73.0);
    fake.fail(3);
    expect(getMyLocation()).toMatchObject({ status: 'on', error: null });
    fake.fail(2);
    expect(getMyLocation()).toMatchObject({ status: 'on', error: null, fix: { lat: -36.8 } });
    expect(fake.geo.clearWatch).not.toHaveBeenCalled();
    fake.emit(-36.81, -73.0);
    expect(getMyLocation().fix).toMatchObject({ lat: -36.81 });
  });

  it('sin señal y sin ninguna posición sí es error', () => {
    startMyLocation();
    fake.fail(2);
    expect(getMyLocation()).toMatchObject({ status: 'error', error: 'unavailable' });
  });

  it('sin geolocalización en el navegador lo dice', () => {
    vi.stubGlobal('navigator', {});
    startMyLocation();
    expect(getMyLocation()).toMatchObject({ status: 'error', error: 'unsupported' });
  });

  it('seguir se apaga y se prende solo con la ubicación encendida', () => {
    setMyLocationFollow(true);
    expect(getMyLocation().follow).toBe(false);
    startMyLocation(false);
    setMyLocationFollow(true);
    expect(getMyLocation().follow).toBe(true);
  });

  it('nextMyLocationFix espera la primera posición o rechaza con el error', async () => {
    const pending = nextMyLocationFix();
    expect(getMyLocation().status).toBe('locating');
    fake.emit(-36.81, -73.04);
    await expect(pending).resolves.toMatchObject({ lat: -36.81, lng: -73.04 });
    await expect(nextMyLocationFix()).resolves.toMatchObject({ lat: -36.81 });
    stopMyLocation();
    const denied = nextMyLocationFix();
    fake.fail(1);
    await expect(denied).rejects.toThrow('denied');
  });
});
