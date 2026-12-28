// Store de las micros estimadas: las de los sentidos sin GPS en el mapa.
//
// Antes era un useState dentro de App: cada tick (1 s) re-renderizaba toda la
// app —barra lateral con 175 recorridos incluida—. Ahora el tick vive fuera
// de React:
// - el mapa se suscribe a través de `mapVehicleFeed` (map-vehicle-feed.ts),
//   que las junta con las del GPS, y las dibuja en su canvas de micros sin
//   pasar por React;
// - en cada tic se calculan solo los sentidos que `simulates` deja: los que
//   el GPS de verdad no tiene ahora y los que la fuente no sigue (Biotrén,
//   302/304);
// - quien solo necesita el conteo usa `useSimulationStatus`, que cambia
//   únicamente cuando entra o sale un viaje. La cuenta es de lo que el mapa
//   dibuja (`SimulationCounting`): las de "Cerca de ti" se simulan, pero el
//   mapa dibuja solo las que vienen.
//
// El chunk de horarios GTFS (~cientos de KB, por sentido) se carga recién la
// primera vez que se muestran las micros; los de Biotrén (EFE) son chicos y
// ya vienen con el bundle principal. El GTFS es un programa a intervalo fijo
// que pide más micros que buses: en las líneas con flota conocida
// (src/data/fleets.ts) sus salidas se ralean hasta caber, y la 201 usa todos
// los días la lista del operador, en feriado la de los festivos (ver
// src/realtime/schedule-index.ts). Donde el GPS midió cada cuánto pasan
// (/api/frequency), las salidas de los días de ese tipo van a ese intervalo y
// con la duración del viaje que midió; los sentidos de micro que el GPS nunca
// midió (la 302 y la 304, que la fuente no sigue) van con el programa
// corregido por lo que el GPS mide en el resto de la red
// (src/lib/measured-departures.ts). Entre la salida y la llegada, cada micro
// avanza tramo a tramo al ritmo medido en la última hora (/api/speeds,
// src/realtime/estimate-advance.ts); sin velocidades al día, pareja.

import { useEffect, useSyncExternalStore } from 'react';
import { knownFleetOfRoute } from '@/data/fleets';
import { OPERATOR_TIMETABLES } from '@/data/operator-timetables';
import { ROUTES_BY_ID } from '@/data/routes';
import { WEEKDAYS_OF_DAY_TYPE, withMeasuredFrequency } from '@/lib/measured-departures';
import { measuredDirectionWindow } from '@/lib/measured-edges';
import type { BusSpeeds } from '@/lib/bus-speeds';
import { simulationCounts, type SimulationCounting } from '@/lib/micros-meta';
import { gtfsStopPlace } from '@/lib/stop-index';
import { distanceAtTime, timeProfile } from '@/realtime/estimate-advance';
import type { MeasuredFrequency } from '@/realtime/frequency';
import { usableSpeeds } from '@/realtime/gps-ahead';
import { capToKnownFleets, loadHolidaySchedules, loadScheduleIndex } from '@/realtime/schedule-index';
import { computeActiveVehicles, type SimulationRouteInput } from '@/realtime/simulated-vehicles';
import type { RouteSchedule, SimulatedVehicle } from '@/types/transport';

const TICK_MS = 1000;

export interface SimulationStatus {
  loading: boolean;
  error: string | null;
  /** Las del alcance elegido que el mapa dibuja (ver `SimulationCounting`). */
  count: number;
  /** Las mismas, por recorrido. */
  byRoute: ReadonlyMap<string, number>;
  /** De esas, las que no salen con lo medido en su sentido (`simulationCounts`). */
  unmeasured: number;
  unmeasuredByRoute: ReadonlyMap<string, number>;
}

const IDLE_STATUS: SimulationStatus = {
  loading: false,
  error: null,
  count: 0,
  byRoute: new Map(),
  unmeasured: 0,
  unmeasuredByRoute: new Map(),
};

function sameCounts(a: ReadonlyMap<string, number>, b: ReadonlyMap<string, number>): boolean {
  if (a.size !== b.size) return false;
  for (const [key, value] of a) if (b.get(key) !== value) return false;
  return true;
}

let vehicles: SimulatedVehicle[] = [];
let status = IDLE_STATUS;
let currentSpeeds: BusSpeeds | null = null;
let schedules: SimulationSchedules | null = null;
let schedulePromise: Promise<SimulationSchedules> | null = null;
const vehicleListeners = new Set<(vehicles: SimulatedVehicle[]) => void>();
const statusListeners = new Set<() => void>();

