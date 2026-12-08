// Cuentas y textos del control "Micros en el mapa" (micros-control.tsx), sin
// React: lo que cuenta cada alcance y lo que se dice del programa y del GPS.
//
// La cifra y el aviso del programa cuentan solo micros que el mapa dibuja. En
// "Mis líneas", las de las líneas en el mapa y del foco: con "Cerca de ti" se
// simulan además los recorridos que pasan por sus paraderos, pero de esos el
// mapa dibuja solo las que vienen, y contarlas inflaba la cifra. Con un
// recorrido y un sentido elegidos, el mapa no dibuja las del otro sentido.

import { URBAN_PERIMETER_FLEET } from '@/data/fleets';
import { ROUTES_BY_ID } from '@/data/routes';
import { formatAge } from '@/realtime/live-arrivals';
import { gpsHeadline } from '@/realtime/gps-mode-summary';
import type { SimulationStatus } from '@/realtime/use-simulated-vehicles';
import type { SimulatedVehicle } from '@/types/transport';
import type { GpsModeView } from '@/types/ui-contracts';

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

/** Las cuentas de un tic de la simulación, solo con las micros que el mapa dibuja. */
export function simulationCounts(
  vehicles: readonly SimulatedVehicle[],
  counting: SimulationCounting,
): Pick<SimulationStatus, 'count' | 'nonGtfsCount' | 'urbanCount'> {
  let count = 0;
  let nonGtfsCount = 0;
  let urbanCount = 0;
  for (const v of vehicles) {
    if (counting.routeIds && !counting.routeIds.has(v.routeId)) continue;
    if (v.scheduleId === counting.hiddenScheduleId) continue;
    count += 1;
    if (v.sourceKind !== 'gtfs') nonGtfsCount += 1;
    else if (ROUTES_BY_ID.get(v.routeId)?.network === URBAN_PERIMETER_FLEET.network) urbanCount += 1;
  }
  return { count, nonGtfsCount, urbanCount };
}

/** Cuenta corta de la opción elegida ("171 estimadas"): lo que se ve con el estado plegado. */
export function scheduleMeta(simulation: SimulationStatus, noLines: boolean): string {
  if (noLines) return 'sin líneas';
  if (simulation.error) return 'sin horario';
  if (simulation.loading) return 'cargando…';
  return plural(simulation.count, 'estimada', 'estimadas');
}

/**
 * Aviso del modo Horario sobre el programa del GTFS, o null sin micros del
 * GTFS (el Biotrén sale de los itinerarios de EFE). Si las urbanas pasan de la
 * flota inscrita del perímetro, lo dice entero y con la cifra: en la calle hay
 * menos. Si no, una línea corta (el control abierto en escritorio entra en el
 * tope de mapa tapado) y la explicación en `detail`, que «¿Por qué?» despliega
 * debajo. No asegura una sola dirección: en Tomé la prensa cuenta en la punta
 * de la tarde un poco más de salidas que el programa.
 */
export function scheduleProgramNote(simulation: SimulationStatus): { text: string; detail: string } | null {
  if (simulation.count <= simulation.nonGtfsCount) return null;
  if (simulation.urbanCount > URBAN_PERIMETER_FLEET.buses) {
    const text = `El programa de la DTPR reparte salidas a intervalo fijo y pone más micros urbanas que las ${URBAN_PERIMETER_FLEET.buses.toLocaleString('es-CL')} inscritas en el perímetro: en la calle hay menos.`;
    return { text, detail: text };
  }
  return {
    text: 'En la calle suele haber menos micros.',
    detail:
      'El programa de 2025 de la DTPR, repartido en el horario de servicio de Transapp, saca las micros a intervalo fijo: en la calle puede haber otra cantidad de micros, casi siempre menos. Solo las líneas con flota conocida se recortan a ella, y las nuevas de 2026, sin frecuencia, no aparecen.',
  };
}

export interface GpsMeta {
  /** Lo que se ve (~18 letras: cabe a 360 px). */
  text: string;
  /** Lo que no cupo, solo para lectores de pantalla (el meta se enlaza con aria-describedby). */
  note: string;
  /** Hay micros con dato viejo: el meta lleva además un ícono de aviso. */
  stale: boolean;
}

const short = (text: string): GpsMeta => ({ text, note: '', stale: false });

/**
 * Cuenta del modo GPS con el control plegado en el teléfono, donde es lo
 * único que se ve. Primero la edad si el dato más nuevo tiene un minuto o
 * más (todo el mapa está atrasado), si no las líneas sin GPS (quedan sin
 * micros y nada más lo avisa); el dato viejo lleva además un ícono que no
 * depende del texto. Lo que no cabe va en `note`.
 */
export function gpsMeta(gps: GpsModeView, now: number = Date.now()): GpsMeta {
  const headline = gpsHeadline(gps);
  switch (headline.state) {
    case 'live': {
      const count = gps.vehicles.toLocaleString('es-CL');
      // El mismo total que la línea de estado: solo las líneas consultadas.
      const total = headline.queried;
      const partial = headline.liveLines > 0 && headline.liveLines < total;
      const age = gps.fetchedAt != null ? Math.max(0, now - gps.fetchedAt) : 0;
      const staleNote = gps.stale > 0 ? `${gps.stale.toLocaleString('es-CL')} con dato viejo` : '';
      // «1 línea sin GPS ahora»: lo que falta, no una fracción («1/2 líneas»)
      // que no dice de qué. No cabe en la segunda línea del teléfono: va en el
      // aviso y en la línea de estado.
      const linesNote = partial ? `${plural(total - headline.liveLines, 'línea', 'líneas')} sin GPS ahora` : '';
      const notes = (...parts: string[]) => parts.filter(Boolean).join(' · ');
      if (age >= 60_000) {
        return { text: `${count} GPS · ${formatAge(age)}`, note: notes(linesNote, staleNote), stale: gps.stale > 0 };
      }
      if (gps.stale > 0) {
        return { text: `${count} GPS · ${plural(gps.stale, 'viejo', 'viejos')}`, note: notes(linesNote, staleNote), stale: true };
      }
      return { text: `${count} con GPS`, note: linesNote, stale: false };
    }
    case 'loading':
      return short('buscando…');
    case 'empty':
      return short('sin GPS aún');
    case 'untracked-only':
      return short('sin GPS');
    case 'no-lines':
      return short('sin líneas');
    case 'failed':
      return short('reintentando…');
    case 'unconfigured':
      return short('no activado');
  }
}
