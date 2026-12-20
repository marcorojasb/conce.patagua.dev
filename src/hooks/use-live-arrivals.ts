// Llegadas en vivo al paradero abierto, vía /api/stop-arrivals (intermediaria
// de la fuente de Transapp; ver api/stop-arrivals.ts). Solo se consulta un
// paradero a la vez —el que está abierto— y solo con la pestaña visible.
//
// Ritmo: cada 30 s; tras una falla, 60 s; tras tres seguidas, 5 min. Las
// reglas sobre qué se muestra (respuesta vacía dudosa, edad del dato, notas
// "sin datos en vivo") viven en src/realtime/live-arrivals.ts.
//
// En cada vuelta, después de la lista, se consulta el GPS de todas las líneas
// del paradero (/api/route-vehicles): con él el visor estima los minutos de
// cada micro que viene, suma las que la lista no trae y saca las que ya
// pasaron (src/realtime/stop-gps.ts, «Minutos con el GPS» en
// live-arrivals.ts); una micro de la lista que el GPS no trae en esa
// consulta va con la posición que trae la lista (withListedPositions). La
// lista se muestra sin esperarlo. Las velocidades (/api/speeds) se piden solo
// si alguna viene.

import { useEffect, useSyncExternalStore } from 'react';
import { ROUTES_BY_ID } from '@/data/routes';
import { loadGpsFleet, onGpsFleetLoaded } from '@/realtime/gps-fleet';
import { findStop } from '@/lib/stop-index';
import {
  INITIAL_LIVE_STATE,
  applyFailure,
  applyGpsCompletion,
  applySnapshot,
  isUnannounced,
  liveStopCode,
  markElectricArrivals,
  nextPollDelay,
  parseStopInfo,
  type LiveArrivalsState,
  type LiveFailure,
} from '@/realtime/live-arrivals';
import { CLOCK_SKEW_TOLERANCE_MS, fetchRouteVehicles, keepMissingVehicles, type ServiceGps } from '@/realtime/route-vehicles';
import { loadBusSpeeds, SPEEDS_REFRESH_MS } from '@/realtime/segment-speeds';
import {
  STOP_GPS,
  approachArrivals,
  listedPositionAt,
  sourceRejected,
  stopGpsSelection,
  stopGpsVehicles,
  stopHoldMs,
} from '@/realtime/stop-gps';

const ENDPOINT = '/api/stop-arrivals';
const REQUEST_TIMEOUT_MS = 12_000;
const HIDDEN_RECHECK_MS = 30_000;

interface StopArrivalsResponse {
  fetchedAt?: unknown;
  data?: unknown;
  error?: unknown;
}

export interface LiveArrivalsSnapshot {
  /** Id del paradero en el visor ("gtfs-stop-20318"). */
  stopId: string | null;
  /** Su código en la fuente ("P20318"). */
  stopCode: string | null;
  state: LiveArrivalsState;
  loading: boolean;
}

const IDLE: LiveArrivalsSnapshot = { stopId: null, stopCode: null, state: INITIAL_LIVE_STATE, loading: false };

let snapshot = IDLE;
/** Hasta cuándo no se pide GPS (hora del equipo): la fuente rechazó consultas. Vale para cualquier paradero. */
let gpsPausedUntil = 0;
/** El GPS de la vuelta anterior del paradero abierto: la fuente deja fuera de cada consulta a algunas micros que siguen transmitiendo (keepMissingVehicles). */
let lastGps: { stopId: string; services: Record<string, ServiceGps> } | null = null;
let timer: number | null = null;
let inFlight: AbortController | null = null;
const listeners = new Set<() => void>();

function setSnapshot(next: LiveArrivalsSnapshot): void {
  snapshot = next;
  for (const listener of listeners) listener();
}

// La lista de eléctricas (/api/fleet) puede llegar después de la primera consulta: marca las llegadas ya a la vista.
onGpsFleetLoaded(() => {
  const state = markElectricArrivals(snapshot.state);
  if (state !== snapshot.state) setSnapshot({ ...snapshot, state });
});

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): LiveArrivalsSnapshot {
  return snapshot;
}

