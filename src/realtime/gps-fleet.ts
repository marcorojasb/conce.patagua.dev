// Flota que ve el GPS (/api/fleet): cuántas micros distintas vio el recolector
// propio en los últimos 14 días por línea y por recorrido, y cuántas de ellas
// la fuente en vivo marca con acceso universal; y, por recorrido y tipo de
// día, en cuántos días y bloques de 15 min anduvo alguna con acceso universal
// (`access`, con lo que src/lib/universal-access.ts decide qué recorridos lo
// tienen de forma recurrente). El recolector la rehace una vez al día y el
// Worker la guarda una hora: se pide una sola vez por visita y la comparten la
// barra, las fichas y el artículo del wiki. Si falla o todavía no hay cuenta,
// no se muestra nada.
//
// Eléctricas: el recolector pregunta el modelo de cada micro en el Registro
// Nacional del MTT (la fuente en vivo dejó de decirlo). Con eso cuenta, por
// recorrido, los días con alguna eléctrica (`power`, como `access`; regla en
// src/lib/universal-access.ts) y manda las patentes de las eléctricas que
// andan (`electricPlates`), con que el mapa y las llegadas marcan cada micro
// (`isElectricPlate`).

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
  /** Por recorrido del visor: días y bloques con GPS y con alguna micro con acceso universal, por tipo de día. */
  access: ReadonlyMap<string, RouteAccessDays>;
  /** Lo mismo con alguna micro eléctrica (`withAccess` = días con alguna eléctrica). */
  power: ReadonlyMap<string, RouteAccessDays>;
}

/** Un recorrido en un tipo de día, en los días de servicio completos de la cuenta. */
export interface AccessDays {
  /** Días en que el GPS siguió alguna micro del recorrido. */
  days: number;
  /** De esos, en cuántos anduvo alguna con acceso universal. */
  withAccess: number;
  /** Bloques de 15 min con alguna micro del recorrido con GPS. */
  blocks: number;
  /** De esos, con alguna con acceso universal. */
  blocksWithAccess: number;
}

/** Por tipo de día: hábil, sábado, domingo o festivo (como `DayType`). */
export type RouteAccessDays = readonly [AccessDays, AccessDays, AccessDays];

function accessDays(value: unknown): AccessDays | null {
  if (!Array.isArray(value) || value.length !== 4) return null;
  const [days, withAccess, blocks, blocksWithAccess] = value.map(whole);
  if (days === null || withAccess === null || blocks === null || blocksWithAccess === null) return null;
  if (withAccess > days || blocksWithAccess > blocks) return null;
  return { days, withAccess, blocks, blocksWithAccess };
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
  return { generatedAt: r.generatedAt, days, vehicles, universal, lines, routes, access: daysByRoute(r.access), power: daysByRoute(r.power) };
}

function daysByRoute(raw: unknown): Map<string, RouteAccessDays> {
  const out = new Map<string, RouteAccessDays>();
  if (typeof raw !== 'object' || raw === null) return out;
  for (const [code, value] of Object.entries(raw)) {
    if (!Array.isArray(value) || value.length !== 3) continue;
    const byType = value.map(accessDays);
    if (byType.some((d) => d === null)) continue;
    out.set(code, byType as unknown as RouteAccessDays);
  }
  return out;
}

/** Las patentes de las eléctricas que andan; null si no vinieron (el recolector recién partió o no respondió). */
export function parseElectricPlates(raw: unknown): ReadonlySet<string> | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const list = (raw as Record<string, unknown>).electricPlates;
  if (!Array.isArray(list)) return null;
  // Como lee las patentes la fuente en vivo (route-vehicles.ts, live-arrivals.ts): seis letras y números.
  const plates = list.map((p) => (typeof p === 'string' ? p.toUpperCase().replace(/[\s.-]+/g, '') : ''));
  return new Set(plates.filter((p) => /^[A-Z]{2,4}\d{2,4}$/.test(p) && p.length === 6));
}

let fleet: GpsFleet | null = null;
let electricPlates: ReadonlySet<string> | null = null;
let requested = false;
const listeners = new Set<() => void>();

/** Pide la cuenta una vez por visita (también desde el mapa y las llegadas, para marcar las eléctricas). */
export function loadGpsFleet(): void {
  if (requested) return;
  requested = true;
  void fetch('/api/fleet', { headers: { accept: 'application/json' } })
    .then(async (res) => {
      if (!res.ok) return;
      const raw: unknown = await res.json();
      fleet = parseGpsFleet(raw);
      electricPlates = parseElectricPlates(raw);
      for (const listener of listeners) listener();
    })
    .catch(() => {});
}

const load = loadGpsFleet;

/**
 * Si la micro de esa patente es eléctrica según el registro del MTT (lista
 * del recolector). false mientras la lista no llega: el mapa y las llegadas
 * se renuevan solos a los pocos segundos.
 */
export function isElectricPlate(plate: string | null | undefined): boolean {
  return plate != null && electricPlates?.has(plate) === true;
}

/** Para las pruebas: la lista de eléctricas sin pedir /api/fleet. */
export function setElectricPlatesForTests(plates: readonly string[] | null): void {
  electricPlates = plates ? new Set(plates) : null;
}

/**
 * Avisa cuando llega la cuenta (con la lista de eléctricas): las llegadas y
 * el mapa marcan entonces las micros que ya muestran.
 */
export function onGpsFleetLoaded(listener: () => void): () => void {
  return subscribe(listener);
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
  electricPlates = null;
  requested = false;
}
