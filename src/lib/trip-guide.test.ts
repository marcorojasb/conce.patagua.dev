// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { followStop, getFollowedStop, unfollowStop } from './followed-stop';
import { getMyLocation, startMyLocation, stopMyLocation } from './my-location';
import {
  getTripGuide,
  GUIDE,
  guideLiveStopId,
  guideStages,
  startTripGuide,
  stepTripGuide,
  stopTripGuide,
  subscribeTripGuideExpired,
  walkDetour,
  type GuideLeg,
  type GuideTrip,
} from './trip-guide';
import type { LatLngTuple } from '@/types/transport';

// Un recorrido recto hacia el este, con un paradero cada 200 m.
const LAT = -36.8;
const LNG = -73.05;
const M_PER_DEG_LNG = 111_320 * Math.cos((LAT * Math.PI) / 180);
const east = (m: number) => LNG + m / M_PER_DEG_LNG;
const north = (m: number) => LAT + m / 111_320;
const PATH: LatLngTuple[] = [
  [LAT, east(0)],
  [LAT, east(2_000)],
];
const STOPS = Array.from({ length: 11 }, (_, i) => ({ id: `p${i}`, name: `Paradero ${i}`, lat: LAT, lng: east(i * 200) }));

function leg(board: number, alight: number, code = '30Q'): GuideLeg {
  return {
    lines: [{ path: PATH, stops: STOPS }],
    code,
    color: '#0d7215',
    mode: 'micro',
    destination: 'Higueras',
    routeIds: [`r-${code}`],
    others: [],
    board: STOPS[board],
    alight: STOPS[alight],
    stops: alight - board,
    km: ((alight - board) * 200) / 1_000,
    departure: null,
    headwayMin: 10,
  };
}

/** A y B a `n` metros al norte de un punto del recorrido. */
const point = (m: number, n = 0) => ({ lat: north(n), lng: east(m) });

function tripOf(legs: GuideLeg[], walks: number[], a = point(200, 300), b = point(1_400)): GuideTrip {
  return { key: 'viaje', a, b, legs, walks, minutes: null };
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
    /** Una posición a `m` metros del inicio del recorrido (y `n` al norte). */
    at(m: number, n = 0, accuracy = 15) {
      success?.({
        coords: { latitude: north(n), longitude: east(m), accuracy, heading: null, speed: null, altitude: null, altitudeAccuracy: null },
        timestamp: Date.now(),
      } as GeolocationPosition);
    },
  };
}

describe('etapas de «Ir»', () => {
  it('a pie solo donde hay que caminar; esperar y subir en cada tramo; a B al final', () => {
    expect(guideStages(tripOf([leg(1, 7)], [300, 0]))).toEqual([
      { kind: 'walk', leg: 0, meters: 300 },
      { kind: 'wait', leg: 0 },
      { kind: 'ride', leg: 0 },
    ]);
    // Bajar y subir en el mismo paradero no es una caminata; de A al paradero en 10 m tampoco.
    expect(guideStages(tripOf([leg(1, 4), leg(4, 8, '41C')], [10, 0, 120])).map((stage) => `${stage.kind}${stage.leg}`)).toEqual([
      'wait0',
      'ride0',
      'wait1',
      'ride1',
      'walk2',
    ]);
    // Otro paradero, aunque esté cerca: se camina.
    expect(guideStages(tripOf([leg(1, 4), leg(5, 8, '41C')], [0, 8, 0])).map((stage) => `${stage.kind}${stage.leg}`)).toEqual([
      'wait0',
      'ride0',
      'walk1',
      'wait1',
      'ride1',
    ]);
  });

  it('el rodeo de las calles va de 1 a 2,5 veces la recta', () => {
    const trip = tripOf([leg(1, 7)], [450, 0]);
    expect(walkDetour(trip, 0)).toBeCloseTo(1.5, 2);
    expect(walkDetour(tripOf([leg(1, 7)], [3_000, 0]), 0)).toBe(2.5);
    expect(walkDetour(tripOf([leg(1, 7)], [100, 0]), 0)).toBe(1);
  });
});