export interface SimulationSchedules {
  /** Por clave de simulación (`<routeId>#<directionId>` o id de patrón), raleados según la flota donde se conoce. */
  schedules: Record<string, RouteSchedule>;
  /** Las claves que salen al intervalo medido por el GPS en los días de la medición (withMeasuredSchedules). */
  measured?: ReadonlySet<string>;
  /** Las claves sin medición propia que salen con el programa corregido por la red (withMeasuredSchedules). */
  corrected?: ReadonlySet<string>;
  /** Lo que vale en un feriado (holidaySchedulesOf: el domingo en Transapp, la lista de los festivos en la 201; el Biotrén según EFE), raleado igual. */
  holidaySchedules: Record<string, RouteSchedule>;
}

/** Los dos juegos de `computeActiveVehicles`, cargados una vez. */
export function loadSimulationSchedules(): Promise<SimulationSchedules> {
  schedulePromise ??= Promise.all([loadScheduleIndex(), loadHolidaySchedules()]).then(([index, holiday]) => {
    // Lo del feriado se ralea con el resto de su flota, como si reemplazara a la lista.
    const cappedHoliday = capToKnownFleets({ ...index, ...holiday });
    return {
      schedules: capToKnownFleets(index),
      holidaySchedules: Object.fromEntries(Object.keys(holiday).map((key) => [key, cappedHoliday[key]])),
    };
  });
  return schedulePromise;
}

/** Las claves con lista del operador (la 201): sus salidas son las que vende, no se rehacen. */
const OPERATOR_KEYS: ReadonlySet<string> = new Set(OPERATOR_TIMETABLES.map((t) => t.scheduleKey));

/** «<routeId>#0» → «30QE#0», la clave de la medición; null en los patrones del Biotrén. */
function measuredKeyOf(scheduleKey: string): string | null {
  const hash = scheduleKey.lastIndexOf('#');
  if (hash <= 0) return null;
  const route = ROUTES_BY_ID.get(scheduleKey.slice(0, hash));
  return route ? `${route.code}${scheduleKey.slice(hash)}` : null;
}

/**
 * Entra a la corrección de la red (y la recibe) un sentido de micro con el
 * programa de la DTPR tal cual: no los de una flota conocida, que ya se
 * ralean a sus buses, ni los que tienen lista del operador.
 */
function correctsWithNetwork(scheduleKey: string): boolean {
  if (OPERATOR_KEYS.has(scheduleKey)) return false;
  const hash = scheduleKey.lastIndexOf('#');
  if (hash <= 0) return false;
  const routeId = scheduleKey.slice(0, hash);
  return ROUTES_BY_ID.get(routeId)?.type === 'micro' && knownFleetOfRoute(routeId) == null;
}

const measuredCache = new WeakMap<SimulationSchedules, WeakMap<MeasuredFrequency, SimulationSchedules>>();

/**
 * Los horarios de la simulación con las salidas medidas en los días del tipo
 * de la medición; con un domingo o festivo medido, también lo que vale en los
 * feriados. Una vez por par de horarios y medición.
 */
export function withMeasuredSchedules(loaded: SimulationSchedules, frequency: MeasuredFrequency | null): SimulationSchedules {
  if (!frequency || frequency.directions.size === 0) return loaded;
  let byFrequency = measuredCache.get(loaded);
  if (!byFrequency) measuredCache.set(loaded, (byFrequency = new WeakMap()));
  let out = byFrequency.get(frequency);
  if (!out) {
    const windowOf = (code: string): [number, number] | null => {
      const window = measuredDirectionWindow(frequency, code, gtfsStopPlace);
      return window ? [window.firstSeen, window.lastSeen] : null;
    };
    const weekdays = withMeasuredFrequency(
      loaded.schedules,
      frequency,
      measuredKeyOf,
      WEEKDAYS_OF_DAY_TYPE[frequency.dayType],
      OPERATOR_KEYS,
      correctsWithNetwork,
      windowOf,
    );
    const holidays =
      frequency.dayType === 2
        ? withMeasuredFrequency(loaded.holidaySchedules, frequency, measuredKeyOf, [0, 1, 2, 3, 4, 5, 6], OPERATOR_KEYS, correctsWithNetwork, windowOf)
        : null;
    out = {
      schedules: weekdays.schedules,
      holidaySchedules: holidays?.schedules ?? loaded.holidaySchedules,
      measured: new Set([...weekdays.measured, ...(holidays?.measured ?? [])]),
      corrected: new Set([...weekdays.corrected, ...(holidays?.corrected ?? [])]),
    };
    byFrequency.set(frequency, out);
  }
  return out;
}

function setStatus(next: SimulationStatus): void {
  if (
    next.loading === status.loading &&
    next.error === status.error &&
    next.count === status.count &&
    next.unmeasured === status.unmeasured &&
    sameCounts(next.byRoute, status.byRoute) &&
    sameCounts(next.unmeasuredByRoute, status.unmeasuredByRoute)
  ) {
    return;
  }
  status = next;
  for (const listener of statusListeners) listener();
}

