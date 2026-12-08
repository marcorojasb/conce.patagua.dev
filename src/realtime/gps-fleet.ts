// Flota que ve el GPS (/api/fleet): cuántas micros distintas vio el recolector
// propio en los últimos 14 días por línea y por recorrido, y cuántas de ellas
// la fuente en vivo marca con acceso universal. El recolector la rehace una
// vez al día y el Worker la guarda una hora: se pide una sola vez por visita y
// la comparten la ficha de cada línea y el artículo del wiki. Si falla o
// todavía no hay cuenta, no se muestra nada.

import { useEffect, useSyncExternalStore } from 'react';

export interface GpsFleetLine {
  /** Número de la línea ("22", "201", "B02"). */
  line: string;
  /** Operador según el letrero de la fuente; vacío si no vino. */
  operator: string;
  vehicles: number;
  universal: number;
}

export interface GpsFleet {
  /** Cuándo la rehízo el recolector (ISO). */
  generatedAt: string;
  days: number;
  vehicles: number;
  universal: number;
  /** De más a menos micros con acceso universal, como las manda el recolector. */
  lines: GpsFleetLine[];
  /** Por recorrido del visor (`route.code`): micros vistas y con acceso universal. */
  routes: ReadonlyMap<string, { vehicles: number; universal: number }>;
}

function whole(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : null;
}

/** Lo que llega, validado; null si no hay cuenta (el recolector no la ha hecho o venció). */
export function parseGpsFleet(raw: unknown): GpsFleet | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.generatedAt !== 'string' || !Number.isFinite(Date.parse(r.generatedAt))) return null;
  const days = whole(r.days);
  const vehicles = whole(r.vehicles);
  const universal = whole(r.universal);
  if (!days || !vehicles || universal === null || !Array.isArray(r.lines)) return null;
  const lines: GpsFleetLine[] = [];
  for (const item of r.lines) {
    if (typeof item !== 'object' || item === null) continue;
    const l = item as Record<string, unknown>;
    const lineVehicles = whole(l.vehicles);
    const lineUniversal = whole(l.universal);
    if (typeof l.line !== 'string' || !lineVehicles || lineUniversal === null || lineUniversal > lineVehicles) continue;
    lines.push({
      line: l.line,
      operator: typeof l.operator === 'string' ? l.operator : '',
      vehicles: lineVehicles,
      universal: lineUniversal,
    });
  }
  const routes = new Map<string, { vehicles: number; universal: number }>();
  if (typeof r.routes === 'object' && r.routes !== null) {
    for (const [code, value] of Object.entries(r.routes)) {
      if (!Array.isArray(value) || value.length !== 2) continue;
      const [routeVehicles, routeUniversal] = value.map(whole);
      if (!routeVehicles || routeUniversal === null || routeUniversal > routeVehicles) continue;
      routes.set(code, { vehicles: routeVehicles, universal: routeUniversal });
    }
  }
  return { generatedAt: r.generatedAt, days, vehicles, universal, lines, routes };
}

let fleet: GpsFleet | null = null;
let requested = false;
const listeners = new Set<() => void>();

function load(): void {
  if (requested) return;
  requested = true;
  void fetch('/api/fleet', { headers: { accept: 'application/json' } })
    .then(async (res) => {
      if (!res.ok) return;
      fleet = parseGpsFleet(await res.json());
      for (const listener of listeners) listener();
    })
    .catch(() => {});
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const getFleet = () => fleet;

/** La cuenta de la flota; null mientras no llega, si falla o si el recolector no tiene una al día. */
export function useGpsFleet(): GpsFleet | null {
  useEffect(load, []);
  return useSyncExternalStore(subscribe, getFleet, getFleet);
}

/** Para las pruebas: olvida la cuenta y deja pedirla de nuevo. */
export function resetGpsFleetForTests(): void {
  fleet = null;
  requested = false;
}
