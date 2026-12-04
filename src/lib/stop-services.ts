// Próximas pasadas programadas por un paradero (ficha de paradero).
//
// Micros: STOP_SERVICE_WINDOWS trae, por paradero, recorrido, sentido
// (headsign oficial) y día, la primera y la última pasada con el intervalo
// mediano. Esas dos son horas del programa; las de en medio se proyectan como
// primera + k·intervalo, así que son aproximadas. Las ventanas de ayer que
// pasan de 24:00 siguen valiendo de madrugada.
//
// Biotrén (sin GTFS): los patrones de static-service-patterns.ts traen cada
// salida desde la cabecera con su duración. La pasada por una estación
// intermedia se interpola según la distancia recorrida hasta ella, y la fila
// conserva la salida desde la cabecera para no presentarla como dato oficial.
//
// La 201 de lunes a viernes (lista de venta del operador, operator-timetables.ts):
// sus ventanas son del programa a intervalo fijo del GTFS (cada 5 min), así
// que esos días se reemplazan por las salidas de la lista, interpoladas hasta
// el paradero igual que el Biotrén.
//
// En todos los casos se muestra una fila por recorrido y sentido: la más próxima,
// sea de hoy o del día siguiente. Donde un sentido termina no se lista: el
// vehículo llega, pero no sale hacia su destino.
//
// «Últimas de hoy» (getLastStopServices) da, por recorrido y sentido, la
// última pasada del día de servicio, con las mismas tres fuentes. «Hoy» es el
// día de servicio, de 04:00 a 04:00: entre las 00:00 y las 04:00 siguen
// pendientes las últimas del día anterior, que en el programa llegan hasta
// las 02:xx; ninguna ventana empieza antes de las 04:00 (las pruebas lo
// comprueban con los datos). La pregunta es «¿alcanzo la última?»: desde las
// 20:00 se listan todas las que faltan; antes, solo las que pasan dentro de
// 90 min, para no listar de mañana las de la noche.

import { operatorTimetablesOfRoute } from '@/data/operator-timetables';
import { STATIC_SERVICE_PATTERNS, type StaticServiceDay } from '@/data/static-service-patterns';
import type { StopServiceWindow } from '@/data/gtfs-stop-services.generated';
import { expandFrequencyWindow } from '@/realtime/static-service-schedules';
import { chileClock } from '@/lib/chile-time';
import { distanceMeters } from '@/lib/geo';
import type { Route, RouteDirection, ScheduledTrip, Stop } from '@/types/transport';

const DAY_MIN = 1440;

export interface NextStopService {
  routeId: string;
  /** Código que muestra el vehículo en ese sentido ("10A"); sin él, el de la ruta. */
  variant?: string;
  /** Hacia dónde va, sin el nombre del operador. */
  destination: string;
  /** Minutos desde la medianoche de hoy en Chile: pasa de 1440 si es mañana. */
  scheduledMin: number;
  minutesUntil: number;
  /**
   * gtfs-window: desde la ventana del paradero; aproximada salvo `windowEdge`.
   * static-trips: salida publicada una a una (Biotrén/EFE, lista del operador de la 201).
   * static-frequency: salida reconstruida desde una frecuencia anunciada.
   */
  source: 'gtfs-window' | 'static-trips' | 'static-frequency';
  /** Solo gtfs-window: intervalo mediano y pasadas de ese día por el paradero. */
  headwayMin?: number;
  passesInDay?: number;
  /**
   * Solo gtfs-window: la hora es la primera o la última pasada del día tal
   * como la trae el programa (no proyectada).
   */
  windowEdge?: 'first' | 'last';
  /** Patrones estáticos: cabecera y salida desde ella si este no es el punto de partida. */
  origin?: { name: string; departureMin: number };
}

export interface StopServiceSnapshot {
  services: NextStopService[];
  generatedAt: Date;
}

