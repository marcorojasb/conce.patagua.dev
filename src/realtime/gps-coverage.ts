// Qué dibuja el mapa en cada sentido: sus micros con GPS o, solo donde el GPS
// de verdad no está, micros estimadas. Se decide sentido por sentido («421
// ida»), nunca por línea entera ni por micro, y nunca se estima un sentido que
// tiene micros con GPS: si el GPS ve 9 de 10, se dibujan las 9 (no hay cómo
// saber cuál falta sin inventarla).
//
// Cada sentido consultado queda en uno de estos estados:
//
// - `gps`: alguna micro con reporte de hace GPS_MAX_AGE_MS o menos.
// - `no-gps`: sin micros con GPS y, además, el GPS de verdad no está: la
//   fuente entera no responde o el recolector dice que no manda el GPS
//   (`outage`); la consulta de esa línea falló; el detector del recolector lo
//   confirma («sin GPS»: lo normal es verlas y lleva 10 min sin ninguna); a
//   esta hora la app casi siempre lo da sin GPS (`a` ≥ NO_GPS_HOUR_PCT); o el
//   GPS nunca lo midió (no está en /api/frequency). Solo aquí van estimadas.
// - `pause`: sin micros con GPS, pero a esta hora lo normal es verlas y nadie
//   confirma una falla: todas en la cabecera, entre viajes. No se inventa nada.
// - `off`: el GPS lo ve otras horas, pero a esta hora lo normal es que no
//   ande ninguna (fuera de su servicio medido). Nada. También, antes que
//   cualquier otro estado sin micros con GPS (con la fuente caída o una falla
//   incluidas), fuera de su horario medido hoy: de la primera a la última
//   micro de los días de este tipo (measuredDirectionWindow), con
//   SERVICE_WINDOW_MARGIN_MIN de holgura, salvo que a esa hora la app lo dé
//   sin GPS (`a` ≥ NO_GPS_HOUR_PCT: corre sin GPS). Sin esto, la hora del
//   final del servicio, con una sola micro a medias, quedaba «sin GPS» y se
//   estimaba como si siguiera el día (hábiles del 14 al 18 dic 2026: 15
//   estimadas por momento fuera del servicio medido a las 22 y 12 a las 23).
// - `pending`: aún no llega la primera respuesta del GPS de ese sentido.
//
// Por qué no la «Alerta GPS» de la app sola: entre las 7 y las 20 h, el 58 %
// de sus alertas llegaron con micros con GPS a la vista y calló el 42 % de los
// huecos reales (estudio del 11-12-2026). Por qué no estimar todo sentido vacío:
// a las 18:43 del 11-12-2026, 3 de los 17 sentidos sin GPS solían tener entre
// 3,5 y 13 micros con GPS a esa hora; eran pausas, no fallas.
//
// Sin la medición del tipo de día de hoy (un sábado sin días medidos), «lo
// normal» sale de la de días hábiles: tener GPS es del equipo de las micros, no
// del día. Sin ninguna medición, un sentido sin micros queda en pausa: nunca se
// inventan micros a ciegas.

import type { MeasuredDirectionWindow } from '@/lib/measured-edges';
import type { Anomalies } from '@/realtime/anomalies';
import { NO_GPS_HOUR_PCT, type MeasuredDirection, type MeasuredFrequency } from '@/realtime/frequency';
import { GPS_MAX_AGE_MS, vehicleAge, type GpsSelection, type RouteVehiclesState } from '@/realtime/route-vehicles';

export type DirectionCoverage = 'gps' | 'no-gps' | 'pause' | 'off' | 'pending';

/**
 * Holgura del horario medido de un sentido, en minutos. Su primera y su
 * última micro son la mediana de los días: en los hábiles del 14 al 18 dic
 * 2026, la última de un día pasó más de 15 min después de esa mediana en el
 * 5 % de los sentidos-día y la primera, más de 15 min antes, en el 2 %.
 */
export const SERVICE_WINDOW_MARGIN_MIN = 15;

export interface GpsCoverageInput {
  /** Pares consultados → su sentido (gpsServicesFor). */
  routeByPair: GpsSelection['routeByPair'];
  /** Código GTFS de cada recorrido consultado (`route.code`, «30QE»). */
  codeOf: (routeId: string) => string | undefined;
  state: Pick<RouteVehiclesState, 'byService' | 'lastFailure'>;
  /** Hora en el reloj del servidor (sourceClock). */
  now: number;
  /** Medición del tipo de día de hoy; null si no hay. */
  frequency: MeasuredFrequency | null;
  /** Medición de días hábiles, para cuando no hay la de hoy. */
  fallback: MeasuredFrequency | null;
  /** Hora de reloj de Chile (serviceMoment). */
  hour: number;
  /** Minuto del día de servicio de Chile (de madrugada pasa de 1440); sin él, no se mira el horario medido. */
  minute?: number;
  /** Cuándo corre un sentido según el GPS en los días del tipo de hoy («30QE#0»); null si no se sabe. */
  windowOf?: (measuredKey: string) => MeasuredDirectionWindow | null;
  /** Lo que dicen ahora los detectores (currentAnomalies). */
  anomalies: Pick<Anomalies, 'outage' | 'lines'>;
}

