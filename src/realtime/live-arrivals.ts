// Llegadas en vivo a un paradero desde la fuente que usa la app de Transapp
// (phone.dtpr.transapp.cl/v7/phone/<zona>/stopInfo). No es un feed oficial ni
// documentado: el visor la consulta a través de /api/stop-arrivals (ver
// api/stop-arrivals.ts) y aquí solo se interpreta la respuesta cruda.
//
// Forma comprobada con respuestas reales (24-nov-2026, 6 paraderos de 6
// comunas): cada predicción trae `route` y `direction` ("I"/"R"), `epochTime`
// (s), `timeLabel`, `distance` (metros en línea recta, no por la ruta),
// `latitude`/`longitude` del bus, `licensePlate`, `tripId` y `realtime`
// (`true` si la predicción sale del GPS). Solo `realtime: true` cuenta como
// GPS: un valor ausente o de otro tipo ("false", 0, null) no.
//
// Reglas heredadas de la integración que ya funciona en otro proyecto:
// - Si la respuesta no se entiende o `predictions` no es una lista, es una
//   falla, no "sin micros".
// - Minutos desde `epochTime` (segundos Unix); si falta, el primer número de
//   `timeLabel` ("Llegando" = 0). Si ya debía pasar hace más de 2 min, se
//   descarta.
// - La fuente a veces responde vacío sin motivo (3 de 14 consultas el
//   20-nov): una respuesta vacía cuando la anterior tenía micros por llegar no
//   la reemplaza. El dato anterior sigue valiendo 10 min mostrando su edad.
// - Una línea sin micros con alerta "Servicio X (Ida) … tiempo real" se
//   muestra como "sin datos en vivo"; nunca se rellena con simuladas.
// - Una micro cuyo viaje todavía no sale de la cabecera no trae minutos de
//   llegada válidos (ver `tripDeparture`): se muestra su hora de salida.
// - La fuente deja de anunciar una micro en un paradero apenas vence la hora
//   que ella misma le estimó, aunque todavía no llegue: la micro sigue en la
//   lista hasta que el visor la da por pasada (ver `carryUnannounced`).
// - La lista a veces no trae una micro que el GPS de su línea ve venir: el
//   visor la suma, marcada (`unlisted`, ver src/realtime/stop-gps.ts).
// - Los minutos de una micro que el GPS de su línea ve venir los estima el
//   visor desde ese GPS con la velocidad medida, también si la lista la trae:
//   los de la fuente son optimistas cerca del paradero (ver «Minutos con el
//   GPS», más abajo).
// - Los minutos de la fuente que quedan (una micro con GPS que el visor no
//   puede cronometrar) van corregidos con lo que mide el recolector (ver
//   «Minutos de la app corregidos», más abajo).

import { chileClock } from '@/lib/chile-time';
import { lineFamily, routeLiveryName, routeMode, type LiveryName } from '@/lib/route-labels';
import { operatorColor } from '@/lib/operator-color';
import { appErrorLineKey, measuredAppError, visorMinutesShift, type AppErrorTable } from './app-error';
import { isElectricPlate } from './gps-fleet';
import type { Route, RouteDirection } from '@/types/transport';
import { SUFFIXED_SERVICE, SUFFIXED_WITH_DIRECTION, visorServiceName, visorServiceNames } from './source-names';

export { liveStopCode, visorServiceName, visorServiceNames } from './source-names';

export type LiveDirection = 'I' | 'R';

export interface LiveArrival {
  /** Nombre del servicio en la fuente, uno por sentido ("20A", "401I"): ver `liveServiceName`. */
  route: string;
  direction: LiveDirection | null;
  /** Llegada estimada (ms Unix). */
  arrivalAt: number;
  timeLabel: string | null;
  /** Metros en línea recta hasta el paradero, según la fuente. */
  distanceM: number | null;
  plate: string | null;
  tripId: string | null;
  /**
   * Salida programada desde la cabecera (ms Unix, del `tripId`: ver
   * `tripDeparture`) si al consultar el viaje todavía no salía; null si ya
   * había salido o no se sabe. Con salida, `arrivalAt` no vale.
   */
  departsAt: number | null;
  position: { lat: number; lng: number } | null;
  /** `true` solo si la fuente marca la predicción con `realtime: true` (GPS). */
  realtime: boolean;
  /** Bus con acceso universal según la fuente: ver `isUniversalAccessVehicle`. */
  universalAccess: boolean;
  /** Bus eléctrico: según el modelo de la micro en el registro del MTT (isElectricPlate) o la fuente (`isElectric: true`). */
  electric: boolean;
  /**
   * Consulta (ms Unix) en que la fuente la anunció por última vez: la del
   * dato, salvo en una que la fuente dejó de anunciar antes de que pasara
   * (`carryUnannounced`), cuya distancia y posición son de entonces.
   */
  seenAt: number;
  /**
   * Lo que dice el GPS de su línea si el visor la ve venir
   * (src/realtime/stop-gps.ts): la distancia por el recorrido y, con
   * `gps.timed`, `arrivalAt` es la hora que estima el visor, no la fuente.
   */
  gps?: GpsApproach;
  /**
   * La fuente no la anuncia ahora (su lista no la trae o la dejó de traer) y
   * el GPS de su línea la ve venir: la suma el visor.
   */
  unlisted?: boolean;
  /**
   * Lo que anunciaba la fuente cuando el visor cambió su hora por la del GPS
   * o por la suya corregida con lo medido (ms Unix).
   */
  announcedAt?: number;
  /** `arrivalAt` es la hora de la fuente corregida con lo medido (`appMinutesCorrection`), no la del GPS. */
  corrected?: boolean;
}

/** Lo que se sabe de una micro que el GPS de su línea ve venir al paradero. */
export interface GpsApproach {
  /** Metros por el recorrido desde su último GPS hasta el paradero. */
  alongM: number;
  /** Hora de ese GPS (ms Unix, en el reloj del equipo). */
  positionAt: number;
  /** Rumbo de ese GPS en grados (0 = N), o null. */
  bearing: number | null;
  /**
   * La mayor parte del camino tiene velocidad medida: la hora que estima el
   * visor vale. Si no, una que la lista trae queda con los minutos de la
   * fuente, y en una que no trae la hora solo sirve para ordenar: la fila dice
   * la distancia, sin minutos.
   */
  timed: boolean;
  /**
   * Con `timed`: hasta cuánto después de `arrivalAt` puede seguir en el
   * paradero, según lo que duran ahí las paradas (stopHoldMs en
   * stop-gps.ts). Pasado eso se da por ida (isGone). Sin él,
   * PASSED_TOLERANCE_MS.
   */
  holdMs?: number;
  /**
   * Con `timed`: cuánto se corrió la hora que estima el visor con lo que mide
   * el recolector de esos minutos (visorMinutesCorrection), en ms (negativo:
   * antes). Sin él, la hora es la que estima el visor tal cual.
   */
  shiftMs?: number;
}