export function formatServiceClock(totalMin: number): string {
  const wrapped = ((Math.floor(totalMin) % DAY_MIN) + DAY_MIN) % DAY_MIN;
  const h = Math.floor(wrapped / 60);
  const m = wrapped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** Próxima pasada >= ahora dentro de una ventana desplazada `dayOffset` días. */
function nextFromWindow(
  firstMin: number,
  lastMin: number,
  headwayMin: number,
  nowMin: number,
  dayOffset: number,
): number | null {
  const first = firstMin + dayOffset * DAY_MIN;
  const last = lastMin + dayOffset * DAY_MIN;
  if (nowMin > last) return null;
  if (nowMin <= first) return first;
  if (headwayMin <= 0) return null;
  // La última pasada es del programa: si la proyección se pasa, queda ella.
  return Math.min(first + Math.ceil((nowMin - first) / headwayMin) * headwayMin, last);
}

function keepEarliest(best: Map<string, NextStopService>, key: string, service: NextStopService): void {
  const current = best.get(key);
  if (!current || service.scheduledMin < current.scheduledMin) best.set(key, service);
}

/** El paradero es el último del sentido: la micro llega y termina, no sale hacia su destino. */
export function endsAt(stops: readonly Stop[], stopId: string): boolean {
  return stops.length > 1 && stops[stops.length - 1].id === stopId;
}

function scheduleKeyOf(routeId: string, direction: RouteDirection): string {
  return `${routeId}#${direction.directionId}`;
}

/** Ese día el sentido sale de la lista del operador, no del programa del GTFS. */
function operatorRunsDay(routeId: string, direction: RouteDirection, day: number): boolean {
  const key = scheduleKeyOf(routeId, direction);
  return operatorTimetablesOfRoute(routeId).some(
    (timetable) => timetable.scheduleKey === key && runsOn(timetable.days, day),
  );
}

/** Las ventanas de ese sentido no cuentan ese día: termina en el paradero o va por la lista del operador. */
function windowSkipped(routeId: string, direction: RouteDirection | undefined, stopId: string, day: number): boolean {
  return !!direction && (endsAt(direction.stops, stopId) || operatorRunsDay(routeId, direction, day));
}

/** Sentidos con lista del operador que salen del paradero, y a qué fracción del recorrido queda. */
function operatorLegs(route: Route, stopId: string) {
  return operatorTimetablesOfRoute(route.id).flatMap((timetable) => {
    const direction = route.directions?.find((d) => scheduleKeyOf(route.id, d) === timetable.scheduleKey);
    if (!direction || endsAt(direction.stops, stopId)) return [];
    const fraction = stopPositionAlong(direction.stops, stopId);
    return fraction === null ? [] : [{ timetable, direction, fraction }];
  });
}

/**
 * Recorridos del paradero que ese día de servicio salen de la lista del
 * operador (la 201 de lunes a viernes): sus pasadas no son las del programa.
 */
export function operatorListRoutesAt(routes: readonly Route[], stopId: string, day: number): Route[] {
  return routes.filter((route) => operatorLegs(route, stopId).some(({ timetable }) => runsOn(timetable.days, day)));
}

function windowServices(
  windows: readonly StopServiceWindow[],
  routes: ReadonlyMap<string, Route>,
  stopId: string,
  day: number,
  nowMin: number,
): NextStopService[] {
  const best = new Map<string, NextStopService>();
  for (const [routeId, headsign, windowDay, first, last, headway, count] of windows) {
    if (!routes.has(routeId) || count <= 0) continue;
    const dayOffset = [-1, 0, 1].find((offset) => (day + offset + 7) % 7 === windowDay);
    if (dayOffset === undefined) continue;
    const direction = routes.get(routeId)?.directions?.find((d) => d.headsign === headsign);
    if (windowSkipped(routeId, direction, stopId, windowDay)) continue;
    const next = nextFromWindow(first, last, headway, nowMin, dayOffset);
    if (next === null) continue;
    const shift = dayOffset * DAY_MIN;
    keepEarliest(best, `${routeId}|${headsign}`, {
      routeId,
      variant: direction?.variant,
      destination: direction?.destination ?? headsign,
      scheduledMin: next,
      minutesUntil: Math.max(0, Math.round(next - nowMin)),
      source: 'gtfs-window',
      headwayMin: headway > 0 ? headway : undefined,
      passesInDay: count,
      windowEdge: next === first + shift ? 'first' : next === last + shift ? 'last' : undefined,
    });
  }
  for (const route of routes.values()) operatorServices(best, route, stopId, day, nowMin);
  return [...best.values()];
}

// Misma clave que las ventanas: una fila por sentido, sea de la lista o del
// programa de otro día (sábado, domingo). Ayer cuenta por las salidas de la
// noche que pasan por el paradero después de las 24:00.
function operatorServices(
  best: Map<string, NextStopService>,
  route: Route,
  stopId: string,
  day: number,
  nowMin: number,
): void {
  for (const { timetable, direction, fraction } of operatorLegs(route, stopId)) {
    for (const dayOffset of [-1, 0, 1]) {
      if (!runsOn(timetable.days, (day + dayOffset + 7) % 7)) continue;
      for (const [start, duration] of timetable.trips) {
        const departure = start + dayOffset * DAY_MIN;
        const pass = departure + Math.round(fraction * duration);
        if (pass < nowMin) continue;
        keepEarliest(best, `${route.id}|${direction.headsign}`, {
          routeId: route.id,
          variant: direction.variant,
          destination: direction.destination ?? direction.headsign,
          scheduledMin: pass,
          minutesUntil: Math.max(0, Math.round(pass - nowMin)),
          source: 'static-trips',
          origin: fraction > 0 ? { name: timetable.origin, departureMin: departure } : undefined,
        });
      }
    }
  }
}

function dayKind(day: number): StaticServiceDay {
  return day < 5 ? 'weekday' : day === 5 ? 'saturday' : 'sunday';
}

/** La lista o el itinerario corre ese día de la semana (0 = lunes). */
function runsOn(days: readonly StaticServiceDay[], day: number): boolean {
  return days.includes(dayKind(day));
}

/**
 * Fracción (0..1) del recorrido en sentido `forward` a la que queda la parada,
 * medida en línea recta entre paradas consecutivas. null si no es del recorrido.
 */
export function stopPositionAlong(stops: readonly Stop[], stopId: string): number | null {
  const index = stops.findIndex((stop) => stop.id === stopId);
  if (index < 0) return null;
  let total = 0;
  let upTo = 0;
  for (let i = 1; i < stops.length; i++) {
    total += distanceMeters([stops[i - 1].lat, stops[i - 1].lng], [stops[i].lat, stops[i].lng]);
    if (i === index) upTo = total;
  }
  return total > 0 ? upTo / total : 0;
}

const PATTERNS_BY_ROUTE = new Map<string, typeof STATIC_SERVICE_PATTERNS>();
for (const pattern of STATIC_SERVICE_PATTERNS) {
  const list = PATTERNS_BY_ROUTE.get(pattern.routeId) ?? [];
  list.push(pattern);
  PATTERNS_BY_ROUTE.set(pattern.routeId, list);
}

/** "Hualqui → Mercado Talcahuano" → ["Hualqui", "Mercado Talcahuano"]. */
function splitDirectionLabel(label: string): [origin: string, destination: string] {
  const [origin, destination] = label.split('→').map((part) => part.trim());
  return [origin, destination || label];
}

// Los patrones `forward` recorren `route.stops` en orden y los `reverse` al
// revés (así los arma static-service-patterns.ts y así los simula el mapa).
// En su estación terminal el tren llega, no sale hacia ningún lado.
function patternLegs(route: Route, stopId: string) {
  const position = stopPositionAlong(route.stops, stopId);
  if (position === null) return [];
  return (PATTERNS_BY_ROUTE.get(route.id) ?? []).flatMap((pattern) => {
    const fraction = pattern.direction === 'forward' ? position : 1 - position;
    if (fraction >= 1) return [];
    const [origin, destination] = splitDirectionLabel(pattern.directionLabel);
    return [{ pattern, fraction, origin, destination }];
  });
}

function staticServices(
  routes: readonly Route[],
  stopId: string,
  day: number,
  nowMin: number,
): NextStopService[] {
  const best = new Map<string, NextStopService>();
  for (const route of routes) {
    const legs = patternLegs(route, stopId);
    for (const dayOffset of [0, 1]) {
      for (const { pattern, fraction, origin, destination } of legs) {
        if (!runsOn(pattern.days, (day + dayOffset) % 7)) continue;
        for (const [start, duration] of expandFrequencyWindow(pattern)) {
          const departure = start + dayOffset * DAY_MIN;
          const pass = departure + Math.round(fraction * duration);
          if (pass < nowMin) continue;
          keepEarliest(best, `${route.id}|${pattern.direction}`, {
            routeId: route.id,
            destination,
            scheduledMin: pass,
            minutesUntil: Math.max(0, Math.round(pass - nowMin)),
            source: pattern.trips ? 'static-trips' : 'static-frequency',
            origin: fraction > 0 ? { name: origin, departureMin: departure } : undefined,
          });
        }
      }
    }
  }
  return [...best.values()];
}

/** El día de servicio empieza a esta hora (ver la cabecera). */
export const SERVICE_DAY_START_MIN = 4 * 60;
/** «Últimas de hoy» se muestra desde esta hora del día de servicio… */
const LAST_SERVICES_FROM_MIN = 20 * 60;
/** …o antes, si alguna última pasa dentro de estos minutos. */
const LAST_SERVICES_SOON_MIN = 90;

export interface LastStopServices {
  /**
   * Las últimas de hoy que se listan, por hora: desde las 20:00 del día de
   * servicio, todas las que todavía no pasan; antes, solo las que pasan
   * dentro de 90 min.
   */
  pending: NextStopService[];
  /** Recorridos y sentidos cuya última de hoy ya pasó. */
  passed: number;
  /** Desde las 20:00 del día de servicio, o antes si queda alguna en `pending`. */
  show: boolean;
}

function keepLatest(latest: Map<string, NextStopService>, key: string, service: NextStopService): void {
  const current = latest.get(key);
  if (!current || service.scheduledMin > current.scheduledMin) latest.set(key, service);
}

/** De los viajes [salida, duración], el que pasa más tarde por el paradero que queda a `fraction` del recorrido. */
function latestPass(trips: readonly ScheduledTrip[], fraction: number): { departure: number; pass: number } | null {
  let best: { departure: number; pass: number } | null = null;
  for (const [departure, duration] of trips) {
    const pass = departure + Math.round(fraction * duration);
    if (!best || pass > best.pass) best = { departure, pass };
  }
  return best;
}

/**
 * Última pasada de hoy (día de servicio) por recorrido y sentido: el «last»
 * de la ventana del programa, el último viaje de la lista del operador (la
 * 201 de lunes a viernes) o el último tren del itinerario EFE. Fuera de la
 * cabecera, las de la lista y del itinerario se interpolan y llevan `origin`.
 */
export function getLastStopServices(input: {
  stopId: string;
  routes: readonly Route[];
  windows: readonly StopServiceWindow[] | undefined;
  now: Date;
}): LastStopServices {
  const clock = chileClock(input.now);
  // Minutos desde la medianoche del día de servicio: de madrugada pasan de 1440.
  const shift = clock.minutes < SERVICE_DAY_START_MIN ? DAY_MIN : 0;
  const day = (clock.day + (shift ? 6 : 0)) % 7;
  const nowMin = clock.minutes + shift;
  const routesById = new Map(input.routes.map((route) => [route.id, route] as const));
  const latest = new Map<string, NextStopService>();
  const atPass = (fields: Omit<NextStopService, 'scheduledMin' | 'minutesUntil'>, pass: number): NextStopService => ({
    ...fields,
    scheduledMin: pass - shift,
    minutesUntil: Math.max(0, Math.round(pass - nowMin)),
  });

  for (const [routeId, headsign, windowDay, , last, headway, count] of input.windows ?? []) {
    // Las de después de las 04:00 del día siguiente ya son de mañana.
    if (windowDay !== day || count <= 0 || last >= DAY_MIN + SERVICE_DAY_START_MIN) continue;
    const route = routesById.get(routeId);
    if (!route) continue;
    const direction = route.directions?.find((d) => d.headsign === headsign);
    if (windowSkipped(routeId, direction, input.stopId, day)) continue;
    keepLatest(
      latest,
      `${routeId}|${headsign}`,
      atPass(
        {
          routeId,
          variant: direction?.variant,
          destination: direction?.destination ?? headsign,
          source: 'gtfs-window',
          headwayMin: headway > 0 ? headway : undefined,
          passesInDay: count,
          windowEdge: 'last',
        },
        last,
      ),
    );
  }

  for (const route of input.routes) {
    for (const { timetable, direction, fraction } of operatorLegs(route, input.stopId)) {
      if (!runsOn(timetable.days, day)) continue;
      const last = latestPass(timetable.trips, fraction);
      if (!last) continue;
      keepLatest(
        latest,
        `${route.id}|${direction.headsign}`,
        atPass(
          {
            routeId: route.id,
            variant: direction.variant,
            destination: direction.destination ?? direction.headsign,
            source: 'static-trips',
            origin: fraction > 0 ? { name: timetable.origin, departureMin: last.departure } : undefined,
          },
          last.pass,
        ),
      );
    }

    for (const { pattern, fraction, origin, destination } of patternLegs(route, input.stopId)) {
      if (!runsOn(pattern.days, day)) continue;
      const last = latestPass(expandFrequencyWindow(pattern), fraction);
      if (!last) continue;
      keepLatest(
        latest,
        `${route.id}|${pattern.direction}`,
        atPass(
          {
            routeId: route.id,
            destination,
            source: pattern.trips ? 'static-trips' : 'static-frequency',
            origin: fraction > 0 ? { name: origin, departureMin: last.departure } : undefined,
          },
          last.pass,
        ),
      );
    }
  }

  const all = [...latest.values()];
  // Ya pasó si su minuto quedó atrás, con segundos, igual que en getNextStopServices.
  const pending = all
    .filter((s) => s.scheduledMin + shift >= nowMin)
    .sort((a, b) => a.scheduledMin - b.scheduledMin || a.routeId.localeCompare(b.routeId));
  const evening = nowMin >= LAST_SERVICES_FROM_MIN;
  const listed = evening ? pending : pending.filter((s) => s.minutesUntil <= LAST_SERVICES_SOON_MIN);
  return { pending: listed, passed: all.length - pending.length, show: evening || listed.length > 0 };
}

export function getNextStopServices(input: {
  stopId: string;
  /** Recorridos del paradero (con sus sentidos, si los tienen). */
  routes: readonly Route[];
  windows: readonly StopServiceWindow[] | undefined;
  now: Date;
  limit?: number;
}): StopServiceSnapshot {
  const { day, minutes: nowMin } = chileClock(input.now);
  const routesById = new Map(input.routes.map((route) => [route.id, route] as const));
  const services = [
    ...windowServices(input.windows ?? [], routesById, input.stopId, day, nowMin),
    ...staticServices(input.routes, input.stopId, day, nowMin),
  ];
  services.sort((a, b) => a.scheduledMin - b.scheduledMin || a.routeId.localeCompare(b.routeId));
  return { services: services.slice(0, input.limit ?? 8), generatedAt: input.now };
}
