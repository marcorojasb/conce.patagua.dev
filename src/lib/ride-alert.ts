// «Avisarme antes de bajar»: con un viaje del planificador, sigue tu ubicación
// sobre el recorrido y avisa una vez antes de cada bajada, con una vibración
// y un aviso en pantalla (decisión de quien administra el sitio, 4-12-2026).
// La isla sobre el mapa (src/components/ride-island.tsx) muestra lo que queda.
//
// Privacidad: el viaje, la bajada y tu posición viven solo en la memoria de
// este módulo y de src/lib/my-location.ts: nunca a la URL, al historial, a
// localStorage, a logs ni a un servidor (AGENTS.md). Se pierden al recargar.
//
// El navegador deja de dar la ubicación con la pestaña oculta o la pantalla
// apagada, así que mientras avisa se pide la pantalla encendida (Screen Wake
// Lock, donde existe). Si la ubicación estaba apagada, se enciende sin mover
// el mapa y sin «Cerca de ti», y se apaga al terminar. Se apaga solo a las 2 h.

import { dismissNearby } from '@/lib/nearby';
import { getMyLocation, startMyLocation, stopMyLocation, subscribeMyLocation, type MyLocationError } from '@/lib/my-location';
import { ridePosition, rideTrack, type RideLast, type RideTrack } from '@/lib/ride-progress';
import type { LatLngTuple, Stop } from '@/types/transport';

export const RIDE_ALERT = {
  /** Se apaga solo. */
  maxMs: 2 * 60 * 60_000,
  /** Cuánto se muestra «Llegaste» antes de pasar al tramo siguiente (o apagarse). */
  arrivedMs: 10_000,
  /** Una sola vibración por bajada. */
  vibrateMs: 600,
} as const;

/** Un sentido de una línea que sirve para el tramo (sus paraderos y trazado, como `legsOf`). */
export interface RideAlertLine {
  path: readonly LatLngTuple[];
  stops: readonly Pick<Stop, 'id' | 'lat' | 'lng'>[];
}

/** Un tramo en micro o tren del viaje. */
export interface RideAlertLeg {
  /** La primera es la que se muestra; las demás, las que hacen el mismo tramo. */
  lines: RideAlertLine[];
  code: string;
  color: string;
  boardStopId: string;
  boardName: string;
  alightStopId: string;
  alightName: string;
}

export type RidePhase =
  /** Esperando la primera ubicación. */
  | 'locating'
  /** Sin permiso, sin señal o con la ubicación apagada. */
  | 'no-location'
  | 'imprecise'
  /** Todavía no se te ve en el recorrido del tramo. */
  | 'waiting'
  /** Ibas en el recorrido y ya no. */
  | 'lost'
  | 'riding'
  | 'near'
  | 'arrived';

export interface RideAlert {
  /** La opción del planificador (`Journey.key`). */
  journeyKey: string;
  legs: readonly RideAlertLeg[];
  /** Índice del tramo en curso. */
  leg: number;
  since: number;
  phase: RidePhase;
  /** Paradas que quedan, con la bajada; null sin ubicarte en el recorrido. */
  stopsLeft: number | null;
  metersLeft: number | null;
  /** Ya se avisó la bajada de este tramo (una vez por bajada). */
  warned: boolean;
  locationError: MyLocationError | null;
}

let alert: RideAlert | null = null;
const listeners = new Set<() => void>();
const expiredListeners = new Set<(alert: RideAlert) => void>();

/** Lo que no se muestra: los trazados del tramo en curso y dónde se te vio. */
let tracks: RideTrack[] = [];
let last: RideLast | null = null;
let seen = false;
let expiryTimer: ReturnType<typeof setTimeout> | null = null;
let arrivedTimer: ReturnType<typeof setTimeout> | null = null;
let unsubscribeLocation: (() => void) | null = null;
/** La ubicación la encendió el aviso: se apaga al terminar. */
let ownsLocation = false;
let wakeLock: { release(): Promise<void> } | null = null;
let visibilityListener: (() => void) | null = null;

function emit(next: RideAlert | null): void {
  alert = next;
  for (const listener of listeners) listener();
}

export function getRideAlert(): RideAlert | null {
  return alert;
}

export function subscribeRideAlert(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Se llama cuando el aviso se apaga solo a las 2 h, con el que se apagó. */
export function subscribeRideAlertExpired(listener: (alert: RideAlert) => void): () => void {
  expiredListeners.add(listener);
  return () => {
    expiredListeners.delete(listener);
  };
}

function buildTracks(leg: RideAlertLeg): RideTrack[] {
  return leg.lines.flatMap((line) => rideTrack(line.path, line.stops, leg.boardStopId, leg.alightStopId) ?? []);
}

function enterLeg(index: number): void {
  if (!alert) return;
  tracks = buildTracks(alert.legs[index]);
  last = null;
  seen = false;
  emit({ ...alert, leg: index, phase: 'locating', stopsLeft: null, metersLeft: null, warned: false });
  update();
}

function vibrate(): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate(RIDE_ALERT.vibrateMs);
  } catch {
    // Sin vibración queda el aviso en pantalla.
  }
}

