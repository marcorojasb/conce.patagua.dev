// «Ir»: el viaje del planificador paso a paso. Con una opción abierta, guía
// por cada etapa (caminar al paradero, esperar, ir arriba y bajarse, caminar
// a B) según tu ubicación, y avisa una vez antes de cada bajada, con una
// vibración y un aviso en pantalla (decisión de quien administra el sitio,
// 4-12-2026). Mientras caminas al paradero o esperas, el visor consulta en
// vivo ese paradero (un paradero en vivo a la vez: src/hooks/use-vehicle-sources.ts)
// y la isla sobre el mapa (src/components/trip-guide-island.tsx) muestra las
// micros de tu tramo que vienen. Sin ubicación, la isla sigue igual y se
// avanza a mano con ‹ y ›.
//
// Privacidad: el viaje, la etapa y tu posición viven solo en la memoria de
// este módulo y de src/lib/my-location.ts: nunca a la URL, al historial, a
// localStorage, a logs ni a un servidor (AGENTS.md). Se pierden al recargar.
// Arriba de la micro no usa el GPS de las micros: solo tu ubicación.
//
// El navegador deja de dar la ubicación con la pestaña oculta o la pantalla
// apagada, así que mientras guía se pide la pantalla encendida (Screen Wake
// Lock, donde existe). Si la ubicación estaba apagada, se enciende y se apaga
// al terminar. Se apaga solo a las 2 h.

import type { MyLocationError } from '@/lib/my-location';
import { getMyLocation, setMyLocationFollow, startMyLocation, stopMyLocation, subscribeMyLocation } from '@/lib/my-location';
import { distanceMeters } from '@/lib/geo';
import { dismissNearby } from '@/lib/nearby';
import { unfollowStop } from '@/lib/followed-stop';
import { RIDE, rideBoardedAt, ridePosition, rideTrack, type RideLast, type RideTrack } from '@/lib/ride-progress';
import type { Journey } from '@/lib/journeys';
import type { RouteMode } from '@/lib/route-labels';
import type { LatLngTuple, Stop } from '@/types/transport';

export const GUIDE = {
  /** Se apaga solo. */
  maxMs: 2 * 60 * 60_000,
  /** Cuánto se muestra «Llegaste» antes de pasar a la etapa siguiente (o terminar). */
  arrivedMs: 10_000,
  /** Una sola vibración por bajada. */
  vibrateMs: 600,
  /** A pie, a esto o menos del paradero ya llegaste: a esperar (el GPS de un teléfono en la calle yerra 10 a 30 m). */
  atStopM: 40,
  /** Esperando, más lejos que esto del paradero volviste a caminar (más que atStopM: así no salta de una a otra). */
  leftStopM: 120,
  /** Por el recorrido, esto más allá de la subida: ya vas arriba (más que lo que se camina por la vereda junto al paradero). */
  boardedM: 120,
  /**
   * Caminando, para saltarse la espera hace falta verte avanzar esto por el
   * recorrido, en su sentido y pasada la subida: una sola posición ahí puede
   * ser la vereda de una calle por donde va la micro.
   */
  boardedMoveM: 60,
  /** A esto o menos de B, llegaste. */
  atEndM: 40,
  /** Tras ‹ o ›, cuánto no se cambia de etapa solo: lo que eligió la persona manda un rato. */
  manualHoldMs: 30_000,
} as const;

/** Menos que esto a pie es el mismo punto: no hay etapa a pie (como SAME_SPOT_M del pase). */
export const SAME_SPOT_M = 15;

/** Un sentido de una línea que sirve para el tramo (sus paraderos y trazado, como `legsOf`). */
export interface GuideLine {
  path: readonly LatLngTuple[];
  stops: readonly Pick<Stop, 'id' | 'lat' | 'lng'>[];
}

export interface GuideStop {
  id: string;
  name: string;
  lat: number;
  lng: number;
}

