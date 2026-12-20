// Paraderos por donde una línea no pasa porque sus micros van por otra calle
// (src/realtime/bypassed-stops.ts), llevados a las líneas y paraderos del
// visor. Puro: las líneas y la hora entran como argumentos.
//
// No es un desvío de hoy (src/lib/gps-detours.ts): lo mide el recolector con
// días enteros y dice que el recorrido oficial ya no calza con la calle. Por
// eso vale a cualquier hora (también en el planificador con otra hora) y se
// dice con su evidencia: en cuántos días y con cuántas micros. Se va solo
// cuando las micros vuelven a pasar (el recolector lo saca de la lista).

import type { DetourLineToDraw, DetourToDraw } from '@/lib/detour-map';
import type { SkippedStops } from '@/lib/journeys';
import { directionCode } from '@/lib/route-labels';
import { dayLabel } from '@/lib/service-notices';
import type { BypassedLineItem, BypassedStopItem } from '@/realtime/bypassed-stops';
import type { Route } from '@/types/transport';

const STOP_PREFIX = 'gtfs-stop-';

/** Un paradero del visor por donde un sentido no pasa, con lo que lo muestra. */
export interface BypassedStop extends Omit<BypassedStopItem, 'stop'> {
  /** Paradero del visor (`gtfs-stop-…`). */
  stopId: string;
}

/** Un sentido de una línea del visor con paraderos por donde sus micros no pasan. */
export interface BypassedDirection {
  routeId: string;
  directionId: 0 | 1;
  /** Código del sentido ("401", "14Z"), como lo muestra la micro. */
  code: string;
  color: string;
  /** En el orden del sentido. */
  stops: BypassedStop[];
}

/**
 * Los sentidos de la lista que el visor tiene, cada uno solo con los
 * paraderos de su recorrido, en su orden. Dos de la lista con el mismo
 * sentido del visor (la 201 y la 201 AU) van juntos; un paradero de los dos,
 * con lo del que vio más micros.
 */
export function resolveBypassedStops(lines: readonly BypassedLineItem[], routes: readonly Route[]): BypassedDirection[] {
  if (lines.length === 0) return [];
  const byCode = new Map(routes.map((r) => [r.code, r] as const));
  const byKey = new Map<string, { direction: BypassedDirection; order: Map<string, number> }>();
  for (const line of lines) {
    const route = byCode.get(line.route);
    const direction = route?.directions?.find((d) => d.directionId === line.directionId);
    if (!route || !direction) continue;
    const key = `${route.id}#${line.directionId}`;
    let entry = byKey.get(key);
    if (!entry) {
      entry = {
        direction: { routeId: route.id, directionId: line.directionId, code: directionCode(route, line.directionId), color: route.color, stops: [] },
        order: new Map(direction.stops.map((s, i) => [s.id, i] as const)),
      };
      byKey.set(key, entry);
    }
    const { stops } = entry.direction;
    for (const { stop, ...evidence } of line.stops) {
      const stopId = STOP_PREFIX + stop;
      if (!entry.order.has(stopId)) continue;
      const same = stops.findIndex((s) => s.stopId === stopId);
      if (same < 0) stops.push({ stopId, ...evidence });
      else if (evidence.micros > stops[same].micros) stops[same] = { stopId, ...evidence };
    }
  }
  const out: BypassedDirection[] = [];
  for (const { direction, order } of byKey.values()) {
    if (direction.stops.length === 0) continue;
    direction.stops.sort((a, b) => (order.get(a.stopId) ?? 0) - (order.get(b.stopId) ?? 0));
    out.push(direction);
  }
  return out;
}

/** Los sentidos que no pasan por este paradero, cada uno con lo de ese paradero. */
export function stopBypasses(stopId: string, list: readonly BypassedDirection[]): { direction: BypassedDirection; stop: BypassedStop }[] {
  return list.flatMap((direction) => {
    const stop = direction.stops.find((s) => s.stopId === stopId);
    return stop ? [{ direction, stop }] : [];
  });
}

/** Para el planificador, a cualquier hora: los paraderos por donde no pasa cada sentido (código de la línea y stop_id). */
export function bypassedSkippedStops(lines: readonly BypassedLineItem[]): SkippedStops[] {
  return lines.map((line) => ({ route: line.route, directionId: line.directionId, stops: line.stops.map((s) => s.stop) }));
}

/**
 * Para dibujar en el mapa (src/lib/detour-map.ts): cada tramo de paraderos
 * seguidos de un sentido va del primero al último por el recorrido oficial;
 * los tramos de varias líneas que comparten un paradero son un solo desvío,
 * como un tramo del GPS. No se sabe por dónde van ni dónde dejan y retoman el
 * recorrido: del recolector no sale una posición.
 */
