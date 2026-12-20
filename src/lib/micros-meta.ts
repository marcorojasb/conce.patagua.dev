// Cuentas de la barra «Ahora en el mapa» (micros-control.tsx), sin React: lo
// que cuenta cada alcance de las estimadas.
//
// La cifra cuenta solo micros que el mapa dibuja. En
// "Mis líneas", las de las líneas en el mapa y del foco: con "Cerca de ti" se
// simulan además los recorridos que pasan por sus paraderos, pero de esos el
// mapa dibuja solo las que vienen, y contarlas inflaba la cifra. Con un
// recorrido y un sentido elegidos, el mapa no dibuja las del otro sentido.

import type { SimulatedVehicle } from '@/types/transport';

export function plural(n: number, one: string, many: string): string {
  return `${n.toLocaleString('es-CL')} ${n === 1 ? one : many}`;
}

/** Qué micros de la simulación entran en la cifra: las que el mapa dibuja en el alcance elegido. */
export interface SimulationCounting {
  /** "Mis líneas": las de la red y del foco. null en "Toda la red". */
  routeIds: ReadonlySet<string> | null;
  /** Recorrido y sentido elegidos: la clave de horario del otro sentido (`<routeId>#<sentido>`). */
  hiddenScheduleId: string | null;
}

/** La cuenta de un tic de la simulación, solo con las micros que el mapa dibuja, en total y por recorrido. */
export function simulationCounts(
  vehicles: readonly SimulatedVehicle[],
  counting: SimulationCounting,
): { count: number; byRoute: Map<string, number> } {
  let count = 0;
  const byRoute = new Map<string, number>();
  for (const v of vehicles) {
    if (counting.routeIds && !counting.routeIds.has(v.routeId)) continue;
    if (v.scheduleId === counting.hiddenScheduleId) continue;
    count += 1;
    byRoute.set(v.routeId, (byRoute.get(v.routeId) ?? 0) + 1);
  }
  return { count, byRoute };
}

/** La cuenta de un tic de la simulación, solo con las micros que el mapa dibuja. */
export function simulationCount(vehicles: readonly SimulatedVehicle[], counting: SimulationCounting): number {
  return simulationCounts(vehicles, counting).count;
}