/** Un tramo en micro o tren del viaje. */
export interface GuideLeg {
  /** La primera es la que se muestra; las demás, las que hacen el mismo tramo. */
  lines: GuideLine[];
  code: string;
  color: string;
  mode: RouteMode;
  /** Hacia dónde va («Higueras»). */
  destination: string;
  /** Los recorridos del tramo (el suyo y los que hacen el mismo tramo): qué llegadas en vivo son tuyas. */
  routeIds: readonly string[];
  /** Las que hacen el mismo tramo, para mostrarlas junto a la insignia. */
  others: readonly { code: string; color: string }[];
  board: GuideStop;
  alight: GuideStop;
  /** Paradas y kilómetros del tramo, como en el pase. */
  stops: number;
  km: number;
  /** Con horario (Biotrén, 201): minuto del día de Chile en que sale de la subida la que se alcanza; si no, null. */
  departure: number | null;
  /** Cada cuánto pasa, en minutos; null si no se sabe. */
  headwayMin: number | null;
}

/** El viaje que se sigue: sus puntas, sus tramos y lo que se camina antes de cada uno y al final. */
export interface GuideTrip {
  /** La opción del planificador (`Journey.key`). */
  key: string;
  a: { lat: number; lng: number };
  b: { lat: number; lng: number };
  legs: readonly GuideLeg[];
  /** Metros a pie antes de cada tramo (desde A o desde la bajada anterior) y, el último, de la bajada a B. */
  walks: readonly number[];
  /** Minutos de cada etapa para la tira de avance (en el orden de `guideStages`); null sin minutos medidos. */
  minutes: readonly number[] | null;
  /** La opción del planificador, para dibujarla en el mapa con el planificador cerrado. */
  journey?: Journey;
  /** Sus trechos a pie por calles, si se trazaron (como `openWalkPaths` del planificador); null: en recta. */
  walkPaths?: LatLngTuple[][] | null;
}

export type GuideStage =
  /** A pie hasta la subida del tramo `leg`; con `leg` igual a la cantidad de tramos, hasta B. */
  | { kind: 'walk'; leg: number; meters: number }
  | { kind: 'wait'; leg: number }
  | { kind: 'ride'; leg: number };

export type GuidePhase =
  /** Esperando la primera ubicación. */
  | 'locating'
  /** Sin permiso, sin señal o con la ubicación apagada: se avanza a mano. */
  | 'no-location'
  | 'imprecise'
  /** En camino: a pie, esperando o arriba con las paradas contadas. */
  | 'going'
  /** Arriba: todavía no se te ve en el recorrido del tramo. */
  | 'off-route'
  /** Arriba: ibas en el recorrido y ya no. */
  | 'lost'
  /** Arriba: la bajada es la próxima o queda a 300 m o menos. */
  | 'near'
  /** En la bajada de un tramo. */
  | 'arrived'
  /** En B. */
  | 'done';

export interface TripGuide {
  trip: GuideTrip;
  stages: readonly GuideStage[];
  /** Índice de la etapa en curso. */
  stage: number;
  since: number;
  phase: GuidePhase;
  /** A pie: metros hasta el paradero o B (por calles, según lo que mide el pase); arriba: hasta la bajada. */
  metersLeft: number | null;
  /** Arriba: paradas que quedan, con la bajada. */
  stopsLeft: number | null;
  /** Ya se avisó la bajada de este tramo (una vez por bajada). */
  warned: boolean;
  /** La etapa la eligió la persona con ‹ o › (no se mueve sola por un rato). */
  manual: boolean;
  locationError: MyLocationError | null;
}

/** Las etapas de A a B, en orden: a pie solo donde hay que caminar; esperar y subir en cada tramo. */
export function guideStages(trip: Pick<GuideTrip, 'legs' | 'walks'>): GuideStage[] {
  const stages: GuideStage[] = [];
  trip.legs.forEach((leg, i) => {
    const meters = trip.walks[i] ?? 0;
    const sameStop = i > 0 && trip.legs[i - 1].alight.id === leg.board.id;
    if (meters >= SAME_SPOT_M || (i > 0 && !sameStop && meters > 0)) stages.push({ kind: 'walk', leg: i, meters });
    stages.push({ kind: 'wait', leg: i });
    stages.push({ kind: 'ride', leg: i });
  });
  const last = trip.walks[trip.legs.length] ?? 0;
  if (last >= SAME_SPOT_M) stages.push({ kind: 'walk', leg: trip.legs.length, meters: last });
  return stages;
}

