// Store de las micros estimadas desde horarios (modo "Horario" del mapa).
//
// Antes era un useState dentro de App: cada tick (1 s) re-renderizaba toda la
// app —barra lateral con 175 recorridos incluida—. Ahora el tick vive fuera
// de React:
// - el mapa se suscribe a través de `scheduleVehicleFeed`
//   (schedule-vehicle-feed.ts), que las pasa a MapVehicle, y las dibuja en su
//   canvas de micros sin pasar por React;
// - quien solo necesita el conteo usa `useSimulationStatus`, que cambia
//   únicamente cuando entra o sale un viaje. La cuenta es de lo que el mapa
//   dibuja (`SimulationCounting`): las de "Cerca de ti" se simulan, pero el
//   mapa dibuja solo las que vienen.
//
// El chunk de horarios GTFS (~cientos de KB, por sentido) se carga recién la
// primera vez que la capa se enciende; los de Biotrén (EFE) son chicos y ya
// vienen con el bundle principal. El GTFS es un programa a intervalo fijo que
// pide más micros que buses: en las líneas con flota conocida
// (src/data/fleets.ts) sus salidas se ralean hasta caber, y la 201 usa todos
// los días la lista del operador, en feriado la de los festivos (ver
// src/realtime/schedule-index.ts).

import { useEffect, useSyncExternalStore } from 'react';
import { simulationCounts, type SimulationCounting } from '@/lib/micros-meta';
import { capToKnownFleets, loadHolidaySchedules, loadScheduleIndex } from '@/realtime/schedule-index';
import { computeActiveVehicles, type SimulationRouteInput } from '@/realtime/simulated-vehicles';
import type { RouteSchedule, SimulatedVehicle } from '@/types/transport';

const TICK_MS = 1000;

export interface SimulationStatus {
  loading: boolean;
  error: string | null;
  /** Las del alcance elegido que el mapa dibuja (ver `SimulationCounting`). */
  count: number;
  nonGtfsCount: number;
  /** Micros urbanas (red del perímetro): se comparan con su flota inscrita. */
  urbanCount: number;
}

const IDLE_STATUS: SimulationStatus = { loading: false, error: null, count: 0, nonGtfsCount: 0, urbanCount: 0 };

let vehicles: SimulatedVehicle[] = [];
let status = IDLE_STATUS;
let schedules: SimulationSchedules | null = null;
let schedulePromise: Promise<SimulationSchedules> | null = null;
const vehicleListeners = new Set<(vehicles: SimulatedVehicle[]) => void>();
const statusListeners = new Set<() => void>();

export interface SimulationSchedules {
  /** Por clave de simulación (`<routeId>#<directionId>` o id de patrón), raleados según la flota donde se conoce. */
  schedules: Record<string, RouteSchedule>;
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

function setStatus(next: SimulationStatus): void {
  if (
    next.loading === status.loading &&
    next.error === status.error &&
    next.count === status.count &&
    next.nonGtfsCount === status.nonGtfsCount &&
    next.urbanCount === status.urbanCount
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
}

/**
 * Enciende/apaga la simulación para el conjunto de rutas dado. Lo usa App, una
 * vez. Con la pestaña oculta no calcula: al volver a la vista calcula en el
 * acto y retoma el tic.
 */
export function useSimulationControl({ enabled, routes, counting, retryKey = 0 }: Options): void {
  useEffect(() => {
    if (!enabled) {
      publish([], counting);
      return;
    }
    let cancelled = false;
    let timer: number | null = null;
    const tick = () => {
      if (schedules) {
        publish(computeActiveVehicles(new Date(), routes, schedules.schedules, schedules.holidaySchedules), counting);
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
  }, [enabled, routes, counting, retryKey]);
}
