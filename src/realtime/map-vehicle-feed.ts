// Micros del mapa: una sola fuente. Van las micros con GPS (gpsVehicleFeed,
// que arma useGpsMode) y, solo en los sentidos donde el GPS de verdad no
// está, las estimadas de la simulación (scheduleVehicleFeed). Qué sentido se
// estima lo decide la cobertura por sentido (gps-coverage.ts), que useGpsMode
// publica aquí; la simulación pregunta `simulates` en cada tic y no calcula
// los demás sentidos. Así un sentido nunca tiene a la vez micros con GPS y
// estimadas.
//
// Los sentidos que la fuente en vivo no sigue (Biotrén, 302/304) siempre se
// estiman. Mientras no llega la primera respuesta del GPS no se estima ningún
// sentido que lo tenga: el mapa no se llena de estimadas para vaciarse un
// segundo después.

import { ROUTES_BY_ID } from '@/data/routes';
import { estimatesDirection, type GpsCoverage } from '@/realtime/gps-coverage';
import { gpsVehicleFeed } from '@/realtime/gps-vehicle-feed';
import { scheduleVehicleFeed } from '@/realtime/schedule-vehicle-feed';
import type { SimulationRouteInput } from '@/realtime/simulated-vehicles';
import { visorServiceName } from '@/realtime/source-names';
import type { MapVehicle, VehicleFeed } from '@/types/ui-contracts';

let coverage: GpsCoverage | null = null;

/** Lo publica useGpsMode en cada cambio; null con las micros ocultas. */
export function publishGpsCoverage(next: GpsCoverage | null): void {
  coverage = next;
}

const DIRECTION_KEY = /^(.+)#([01])$/;
const trackedCache = new WeakMap<SimulationRouteInput, boolean>();

/** Si la fuente en vivo sigue el sentido de esta entrada de la simulación. */
function tracked(input: SimulationRouteInput): boolean {
  const cached = trackedCache.get(input);
  if (cached != null) return cached;
  const match = DIRECTION_KEY.exec(input.id);
  // Los patrones del Biotrén no llevan sentido GTFS: la fuente no los sigue.
  if (!match) return false;
  const route = ROUTES_BY_ID.get(match[1]);
  // Un recorrido que todavía no carga no se estima: no se sabe si tiene GPS.
  if (!route) return true;
  const direction = route.directions?.find((d) => d.directionId === Number(match[2]));
  const known = !!(direction && visorServiceName(route.code, direction));
  trackedCache.set(input, known);
  return known;
}

/** Si la simulación calcula este sentido ahora: solo los sin GPS (o que la fuente no sigue). */
export function simulates(input: SimulationRouteInput): boolean {
  return estimatesDirection(coverage, input.id, tracked(input));
}

/** Para las pruebas. */
export function currentGpsCoverage(): GpsCoverage | null {
  return coverage;
}

let gps: readonly MapVehicle[] = [];
let estimates: readonly MapVehicle[] = [];
let merged: readonly MapVehicle[] = [];
const listeners = new Set<(vehicles: readonly MapVehicle[]) => void>();
let unsubscribeSources: (() => void) | null = null;

function emit(): void {
  merged = estimates.length === 0 ? gps : gps.length === 0 ? estimates : [...gps, ...estimates];
  for (const listener of listeners) listener(merged);
}

function subscribeSources(): () => void {
  // Al suscribirse, cada fuente entrega lo último en el acto: se junta una vez al final.
  let ready = false;
  const offGps = gpsVehicleFeed.subscribe((vehicles) => {
    gps = vehicles;
    if (ready) emit();
  });
  const offEstimates = scheduleVehicleFeed.subscribe((vehicles) => {
    estimates = vehicles;
    if (ready) emit();
  });
  ready = true;
  emit();
  return () => {
    offGps();
    offEstimates();
  };
}

export const mapVehicleFeed: VehicleFeed = {
  subscribe(listener) {
    listeners.add(listener);
    if (!unsubscribeSources) unsubscribeSources = subscribeSources();
    else listener(merged);
    return () => {
      listeners.delete(listener);
      if (listeners.size === 0 && unsubscribeSources) {
        unsubscribeSources();
        unsubscribeSources = null;
      }
    };
  },
};
