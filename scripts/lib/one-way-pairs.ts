// Sentidos sueltos que son la ida y el regreso de un mismo servicio.
//
// El GTFS trae casi todas las líneas con un recorrido por servicio y sus dos
// sentidos (10AN = 10A de ida + 10N de regreso), pero algunas vienen con cada
// sentido como un recorrido aparte: en la 80 de Las Galaxias, 80J, 80K y 80L
// van a San Vicente y 80Q, 80H y 80Z vuelven, cada uno por su lado. La DTPR
// los nombra en pares (80JQ, 80KH y 80LZ en el programa de operación de la
// UN80, sep-2026) y les da el mismo color a los dos sentidos de cada par.
//
// Aquí se juntan con una regla general, sin nombrar líneas: dos sentidos
// sueltos de la misma línea y empresa (y del mismo color, si el GTFS les da
// uno) son un par si una micro puede encadenarlos (cada uno termina donde
// empieza el otro) y, entre los que cumplen, se elige el reparto que más
// calle comparte: el regreso que vuelve por las calles de la ida.

import { distanceMeters, pointToSegmentMeters, type LatLng } from './geo.ts';

/**
 * Hasta dónde puede quedar el final de un sentido del comienzo del otro para
 * que una micro los encadene: un poco más de lo más lejos que quedan en las 89
 * líneas de ida y regreso del GTFS (111 m, la 23EV; la mitad, a 8 m o menos).
 */
export const PAIR_END_METERS = 150;

/** Un punto del trazado a esto o menos del otro va por la misma calle. */
export const PAIR_STREET_METERS = 35;

/** Cada cuánto se mide, a lo largo del trazado, si va por la calle del otro. */
const SAMPLE_METERS = 10;

/** Más sentidos sueltos que esto en un grupo: se elige de a uno (los mejores primero). */
const EXHAUSTIVE_MAX = 7;

export interface OneWayDirection {
  /** Código del recorrido de un solo sentido: número de la línea y la letra de su letrero ("80J"). */
  ref: string;
  directionId: 0 | 1;
  operator?: string;
  colour?: string;
  path: readonly LatLng[];
}

export interface OneWayPair<T extends OneWayDirection = OneWayDirection> {
  /** El código del par: el número y las letras de la ida y del regreso ("80JQ"). */
  ref: string;
  outbound: T;
  inbound: T;
  /** Metros que cada sentido va por la calle del otro, sumados. */
  sharedMeters: number;
}

/** Solo un número de dos cifras y una letra: el resultado tiene la forma de los demás pares (10AN). */
const PAIRABLE = /^(\d{2})([A-Z])$/;

/** Celdas de ~250 m con los segmentos que pasan cerca: para no recorrer todo el trazado por cada punto. */
class SegmentGrid {
  private readonly cells = new Map<string, number[]>();
  private readonly cellDeg = 250 / 111_320;
  private readonly path: readonly LatLng[];

  constructor(path: readonly LatLng[], margin: number) {
    this.path = path;
    const pad = margin / 111_320;
    for (let i = 1; i < path.length; i++) {
      const [a, b] = [path[i - 1], path[i]];
      const lat0 = Math.floor((Math.min(a[0], b[0]) - pad) / this.cellDeg);
      const lat1 = Math.floor((Math.max(a[0], b[0]) + pad) / this.cellDeg);
      const lng0 = Math.floor((Math.min(a[1], b[1]) - pad * 1.3) / this.cellDeg);
      const lng1 = Math.floor((Math.max(a[1], b[1]) + pad * 1.3) / this.cellDeg);
      for (let y = lat0; y <= lat1; y++) {
        for (let x = lng0; x <= lng1; x++) {
          const key = `${y}:${x}`;
          const list = this.cells.get(key);
          if (list) list.push(i);
          else this.cells.set(key, [i]);
        }
      }
    }
  }

  near(p: LatLng, meters: number): boolean {
    const key = `${Math.floor(p[0] / this.cellDeg)}:${Math.floor(p[1] / this.cellDeg)}`;
    for (const i of this.cells.get(key) ?? []) {
      if (pointToSegmentMeters(p, this.path[i - 1], this.path[i]) <= meters) return true;
    }
    return false;
  }
}