/** Dónde empieza y termina cada trecho a pie (`walks[i]`): de A o de la bajada anterior, a la subida o a B. */
function walkEnds(trip: GuideTrip, leg: number): { from: LatLngTuple; to: LatLngTuple } {
  const from = leg === 0 ? trip.a : trip.legs[leg - 1].alight;
  const to = leg < trip.legs.length ? trip.legs[leg].board : trip.b;
  return { from: [from.lat, from.lng], to: [to.lat, to.lng] };
}

/**
 * Cuánto más largo es el trecho a pie por las calles que en línea recta (lo
 * que midió el planificador contra la recta), para decir los metros que
 * quedan desde donde estás: entre 1 y 2,5, como el rodeo de las calles.
 */
export function walkDetour(trip: GuideTrip, leg: number): number {
  const { from, to } = walkEnds(trip, leg);
  const straight = distanceMeters(from, to);
  const planned = trip.walks[leg] ?? 0;
  if (straight < SAME_SPOT_M || planned <= 0) return 1;
  return Math.min(2.5, Math.max(1, planned / straight));
}

/** El paradero que se consulta en vivo: el de la subida mientras se camina a él o se espera; null arriba o caminando a B. */
export function guideLiveStopId(guide: TripGuide | null): string | null {
  if (!guide) return null;
  const stage = guide.stages[guide.stage];
  if (!stage || stage.kind === 'ride' || stage.leg >= guide.trip.legs.length) return null;
  return guide.trip.legs[stage.leg].board.id;
}

let guide: TripGuide | null = null;
const listeners = new Set<() => void>();
const expiredListeners = new Set<(guide: TripGuide) => void>();

/** Lo que no se muestra: los trazados del tramo en curso y dónde se te vio. */
let tracks: RideTrack[] = [];
let last: RideLast | null = null;
let seen = false;
/** Caminando: cuánto pasada la subida se te vio sobre el recorrido (para ver si avanzas como la micro). */
let boardedFrom: number | null = null;
let manualUntil = 0;
let expiryTimer: ReturnType<typeof setTimeout> | null = null;
let arrivedTimer: ReturnType<typeof setTimeout> | null = null;
let unsubscribeLocation: (() => void) | null = null;
/** La ubicación la encendió «Ir»: se apaga al terminar. */
let ownsLocation = false;
let wakeLock: { release(): Promise<void> } | null = null;
let visibilityListener: (() => void) | null = null;

function emit(next: TripGuide | null): void {
  guide = next;
  for (const listener of listeners) listener();
}

export function getTripGuide(): TripGuide | null {
  return guide;
}

export function subscribeTripGuide(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Se llama cuando «Ir» se apaga solo a las 2 h, con el viaje en la etapa en que iba. */
export function subscribeTripGuideExpired(listener: (guide: TripGuide) => void): () => void {
  expiredListeners.add(listener);
  return () => {
    expiredListeners.delete(listener);
  };
}

function legTracks(leg: GuideLeg): RideTrack[] {
  return leg.lines.flatMap((line) => rideTrack(line.path, line.stops, leg.board.id, leg.alight.id) ?? []);
}

/** Pasa a la etapa `index` (sin ubicarte todavía en ella) y, si no la eligió la persona, mira tu ubicación otra vez. */
function enter(index: number, manual: boolean): void {
  if (!guide) return;
  if (arrivedTimer != null) clearTimeout(arrivedTimer);
  arrivedTimer = null;
  const stage = guide.stages[index];
  tracks = stage.kind === 'walk' && stage.leg >= guide.trip.legs.length ? [] : legTracks(guide.trip.legs[stage.leg]);
  last = null;
  seen = false;
  boardedFrom = null;
  manualUntil = manual ? Date.now() + GUIDE.manualHoldMs : 0;
  emit({ ...guide, stage: index, phase: 'locating', metersLeft: null, stopsLeft: null, warned: false, manual });
  update();
}

function vibrate(): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate(GUIDE.vibrateMs);
  } catch {
    // Sin vibración queda el aviso en pantalla.
  }
}