export interface GpsCoverage {
  /** Por sentido consultado, «<routeId>#<0|1>». */
  byDirection: Map<string, DirectionCoverage>;
  /** El GPS no está para nadie (la fuente no responde o el recolector dice outage): todo se estima. */
  sourceDown: boolean;
}

/** Clave de un sentido en el mapa y en la simulación. */
export const directionKey = (routeId: string, directionId: 0 | 1): string => `${routeId}#${directionId}`;

interface PairTally {
  routeId: string;
  directionId: 0 | 1;
  vehicles: number;
  ok: number;
  failed: number;
  missing: number;
}

function freshVehicles(service: Extract<RouteVehiclesState['byService'][string], { status: 'ok' }>, now: number): number {
  let count = 0;
  for (const vehicle of service.vehicles) {
    const age = vehicleAge(vehicle, now) ?? Math.max(0, now - service.fetchedAt);
    if (age <= GPS_MAX_AGE_MS) count += 1;
  }
  return count;
}

/** Ve el GPS a este sentido alguna hora del día (micros o intervalos medidos). */
function seenByGps(direction: MeasuredDirection): boolean {
  return direction.h.some((v) => v > 0) || (direction.m?.some((v) => v > 0) ?? false);
}

/** Lo normal a esta hora para un sentido sin micros con GPS ahora y sin falla confirmada. */
function usualState(key: string, hour: number, frequency: MeasuredFrequency | null, fallback: MeasuredFrequency | null): DirectionCoverage {
  if (frequency) {
    const direction = frequency.directions.get(key);
    if (!direction || !seenByGps(direction)) return 'no-gps';
    if ((direction.a?.[hour] ?? 0) >= NO_GPS_HOUR_PCT) return 'no-gps';
    const usual = direction.m ? direction.m[hour] : direction.h[hour] > 0 ? 1 : 0;
    return usual > 0 ? 'pause' : 'off';
  }
  if (fallback) {
    const direction = fallback.directions.get(key);
    return direction && seenByGps(direction) ? 'pause' : 'no-gps';
  }
  return 'pause';
}

/** Fuera del horario que el GPS mide para el sentido, y la app no dice que a esta hora corra sin GPS. */
function outsideMeasuredService(key: string, input: GpsCoverageInput): boolean {
  const { minute, windowOf, frequency, hour } = input;
  if (minute == null || !windowOf) return false;
  const window = windowOf(key);
  if (!window) return false;
  if (minute >= window.firstSeen - SERVICE_WINDOW_MARGIN_MIN && minute <= window.lastSeen + SERVICE_WINDOW_MARGIN_MIN) return false;
  return (frequency?.directions.get(key)?.a?.[hour] ?? 0) < NO_GPS_HOUR_PCT;
}

export function gpsCoverage(input: GpsCoverageInput): GpsCoverage {
  const { routeByPair, codeOf, state, now, frequency, fallback, hour, anomalies } = input;
  const tallies = new Map<string, PairTally>();
  let anyFresh = false;
  for (const [pair, { routeId, directionId }] of routeByPair) {
    const key = directionKey(routeId, directionId);
    const tally = tallies.get(key) ?? { routeId, directionId, vehicles: 0, ok: 0, failed: 0, missing: 0 };
    tallies.set(key, tally);
    const service = state.byService[pair];
    if (!service) tally.missing += 1;
    else if (service.status !== 'ok') tally.failed += 1;
    else if (now - service.fetchedAt > GPS_MAX_AGE_MS) tally.missing += 1;
    else {
      anyFresh = true;
      tally.ok += 1;
      tally.vehicles += freshVehicles(service, now);
    }
  }
  const sourceDown = anomalies.outage || (state.lastFailure != null && !anyFresh);
  const confirmed = new Set(
    anomalies.lines.filter((line) => line.kind === 'sin-gps' && !line.universal).map((line) => `${line.route}#${line.directionId}`),
  );
  const byDirection = new Map<string, DirectionCoverage>();
  for (const [key, tally] of tallies) {
    let coverage: DirectionCoverage;
    const code = codeOf(tally.routeId);
    const measuredKey = code ? `${code}#${tally.directionId}` : null;
    if (tally.vehicles > 0) coverage = 'gps';
    else if (measuredKey && outsideMeasuredService(measuredKey, input)) coverage = 'off';
    else if (sourceDown) coverage = 'no-gps';
    else if (tally.ok === 0 && tally.failed > 0) coverage = 'no-gps';
    else if (tally.ok === 0) coverage = 'pending';
    else if (measuredKey && confirmed.has(measuredKey)) coverage = 'no-gps';
    else coverage = measuredKey ? usualState(measuredKey, hour, frequency, fallback) : 'pause';
    byDirection.set(key, coverage);
  }
  return { byDirection, sourceDown };
}

/**
 * Si el mapa estima un sentido: los que no tienen GPS en la fuente
 * (`tracked` false: Biotrén, 302/304) siempre; los consultados, solo en
 * `no-gps`; con la fuente caída, todos.
 */
export function estimatesDirection(coverage: GpsCoverage | null, key: string, tracked: boolean): boolean {
  if (!tracked) return true;
  if (!coverage) return false;
  const state = coverage.byDirection.get(key);
  if (state == null) return coverage.sourceDown;
  return state === 'no-gps';
}