/** Lo que el GPS de las líneas del paradero dice de sus micros, de una consulta. */
export interface StopGpsCompletion {
  /** Cuándo se consultó el GPS (ms Unix, en el reloj del equipo). */
  fetchedAt: number;
  /**
   * Todas las que vienen, estén o no en la lista, cada una con `gps` y la
   * hora que estima el visor, en el orden de esa hora.
   */
  arrivals: LiveArrival[];
  /** Patentes que según su GPS ya pasaron el paradero (stopGpsVehicles). */
  passed: string[];
}

export interface LiveRouteInfo {
  route: string;
  direction: LiveDirection | null;
  msg: string | null;
}

export interface StopInfoSnapshot {
  /** Momento (ms Unix) en que se consultó la fuente. */
  fetchedAt: number;
  arrivals: LiveArrival[];
  routeInfo: LiveRouteInfo[];
  /** Alertas en texto plano (la fuente las manda en HTML). */
  alerts: string[];
}

export type StopInfoParse =
  | { ok: true; snapshot: StopInfoSnapshot }
  | { ok: false; error: string };

// ── Forma cruda de la respuesta ─────────────────────────────────────────────

interface RawPrediction {
  route?: unknown;
  direction?: unknown;
  epochTime?: unknown;
  timeLabel?: unknown;
  distance?: unknown;
  realtime?: unknown;
  latitude?: unknown;
  longitude?: unknown;
  licensePlate?: unknown;
  tripId?: unknown;
  resourceId?: unknown;
  isElectric?: unknown;
}

interface RawRouteInfo {
  servicio?: unknown;
  msg?: unknown;
}

interface RawAlert {
  message?: unknown;
}

interface RawStopInfo {
  predictions?: unknown;
  routeInfo?: unknown;
  alerts?: unknown;
}

export const PASSED_TOLERANCE_MS = 2 * 60_000;
export const SNAPSHOT_MAX_AGE_MS = 10 * 60_000;
export const STALE_AFTER_MS = 2 * 60_000;
/**
 * Lo más vieja que puede ser la posición de una micro que solo el GPS ve
 * venir: la misma edad con que el mapa deja de dibujarla (GPS_MAX_AGE_MS,
 * route-vehicles.ts; una prueba lo comprueba).
 */
export const GPS_ONLY_MAX_AGE_MS = 5 * 60_000;
/**
 * Una micro que la lista no trae se suma si según su GPS llegaría en este
 * tiempo, lo mismo que anuncia la fuente. Una que la lista trae va con la
 * hora del GPS aunque pase de este tiempo: no puede estar a 17 min en la
 * lista y a más de 30 según su GPS.
 */
export const UNLISTED_HORIZON_MS = 30 * 60_000;
/** Cada cuánto se recalculan minutos, edad y vencimiento entre consultas. */
export const LIVE_CLOCK_TICK_MS = 5_000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function nonEmptyString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function finiteNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && /^-?\d+(\.\d+)?$/.test(value.trim())) return Number(value);
  return null;
}

function parseDirection(value: unknown): LiveDirection | null {
  return value === 'I' || value === 'R' ? value : null;
}

/** Minutos que dice `timeLabel`: "Llegando" = 0, si no el primer número. */
export function minutesFromLabel(label: string): number | null {
  if (/llegando/i.test(label)) return 0;
  const match = label.match(/\d+/);
  return match ? Number(match[0]) : null;
}

// Caja amplia del Gran Concepción (Tomé/Dichato a Santa Juana/Lota): una
// posición fuera de ella o en 0,0 es un GPS sin señal, no un bus.
const REGION = { minLat: -37.6, maxLat: -36.3, minLng: -73.6, maxLng: -72.5 };

function readPosition(raw: RawPrediction): LiveArrival['position'] {
  const lat = finiteNumber(raw.latitude);
  const lng = finiteNumber(raw.longitude);
  if (lat == null || lng == null) return null;
  if (lat < REGION.minLat || lat > REGION.maxLat || lng < REGION.minLng || lng > REGION.maxLng) return null;
  return { lat, lng };
}

/** Patentes chilenas: "ABCD12" o "AB1234"; cualquier otra cosa no se muestra. */
function readPlate(value: unknown): string | null {
  const plate = nonEmptyString(value)?.toUpperCase().replace(/[\s.-]+/g, '');
  return plate && /^[A-Z]{2,4}\d{2,4}$/.test(plate) && plate.length === 6 ? plate : null;
}

function parsePrediction(raw: unknown, fetchedAt: number): LiveArrival | null {
  if (!isRecord(raw)) return null;
  const p = raw as RawPrediction;
  const rawRoute = nonEmptyString(p.route);
  if (!rawRoute) return null;
  const explicitDirection = parseDirection(p.direction);
  const route = liveServiceName(rawRoute, explicitDirection);
  const timeLabel = nonEmptyString(p.timeLabel);
  const epochSeconds = finiteNumber(p.epochTime);
  let arrivalAt: number | null = null;
  if (epochSeconds != null && epochSeconds > 1_000_000_000) {
    arrivalAt = epochSeconds * 1000;
  } else if (timeLabel) {
    const minutes = minutesFromLabel(timeLabel);
    if (minutes != null) arrivalAt = fetchedAt + minutes * 60_000;
  }
  if (arrivalAt == null) return null;
  const distance = finiteNumber(p.distance);
  const tripId = nonEmptyString(p.tripId);
  const plate = readPlate(p.licensePlate);
  return {
    route,
    direction: explicitDirection ?? suffixDirection(route),
    arrivalAt,
    timeLabel,
    distanceM: distance != null && distance >= 0 ? distance : null,
    plate,
    tripId,
    departsAt: waitingDeparture(tripId, fetchedAt),
    position: readPosition(p),
    realtime: p.realtime === true,
    universalAccess: isUniversalAccessVehicle(route, p.resourceId, p.isElectric),
    electric: p.isElectric === true || isElectricPlate(plate),
    seenAt: fetchedAt,
  };
}

// ── Salida programada del viaje ─────────────────────────────────────────────
// El tripId de la fuente es "<servicio>_<I|R>_<tipo de día>_<HHMM>", con la
// salida programada desde la cabecera en hora de Chile ("201I_I_L_1900"). La
// fuente da minutos de llegada también a micros que esperan en la cabecera,
// como si ya vinieran: en el paradero P20318 (Camino El Patagual, 25-nov-2026,
// 18:16) anunciaba en ~27 y ~32 min a las 201 de las 18:30 y las 19:00, que
// seguían en Santa Juana, a más de 23 km por la ruta; la de 19:00 habría
// llegado antes de su propia salida. Hasta que la micro sale, sus minutos no
// valen.

const TRIP_DEPARTURE = /^[0-9A-Z]+_[IR]_[A-Z]+_([01]\d|2[0-3])([0-5]\d)$/i;

/**
 * Salida programada (ms Unix) que trae el tripId, la más cercana a la
 * consulta: "2350" leído a las 00:10 es de anoche, "0005" a las 23:55 es de
 * mañana. null si el tripId no tiene esa forma.
 */