/** Índice de la etapa de ese tipo y tramo (−1 si no hay). */
function stageIndex(kind: GuideStage['kind'], leg: number): number {
  return guide ? guide.stages.findIndex((stage) => stage.kind === kind && stage.leg === leg) : -1;
}

function update(): void {
  if (!guide || arrivedTimer != null) return;
  const loc = getMyLocation();
  if (loc.status === 'error' || loc.status === 'off') {
    emit({ ...guide, phase: 'no-location', metersLeft: null, stopsLeft: null, locationError: loc.error });
    return;
  }
  if (loc.status !== 'on' || !loc.fix) {
    if (guide.phase !== 'locating') emit({ ...guide, phase: 'locating', locationError: null });
    return;
  }
  const fix = loc.fix;
  if (!(fix.accuracy <= RIDE.maxAccuracyM)) {
    emit({ ...guide, phase: 'imprecise', locationError: null });
    return;
  }
  const auto = Date.now() >= manualUntil;
  const { trip } = guide;
  const stage = guide.stages[guide.stage];
  const here: LatLngTuple = [fix.lat, fix.lng];
  if (stage.kind === 'walk') {
    const toEnd = stage.leg >= trip.legs.length;
    const target = toEnd ? trip.b : trip.legs[stage.leg].board;
    const meters = distanceMeters(here, [target.lat, target.lng]);
    if (auto && toEnd && meters <= GUIDE.atEndM) return finish();
    if (auto && !toEnd) {
      // La ubicación llegó tarde y ya vas arriba (avanzando por el recorrido): se salta la espera.
      const past = rideBoardedAt(tracks, fix, GUIDE.boardedM);
      if (past == null) boardedFrom = null;
      else if (boardedFrom == null || past < boardedFrom) boardedFrom = past;
      else if (past - boardedFrom >= GUIDE.boardedMoveM) return enter(stageIndex('ride', stage.leg), false);
      if (meters <= GUIDE.atStopM) return enter(stageIndex('wait', stage.leg), false);
    }
    emit({ ...guide, phase: 'going', metersLeft: meters * walkDetour(trip, stage.leg), stopsLeft: null, locationError: null });
    return;
  }
  if (stage.kind === 'wait') {
    const board = trip.legs[stage.leg].board;
    const meters = distanceMeters(here, [board.lat, board.lng]);
    if (auto && rideBoardedAt(tracks, fix, GUIDE.boardedM) != null) return enter(stageIndex('ride', stage.leg), false);
    // Volviste a alejarte del paradero: otra vez a pie (solo si se llegaba caminando).
    const walk = stageIndex('walk', stage.leg);
    if (auto && walk >= 0 && meters > GUIDE.leftStopM) return enter(walk, false);
    emit({ ...guide, phase: 'going', metersLeft: meters, stopsLeft: null, locationError: null });
    return;
  }
  const position = ridePosition(tracks, fix, last);
  if (position.kind === 'imprecise') {
    emit({ ...guide, phase: 'imprecise', locationError: null });
    return;
  }
  if (position.kind === 'off') {
    emit({ ...guide, phase: seen ? 'lost' : 'off-route', stopsLeft: null, metersLeft: null, locationError: null });
    return;
  }
  seen = true;
  last = { line: position.line, along: position.along };
  const base = { ...guide, stopsLeft: position.stopsLeft, metersLeft: position.metersLeft, locationError: null };
  if (position.arrived && auto) {
    // Sin el aviso de antes (el GPS saltó la parada anterior), se avisa al llegar: igual una vez.
    if (!guide.warned) vibrate();
    emit({ ...base, phase: 'arrived', warned: true });
    arrivedTimer = setTimeout(afterArrival, GUIDE.arrivedMs);
    return;
  }
  if (position.near && !guide.warned) {
    vibrate();
    emit({ ...base, phase: 'near', warned: true });
    return;
  }
  emit({ ...base, phase: position.near ? 'near' : 'going' });
}