export function bypassDetoursToDraw(list: readonly BypassedDirection[], routes: readonly Route[]): DetourToDraw[] {
  const byId = new Map(routes.map((r) => [r.id, r] as const));
  const runs: DetourLineToDraw[] = [];
  for (const direction of list) {
    const stops = byId.get(direction.routeId)?.directions?.find((d) => d.directionId === direction.directionId)?.stops;
    if (!stops) continue;
    const bypassed = new Set(direction.stops.map((s) => s.stopId));
    let run: string[] = [];
    const flush = () => {
      if (run.length > 0) runs.push({ routeId: direction.routeId, directionId: direction.directionId, stopIds: run, fromStopId: null, toStopId: null });
      run = [];
    };
    for (const stop of stops) {
      if (bypassed.has(stop.id)) {
        if (!run.includes(stop.id)) run.push(stop.id);
      } else flush();
    }
    flush();
  }
  // Tramos que comparten un paradero, juntos (unión de conjuntos).
  const parent = runs.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const firstRun = new Map<string, number>();
  runs.forEach((run, i) => {
    for (const id of run.stopIds) {
      const j = firstRun.get(id);
      if (j == null) firstRun.set(id, i);
      else parent[find(i)] = find(j);
    }
  });
  const groups = new Map<number, DetourLineToDraw[]>();
  runs.forEach((run, i) => {
    const root = find(i);
    const group = groups.get(root);
    if (group) group.push(run);
    else groups.set(root, [run]);
  });
  return [...groups.values()].map((lines) => ({ id: `otra-calle:${lines[0].stopIds[0]}`, lines, paths: [], endedAt: null }));
}

/** Lo que dice la evidencia de unos sentidos en un paradero, o de un sentido en sus paraderos. */
export interface BypassEvidence {
  /** Micros que fueron por otra calle: sumadas entre líneas (son otras micros); de un mismo sentido, la mayor (las mismas micros). */
  micros: number;
  passed: number;
  /** Días en que fueron por otra calle: el menor y el mayor. */
  minDays: number;
  maxDays: number;
  /** El último día en que fueron por otra calle (YYYY-MM-DD). */
  last: string;
}

/** De varias líneas en un paradero: otras micros, se suman. */
export function evidenceAcrossLines(stops: readonly BypassedStop[]): BypassEvidence {
  return {
    micros: stops.reduce((sum, s) => sum + s.micros, 0),
    passed: stops.reduce((sum, s) => sum + s.passed, 0),
    minDays: Math.min(...stops.map((s) => s.days)),
    maxDays: Math.max(...stops.map((s) => s.days)),
    last: stops.reduce((last, s) => (s.last > last ? s.last : last), ''),
  };
}

/** De un sentido en varios paraderos seguidos: son las mismas micros, se toma la mayor cuenta. */
export function evidenceAcrossStops(stops: readonly BypassedStop[]): BypassEvidence {
  return {
    micros: Math.max(...stops.map((s) => s.micros)),
    passed: Math.max(...stops.map((s) => s.passed)),
    minDays: Math.min(...stops.map((s) => s.days)),
    maxDays: Math.max(...stops.map((s) => s.days)),
    last: stops.reduce((last, s) => (s.last > last ? s.last : last), ''),
  };
}

/** Mediodía de ese día de Chile (para dayLabel). */
const chileNoon = (day: string) => Date.parse(`${day}T16:00:00Z`);

/** Una cifra de la evidencia, con su rótulo chico (FigureRow). */
export interface BypassFigure {
  key: 'micros' | 'dias' | 'pasaron';
  value: string;
  label: string;
  tone?: 'stale';
}

/**
 * La evidencia en cifras: cuántas micros fueron por otra calle, en cuántos
 * días y cuántas pasaron por donde no pasan («43 micros por otra calle · 2
 * días · 0 pasaron por aquí»), y la última vez si no fue ayer ni hoy (no hubo
 * datos después). `where` es por dónde no pasan: «aquí» en el paradero y
 * «ahí» bajo la tira de paraderos del recorrido.
 */
export function bypassEvidenceFigures(
  evidence: BypassEvidence,
  where: string,
  now: number,
): { figures: BypassFigure[]; lastDay: string | null } {
  const days = evidence.minDays === evidence.maxDays ? `${evidence.maxDays}` : `${evidence.minDays}–${evidence.maxDays}`;
  const lastDay = evidence.last ? dayLabel(chileNoon(evidence.last), now) : '';
  return {
    figures: [
      { key: 'micros', value: `${evidence.micros}`, label: evidence.micros === 1 ? 'micro por otra calle' : 'micros por otra calle' },
      { key: 'dias', value: days, label: evidence.maxDays === 1 ? 'día' : 'días' },
      {
        key: 'pasaron',
        value: `${evidence.passed}`,
        label: `${evidence.passed === 1 ? 'pasó' : 'pasaron'} por ${where}`,
        ...(evidence.passed === 0 ? { tone: 'stale' as const } : {}),
      },
    ],
    lastDay: lastDay && lastDay !== 'ayer' && lastDay !== 'hoy' ? lastDay : null,
  };
}
