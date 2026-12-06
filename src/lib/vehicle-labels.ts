// Textos de las micros en el mapa, con el mismo formato en los dos modos de
// "Micros en el mapa": el letrero del sentido y su destino, y en la segunda
// línea del tooltip de dónde sale la posición (VEHICLE_SECONDARY):
//   "24F hacia Hualpén · GPS hace 20 s · patente PRUE51"
//   "24F hacia Hualpén" / "Estimada según el programa · no es GPS"
// Las formas (estimada redonda y punteada; con GPS cuadrada con anillo verde,
// ámbar si el dato es viejo) las dibuja el canvas de micros con VEHICLE_STYLE
// de src/types/ui-contracts.ts, el mismo que usa la leyenda.

import { STATIC_SERVICE_PATTERNS } from '@/data/static-service-patterns';
import { formatAge } from '@/realtime/live-arrivals';
import type { Route } from '@/types/transport';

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

/**
 * "24F hacia Hualpén": primera línea del tooltip de una micro. En la estimada
 * va sola; que no es GPS lo dice la segunda línea (VEHICLE_SECONDARY.estimate).
 */
export function vehicleHeadline(code: string, destination: string | null): string {
  return destination ? `${code} hacia ${destination}` : code;
}

/** "~250 m" (de a 10 m) o "~1,2 km": cuánto se adelantó la posición estimada. */
export function aheadLabel(meters: number): string {
  if (meters < 1_000) return `~${Math.max(10, Math.round(meters / 10) * 10)} m`;
  return `~${(Math.round(meters / 100) / 10).toLocaleString('es-CL')} km`;
}

/** "24F hacia Hualpén · GPS hace 20 s · patente PRUE51" (edad null: sin hora del GPS). */
export function gpsTooltipLine(vehicle: {
  code: string;
  destination: string | null;
  ageMs: number | null;
  plate: string | null;
  /** "sale 19:00" o "saliendo" si su viaje todavía no sale de la cabecera (ver departureLabel). */
  departure?: string | null;
  /** Bus con acceso universal (la fuente lo da como "201AU"). */
  universalAccess?: boolean;
  /** Bus eléctrico según la fuente. */
  electric?: boolean;
  /** Metros que avanzó desde ese GPS según la velocidad del tramo (posición estimada, gps-ahead.ts). */
  aheadM?: number;
}): string {
  const parts = [vehicleHeadline(vehicle.code, vehicle.destination)];
  if (vehicle.universalAccess) parts.push('acceso universal');
  if (vehicle.electric) parts.push('eléctrica');
  if (vehicle.departure) parts.push(`en cabecera, ${vehicle.departure}`);
  parts.push(vehicle.ageMs == null ? 'GPS' : `GPS ${formatAge(vehicle.ageMs)}`);
  if (vehicle.aheadM) parts.push(`estimada ${aheadLabel(vehicle.aheadM)} más adelante`);
  if (vehicle.plate) parts.push(`patente ${vehicle.plate}`);
  return parts.join(' · ');
}

/** Segunda línea del tooltip de una micro: de dónde sale su posición. */
export const VEHICLE_SECONDARY = {
  estimate: 'Estimada según el programa · no es GPS',
  gps: 'GPS en vivo · Transapp/DTPR, no oficial',
} as const;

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