export function tripDeparture(tripId: string | null, fetchedAt: number): number | null {
  const match = tripId ? TRIP_DEPARTURE.exec(tripId) : null;
  if (!match) return null;
  const departureMin = Number(match[1]) * 60 + Number(match[2]);
  let delta = departureMin - chileClock(new Date(fetchedAt)).minutes;
  if (delta > 720) delta -= 1440;
  else if (delta <= -720) delta += 1440;
  const at = fetchedAt + delta * 60_000;
  // Si entre la consulta y la salida cambia la hora de Chile, la diferencia de
  // reloj de pared no es tiempo real: se corrige para que la hora sea la del
  // tripId. Si esa hora no existe (el salto de septiembre), queda la de después.
  const drift = ((Math.round(chileClock(new Date(at)).minutes) - departureMin + 2160) % 1440) - 720;
  const corrected = at - drift * 60_000;
  const exists = Math.round(chileClock(new Date(corrected)).minutes) % 1440 === departureMin;
  return Math.round(exists ? corrected : Math.max(at, corrected));
}

/** La salida del viaje solo si al consultar todavía no ocurría: después, los minutos de la fuente valen. */
function waitingDeparture(tripId: string | null, fetchedAt: number): number | null {
  const departure = tripDeparture(tripId, fetchedAt);
  return departure != null && departure > fetchedAt ? departure : null;
}

/**
 * Según el dato, el viaje espera en su cabecera: sus minutos de llegada no
 * valen. Se sostiene hasta PASSED_TOLERANCE_MS después de la hora de salida,
 * igual que una llegada, para que la fila no desaparezca justo al salir y
 * vuelva con la consulta siguiente (cada 30 s), que ya trae minutos válidos.
 */
export function notDepartedYet(arrival: Pick<LiveArrival, 'departsAt'>, now: number): boolean {
  return arrival.departsAt != null && arrival.departsAt > now - PASSED_TOLERANCE_MS;
}