/** Metros de `path` que van a PAIR_STREET_METERS o menos de `other`. */
export function sharedStreetMeters(path: readonly LatLng[], other: readonly LatLng[]): number {
  if (path.length < 2 || other.length < 2) return 0;
  const grid = new SegmentGrid(other, PAIR_STREET_METERS);
  let shared = 0;
  for (let i = 1; i < path.length; i++) {
    const [a, b] = [path[i - 1], path[i]];
    const length = distanceMeters(a, b);
    const steps = Math.max(1, Math.ceil(length / SAMPLE_METERS));
    for (let k = 0; k < steps; k++) {
      const t = (k + 0.5) / steps;
      const p: LatLng = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      if (grid.near(p, PAIR_STREET_METERS)) shared += length / steps;
    }
  }
  return shared;
}

/** Si una micro puede terminar uno y empezar el otro en cada punta. */
export function chainsWith(outbound: readonly LatLng[], inbound: readonly LatLng[]): boolean {
  if (outbound.length < 2 || inbound.length < 2) return false;
  return (
    distanceMeters(outbound[outbound.length - 1], inbound[0]) <= PAIR_END_METERS &&
    distanceMeters(inbound[inbound.length - 1], outbound[0]) <= PAIR_END_METERS
  );
}

interface Candidate<T extends OneWayDirection> {
  outbound: T;
  inbound: T;
  shared: number;
}

/** El reparto de pares (cada sentido en uno a lo más) con más metros compartidos en total. */
function bestMatching<T extends OneWayDirection>(candidates: readonly Candidate<T>[]): Candidate<T>[] {
  const outbound = [...new Set(candidates.map((c) => c.outbound))];
  if (outbound.length > EXHAUSTIVE_MAX) {
    const used = new Set<T>();
    const chosen: Candidate<T>[] = [];
    for (const c of [...candidates].sort((a, b) => b.shared - a.shared)) {
      if (used.has(c.outbound) || used.has(c.inbound)) continue;
      used.add(c.outbound).add(c.inbound);
      chosen.push(c);
    }
    return chosen;
  }
  let best: Candidate<T>[] = [];
  let bestShared = -1;
  const visit = (index: number, used: Set<T>, chosen: Candidate<T>[], total: number) => {
    if (index === outbound.length) {
      if (total > bestShared) {
        bestShared = total;
        best = [...chosen];
      }
      return;
    }
    // Primero con algún regreso, después sin ninguno: a igual total queda el que junta más.
    for (const c of candidates) {
      if (c.outbound !== outbound[index] || used.has(c.inbound)) continue;
      used.add(c.inbound);
      chosen.push(c);
      visit(index + 1, used, chosen, total + c.shared);
      chosen.pop();
      used.delete(c.inbound);
    }
    visit(index + 1, used, chosen, total);
  };
  visit(0, new Set(), [], 0);
  return best;
}

/**
 * Los pares de ida (sentido 0) y regreso (sentido 1) entre recorridos de un
 * solo sentido. `existing`: códigos que ya usa otro recorrido (un par que
 * chocaría con uno de ellos no se junta).
 */
export function pairOneWayDirections<T extends OneWayDirection>(
  directions: readonly T[],
  existing: ReadonlySet<string> = new Set(),
): OneWayPair<T>[] {
  const groups = new Map<string, T[]>();
  for (const direction of directions) {
    const match = PAIRABLE.exec(direction.ref);
    if (!match) continue;
    const key = `${match[1]}|${direction.operator ?? ''}`;
    (groups.get(key) ?? groups.set(key, []).get(key)!).push(direction);
  }
  const pairs: OneWayPair<T>[] = [];
  for (const list of groups.values()) {
    const candidates: Candidate<T>[] = [];
    for (const outbound of list) {
      if (outbound.directionId !== 0) continue;
      for (const inbound of list) {
        if (inbound.directionId !== 1) continue;
        if (outbound.colour && inbound.colour && outbound.colour.toLowerCase() !== inbound.colour.toLowerCase()) continue;
        if (existing.has(outbound.ref + inbound.ref.slice(2))) continue;
        if (!chainsWith(outbound.path, inbound.path)) continue;
        const shared = sharedStreetMeters(outbound.path, inbound.path) + sharedStreetMeters(inbound.path, outbound.path);
        candidates.push({ outbound, inbound, shared });
      }
    }
    for (const c of bestMatching(candidates)) {
      pairs.push({ ref: c.outbound.ref + c.inbound.ref.slice(2), outbound: c.outbound, inbound: c.inbound, sharedMeters: Math.round(c.shared) });
    }
  }
  return pairs.sort((a, b) => (a.ref < b.ref ? -1 : a.ref > b.ref ? 1 : 0));
}
