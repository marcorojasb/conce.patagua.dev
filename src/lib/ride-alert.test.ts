// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getMyLocation, startMyLocation, stopMyLocation } from './my-location';
import { getRideAlert, RIDE_ALERT, startRideAlert, stopRideAlert, subscribeRideAlertExpired, type RideAlertLeg } from './ride-alert';
import type { LatLngTuple } from '@/types/transport';

// Un recorrido recto hacia el este, con un paradero cada 200 m.
const LAT = -36.8;
const LNG = -73.05;
const M_PER_DEG_LNG = 111_320 * Math.cos((LAT * Math.PI) / 180);
const east = (m: number) => LNG + m / M_PER_DEG_LNG;
const PATH: LatLngTuple[] = [
  [LAT, east(0)],
  [LAT, east(2_000)],
];
const STOPS = Array.from({ length: 11 }, (_, i) => ({ id: `p${i}`, name: `Paradero ${i}`, lat: LAT, lng: east(i * 200) }));

function leg(board: number, alight: number, code = '30Q'): RideAlertLeg {
  return {
    lines: [{ path: PATH, stops: STOPS }],
    code,
    color: '#0d7215',
    boardStopId: `p${board}`,
    boardName: `Paradero ${board}`,
    alightStopId: `p${alight}`,
    alightName: `Paradero ${alight}`,
  };
}

function fakeDevice() {
  let success: PositionCallback | null = null;
  const release = vi.fn(async () => undefined);
  const device = {
    geolocation: {
      watchPosition: vi.fn((ok: PositionCallback) => {
        success = ok;
        return 3;
      }),
      clearWatch: vi.fn(),
      getCurrentPosition: vi.fn(),
    },
    vibrate: vi.fn(() => true),
    wakeLock: { request: vi.fn(async () => ({ release })) },
  };
  return {
    device,
    release,
    /** Una posición a `m` metros del inicio del recorrido (y `north` al norte). */
    at(m: number, north = 0, accuracy = 15) {
      success?.({
        coords: { latitude: LAT + north / 111_320, longitude: east(m), accuracy, heading: null, speed: null, altitude: null, altitudeAccuracy: null },
        timestamp: Date.now(),
      } as GeolocationPosition);
    },
  };
}