/** "19:00", hora de Chile. */
export function formatDeparture(departsAt: number): string {
  const minutes = Math.round(chileClock(new Date(departsAt)).minutes) % 1440;
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

/**
 * Lo que se dice de una micro que espera en la cabecera, igual en la ficha,
 * en "Cerca de ti" y en el mapa: "sale 19:00", y "saliendo" desde esa hora
 * hasta que se da por pasada (como "llegando"). null si no espera.
 */
export function departureLabel(arrival: Pick<LiveArrival, 'departsAt'>, now: number): string | null {
  if (arrival.departsAt == null || !notDepartedYet(arrival, now)) return null;
  return arrival.departsAt <= now ? 'saliendo' : `sale ${formatDeparture(arrival.departsAt)}`;
}

/** Orden de la lista: las que esperan en la cabecera no llegan antes de su salida. */
export function arrivalOrder(arrival: Pick<LiveArrival, 'arrivalAt' | 'departsAt'>): number {
  return arrival.departsAt != null ? Math.max(arrival.arrivalAt, arrival.departsAt) : arrival.arrivalAt;
}

// ── Nombres de servicio ─────────────────────────────────────────────────────
// Reglas en service-names.ts. Las alertas a veces omiten el sufijo
// ("Servicio 201AU (Regreso)").

/** Nombre canónico del servicio: "201 AU" + R → "201AUR", "20A" → "20A". */
export function liveServiceName(route: string, direction: LiveDirection | null): string {
  const name = route.toUpperCase().replace(/[\s-]+/g, '');
  return direction && SUFFIXED_SERVICE.test(name) ? name + direction : name;
}

function suffixDirection(service: string): LiveDirection | null {
  const match = SUFFIXED_WITH_DIRECTION.exec(service);
  return match ? (match[1] as LiveDirection) : null;
}

const HTML_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

/** Las alertas llegan en HTML: se pasan a texto plano y nunca se inyectan. */
export function htmlToText(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/&(#\d+|#x[0-9a-f]+|[a-z]+);/gi, (entity, body: string) => {
      if (body[0] === '#') {
        const code = body[1] === 'x' || body[1] === 'X'
          ? Number.parseInt(body.slice(2), 16)
          : Number.parseInt(body.slice(1), 10);
        return Number.isFinite(code) ? String.fromCodePoint(code) : entity;
      }
      return HTML_ENTITIES[body.toLowerCase()] ?? entity;
    })
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseStopInfo(raw: unknown, fetchedAt: number): StopInfoParse {
  if (!isRecord(raw)) return { ok: false, error: 'Respuesta ilegible' };
  const body = raw as RawStopInfo;
  if (!Array.isArray(body.predictions)) {
    return { ok: false, error: 'Respuesta sin lista de predicciones' };
  }

  const arrivals: LiveArrival[] = [];
  for (const item of body.predictions) {
    const arrival = parsePrediction(item, fetchedAt);
    if (arrival) arrivals.push(arrival);
  }
  arrivals.sort((a, b) => arrivalOrder(a) - arrivalOrder(b));

  const routeInfo: LiveRouteInfo[] = [];
  if (Array.isArray(body.routeInfo)) {
    for (const item of body.routeInfo) {
      if (!isRecord(item)) continue;
      const info = item as RawRouteInfo;
      const servicio = nonEmptyString(info.servicio);
      if (!servicio) continue;
      const route = liveServiceName(servicio, null);
      routeInfo.push({ route, direction: suffixDirection(route), msg: nonEmptyString(info.msg) });
    }
  }

  const alerts: string[] = [];
  if (Array.isArray(body.alerts)) {
    for (const item of body.alerts) {
      if (!isRecord(item)) continue;
      const message = nonEmptyString((item as RawAlert).message);
      if (!message) continue;
      const text = htmlToText(message);
      if (text) alerts.push(text);
    }
  }

  return { ok: true, snapshot: { fetchedAt, arrivals, routeInfo, alerts } };
}

// ── Reglas sobre el dato ya interpretado ────────────────────────────────────

/**
 * Ya pasó por el paradero. Una que esperaba en la cabecera se da por pasada
 * cuando vence su salida, no su llegada: sin un dato posterior a la salida no
 * se sabe dónde va. Una con la hora del GPS (`gps.holdMs`), cuando pasó lo
 * que duran las paradas en ese paradero; las demás, PASSED_TOLERANCE_MS
 * después de su hora.
 */
export function isGone(arrival: LiveArrival, now: number): boolean {
  if (arrival.departsAt != null) return arrival.departsAt < now - PASSED_TOLERANCE_MS;
  const hold = arrival.gps?.timed && arrival.gps.holdMs != null ? arrival.gps.holdMs : PASSED_TOLERANCE_MS;
  return arrival.arrivalAt < now - hold;
}

/** Minutos que faltan: redondeado, nunca negativo. */
export function minutesUntil(arrival: LiveArrival, now: number): number {
  return Math.max(0, Math.round((arrival.arrivalAt - now) / 60_000));
}

/**
 * Metros que le faltan ahora por el recorrido a una micro con `gps.timed`,
 * con la misma estimación de sus minutos: los de su último GPS menos lo que
 * avanzó desde entonces, al ritmo que la trae a la hora estimada. El GPS llega
 * con ~45 s de atraso: «llegando · a 676 m» era la distancia de hace casi un
 * minuto, y el mapa ya dibuja la micro avanzada (gps-ahead.ts). Sin
 * `gps.timed`, la de su último GPS (sin velocidad no hay cómo avanzarla).
 */
export function gpsMetersNow(arrival: Pick<LiveArrival, 'arrivalAt' | 'gps'>, now: number): number | null {
  const { gps } = arrival;
  if (!gps) return null;
  const travel = arrival.arrivalAt - gps.positionAt;
  if (!gps.timed || travel <= 0) return gps.timed ? 0 : gps.alongM;
  return gps.alongM * Math.min(1, Math.max(0, (arrival.arrivalAt - now) / travel));
}

export interface ArrivalGroup {
  next: LiveArrival;
  /** Las que siguen, de la misma línea y sentido, en el orden del dato. */
  later: LiveArrival[];
}

/**
 * Una fila por línea y sentido: la próxima micro y las que la siguen. En un
 * paradero grande la fuente anuncia hasta ~30 micros (27 en Rotonda
 * Aeropuerto el 7-12-2026, la 60M seis veces). `keyOf` dice qué micros van en
 * la misma fila (la 201 y la 201 AU de un sentido, juntas). Las filas quedan
 * en el orden de su próxima micro.
 */
export function groupArrivals(arrivals: readonly LiveArrival[], keyOf: (arrival: LiveArrival) => string): ArrivalGroup[] {
  const groups = new Map<string, ArrivalGroup>();
  for (const arrival of arrivals) {
    const key = keyOf(arrival);
    const group = groups.get(key);
    if (group) group.later.push(arrival);
    else groups.set(key, { next: arrival, later: [] });
  }
  return [...groups.values()];
}

export function upcomingArrivals(snapshot: StopInfoSnapshot, now: number): LiveArrival[] {
  return snapshot.arrivals.filter((a) => !isGone(a, now));
}

export function snapshotAge(snapshot: StopInfoSnapshot, now: number): number {
  return Math.max(0, now - snapshot.fetchedAt);
}

/** "155 m", "1,2 km": la distancia de una micro al paradero. */
export function formatDistance(meters: number): string {
  return meters < 1000 ? `${Math.round(meters)} m` : `${(meters / 1000).toFixed(1).replace('.', ',')} km`;
}

/** "recién", "hace 40 s", "hace 3 min". */
export function formatAge(ageMs: number): string {
  const seconds = Math.floor(ageMs / 1000);
  if (seconds < 10) return 'recién';
  if (seconds < 60) return `hace ${Math.floor(seconds / 10) * 10} s`;
  return `hace ${Math.floor(seconds / 60)} min`;
}

/** Servicios con la alerta "Servicio X (Ida|Regreso) … tiempo real", por nombre canónico. */
export function servicesWithoutGps(alerts: string[]): Map<string, LiveDirection> {
  const out = new Map<string, LiveDirection>();
  for (const alert of alerts) {
    if (!/tiempo real/i.test(alert)) continue;
    for (const match of alert.matchAll(/Servicio\s+([0-9A-Za-z-]+)\s*\((Ida|Regreso|Vuelta|Retorno)\)/gi)) {
      const direction: LiveDirection = /^ida$/i.test(match[2]) ? 'I' : 'R';
      out.set(liveServiceName(match[1], direction), direction);
    }
  }
  return out;
}

export interface ServiceNote {
  route: string;
  direction: LiveDirection | null;
  /** "sin datos en vivo · pasa cada 1 hora aprox." */
  text: string;
}

/**
 * Notas para las líneas que no traen micros: "sin datos en vivo" si una
 * alerta lo dice para esa línea y sentido, "pasa cada N" si routeInfo lo trae.
 */
export function serviceNotes(snapshot: StopInfoSnapshot): ServiceNote[] {
  const withArrivals = new Set(snapshot.arrivals.map((a) => a.route));
  const noGps = servicesWithoutGps(snapshot.alerts);
  const services = new Map<string, { route: string; direction: LiveDirection | null; msg: string | null }>();
  for (const info of snapshot.routeInfo) {
    services.set(info.route, { ...info, direction: info.direction ?? noGps.get(info.route) ?? null });
  }
  for (const [route, direction] of noGps) {
    if (!services.has(route)) services.set(route, { route, direction, msg: null });
  }

  const notes: ServiceNote[] = [];
  for (const [route, service] of services) {
    if (withArrivals.has(route)) continue;
    const parts: string[] = [];
    if (noGps.has(route)) parts.push('sin datos en vivo');
    const frequency = service.msg?.match(/pasa cada\s+(.+)$/i);
    if (frequency) parts.push(`pasa cada ${frequency[1]}`);
    if (parts.length === 0) continue;
    notes.push({ route: service.route, direction: service.direction, text: parts.join(' · ') });
  }
  return notes;
}

// ── Estado acumulado entre consultas ────────────────────────────────────────

export type LiveFailure = 'unconfigured' | 'unavailable' | 'unreadable' | 'rate_limited';

export interface LiveArrivalsState {
  /** Último dato que se muestra (puede ser anterior a la última consulta). */
  snapshot: StopInfoSnapshot | null;
  /** Notas por línea; solo desaparecen cuando vuelven las predicciones. */
  notes: ServiceNote[];
  failures: number;
  lastFailure: LiveFailure | null;
  /** Respuestas vacías seguidas que no reemplazaron al dato anterior. */
  ignoredEmpty: number;
  /**
   * Lo que el GPS de las líneas del paradero ve venir y la lista no trae
   * (src/realtime/stop-gps.ts). Sigue entre consultas: si una falla, lo
   * último vale mientras su GPS no tenga más de GPS_ONLY_MAX_AGE_MS.
   */
  gps?: StopGpsCompletion | null;
}

export const INITIAL_LIVE_STATE: LiveArrivalsState = {
  snapshot: null,
  notes: [],
  failures: 0,
  lastFailure: null,
  ignoredEmpty: 0,
};

function mergeNotes(previous: ServiceNote[], snapshot: StopInfoSnapshot): ServiceNote[] {
  const withArrivals = new Set(snapshot.arrivals.map((a) => a.route));
  const merged = new Map<string, ServiceNote>();
  for (const note of previous) {
    if (!withArrivals.has(note.route)) merged.set(note.route, note);
  }
  for (const note of serviceNotes(snapshot)) merged.set(note.route, note);
  return [...merged.values()];
}

/**
 * El dato anterior todavía espera micros: alguna no ha pasado, o esperaba en
 * la cabecera y ya salió (viene en camino aunque no se sepa cuándo llega).
 */
function stillExpected(snapshot: StopInfoSnapshot, now: number): boolean {
  return snapshot.arrivals.some((a) => a.departsAt != null || !isGone(a, now));
}

// ── Micros que la fuente deja de anunciar antes de pasar ────────────────────
// La fuente saca a una micro de la lista del paradero apenas vence la hora
// que ella misma le estimó, no cuando la micro pasa, y esa hora es optimista
// cerca del paradero («Llegando», 35 s, a 600 m). Comprobado el 8-12-2026 en
// producción (6 paraderos, consultas cada 30 s y el GPS de cada línea): la
// 24T FXVS87 salió de Roosevelt (Plaza San Juan Bosco, 49407) con su GPS a
// 13 m de llegar, mientras el paradero siguiente (50034) la seguía
// anunciando; la 40G FFTL54 salió de Paicaví esq. Manuel Gutiérrez a 607 m y
// un minuto después seguía a 150 m. De 118 que salieron cerca y no volvieron,
// 50 seguían antes del paradero: la mitad por 47 s o más y la más lenta por
// 2 min 13 s. La fuente además omite a veces una micro lejana en una consulta
// y la vuelve a traer en la siguiente.
//
// Por eso una micro que el dato anterior traía y el nuevo ya no trae (con
// ningún servicio) sigue en la lista con lo último que se supo de ella, como
// cualquier llegada: hasta que el visor la da por pasada (`isGone`, 2 min
// después de su hora) y por a lo más UNANNOUNCED_HOLD_MS desde la última vez
// que la fuente la anunció. Se reconoce por patente; sin patente, por
// servicio y viaje; sin ninguno de los dos no se puede saber si es la misma y
// no se conserva.

/** Lo más que se conserva una micro desde la última vez que la fuente la anunció. */
export const UNANNOUNCED_HOLD_MS = 3 * 60_000;

function busKey(arrival: LiveArrival): string | null {
  if (arrival.plate) return arrival.plate;
  return arrival.tripId ? `${arrival.route}|${arrival.tripId}` : null;
}

/** Las micros de `previous` que `next` ya no anuncia y que todavía no pasan. */
function carryUnannounced(previous: StopInfoSnapshot, next: StopInfoSnapshot): LiveArrival[] {
  const now = next.fetchedAt;
  const announced = new Set(next.arrivals.map(busKey));
  return previous.arrivals.filter((arrival) => {
    const key = busKey(arrival);
    return key != null && !announced.has(key) && !isGone(arrival, now) && now - arrival.seenAt <= UNANNOUNCED_HOLD_MS;
  });
}

/** El dato nuevo con las micros del anterior que ya no anuncia y no han pasado. */
function withUnannounced(previous: StopInfoSnapshot | null, next: StopInfoSnapshot): StopInfoSnapshot {
  if (!previous || snapshotAge(previous, next.fetchedAt) > SNAPSHOT_MAX_AGE_MS) return next;
  const carried = carryUnannounced(previous, next);
  if (carried.length === 0) return next;
  const arrivals = [...next.arrivals, ...carried].sort((a, b) => arrivalOrder(a) - arrivalOrder(b));
  return { ...next, arrivals };
}

/** La fuente ya no la anuncia: su distancia y posición son de la última vez que lo hizo. */
export function isUnannounced(arrival: Pick<LiveArrival, 'seenAt'>, snapshotFetchedAt: number): boolean {
  return arrival.seenAt < snapshotFetchedAt;
}

export function applySnapshot(
  state: LiveArrivalsState,
  snapshot: StopInfoSnapshot,
): LiveArrivalsState {
  const previous = state.snapshot;
  // La intermediaria puede servir lo guardado de otra instancia: un dato más
  // viejo que el que ya se muestra no lo pisa.
  if (previous && snapshot.fetchedAt < previous.fetchedAt) {
    return { ...state, failures: 0, lastFailure: null };
  }
  const now = snapshot.fetchedAt;
  const suspiciousEmpty =
    snapshot.arrivals.length === 0 &&
    previous != null &&
    snapshotAge(previous, now) <= SNAPSHOT_MAX_AGE_MS &&
    stillExpected(previous, now);
  if (suspiciousEmpty) {
    return { ...state, failures: 0, lastFailure: null, ignoredEmpty: state.ignoredEmpty + 1 };
  }
  const merged = withUnannounced(previous, snapshot);
  return {
    snapshot: merged,
    notes: mergeNotes(state.notes, merged),
    failures: 0,
    lastFailure: null,
    ignoredEmpty: 0,
    // Hasta que llegue el GPS de esta vuelta: liveView no repite las que la lista nueva ya trae.
    gps: state.gps ?? null,
  };
}

/** Marca eléctricas las llegadas cuya patente está en la lista del recolector; si ninguna cambia, el mismo arreglo. */
function markElectric(arrivals: LiveArrival[]): LiveArrival[] {
  let out: LiveArrival[] | null = null;
  arrivals.forEach((a, i) => {
    if (a.electric || !isElectricPlate(a.plate)) return;
    out ??= [...arrivals];
    out[i] = { ...a, electric: true };
  });
  return out ?? arrivals;
}

/**
 * Cuando llega la lista de eléctricas (/api/fleet, isElectricPlate), marca
 * las llegadas que ya se muestran, sin esperar la consulta siguiente. El
 * mismo estado si no cambia nada.
 */
export function markElectricArrivals(state: LiveArrivalsState): LiveArrivalsState {
  const arrivals = state.snapshot ? markElectric(state.snapshot.arrivals) : null;
  const gpsArrivals = state.gps ? markElectric(state.gps.arrivals) : null;
  if (arrivals === (state.snapshot?.arrivals ?? null) && gpsArrivals === (state.gps?.arrivals ?? null)) return state;
  return {
    ...state,
    snapshot: state.snapshot && arrivals ? { ...state.snapshot, arrivals } : state.snapshot,
    gps: state.gps && gpsArrivals ? { ...state.gps, arrivals: gpsArrivals } : state.gps,
  };
}

/** El GPS de esta vuelta: reemplaza al anterior. */
export function applyGpsCompletion(state: LiveArrivalsState, gps: StopGpsCompletion | null): LiveArrivalsState {
  return { ...state, gps };
}

export function applyFailure(state: LiveArrivalsState, failure: LiveFailure): LiveArrivalsState {
  return { ...state, failures: state.failures + 1, lastFailure: failure };
}

/** Ritmo de consulta: 30 s; tras una falla, 60 s; tras varias, 5 min. */
export function nextPollDelay(failures: number): number {
  if (failures === 0) return 30_000;
  if (failures < 3) return 60_000;
  return 5 * 60_000;
}

/**
 * ¿La lista ya trae esta micro? Por patente; sin patente no se sabe si es la
 * misma, así que basta con que traiga alguna de su servicio.
 */
export function listedIn(listed: readonly Pick<LiveArrival, 'plate' | 'route'>[]): (bus: { plate: string | null; route: string }) => boolean {
  const plates = new Set(listed.flatMap((a) => (a.plate ? [a.plate] : [])));
  const services = new Set(listed.map((a) => a.route));
  return (bus) => (bus.plate ? plates.has(bus.plate) : services.has(bus.route));
}

// ── Minutos con el GPS ──────────────────────────────────────────────────────
// Medido en hora punta en 8 paraderos (9-12-2026,
// docs/research/minutos-con-el-gps-2026-12-09.md): con micros a 5 a 10 min,
// error típico de 1,6 min con el GPS y de 3,0 con la fuente;
// cuando la ficha decía «llegando», la micro estaba a más de 2 min en el
// 32 % de los casos con las reglas de antes y en el 6 % con estas.
//
// En cada vuelta la ficha pide el GPS de todos los sentidos del paradero
// (src/realtime/stop-gps.ts) y con él:
// - Una micro de la lista que el GPS ve venir va con la hora que estima el
//   visor desde su último GPS y la velocidad medida de cada tramo, si la
//   mayor parte del camino la tiene (`gps.timed`); si no, con la de la fuente.
//   Lo que decía la fuente queda en `announcedAt`.
// - Una que el GPS ya ve pasada sale de la lista aunque la fuente la siga
//   anunciando o el visor la retuviera (`carryUnannounced`).
// - Una que la fuente dejó de anunciar y el GPS ve venir sigue con la hora
//   del GPS, marcada como que la fuente no la anuncia (`unlisted`), igual que
//   una que la lista nunca trajo.
// - Una de la lista que el GPS no trae en esa consulta (ni lo conservaba de
//   antes: al abrir la ficha) va con la posición que trae la lista, que es la
//   de su GPS sin hora ni rumbo (withListedPositions en stop-gps.ts).
// - Una que según el GPS ya llegó se da por ida cuando pasa lo que duran las
//   paradas en ese paradero (`gps.holdMs`, stopHoldMs en stop-gps.ts), aunque
//   la fuente la siga anunciando: no vuelve con sus minutos (isGone).
// Se reconoce por patente. Sin patente, o sin GPS de hace a lo más
// GPS_ONLY_MAX_AGE_MS, queda lo de la fuente.

/** Las micros del GPS de la última consulta que sirven ahora: con su GPS de hace a lo más GPS_ONLY_MAX_AGE_MS. */
function freshGps(gps: StopGpsCompletion | null | undefined, now: number): LiveArrival[] {
  return gps ? gps.arrivals.filter((a) => a.gps != null && now - a.gps.positionAt <= GPS_ONLY_MAX_AGE_MS) : [];
}

/** Una llegada de la lista con lo que dice el GPS de esa misma micro. */
function retimed(arrival: LiveArrival, bus: LiveArrival, snapshotFetchedAt: number): LiveArrival {
  const withGps: LiveArrival = {
    ...arrival,
    gps: bus.gps,
    position: bus.position ?? arrival.position,
    realtime: true,
    // La fuente ya no la anuncia (la retuvo el visor): ahora la sigue el GPS.
    unlisted: isUnannounced(arrival, snapshotFetchedAt) || undefined,
  };
  if (!bus.gps?.timed) return withGps;
  // Con su GPS en el recorrido ya salió de la cabecera: vale la hora del GPS.
  return { ...withGps, arrivalAt: bus.arrivalAt, departsAt: null, announcedAt: arrival.arrivalAt };
}

/**
 * Lo que se muestra del paradero: la lista de la fuente (con las que retuvo
 * el visor) con lo que dice el GPS de cada micro, sin las que el GPS ve
 * pasadas, más las que el GPS ve venir y la lista no trae (`listedIn`) y
 * llegarían en UNLISTED_HORIZON_MS, sin las que ya pasaron, en orden de
 * llegada. Con `correct` (minutesCorrection), las que quedan con la hora de
 * la fuente van con esa hora corregida y las que cronometra el GPS, con la
 * suya corrida con lo medido.
 */
function withGpsArrivals(
  snapshot: StopInfoSnapshot,
  gps: StopGpsCompletion | null | undefined,
  now: number,
  correct: AppMinutesCorrection | null,
): LiveArrival[] {
  const buses = freshGps(gps, now);
  const passed = new Set(gps?.passed ?? []);
  const byPlate = new Map(buses.flatMap((bus) => (bus.plate ? [[bus.plate, bus] as const] : [])));
  const fromSource = snapshot.arrivals.flatMap((arrival) => {
    if (arrival.plate && passed.has(arrival.plate)) return [];
    const bus = arrival.plate ? byPlate.get(arrival.plate) : undefined;
    const withGps = bus ? retimed(arrival, bus, snapshot.fetchedAt) : arrival;
    const shown = correct ? correct(withGps) : withGps;
    return isGone(shown, now) ? [] : [shown];
  });
  const isListed = listedIn(fromSource);
  const unlisted = buses
    .filter((bus) => !isListed(bus))
    .map((bus): LiveArrival => (correct ? correct({ ...bus, unlisted: true }) : { ...bus, unlisted: true }))
    .filter((bus) => !isGone(bus, now) && bus.arrivalAt - now <= UNLISTED_HORIZON_MS);
  return [...fromSource, ...unlisted].sort((a, b) => arrivalOrder(a) - arrivalOrder(b));
}

// ── Minutos de la app corregidos ────────────────────────────────────────────
// Una micro con GPS que la ficha deja con los minutos de la fuente (el GPS del
// visor no la trae, o no tiene la velocidad medida de la mayor parte del
// camino) va con esa hora corregida con lo que mide el recolector cada día
// (/api/app-error, src/realtime/app-error.ts): cuánto se atrasa la app a esa
// hora y con ese plazo, más lo que se apartan su línea y su paradero. Es la
// misma corrección del planificador (appErrorOf en src/lib/journey-live.ts):
// el 9-12-2026 bajó el error típico de los minutos de la app a 10–20 min de
// plazo de 3,0 a 2,4 min. La hora de la fuente queda en `announcedAt`.
// - Sin medición de esa hora y plazo (menos de APP_ERROR_MIN_ANNOUNCEMENTS
//   anuncios), queda la hora de la fuente.
// - Las que esperan en la cabecera (`departsAt`) y las sin GPS no se corrigen:
//   la medición es de micros con GPS que ya salieron.
// - Una corrección hacia antes no la deja a menos de CORRECTED_FLOOR_MS de
//   cuando la fuente la anunció (ni antes de la hora de la fuente, si era
//   menos): sola no lleva una fila a «llegando», que hoy casi siempre dicen
//   las que cronometra el GPS. A 2–5 min la corregida todavía yerra ~1,2 min
//   (típico, mañana del 10-12-2026).
// - Se da por pasada como cualquiera de la fuente: PASSED_TOLERANCE_MS después
//   de la hora corregida (isGone), sin la parada medida de las que cronometra
//   el GPS: sigue siendo una estimación sin posición. Una que la fuente dejó de
//   anunciar se conserva con su regla (`carryUnannounced`, con la hora de la
//   fuente): la fuente la suelta al vencer su hora, y el 8-12-2026 la más
//   lenta pasó 2 min 13 s después.
// - Se ve como la de la fuente (en verde si trae GPS): corregida yerra menos
//   que sin corregir y más que las del GPS (mañana del 10-12-2026, 2 a 20
//   min de plazo, error típico: GPS 1,1 min; app 2,0; app con la mejor
//   corrección posible, 1,5).

/** Una llegada de la fuente con su hora corregida, o la misma si no hay qué corregir. */
export type AppMinutesCorrection = (arrival: LiveArrival) => LiveArrival;

/** Lo menos que queda una hora corregida después de que la fuente la anunció (si la fuente no decía menos). */
export const CORRECTED_FLOOR_MS = 60_000;

/**
 * La corrección de las llegadas de la fuente al paradero `stopId` (id del
 * visor, «gtfs-stop-49311») con la medición `table`; null sin medición. Cada
 * llegada se reconoce por su línea y sentido del visor (`services`, de
 * indexLiveServices), y la 201 AU va aparte de la 201: la app se equivoca
 * distinto con ellas.
 */
export function appMinutesCorrection(
  table: AppErrorTable | null,
  stopId: string,
  services: ReadonlyMap<string, LiveServiceMatch>,
): AppMinutesCorrection | null {
  if (!table || table.at <= 0) return null;
  const stop = stopId.replace(/^gtfs-stop-/, '');
  return (arrival) => {
    if (!arrival.realtime || arrival.departsAt != null || arrival.gps?.timed || arrival.corrected) return arrival;
    const match = services.get(arrival.route);
    if (!match) return arrival;
    const line = appErrorLineKey(match.route.code, match.direction.directionId, isUniversalAccessService(arrival.route));
    const announcedMin = Math.max(0, (arrival.arrivalAt - arrival.seenAt) / 60_000);
    const error = measuredAppError(table, { at: arrival.seenAt, announcedMin, line, stop });
    if (!error) return arrival;
    const floor = Math.min(Math.max(arrival.arrivalAt, arrival.seenAt), arrival.seenAt + CORRECTED_FLOOR_MS);
    const arrivalAt = Math.max(floor, Math.round(arrival.arrivalAt + error.biasMin * 60_000));
    return { ...arrival, arrivalAt, announcedAt: arrival.arrivalAt, corrected: true };
  };
}

// ── Minutos del visor corridos con lo medido ────────────────────────────────
// Desde el 11-12-2026 el recolector calcula, con la misma regla de la ficha
// (lib/visor-eta.ts), los minutos del visor de las micros que anuncia la app
// y los junta cada día con su paso real (/api/app-error, `visor`). La tarde-
// noche de ese día, por plazo (menos de 2 min, 2–5, 5–10, 10–20, 20–30): la
// micro llegó 0,0 / 0,1 / 0,2 / 0,4 / 0,8 min antes de lo que decía el visor,
// con un error típico de 0,4 / 0,7 / 1,1 / 1,7 / 2,5 min (la app: 0,8 / 1,4 /
// 2,2 / 3,6 / 5,0). El sábado 12 casi no tuvo atraso. Una micro que el GPS
// cronometra va con su hora corrida con lo medido a esa hora y con ese plazo
// en días del mismo tipo, al menos VISOR_MIN_DAYS (visorMinutesShift en
// app-error.ts): no hay constantes que mantener, se ajusta solo con lo que
// mide cada día.
// - El plazo es el que estimó el visor desde el GPS de la micro (de su hora a
//   la estimada), no el que queda ahora: entre un GPS y el siguiente la hora no
//   se mueve, como sin corrección.
// - Sin medición de esa hora en días del mismo tipo, la hora del visor tal
//   cual: lo del viernes puesto el sábado lo empeoró.
// - El recolector sigue midiendo los minutos sin corregir: si midiera los
//   corridos, lo medido se iría a cero y la corrección con ello.

/**
 * Corre la hora de las micros que cronometra el GPS (`gps.timed`) con lo
 * medido de los minutos del visor; null sin medición. Las demás, igual.
 */
export function visorMinutesCorrection(table: AppErrorTable | null): AppMinutesCorrection | null {
  if (!table || table.at <= 0 || !table.visor) return null;
  return (arrival) => {
    const { gps } = arrival;
    if (!gps?.timed || gps.shiftMs != null) return arrival;
    const shift = visorMinutesShift(table, gps.positionAt, Math.max(0, (arrival.arrivalAt - gps.positionAt) / 60_000));
    if (shift == null) return arrival;
    const shiftMs = Math.round(shift * 60_000) || 0;
    return { ...arrival, arrivalAt: arrival.arrivalAt + shiftMs, gps: { ...gps, shiftMs } };
  };
}

/**
 * Lo que corrige `liveView` en un paradero: la hora de la fuente que queda
 * (appMinutesCorrection) y la que estima el visor con el GPS
 * (visorMinutesCorrection); null sin medición.
 */
export function minutesCorrection(
  table: AppErrorTable | null,
  stopId: string,
  services: ReadonlyMap<string, LiveServiceMatch>,
): AppMinutesCorrection | null {
  const app = appMinutesCorrection(table, stopId, services);
  const visor = visorMinutesCorrection(table);
  if (!app || !visor) return app ?? visor;
  return (arrival) => (arrival.gps?.timed ? visor(arrival) : app(arrival));
}

export type LiveViewKind =
  | 'loading'
  | 'live'
  | 'stale'
  | 'no-live-data'
  | 'empty'
  | 'down'
  | 'unconfigured';

export interface LiveView {
  kind: LiveViewKind;
  arrivals: LiveArrival[];
  notes: ServiceNote[];
  alerts: string[];
  ageMs: number | null;
  /** Consulta del dato que se muestra (ms Unix); null sin dato vigente. */
  fetchedAt: number | null;
  /** La última consulta falló pero se sigue mostrando un dato reciente. */
  lastFailure: LiveFailure | null;
}

/** Lo que se muestra; con `correct` (minutesCorrection), con las horas corregidas con lo medido. */
export function liveView(state: LiveArrivalsState, now: number, loading: boolean, correct: AppMinutesCorrection | null = null): LiveView {
  const snapshot = state.snapshot;
  const usable = snapshot != null && snapshotAge(snapshot, now) <= SNAPSHOT_MAX_AGE_MS;
  const failed: LiveViewKind | null = state.lastFailure
    ? state.lastFailure === 'unconfigured'
      ? 'unconfigured'
      : 'down'
    : null;
  const none = { arrivals: [], notes: [], alerts: [], ageMs: null, fetchedAt: null, lastFailure: state.lastFailure };

  if (usable) {
    const arrivals = withGpsArrivals(snapshot, state.gps, now, correct);
    // La nota «pasa cada…» o «sin datos en vivo» de una línea que el GPS ve venir sobra.
    const seenRoutes = new Set(arrivals.filter((a) => a.unlisted).map((a) => a.route));
    const base = {
      notes: seenRoutes.size > 0 ? state.notes.filter((n) => !seenRoutes.has(n.route)) : state.notes,
      alerts: snapshot.alerts,
      ageMs: snapshotAge(snapshot, now),
      fetchedAt: snapshot.fetchedAt,
      lastFailure: state.lastFailure,
    };
    if (arrivals.length > 0) {
      const kind = base.ageMs > STALE_AFTER_MS ? 'stale' : 'live';
      return { ...base, kind, arrivals };
    }
    // Una que esperaba en la cabecera ya salió, pero el dato no dice cuándo
    // llega: no es "sin micros", se espera la consulta siguiente.
    if (snapshot.arrivals.some((a) => a.departsAt != null)) return { ...none, kind: failed ?? 'loading' };
    // Las micros del último dato ya pasaron y la consulta siguiente falló: no
    // se sabe si vienen otras, así que no se dice "sin micros".
    if (failed && snapshot.arrivals.length > 0) return { ...none, kind: failed };
    if (state.notes.some((n) => n.text.includes('sin datos en vivo'))) {
      return { ...base, kind: 'no-live-data', arrivals: [] };
    }
    return { ...base, kind: 'empty', arrivals: [] };
  }
  if (failed) return { ...none, kind: failed };
  // Sin dato vigente: el último venció (pestaña oculta, equipo suspendido) o
  // todavía no llega. No es "sin micros": se espera la próxima consulta.
  if (snapshot || loading) return { ...none, kind: 'loading' };
  return { ...none, kind: 'empty' };
}

/**
 * Micros que se dibujan en el mapa: solo las que la fuente da con GPS y
 * posición, y solo mientras el bloque de llegadas las muestra (en vivo o con
 * el dato viejo destacado). Fuera de eso no hay marcador.
 */
export function gpsArrivals(view: LiveView): Array<LiveArrival & { position: { lat: number; lng: number } }> {
  if (view.kind !== 'live' && view.kind !== 'stale') return [];
  return view.arrivals.flatMap((arrival) =>
    arrival.realtime && arrival.position ? [{ ...arrival, position: arrival.position }] : [],
  );
}

// ── Calce con los datos del visor ───────────────────────────────────────────

/**
 * Ícono de micro que la fuente manda por bus (`resourceId`, en llegadas y en
 * micros con GPS) y que la app Red Regional, de la misma fuente, dibuja como
 * bus con acceso universal. Lo traen todos los buses de la 201 AU y algunos
 * de otras líneas (30Z, 30H, 62O, 23A, 17C, 02D, 22X y 42U el 5-dic-2026); el
 * resto trae -1. El GTFS no trae `wheelchair_accessible`: es la única señal
 * por bus que hay.
 */
export const UNIVERSAL_ACCESS_RESOURCE_ID = 31;

export const UNIVERSAL_ACCESS_LABEL = 'acceso universal';

/** El servicio de la fuente es el de los buses con acceso universal ("201AUI", "201AU"). */
export function isUniversalAccessService(service: string): boolean {
  return /^\d{3}AU[IR]?$/.test(service);
}

/**
 * Bus con acceso universal: del servicio 201 AU, con el ícono de bus accesible
 * de la fuente o eléctrico (`isElectric: true`). En el Gran Concepción las
 * eléctricas son de alto estándar: piso bajo, acceso universal y espacio para
 * silla de ruedas (Seremi de Transportes del Biobío, CNN Chile, 27-11-2025: con
 * la 17.ª eléctrica, 79 micros de alto estándar en el Perímetro).
 */
export function isUniversalAccessVehicle(service: string, resourceId: unknown, isElectric?: unknown): boolean {
  return isUniversalAccessService(service) || resourceId === UNIVERSAL_ACCESS_RESOURCE_ID || isElectric === true;
}

/**
 * Paradero cuyas líneas (todas las que tienen sentidos) la fuente en vivo no
 * sigue, como los de la 302/304: no se consulta la fuente y la ficha lo dice.
 */
export function onlyUntrackedLines(routes: readonly Pick<Route, 'code' | 'directions'>[]): boolean {
  const withDirections = routes.filter((r) => (r.directions ?? []).length > 0);
  return (
    withDirections.length > 0 &&
    withDirections.every((r) => (r.directions ?? []).every((d) => visorServiceName(r.code, d) == null))
  );
}

export interface LiveServiceMatch {
  route: Route;
  direction: RouteDirection;
}

/** Índice nombre de la fuente → recorrido y sentido del visor. */
export function indexLiveServices(routes: readonly Route[]): Map<string, LiveServiceMatch> {
  const index = new Map<string, LiveServiceMatch>();
  for (const route of routes) {
    for (const direction of route.directions ?? []) {
      for (const name of visorServiceNames(route.code, direction)) {
        if (!index.has(name)) index.set(name, { route, direction });
      }
    }
  }
  return index;
}

/** Cómo se pinta la fila de un servicio en vivo: el color y el nombre en la insignia. */
export interface LiveLineLook {
  color: string;
  livery?: LiveryName;
}

/**
 * Cómo se pinta un servicio en vivo que el visor no tiene (un recorrido nuevo
 * que la app ya anuncia y su GTFS todavía no trae), por número de línea
 * (`lineFamily`): con el nombre de su línea en la insignia y el color que
 * tendrá cuando entre, el de sus recorridos si todos tienen el mismo o, si
 * no, el de las líneas sin color oficial de esa empresa (`operatorColor`).
 * Entra solo la línea urbana con una sola empresa y un solo nombre; en una
 * con empresa por recorrido (la 50) no se sabe cuál, y el servicio queda en gris.
 */
export function indexLiveLines(routes: readonly Route[]): Map<string, LiveLineLook> {
  const families = new Map<string, Route[]>();
  for (const route of routes) {
    if (routeMode(route) !== 'micro') continue;
    const family = lineFamily(route.code);
    (families.get(family) ?? families.set(family, []).get(family)!).push(route);
  }
  const lines = new Map<string, LiveLineLook>();
  for (const [family, members] of families) {
    const operators = new Set(members.map((route) => route.operator));
    const liveries = new Set(members.map((route) => routeLiveryName(route)?.join('\n') ?? ''));
    if (operators.size !== 1 || liveries.size !== 1) continue;
    const colors = new Set(members.map((route) => route.color.toLowerCase()));
    const operator = members[0].operator;
    const livery = routeLiveryName(members[0]);
    lines.set(family, {
      color: colors.size === 1 ? members[0].color : operatorColor(operator, family),
      ...(livery ? { livery } : {}),
    });
  }
  return lines;
}

/**
 * Cómo se pinta la fila de un servicio en vivo: como su recorrido o, si el
 * visor no lo tiene, como su línea (indexLiveLines). Solo el color y el
 * nombre: destino, sentido y trazado se leen del calce, nunca de aquí.
 */
export function liveServiceLook(
  service: string,
  match: LiveServiceMatch | undefined,
  lines: ReadonlyMap<string, LiveLineLook>,
): LiveLineLook | undefined {
  if (match) {
    const livery = routeLiveryName(match.route);
    return { color: match.route.color, ...(livery ? { livery } : {}) };
  }
  return lines.get(lineFamily(service));
}

/** Código para mostrar: el nombre de la fuente ("20A", "23B") o el de la línea ("401", "201" también para "201AUI", "02C-Y"). */
export function liveServiceLabel(service: string, match: LiveServiceMatch | undefined): string {
  const lineCode = SUFFIXED_SERVICE.test(service.slice(0, -1)) || (/Y$/.test(service) && /-Y$/i.test(match?.route.code ?? ''));
  if (match && lineCode) {
    return match.route.code;
  }
  return suffixDirection(service) ? service.slice(0, -1) : service;
}

export const DIRECTION_LABEL: Record<LiveDirection, string> = { I: 'ida', R: 'regreso' };
