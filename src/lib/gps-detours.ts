// Desvíos que ve el GPS (src/realtime/gps-detours.ts) llevados a las líneas y
// paraderos del visor. Puro: las líneas, la hora y los avisos curados entran
// como argumentos.
//
// Los avisos curados (src/data/service-notices.ts) mandan: traen motivo,
// calles y fuentes. Un sentido que ya tiene aviso curado vigente no repite el
// desvío del GPS.

import { SERVICE_NOTICES, type ServiceNotice } from '@/data/service-notices';
import { directionCode } from '@/lib/route-labels';
import { clockLabel, dayLabel, directionDetour } from '@/lib/service-notices';
import type { GpsDetourItem } from '@/realtime/gps-detours';
import type { Route } from '@/types/transport';

/** Un sentido de una línea del visor que se está saltando paraderos. */
export interface GpsDetour {
  routeId: string;
  directionId: 0 | 1;
  /** Código del sentido ("14U"), como lo muestra la micro. */
  code: string;
  color: string;
  /** Paraderos del visor (`gtfs-stop-…`) que se salta, en orden. */
  stopIds: string[];
  micros: number;
  /** Desde cuándo lo ve el GPS (ms). */
  since: number;
}

const STOP_PREFIX = 'gtfs-stop-';

/** Los desvíos del GPS que el visor puede mostrar: líneas y paraderos que existen, sin los que ya tienen aviso curado. */
export function resolveGpsDetours(
  items: readonly GpsDetourItem[],
  routes: readonly Route[],
  now: number,
  notices: readonly ServiceNotice[] = SERVICE_NOTICES,
): GpsDetour[] {
  if (items.length === 0) return [];
  const byCode = new Map(routes.map((r) => [r.code, r] as const));
  const out: GpsDetour[] = [];
  for (const item of items) {
    const route = byCode.get(item.route);
    const direction = route?.directions?.find((d) => d.directionId === item.directionId);
    if (!route || !direction) continue;
    if (directionDetour(route, direction, now, notices)) continue;
    const onRoute = new Set(direction.stops.map((s) => s.id));
    const stopIds = item.stops.map((id) => STOP_PREFIX + id).filter((id) => onRoute.has(id));
    if (stopIds.length === 0) continue;
    const previous = out.find((d) => d.routeId === route.id && d.directionId === item.directionId);
    if (previous) {
      // Dos tramos saltados del mismo sentido: una sola nota con todos sus paraderos.
      previous.stopIds.push(...stopIds.filter((id) => !previous.stopIds.includes(id)));
      previous.micros = Math.max(previous.micros, item.micros);
      previous.since = Math.min(previous.since, Date.parse(item.since));
      continue;
    }
    out.push({
      routeId: route.id,
      directionId: item.directionId,
      code: directionCode(route, item.directionId),
      color: route.color,
      stopIds,
      micros: item.micros,
      since: Date.parse(item.since),
    });
  }
  return out;
}

/** Un lugar con desvío: paraderos vecinos que se saltan una o más líneas. */
export interface GpsDetourPlace {
  stopIds: string[];
  lines: GpsDetour[];
  since: number;
}

/**
 * Junta los desvíos que comparten algún paradero (las líneas que bajan por
 * Lientur se saltan los mismos tres): un lugar por grupo, con todos sus
 * paraderos y líneas. Los lugares con más líneas van primero.
 */
export function gpsDetourPlaces(detours: readonly GpsDetour[]): GpsDetourPlace[] {
  const places: GpsDetourPlace[] = [];
  for (const detour of detours) {
    const touching = places.filter((p) => p.stopIds.some((id) => detour.stopIds.includes(id)));
    const merged: GpsDetourPlace = {
      stopIds: touching.flatMap((p) => p.stopIds),
      lines: [...touching.flatMap((p) => p.lines), detour],
      since: Math.min(detour.since, ...touching.map((p) => p.since)),
    };
    for (const id of detour.stopIds) if (!merged.stopIds.includes(id)) merged.stopIds.push(id);
    for (const p of touching) places.splice(places.indexOf(p), 1);
    places.push(merged);
  }
  return places.sort((a, b) => b.lines.length - a.lines.length || a.since - b.since);
}

/** Los sentidos que se saltan este paradero. */
export function stopGpsDetours(stopId: string, detours: readonly GpsDetour[]): GpsDetour[] {
  return detours.filter((d) => d.stopIds.includes(stopId));
}

/** «desde las 08:30», o «desde ayer a las 22:10» si empezó otro día. */
export function gpsSinceLabel(since: number, now: number): string {
  const day = dayLabel(since, now);
  return day === 'hoy' ? `desde las ${clockLabel(since)}` : `desde ${day} a las ${clockLabel(since)}`;
}