describe('avisarme antes de bajar', () => {
  let fake: ReturnType<typeof fakeDevice>;
  beforeEach(() => {
    vi.useFakeTimers();
    fake = fakeDevice();
    vi.stubGlobal('navigator', fake.device);
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
  });
  afterEach(() => {
    stopRideAlert();
    stopMyLocation();
    vi.unstubAllGlobals();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('enciende la ubicación sin mover el mapa, cuenta las paradas y avisa una sola vez', async () => {
    startRideAlert('viaje', [leg(1, 7)]);
    expect(getMyLocation()).toMatchObject({ status: 'locating', follow: false });
    expect(getRideAlert()).toMatchObject({ phase: 'locating', leg: 0 });
    await vi.waitFor(() => expect(fake.device.wakeLock.request).toHaveBeenCalledWith('screen'));

    // Caminando al paradero, lejos del recorrido.
    fake.at(150, 400);
    expect(getRideAlert()).toMatchObject({ phase: 'waiting', stopsLeft: null });
    fake.at(200);
    expect(getRideAlert()).toMatchObject({ phase: 'riding', stopsLeft: 6 });
    fake.at(900);
    expect(getRideAlert()).toMatchObject({ phase: 'riding', stopsLeft: 3, warned: false });
    expect(fake.device.vibrate).not.toHaveBeenCalled();

    fake.at(1_300);
    expect(getRideAlert()).toMatchObject({ phase: 'near', stopsLeft: 1, warned: true });
    // Un salto del GPS hacia atrás y otra vez cerca: no vuelve a vibrar.
    fake.at(1_050);
    expect(getRideAlert()).toMatchObject({ phase: 'riding', warned: true });
    fake.at(1_320);
    expect(getRideAlert()).toMatchObject({ phase: 'near' });
    expect(fake.device.vibrate).toHaveBeenCalledTimes(1);
    expect(fake.device.vibrate).toHaveBeenCalledWith(RIDE_ALERT.vibrateMs);

    // Lejos del recorrido después de haber ido en él.
    fake.at(1_320, 400);
    expect(getRideAlert()).toMatchObject({ phase: 'lost' });
    fake.at(1_320, 0, 300);
    expect(getRideAlert()).toMatchObject({ phase: 'imprecise' });

    // Llegaste: se ve 10 s y, sin otro tramo, se apaga con la ubicación que encendió.
    fake.at(1_395);
    expect(getRideAlert()).toMatchObject({ phase: 'arrived', stopsLeft: 0 });
    fake.at(1_100);
    expect(getRideAlert()).toMatchObject({ phase: 'arrived' });
    vi.advanceTimersByTime(RIDE_ALERT.arrivedMs);
    expect(getRideAlert()).toBeNull();
    expect(getMyLocation().status).toBe('off');
    expect(fake.release).toHaveBeenCalled();
  });

  it('con un cambio, pasa al tramo siguiente al llegar a la primera bajada', () => {
    startRideAlert('con cambio', [leg(1, 4), leg(5, 8, '41C')]);
    fake.at(450);
    expect(getRideAlert()).toMatchObject({ leg: 0, phase: 'riding', stopsLeft: 2 });
    // Sin pasar por «cerca» (el GPS saltó): avisa al llegar.
    fake.at(790);
    expect(getRideAlert()).toMatchObject({ leg: 0, phase: 'arrived', warned: true });
    expect(fake.device.vibrate).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(RIDE_ALERT.arrivedMs);
    // Con la última posición, ya cuenta las paradas del tramo siguiente y vuelve a poder avisar.
    expect(getRideAlert()).toMatchObject({ leg: 1, phase: 'riding', stopsLeft: 4, warned: false });
    fake.at(1_500);
    expect(getRideAlert()).toMatchObject({ leg: 1, phase: 'near', warned: true });
    expect(fake.device.vibrate).toHaveBeenCalledTimes(2);
  });

  it('si la ubicación ya estaba encendida no la apaga, y sin permiso lo dice', () => {
    startMyLocation(true);
    startRideAlert('viaje', [leg(1, 7)]);
    stopRideAlert();
    expect(getMyLocation()).toMatchObject({ status: 'locating', follow: true });
    stopMyLocation();

    vi.stubGlobal('navigator', { geolocation: undefined });
    startRideAlert('viaje', [leg(1, 7)]);
    expect(getRideAlert()).toMatchObject({ phase: 'no-location', locationError: 'unsupported' });
  });

  it('se apaga solo a las 2 h y avisa a quien escucha', () => {
    const expired = vi.fn();
    const stop = subscribeRideAlertExpired(expired);
    startRideAlert('viaje', [leg(1, 7)]);
    vi.advanceTimersByTime(RIDE_ALERT.maxMs - 1);
    expect(getRideAlert()).not.toBeNull();
    vi.advanceTimersByTime(1);
    expect(getRideAlert()).toBeNull();
    expect(expired).toHaveBeenCalledWith(expect.objectContaining({ journeyKey: 'viaje' }));
    // Dejar de avisar a mano no es «se apagó solo».
    startRideAlert('viaje', [leg(1, 7)]);
    stopRideAlert();
    vi.advanceTimersByTime(RIDE_ALERT.maxMs);
    expect(expired).toHaveBeenCalledTimes(1);
    stop();
  });

  it('no escribe nada en localStorage ni en sessionStorage', () => {
    const set = vi.spyOn(Storage.prototype, 'setItem');
    startRideAlert('viaje', [leg(1, 7)]);
    fake.at(600);
    fake.at(1_300);
    stopRideAlert();
    expect(set).not.toHaveBeenCalled();
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });
});