function failureFrom(status: number, body: StopArrivalsResponse | null): LiveFailure {
  if (body?.error === 'unconfigured') return 'unconfigured';
  if (status === 429 || body?.error === 'rate_limited') return 'rate_limited';
  return 'unavailable';
}

async function loadOnce(stopCode: string, signal: AbortSignal): Promise<LiveArrivalsState> {
  const current = snapshot.state;
  let res: Response;
  try {
    res = await fetch(`${ENDPOINT}?stop=${encodeURIComponent(stopCode)}`, { signal });
  } catch (err) {
    if (signal.aborted && !(err instanceof DOMException && err.name === 'TimeoutError')) throw err;
    return applyFailure(current, 'unavailable');
  }
  let body: StopArrivalsResponse | null = null;
  try {
    body = (await res.json()) as StopArrivalsResponse;
  } catch {
    body = null;
  }
  if (!res.ok) return applyFailure(current, failureFrom(res.status, body));
  if (!body || typeof body.fetchedAt !== 'number') return applyFailure(current, 'unreadable');
  const parsed = parseStopInfo(body.data, body.fetchedAt);
  return parsed.ok ? applySnapshot(current, parsed.snapshot) : applyFailure(current, 'unreadable');
}

/**
 * Lo que el GPS de las líneas del paradero dice de sus micros (stop-gps.ts):
 * pide todos los sentidos del paradero. Sin un dato al día de la fuente no se
 * pide; si el GPS no responde, queda lo de la vuelta anterior (liveView lo
 * deja hasta que su GPS tenga GPS_ONLY_MAX_AGE_MS), y si la fuente rechazó
 * consultas, no se pide durante STOP_GPS.pauseMs. Una micro que la fuente
 * dejó fuera de esta consulta sigue con su posición de la vuelta anterior
 * (keepMissingVehicles).
 */
async function completeWithGps(stopId: string, state: LiveArrivalsState, signal: AbortSignal): Promise<LiveArrivalsState> {
  const { snapshot } = state;
  if (!snapshot || state.lastFailure) return state;
  if (Date.now() < gpsPausedUntil) return state;
  const routes = (findStop(stopId)?.routes ?? []).flatMap((id) => ROUTES_BY_ID.get(id) ?? []);
  const selection = stopGpsSelection(stopId, routes);
  if (selection.pairs.length === 0) return applyGpsCompletion(state, null);
  const result = await fetchRouteVehicles(selection.pairs, signal);
  const receivedAt = Date.now();
  if (result.ok ? sourceRejected(result.response.services) : result.failure === 'rate_limited') {
    gpsPausedUntil = receivedAt + STOP_GPS.pauseMs;
  }
  if (!result.ok) return state;
  // Las horas del GPS son del reloj del servidor: con el equipo corrido se pasan al suyo (sourceClock).
  const skew = receivedAt - result.response.fetchedAt;
  const deviceOffset = Math.abs(skew) > CLOCK_SKEW_TOLERANCE_MS ? skew : 0;
  const sourceNow = receivedAt - deviceOffset;
  const services = keepMissingVehicles(lastGps?.stopId === stopId ? lastGps.services : {}, result.response.services, sourceNow);
  lastGps = { stopId, services };
  // Lo que la lista anuncia ahora (sin las que retuvo el visor): la posición
  // de una micro que el GPS no trae en esta consulta (withListedPositions).
  const positionAt = listedPositionAt(result.response.services, snapshot.fetchedAt);
  const listed =
    positionAt == null
      ? null
      : { arrivals: snapshot.arrivals.filter((arrival) => !isUnannounced(arrival, snapshot.fetchedAt)), positionAt };
  const { approaching, passed } = stopGpsVehicles(stopId, selection, services, sourceNow, listed);
  const speeds = approaching.length > 0 ? await loadBusSpeeds(SPEEDS_REFRESH_MS).catch(() => null) : null;
  return applyGpsCompletion(state, {
    fetchedAt: receivedAt,
    arrivals: approachArrivals(approaching, speeds, sourceNow, deviceOffset, stopHoldMs(speeds, stopId, sourceNow)),
    passed,
  });
}