/** Tras «Llegaste a …»: la etapa siguiente o, en la última bajada sin caminar a B, el fin. */
function afterArrival(): void {
  arrivedTimer = null;
  if (!guide) return;
  if (guide.stage + 1 < guide.stages.length) enter(guide.stage + 1, false);
  else finish();
}

/** En B: «Llegaste» un rato y se apaga. */
function finish(): void {
  if (!guide) return;
  if (arrivedTimer != null) clearTimeout(arrivedTimer);
  emit({ ...guide, phase: 'done', metersLeft: 0, stopsLeft: null });
  arrivedTimer = setTimeout(() => {
    arrivedTimer = null;
    stopTripGuide();
  }, GUIDE.arrivedMs);
}

async function requestWakeLock(): Promise<void> {
  const nav = typeof navigator !== 'undefined' ? (navigator as Navigator & { wakeLock?: { request(type: 'screen'): Promise<{ release(): Promise<void> }> } }) : null;
  if (!nav?.wakeLock || wakeLock || document.visibilityState !== 'visible') return;
  try {
    const lock = await nav.wakeLock.request('screen');
    // Se apagó mientras se pedía.
    if (!guide) await lock.release();
    else wakeLock = lock;
  } catch {
    // Sin permiso o sin batería: sigue mientras la pantalla esté encendida.
  }
}

function releaseWakeLock(): void {
  const lock = wakeLock;
  wakeLock = null;
  lock?.release().catch(() => undefined);
}

/**
 * Empieza a guiar el viaje (uno a la vez: reemplaza al anterior), desde la
 * etapa `from` (0: desde A). Deja de seguir un paradero: «Ir» ya sigue el de
 * cada subida. Con `follow`, el mapa sigue tu ubicación.
 */
export function startTripGuide(trip: GuideTrip, { from = 0, follow = true }: { from?: number; follow?: boolean } = {}): void {
  const stages = guideStages(trip);
  if (trip.legs.length === 0 || stages.length === 0) return;
  stopTripGuide();
  unfollowStop();
  guide = {
    trip,
    stages,
    stage: Math.min(Math.max(0, from), stages.length - 1),
    since: Date.now(),
    phase: 'locating',
    metersLeft: null,
    stopsLeft: null,
    warned: false,
    manual: false,
    locationError: null,
  };
  expiryTimer = setTimeout(expire, GUIDE.maxMs);
  const loc = getMyLocation();
  if (loc.status === 'off' || loc.status === 'error') {
    ownsLocation = true;
    startMyLocation(follow);
    // «Cerca de ti» cambiaría a cada cuadra: la isla ya dice lo que importa.
    dismissNearby();
  } else if (follow) {
    setMyLocationFollow(true);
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
  enter(guide.stage, false);
}

/** ‹ y ›: la etapa anterior o la siguiente, elegida a mano (por un rato no cambia sola). */
export function stepTripGuide(delta: -1 | 1): void {
  if (!guide) return;
  // En B, ‹ vuelve a la última etapa (la que dijo «Llegaste»).
  const next = guide.phase === 'done' && delta < 0 ? guide.stage : guide.stage + delta;
  if (next < 0) return;
  if (next >= guide.stages.length) {
    finish();
    return;
  }
  enter(next, true);
}

/** Termina «Ir» (a mano, al llegar a B o a las 2 h). */
export function stopTripGuide(): void {
  if (!guide) return;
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
  boardedFrom = null;
  manualUntil = 0;
  emit(null);
  if (ownsLocation) {
    ownsLocation = false;
    if (getMyLocation().status !== 'off') stopMyLocation();
  }
}

function expire(): void {
  const ended = guide;
  if (!ended) return;
  stopTripGuide();
  for (const listener of expiredListeners) listener(ended);
}