describe('Ir paso a paso', () => {
  let fake: ReturnType<typeof fakeDevice>;
  beforeEach(() => {
    vi.useFakeTimers();
    fake = fakeDevice();
    vi.stubGlobal('navigator', fake.device);
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
  });
  afterEach(() => {
    stopTripGuide();
    stopMyLocation();
    unfollowStop();
    vi.unstubAllGlobals();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('camina al paradero, espera, cuenta las paradas arriba, avisa una sola vez y termina', async () => {
    followStop('p9');
    startTripGuide(tripOf([leg(1, 7)], [300, 0]));
    // «Ir» ya sigue la subida: deja de seguir el paradero; enciende la ubicación y el mapa te sigue.
    expect(getFollowedStop()).toBeNull();
    expect(getMyLocation()).toMatchObject({ status: 'locating', follow: true });
    expect(getTripGuide()).toMatchObject({ stage: 0, phase: 'locating' });
    await vi.waitFor(() => expect(fake.device.wakeLock.request).toHaveBeenCalledWith('screen'));

    // En A: a pie hasta el paradero, que es la subida que se consulta en vivo.
    fake.at(200, 300);
    expect(getTripGuide()).toMatchObject({ stage: 0, phase: 'going' });
    expect(getTripGuide()!.metersLeft).toBeCloseTo(300, 0);
    expect(guideLiveStopId(getTripGuide())).toBe('p1');
    fake.at(200, 120);
    expect(getTripGuide()!.metersLeft).toBeCloseTo(120, 0);
    // En el paradero: a esperar.
    fake.at(200, 30);
    expect(getTripGuide()).toMatchObject({ stage: 1, phase: 'going' });
    expect(guideLiveStopId(getTripGuide())).toBe('p1');
    // Por el recorrido más allá de la subida: ya vas arriba (sin consulta en vivo).
    fake.at(400);
    expect(getTripGuide()).toMatchObject({ stage: 2, phase: 'going', stopsLeft: 5 });
    expect(guideLiveStopId(getTripGuide())).toBeNull();
    fake.at(900);
    expect(getTripGuide()).toMatchObject({ stopsLeft: 3, warned: false });
    expect(fake.device.vibrate).not.toHaveBeenCalled();

    fake.at(1_300);
    expect(getTripGuide()).toMatchObject({ phase: 'near', stopsLeft: 1, warned: true });
    // Un salto del GPS hacia atrás y otra vez cerca: no vuelve a vibrar.
    fake.at(1_050);
    expect(getTripGuide()).toMatchObject({ phase: 'going', warned: true });
    fake.at(1_320);
    expect(getTripGuide()).toMatchObject({ phase: 'near' });
    expect(fake.device.vibrate).toHaveBeenCalledTimes(1);
    expect(fake.device.vibrate).toHaveBeenCalledWith(GUIDE.vibrateMs);

    // Lejos del recorrido después de haber ido en él, o con la ubicación imprecisa.
    fake.at(1_320, 400);
    expect(getTripGuide()).toMatchObject({ phase: 'lost' });
    fake.at(1_320, 0, 300);
    expect(getTripGuide()).toMatchObject({ phase: 'imprecise' });

    // Llegaste: se ve 10 s; sin más etapas, «Llegaste a B» otros 10 s y se apaga con la ubicación que encendió.
    fake.at(1_395);
    expect(getTripGuide()).toMatchObject({ phase: 'arrived', stopsLeft: 0 });
    fake.at(1_100);
    expect(getTripGuide()).toMatchObject({ phase: 'arrived' });
    vi.advanceTimersByTime(GUIDE.arrivedMs);
    expect(getTripGuide()).toMatchObject({ phase: 'done' });
    vi.advanceTimersByTime(GUIDE.arrivedMs);
    expect(getTripGuide()).toBeNull();
    expect(getMyLocation().status).toBe('off');
    expect(fake.release).toHaveBeenCalled();
  });

  it('si la ubicación llega tarde y ya vas arriba, se salta la espera solo si avanzas por el recorrido', () => {
    startTripGuide(tripOf([leg(1, 7)], [300, 0]));
    // Una sola posición sobre el recorrido puede ser la vereda: sigue a pie.
    fake.at(500);
    expect(getTripGuide()).toMatchObject({ stage: 0, phase: 'going' });
    fake.at(520);
    expect(getTripGuide()).toMatchObject({ stage: 0 });
    // Avanza como la micro: va arriba.
    fake.at(600);
    expect(getTripGuide()).toMatchObject({ stage: 2, phase: 'going', stopsLeft: 4 });
  });

  it('con un cambio a pie: baja, camina al otro paradero, espera, sube y camina a B', () => {
    const trip = tripOf([leg(1, 4), leg(5, 8, '41C')], [0, 200, 100], point(200), point(1_600, 100));
    startTripGuide(trip);
    expect(getTripGuide()!.stages.map((stage) => `${stage.kind}${stage.leg}`)).toEqual(['wait0', 'ride0', 'walk1', 'wait1', 'ride1', 'walk2']);
    fake.at(200);
    expect(getTripGuide()).toMatchObject({ stage: 0, phase: 'going' });
    fake.at(450);
    expect(getTripGuide()).toMatchObject({ stage: 1, stopsLeft: 2 });
    // Sin pasar por «cerca» (el GPS saltó): avisa al llegar.
    fake.at(790);
    expect(getTripGuide()).toMatchObject({ stage: 1, phase: 'arrived', warned: true });
    expect(fake.device.vibrate).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(GUIDE.arrivedMs);
    // Con la última posición ya cuenta lo que falta a pie hasta la subida que sigue.
    expect(getTripGuide()).toMatchObject({ stage: 2, phase: 'going', warned: false });
    expect(getTripGuide()!.metersLeft).toBeCloseTo(210, 0);
    expect(guideLiveStopId(getTripGuide())).toBe('p5');
    fake.at(985);
    expect(getTripGuide()).toMatchObject({ stage: 3 });
    fake.at(1_200);
    expect(getTripGuide()).toMatchObject({ stage: 4, phase: 'going' });
    fake.at(1_595);
    expect(getTripGuide()).toMatchObject({ stage: 4, phase: 'arrived' });
    expect(fake.device.vibrate).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(GUIDE.arrivedMs);
    expect(getTripGuide()).toMatchObject({ stage: 5, phase: 'going' });
    expect(guideLiveStopId(getTripGuide())).toBeNull();
    fake.at(1_600, 70);
    expect(getTripGuide()).toMatchObject({ stage: 5, phase: 'done' });
    vi.advanceTimersByTime(GUIDE.arrivedMs);
    expect(getTripGuide()).toBeNull();
  });

  it('‹ y › cambian de etapa a mano y por un rato la ubicación no la cambia', () => {
    startTripGuide(tripOf([leg(1, 7)], [300, 0]));
    fake.at(200, 300);
    stepTripGuide(1);
    expect(getTripGuide()).toMatchObject({ stage: 1, manual: true });
    // Lejos del paradero, pero lo eligió la persona.
    fake.at(200, 300);
    expect(getTripGuide()).toMatchObject({ stage: 1 });
    vi.advanceTimersByTime(GUIDE.manualHoldMs);
    fake.at(200, 300);
    expect(getTripGuide()).toMatchObject({ stage: 0, manual: false });
    stepTripGuide(-1);
    expect(getTripGuide()).toMatchObject({ stage: 0 });
    // Pasada la última etapa, terminaste; ‹ vuelve a ella.
    stepTripGuide(1);
    stepTripGuide(1);
    stepTripGuide(1);
    expect(getTripGuide()).toMatchObject({ stage: 2, phase: 'done' });
    stepTripGuide(-1);
    expect(getTripGuide()).toMatchObject({ stage: 2, manual: true });
    expect(getTripGuide()!.phase).not.toBe('done');
  });

  it('si la ubicación ya estaba encendida no la apaga, y sin permiso lo dice', () => {
    startMyLocation(false);
    startTripGuide(tripOf([leg(1, 7)], [300, 0]), { follow: false });
    stopTripGuide();
    expect(getMyLocation()).toMatchObject({ status: 'locating', follow: false });
    stopMyLocation();

    vi.stubGlobal('navigator', { geolocation: undefined });
    startTripGuide(tripOf([leg(1, 7)], [300, 0]));
    expect(getTripGuide()).toMatchObject({ phase: 'no-location', locationError: 'unsupported' });
  });

  it('se apaga solo a las 2 h y avisa en qué etapa iba', () => {
    const expired = vi.fn();
    const stop = subscribeTripGuideExpired(expired);
    startTripGuide(tripOf([leg(1, 7)], [300, 0]));
    fake.at(200, 30);
    vi.advanceTimersByTime(GUIDE.maxMs - 1);
    expect(getTripGuide()).not.toBeNull();
    vi.advanceTimersByTime(1);
    expect(getTripGuide()).toBeNull();
    expect(expired).toHaveBeenCalledWith(expect.objectContaining({ stage: 1, trip: expect.objectContaining({ key: 'viaje' }) }));
    // Terminar a mano no es «se apagó solo».
    startTripGuide(tripOf([leg(1, 7)], [300, 0]));
    stopTripGuide();
    vi.advanceTimersByTime(GUIDE.maxMs);
    expect(expired).toHaveBeenCalledTimes(1);
    stop();
  });

  it('no escribe nada en localStorage ni en sessionStorage', () => {
    const set = vi.spyOn(Storage.prototype, 'setItem');
    startTripGuide(tripOf([leg(1, 7)], [300, 0]));
    fake.at(200, 300);
    fake.at(600);
    fake.at(1_300);
    stopTripGuide();
    expect(set).not.toHaveBeenCalled();
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });
});
