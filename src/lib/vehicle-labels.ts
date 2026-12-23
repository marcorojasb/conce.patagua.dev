// Textos de las micros en el mapa, con el mismo orden para las con GPS y las
// estimadas. El globo va por filas, de lo más a lo menos importante
// (VehicleTooltip, armado en src/components/map/map-interaction.ts):
//   [24F] a Hualpén ♿ (los atributos del bus, como símbolos con su nombre)
//   (en vivo) GPS hace 20 s · estimada ~210 m adelante
//   Patente PRUE51
// y la estimada: «[24F] a Hualpén» / «(reloj) Estimada según el programa» o, si
// sale al intervalo que midió el GPS, «Estimada con la frecuencia medida», o
// con el programa corregido por la red, «Estimada con el programa corregido». El reloj
// es el pictograma «Según horario» (nunca GPS) y la de GPS lleva el de en vivo.
// La gota (llena con GPS, hueca la estimada, desteñida con un punto ámbar si el
// dato es viejo) la dibuja src/components/map/vehicle-symbol.ts, igual en el
// mapa y en la leyenda; sus nombres están en VEHICLE_STYLE de
// src/types/ui-contracts.ts.

import { STATIC_SERVICE_PATTERNS } from '@/data/static-service-patterns';
import { formatAge } from '@/realtime/live-arrivals';
import type { EstimateBasis, Route } from '@/types/transport';
import type { VehicleTooltip } from '@/types/ui-contracts';

export interface VehicleLabel {
  /** Código del letrero en ese sentido ("10A", "L1"). */
  code: string;
  destination: string | null;
}

/**
 * Letrero de cada horario que proyecta la simulación, por su clave: GTFS
 * "<routeId>#<directionId>" con la variante del sentido; Biotrén por el id del
 * patrón EFE, con el destino de su "Origen → Destino".
 */
export function simulationVehicleLabels(routes: readonly Route[]): Map<string, VehicleLabel> {
  const labels = new Map<string, VehicleLabel>();
  for (const route of routes) {
    for (const direction of route.directions ?? []) {
      labels.set(`${route.id}#${direction.directionId}`, {
        code: direction.variant ?? route.code,
        destination: direction.destination ?? direction.headsign ?? null,
      });
    }
  }
  const routeById = new Map(routes.map((route) => [route.id, route]));
  for (const pattern of STATIC_SERVICE_PATTERNS) {
    const route = routeById.get(pattern.routeId);
    if (!route) continue;
    const destination = pattern.directionLabel.split('→')[1]?.trim();
    labels.set(pattern.id, { code: route.code, destination: destination || pattern.directionLabel });
  }
  return labels;
}

/** "~250 m" (de a 10 m) o "~1,2 km": cuánto se adelantó la posición estimada. */
export function aheadLabel(meters: number): string {
  if (meters < 1_000) return `~${Math.max(10, Math.round(meters / 10) * 10)} m`;
  return `~${(Math.round(meters / 100) / 10).toLocaleString('es-CL')} km`;
}

/** Globo de una micro con GPS (edad null: sin hora del GPS, no se inventa una). */
export function gpsTooltip(vehicle: {
  destination: string | null;
  ageMs: number | null;
  plate: string | null;
  /** "sale 19:00" o "saliendo" si su viaje todavía no sale de la cabecera (ver departureLabel). */
  departure?: string | null;
  /** Metros que avanzó desde ese GPS según la velocidad del tramo (posición estimada, gps-ahead.ts). */
  aheadM?: number;
  /** La lista del paradero abierto no la trae: viene según su GPS (stop-gps.ts). */
  unlisted?: boolean;
}): VehicleTooltip {
  const note: string[] = [];
  if (vehicle.departure) note.push(`en cabecera, ${vehicle.departure}`);
  if (vehicle.aheadM) note.push(`estimada ${aheadLabel(vehicle.aheadM)} adelante`);
  if (vehicle.unlisted) note.push('la app no la anuncia en el paradero');
  return {
    destination: vehicle.destination,
    status: vehicle.ageMs == null ? 'GPS' : `GPS ${formatAge(vehicle.ageMs)}`,
    ...(note.length ? { note: note.join(' · ') } : {}),
    // La fuente (Transapp/DTPR, no oficial) no va en el globo: la dicen el
    // control «Micros en el mapa», la ficha del paradero y Fuentes de datos.
    ...(vehicle.plate ? { detail: `Patente ${vehicle.plate}` } : {}),
  };
}

/**
 * Globo de una micro estimada: lo dice una vez. Antes sumaba «no es GPS»: lo
 * dice su pictograma (el reloj, «según horario», frente a las ondas del GPS
 * en vivo) y así el globo no crece.
 */
export function estimateTooltip(destination: string | null, basis: EstimateBasis = 'program'): VehicleTooltip {
  return { destination, status: ESTIMATE_STATUS[basis] };
}

const ESTIMATE_STATUS: Readonly<Record<EstimateBasis, string>> = {
  measured: 'Estimada con la frecuencia medida',
  corrected: 'Estimada con el programa corregido',
  program: 'Estimada según el programa',
};

/** Una pasada de «Cerca de ti» según la fuente en vivo. */
export interface NearbyPass {
  minutes: number;
  /** Con GPS; sin él la fuente da una estimación y va con «~». */
  realtime: boolean;
  /** «sale 08:42» o «saliendo» si espera en la cabecera (departureLabel). */
  departure: string | null;
}

/**
 * Texto de una pasada junto a la insignia de su línea, cada una completa y
 * por separado: [62H] «1 min», [62H] «~6 min», [30Q] «en cabecera, sale
 * 08:42». Cada cifra lleva su unidad.
 */
export function nearbyPassLabel(pass: NearbyPass): string {
  if (pass.departure) return `en cabecera, ${pass.departure}`;
  const time = pass.minutes === 0 ? 'ahora' : `${pass.minutes} min`;
  return pass.realtime ? time : `~${time}`;
}