function update(): void {
  if (!alert || arrivedTimer != null) return;
  const loc = getMyLocation();
  if (loc.status === 'error' || loc.status === 'off') {
    emit({ ...alert, phase: 'no-location', stopsLeft: null, metersLeft: null, locationError: loc.error });
    return;
  }
  if (loc.status !== 'on' || !loc.fix) {
    if (alert.phase !== 'locating') emit({ ...alert, phase: 'locating', locationError: null });
    return;
  }
  const position = ridePosition(tracks, loc.fix, last);
  if (position.kind === 'imprecise') {
    emit({ ...alert, phase: 'imprecise', locationError: null });
    return;
  }
  if (position.kind === 'off') {
    emit({ ...alert, phase: seen ? 'lost' : 'waiting', stopsLeft: null, metersLeft: null, locationError: null });
    return;
  }
  seen = true;
  last = { line: position.line, along: position.along };
  const base = { ...alert, stopsLeft: position.stopsLeft, metersLeft: position.metersLeft, locationError: null };
  if (position.arrived) {
    // Sin el aviso de antes (el GPS saltó la parada anterior), se avisa al llegar: igual una vez.
    if (!alert.warned) vibrate();
    emit({ ...base, phase: 'arrived', warned: true });
    arrivedTimer = setTimeout(afterArrival, RIDE_ALERT.arrivedMs);
    return;
  }
  if (position.near && !alert.warned) {
    vibrate();
    emit({ ...base, phase: 'near', warned: true });
    return;
  }
  emit({ ...base, phase: position.near ? 'near' : 'riding' });
}

function afterArrival(): void {
  arrivedTimer = null;
  if (!alert) return;
  if (alert.leg + 1 < alert.legs.length) enterLeg(alert.leg + 1);
  else stopRideAlert();
}

async function requestWakeLock(): Promise<void> {
  const nav = typeof navigator !== 'undefined' ? (navigator as Navigator & { wakeLock?: { request(type: 'screen'): Promise<{ release(): Promise<void> }> } }) : null;
  if (!nav?.wakeLock || wakeLock || document.visibilityState !== 'visible') return;
  try {
    const lock = await nav.wakeLock.request('screen');
    // Se apagó mientras se pedía.
    if (!alert) await lock.release();
    else wakeLock = lock;
  } catch {
    // Sin permiso o sin batería: el aviso sigue mientras la pantalla esté encendida.
  }
}

function releaseWakeLock(): void {
  const lock = wakeLock;
  wakeLock = null;
  lock?.release().catch(() => undefined);
}

/**
 * Empieza a avisar antes de cada bajada del viaje (uno a la vez: reemplaza al
 * anterior). Tramos sin trazado utilizable quedan «sin ubicarte».
 */
export function startRideAlert(journeyKey: string, legs: readonly RideAlertLeg[]): void {
  if (legs.length === 0) return;
  stopRideAlert();
  alert = {
    journeyKey,
    legs,
    leg: 0,
    since: Date.now(),
    phase: 'locating',
    stopsLeft: null,
    metersLeft: null,
    warned: false,
    locationError: null,
  };
  expiryTimer = setTimeout(expire, RIDE_ALERT.maxMs);
  const loc = getMyLocation();
  if (loc.status === 'off' || loc.status === 'error') {
    ownsLocation = true;
    startMyLocation(false);
    // Arriba de la micro «Cerca de ti» cambiaría a cada cuadra: el aviso ya dice lo que importa.
    dismissNearby();
  }
  unsubscribeLocation = subscribeMyLocation(update);
  if (typeof document !== 'undefined') {
    // Al volver a la pestaña el navegador soltó la pantalla encendida: se pide otra vez.
    visibilityListener = () => {
      if (document.visibilityState === 'visible') void requestWakeLock();
      else wakeLock = null;
    };
    document.addEventListener('visibilitychange', visibilityListener);
    void requestWakeLock();
  }
  enterLeg(0);
}

/** Deja de avisar (a mano, al llegar a la última bajada o a las 2 h). */
export function stopRideAlert(): void {
  if (!alert) return;
  if (expiryTimer != null) clearTimeout(expiryTimer);
  if (arrivedTimer != null) clearTimeout(arrivedTimer);
  expiryTimer = null;
  arrivedTimer = null;
  unsubscribeLocation?.();
  unsubscribeLocation = null;
  if (visibilityListener && typeof document !== 'undefined') document.removeEventListener('visibilitychange', visibilityListener);
  visibilityListener = null;
  releaseWakeLock();
  tracks = [];
  last = null;
  seen = false;
  emit(null);
  if (ownsLocation) {
    ownsLocation = false;
    if (getMyLocation().status !== 'off') stopMyLocation();
  }
}

function expire(): void {
  const ended = alert;
  if (!ended) return;
  stopRideAlert();
  for (const listener of expiredListeners) listener(ended);
}