function clearTimer(): void {
  if (timer != null) window.clearTimeout(timer);
  timer = null;
}

function stop(): void {
  clearTimer();
  inFlight?.abort();
  inFlight = null;
  lastGps = null;
  setSnapshot(IDLE);
}

/** Una consulta con su propio límite de tiempo; el controlador queda en `inFlight` para poder cortarla. */
async function withTimeout<T>(run: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const ctrl = new AbortController();
  inFlight = ctrl;
  const timeout = window.setTimeout(() => ctrl.abort(new DOMException('timeout', 'TimeoutError')), REQUEST_TIMEOUT_MS);
  try {
    return await run(ctrl.signal);
  } finally {
    window.clearTimeout(timeout);
    if (inFlight === ctrl) inFlight = null;
  }
}

async function poll(stopId: string, stopCode: string): Promise<void> {
  if (snapshot.stopId !== stopId) return;
  if (document.hidden) {
    timer = window.setTimeout(() => void poll(stopId, stopCode), HIDDEN_RECHECK_MS);
    return;
  }
  setSnapshot({ ...snapshot, loading: true });
  try {
    const next = await withTimeout((signal) => loadOnce(stopCode, signal));
    if (snapshot.stopId !== stopId) return;
    setSnapshot({ stopId, stopCode, state: next, loading: false });
    // Si completar con el GPS falla por lo que sea, queda la lista tal cual:
    // nunca corta el ritmo de las consultas.
    const completed = await withTimeout((signal) => completeWithGps(stopId, next, signal)).catch(() => next);
    if (snapshot.stopId !== stopId) return;
    if (completed !== next) setSnapshot({ ...snapshot, state: completed });
    timer = window.setTimeout(() => void poll(stopId, stopCode), nextPollDelay(next.failures));
  } catch {
    // Abortado porque se cerró o cambió el paradero: el dueño es otro.
  }
}

/**
 * «Reintentar ahora» de la fuente caída: consulta ya el paradero abierto, sin
 * esperar el próximo intento (1 o 5 min). Si ya hay una consulta en curso, no
 * hace nada; el ritmo sigue contando las fallas.
 */
export function retryLiveArrivals(): void {
  const { stopId, stopCode } = snapshot;
  if (!stopId || !stopCode || inFlight) return;
  clearTimer();
  void poll(stopId, stopCode);
}

function start(stopId: string, stopCode: string): void {
  clearTimer();
  inFlight?.abort();
  inFlight = null;
  setSnapshot({ stopId, stopCode, state: INITIAL_LIVE_STATE, loading: true });
  void poll(stopId, stopCode);
}

/** Las llegadas en vivo del paradero `stopId` (id del visor), o nada si es null o la fuente no lo sigue. */
export function useLiveArrivals(stopId: string | null): LiveArrivalsSnapshot {
  const current = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const stopCode = stopId ? liveStopCode(stopId) : null;

  // react-doctor-disable-next-line react-doctor/no-fetch-in-effect -- El fetch vive en el store externo (start → poll) con AbortController, timeout y ritmo variable; el proyecto no usa librería de data fetching.
  useEffect(() => {
    if (!stopId || !stopCode) return;
    // La lista de eléctricas (src/realtime/gps-fleet.ts) marca las micros: una vez por visita.
    loadGpsFleet();
    start(stopId, stopCode);
    return stop;
  }, [stopId, stopCode]);

  // Al volver la señal se consulta ya: tras varias fallas seguidas el próximo
  // intento podía estar hasta 5 min más allá.
  useEffect(() => {
    if (!stopCode) return;
    window.addEventListener('online', retryLiveArrivals);
    return () => window.removeEventListener('online', retryLiveArrivals);
  }, [stopCode]);

  return stopId != null && current.stopId === stopId ? current : IDLE;
}

/**
 * Lo que ya trae la consulta en curso (el paradero de la ficha, la isla o
 * Cerca de ti), sin pedir otro: el planificador lo usa en vez de consultar ese
 * mismo paradero otra vez.
 */
export function useCurrentLiveArrivals(): LiveArrivalsSnapshot {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