function publish(next: SimulatedVehicle[], counting: SimulationCounting): void {
  vehicles = next;
  for (const listener of vehicleListeners) listener(next);
  setStatus({ loading: false, error: null, ...simulationCounts(next, counting) });
}

/** La capa del mapa recibe cada tick sin pasar por React. */
export function subscribeSimulatedVehicles(listener: (vehicles: SimulatedVehicle[]) => void): () => void {
  vehicleListeners.add(listener);
  listener(vehicles);
  return () => {
    vehicleListeners.delete(listener);
  };
}

function subscribeStatus(listener: () => void): () => void {
  statusListeners.add(listener);
  return () => {
    statusListeners.delete(listener);
  };
}

function getStatus(): SimulationStatus {
  return status;
}

export function useSimulationStatus(): SimulationStatus {
  return useSyncExternalStore(subscribeStatus, getStatus, getStatus);
}

interface Options {
  enabled: boolean;
  routes: SimulationRouteInput[];
  /** Qué micros cuenta el estado; estable mientras no cambie lo que cuenta (cada cambio vuelve a calcular). */
  counting: SimulationCounting;
  retryKey?: number;
  /** Cada cuánto pasan según el GPS, del tipo de día de hoy (useMeasuredFrequency); null sin medición. */
  frequency?: MeasuredFrequency | null;
  /** Qué sentidos calcular en cada tic (map-vehicle-feed.ts: los sin GPS); sin ella, todos. */
  filter?: (route: SimulationRouteInput) => boolean;
  /** Velocidades de la última hora por tramo (useBusSpeeds): el ritmo con que avanzan; sin ellas, parejo. */
  speeds?: BusSpeeds | null;
}

/** Cómo avanza un sentido con estas velocidades: por tramos si tiene alguno medido; si no, null (parejo). */
function advanceWith(speeds: BusSpeeds | null): ((route: SimulationRouteInput) => ((elapsed: number) => number) | null) | undefined {
  if (!speeds) return undefined;
  return (route) => {
    const profile = route.direction ? timeProfile(route.direction, speeds) : null;
    return profile ? (elapsed) => distanceAtTime(profile, elapsed) : null;
  };
}

/**
 * Enciende/apaga la simulación para el conjunto de rutas dado. Lo usa App, una
 * vez. Con la pestaña oculta no calcula: al volver a la vista calcula en el
 * acto y retoma el tic.
 */
export function useSimulationControl({ enabled, routes, counting, retryKey = 0, frequency = null, filter, speeds = null }: Options): void {
  // Las velocidades cambian cada 5 min: el tic las lee sin volver a empezar.
  useEffect(() => {
    currentSpeeds = speeds;
  }, [speeds]);
  useEffect(() => {
    if (!enabled) {
      publish([], counting);
      return;
    }
    let cancelled = false;
    let timer: number | null = null;
    const tick = () => {
      if (schedules) {
        const current = withMeasuredSchedules(schedules, frequency);
        const now = new Date();
        const advance = advanceWith(usableSpeeds(currentSpeeds, now.getTime()));
        const active = computeActiveVehicles(now, filter ? routes.filter(filter) : routes, current.schedules, current.holidaySchedules, advance);
        // La medición es del tipo de día de servicio de ahora: de madrugada, el de ayer, que es el que corre.
        for (const vehicle of active) {
          if (current.measured?.has(vehicle.scheduleId)) vehicle.estimate = 'measured';
          else if (current.corrected?.has(vehicle.scheduleId)) vehicle.estimate = 'corrected';
        }
        publish(active, counting);
      }
    };
    const startTicking = () => {
      if (cancelled || !schedules || timer != null || document.hidden) return;
      tick();
      timer = window.setInterval(tick, TICK_MS);
    };
    const stopTicking = () => {
      if (timer != null) window.clearInterval(timer);
      timer = null;
    };
    const onVisibility = () => (document.hidden ? stopTicking() : startTicking());
    document.addEventListener('visibilitychange', onVisibility);

    if (!schedules) setStatus({ ...status, loading: true, error: null });
    loadSimulationSchedules()
      .then((loaded) => {
        if (cancelled) return;
        schedules = loaded;
        // Oculta al cargar: igual se calcula una vez, así al volver hay micros y conteo.
        if (document.hidden) tick();
        startTicking();
      })
      .catch((err: unknown) => {
        schedulePromise = null;
        if (cancelled) return;
        vehicles = [];
        for (const listener of vehicleListeners) listener(vehicles);
        setStatus({
          ...IDLE_STATUS,
          error: err instanceof Error ? err.message : 'No se pudo cargar el horario',
        });
      });

    return () => {
      cancelled = true;
      stopTicking();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [enabled, routes, counting, retryKey, frequency, filter]);
}
