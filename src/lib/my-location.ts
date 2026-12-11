// Ubicación del usuario ("Mi ubicación"), fuera de React como map-viewport.ts:
// el punto del mapa, el botón y "Cerca de ti" se suscriben aquí.
//
// Privacidad: la posición vive solo en la memoria de esta pestaña. No va a la
// URL, al historial, a localStorage ni a ningún servidor (el visor no tiene
// uno que la reciba); al recargar o cerrar la pestaña se pierde. Solo sale si
// el usuario la pone a mano como origen del planificador, que sí va en el
// enlace, como cualquier punto A/B.
//
// Se pide con watchPosition (alta precisión) y se deja de pedir con la pestaña
// oculta, para no gastar batería; al volver se pide de nuevo. Un timeout o una
// falta de señal pasajera con una posición ya conocida no es error (un túnel,
// un edificio): se sigue mostrando la última y se siguen pidiendo, porque el
// navegador sigue mandando posiciones después de esos errores.

export type MyLocationStatus = 'off' | 'locating' | 'on' | 'error';
export type MyLocationError = 'denied' | 'unavailable' | 'timeout' | 'unsupported';

export interface MyLocationFix {
  lat: number;
  lng: number;
  /** Radio de precisión en metros (68 % según la API). */
  accuracy: number;
  /** Grados desde el norte; null quieto o sin brújula. */
  heading: number | null;
  /** Date.now() al recibirla. */
  at: number;
}

export interface MyLocationState {
  status: MyLocationStatus;
  fix: MyLocationFix | null;
  error: MyLocationError | null;
  /** El mapa sigue al punto; arrastrar el mapa lo apaga. */
  follow: boolean;
  /** Sube en cada encendido: distingue la primera posición de una sesión de las siguientes. */
  session: number;
}

const WATCH_OPTIONS: PositionOptions = { enableHighAccuracy: true, maximumAge: 10_000, timeout: 20_000 };

let state: MyLocationState = { status: 'off', fix: null, error: null, follow: false, session: 0 };
let watchId: number | null = null;
let hiddenListener: (() => void) | null = null;
const listeners = new Set<() => void>();

function set(patch: Partial<MyLocationState>): void {
  state = { ...state, ...patch };
  for (const listener of listeners) listener();
}

export function getMyLocation(): MyLocationState {
  return state;
}

export function subscribeMyLocation(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function geolocation(): Geolocation | null {
  if (typeof navigator === 'undefined' || !navigator.geolocation) return null;
  // Fuera de HTTPS (o localhost) el navegador la niega sin preguntar.
  if (typeof window !== 'undefined' && window.isSecureContext === false) return null;
  return navigator.geolocation;
}

function onPosition(position: GeolocationPosition): void {
  if (state.status === 'off') return;
  const { latitude, longitude, accuracy, heading, speed } = position.coords;
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return;
  set({
    status: 'on',
    error: null,
    fix: {
      lat: latitude,
      lng: longitude,
      accuracy: Number.isFinite(accuracy) ? accuracy : 0,
      heading: heading != null && Number.isFinite(heading) && (speed ?? 0) > 0.5 ? heading : null,
      at: Date.now(),
    },
  });
}

function onPositionError(error: GeolocationPositionError): void {
  if (state.status === 'off') return;
  if ((error.code === error.TIMEOUT || error.code === error.POSITION_UNAVAILABLE) && state.fix) return;
  const code: MyLocationError =
    error.code === error.PERMISSION_DENIED ? 'denied' : error.code === error.TIMEOUT ? 'timeout' : 'unavailable';
  clearWatch();
  detachVisibility();
  set({ status: 'error', error: code, follow: false });
}

function clearWatch(): void {
  if (watchId != null) geolocation()?.clearWatch(watchId);
  watchId = null;
}

function watch(): void {
  const geo = geolocation();
  if (!geo || watchId != null) return;
  watchId = geo.watchPosition(onPosition, onPositionError, WATCH_OPTIONS);
}

function attachVisibility(): void {
  if (hiddenListener || typeof document === 'undefined') return;
  hiddenListener = () => {
    if (state.status === 'off' || state.status === 'error') return;
    if (document.visibilityState === 'hidden') clearWatch();
    else watch();
  };
  document.addEventListener('visibilitychange', hiddenListener);
}

function detachVisibility(): void {
  if (hiddenListener && typeof document !== 'undefined') document.removeEventListener('visibilitychange', hiddenListener);
  hiddenListener = null;
}

/** Empieza a pedir la ubicación (el navegador pregunta la primera vez). Con `follow`, el mapa la sigue. */
export function startMyLocation(follow = true): void {
  if (state.status === 'locating' || state.status === 'on') {
    if (follow !== state.follow) set({ follow });
    return;
  }
  if (!geolocation()) {
    set({ status: 'error', error: 'unsupported', fix: null, follow: false, session: state.session + 1 });
    return;
  }
  set({ status: 'locating', error: null, fix: null, follow, session: state.session + 1 });
  attachVisibility();
  watch();
}

export function stopMyLocation(): void {
  clearWatch();
  detachVisibility();
  set({ status: 'off', fix: null, error: null, follow: false });
}

export function setMyLocationFollow(follow: boolean): void {
  if (state.follow !== follow && (state.status === 'on' || state.status === 'locating')) set({ follow });
}

/**
 * La posición actual, o la primera que llegue (encendiendo la ubicación sin
 * seguirla si estaba apagada). Rechaza con el código de error.
 */
export function nextMyLocationFix(): Promise<MyLocationFix> {
  if (state.status === 'on' && state.fix) return Promise.resolve(state.fix);
  return new Promise((resolve, reject) => {
    const unsubscribe = subscribeMyLocation(() => {
      if (state.status === 'on' && state.fix) {
        unsubscribe();
        resolve(state.fix);
      } else if (state.status === 'error' || state.status === 'off') {
        unsubscribe();
        reject(new Error(state.error ?? 'off'));
      }
    });
    // Sin geolocalización falla en el acto: el listener ya lo rechaza.
    startMyLocation(state.follow);
  });
}

/** Caja del Gran Concepción (la misma con que se validan los puntos A/B de un enlace). */
const REGION = { minLat: -37.6, maxLat: -36.3, minLng: -73.6, maxLng: -72.5 };

export function inGranConcepcion(lat: number, lng: number): boolean {
  return lat >= REGION.minLat && lat <= REGION.maxLat && lng >= REGION.minLng && lng <= REGION.maxLng;
}

export const MY_LOCATION_ERROR_TEXT: Record<MyLocationError, string> = {
  denied: 'No hay permiso para usar tu ubicación: actívalo en los permisos del sitio en tu navegador',
  unavailable: 'No se pudo obtener tu ubicación (sin señal de GPS ni de red)',
  timeout: 'Tu ubicación tardó demasiado en llegar; vuelve a intentarlo',
  unsupported: 'Este navegador no permite usar tu ubicación',
};
