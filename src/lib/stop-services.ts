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
// La 201 (lista de venta del operador, operator-timetables.ts): sus ventanas
// son del programa a intervalo fijo del GTFS (cada 5 a 10 min), así que salvo
// en festivo se reemplazan por las salidas de la lista, interpoladas hasta
// el paradero igual que el Biotrén.
//
// En todos los casos se muestra una fila por recorrido y sentido: la más próxima,
// sea de hoy o del día siguiente. Donde un sentido termina no se lista: el
// vehículo llega, pero no sale hacia su destino.
//
// «Últimas de hoy» (getLastStopServices) da, por recorrido y sentido, la
// última pasada del día de servicio, con las mismas tres fuentes. «Hoy» es el
// día de servicio, de 04:00 a 04:00: entre las 00:00 y las 04:00 siguen
// pendientes las últimas del día anterior (24:xx a 27:xx; el programa trae
// además pasadas sueltas de 28:00 a 34:59 los fines de semana, que aquí se
// descartan); ninguna ventana empieza antes de las 04:00 (las pruebas lo
// comprueban con los datos). La pregunta es «¿alcanzo la última?»: desde las
// 20:00 se listan todas las que faltan; antes, solo las que pasan dentro de
// 90 min, para no listar de mañana las de la noche.
//
// Las tres preguntas (la próxima, la última y a qué horas hay servicio)
// recorren las fuentes con eachStopPass: cambia solo con qué pasada se queda
// cada una.
//
// Una sola hora por salida: si la ficha ya muestra en vivo una micro de un
// recorrido y sentido (`live`, de liveCoverage), las salidas de hora fija de
// la lista o del itinerario que son esa misma micro no se repiten con otra
// hora y la fila pasa a la siguiente. En Santa Juana el GPS decía «en
// cabecera, sale 12:20» y la lista, «sale de Santa Juana 12:10»: dos horas
// para la misma 201. Las filas «cada ~N min» de la ventana no dan hora y no
// cambian.

import { operatorTimetablesOfRoute } from '@/data/operator-timetables';
import { STATIC_SERVICE_PATTERNS, type StaticServiceDay } from '@/data/static-service-patterns';
import type { StopServiceWindow } from '@/data/gtfs-stop-services.generated';
import { expandFrequencyWindow } from '@/realtime/static-service-schedules';
import { indexLiveServices, type LiveArrival } from '@/realtime/live-arrivals';
import { chileClock, isChileHoliday } from '@/lib/chile-time';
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

/** El paradero, sus recorridos (con sus sentidos, si los tienen) y sus ventanas del programa. */
export interface StopServicesInput {
  stopId: string;
  routes: readonly Route[];
  windows: readonly StopServiceWindow[] | undefined;
}

type ServiceFields = Omit<NextStopService, 'scheduledMin' | 'minutesUntil'>;

/**
 * Micros en vivo de un recorrido y sentido, en ms Unix: la salida más tardía
 * de las que esperan en la cabecera y la llegada más tardía de las que vienen
 * en camino (null si no hay de esa clase).
 */
export interface LiveTrips {
  departs: number | null;
  arrives: number | null;
}

/** Por la clave de eachStopPass (`routeId|headsign`). */
export type LiveCoverage = ReadonlyMap<string, LiveTrips>;

/**
 * Holgura: una salida de la lista hasta 5 min más tarde que la micro en vivo
 * es la misma micro (la 201 sale cada 15 a 30 min).
 */
export const SAME_TRIP_MIN = 5;

/** Las micros que muestra el bloque en vivo, por recorrido y sentido del paradero. */
export function liveCoverage(
  arrivals: readonly Pick<LiveArrival, 'route' | 'arrivalAt' | 'departsAt'>[],
  routes: readonly Route[],
): Map<string, LiveTrips> {
  const services = indexLiveServices(routes);
  const coverage = new Map<string, LiveTrips>();
  const later = (a: number | null, b: number) => (a == null ? b : Math.max(a, b));
  for (const arrival of arrivals) {
    const match = services.get(arrival.route);
    if (!match) continue;
    const key = `${match.route.id}|${match.direction.headsign}`;
    const trips = coverage.get(key) ?? { departs: null, arrives: null };
    // Con salida programada, `arrivalAt` no vale (ver LiveArrival).
    if (arrival.departsAt != null) trips.departs = later(trips.departs, arrival.departsAt);
    else trips.arrives = later(trips.arrives, arrival.arrivalAt);
    coverage.set(key, trips);
  }
  return coverage;
}

/**
 * Si una pasada de hora fija ya la muestra el bloque en vivo: llega antes que
 * la última micro en camino, o sale de la cabecera antes que la última que
 * espera allí (con SAME_TRIP_MIN de holgura). `pass` y `nowMin`, en minutos
 * del mismo día que `nowMs`.
 */
function shownLive(
  live: LiveCoverage | undefined,
  key: string,
  pass: number,
  fields: ServiceFields,
  nowMin: number,
  nowMs: number,
): boolean {
  if (!live || fields.source === 'gtfs-window') return false;
  const trips = live.get(key);
  if (!trips) return false;
  const until = (ms: number) => nowMin + (ms - nowMs) / 60_000 + SAME_TRIP_MIN;
  if (trips.arrives != null && pass <= until(trips.arrives)) return true;
  return trips.departs != null && (fields.origin?.departureMin ?? pass) <= until(trips.departs);
}

export function formatServiceClock(totalMin: number): string {
  const wrapped = ((Math.floor(totalMin) % DAY_MIN) + DAY_MIN) % DAY_MIN;
  const h = Math.floor(wrapped / 60);
  const m = wrapped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** Próxima pasada >= ahora dentro de una ventana (en minutos del mismo día que `nowMin`). */
function nextFromWindow(first: number, last: number, headwayMin: number, nowMin: number): number | null {
  if (nowMin > last) return null;
  if (nowMin <= first) return first;
  if (headwayMin <= 0) return null;
  // La última pasada es del programa: si la proyección se pasa, queda ella.
  return Math.min(first + Math.ceil((nowMin - first) / headwayMin) * headwayMin, last);
}

/** Todas las pasadas de una ventana a intervalo fijo: de la primera a la última, cada intervalo. */
function windowGrid(first: number, last: number, headwayMin: number): number[] {
  const passes = [first];
  for (let pass = first + headwayMin; headwayMin > 0 && pass < last; pass += headwayMin) passes.push(pass);
  if (last !== first) passes.push(last);
  return passes;
}

/** El paradero es el último del sentido: la micro llega y termina, no sale hacia su destino. */
export function endsAt(stops: readonly Stop[], stopId: string): boolean {
  return stops.length > 1 && stops[stops.length - 1].id === stopId;
}

/** Sentidos del recorrido que se detienen en el paradero (los dos en cabeceras y tramos compartidos). */
export function directionsServing(route: Route, stopId: string): RouteDirection[] {
  return (route.directions ?? [])
    .filter((d) => d.stops.some((stop) => stop.id === stopId))
    .sort((a, b) => a.directionId - b.directionId);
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

/**
 * Las ventanas de ese sentido no cuentan ese día: termina en el paradero o va
 * por la lista del operador (que no corre en festivo: ese día vale el programa).
 */
function windowSkipped(
  routeId: string,
  direction: RouteDirection | undefined,
  stopId: string,
  day: number,
  holiday: boolean,
): boolean {
  return !!direction && (endsAt(direction.stops, stopId) || (!holiday && operatorRunsDay(routeId, direction, day)));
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
 * operador (la 201, salvo festivo): sus pasadas no son las
 * del programa.
 */
export function operatorListRoutesAt(routes: readonly Route[], stopId: string, day: number, holiday = false): Route[] {
  if (holiday) return [];
  return routes.filter((route) => operatorLegs(route, stopId).some(({ timetable }) => runsOn(timetable.days, day)));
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

/**
 * Ofrece a `offer` las pasadas por el paradero de las tres fuentes, por
 * recorrido y sentido (`key`: la ventana y la lista que la reemplaza comparten
 * la clave), en minutos desde la medianoche de `day`, de los días `offsets`
 * (-1: lo de ayer que pasa de las 24:00; 1: mañana); `holidays`, cuáles de
 * esos días son festivo. Las ventanas no cuentan donde el sentido termina ni
 * el día que va por la lista del operador (nunca en festivo); de cada
 * una se ofrece lo que da `windowPasses`, sin enumerar el programa entero si
 * no hace falta. Las salidas de la lista y del itinerario EFE se interpolan
 * hasta el paradero y, fuera de la cabecera, llevan la salida desde ella.
 */
function eachStopPass(
  { stopId, routes, windows }: StopServicesInput,
  day: number,
  offsets: readonly number[],
  holidays: ReadonlySet<number>,
  windowPasses: (first: number, last: number, headwayMin: number) => readonly number[],
  offer: (key: string, pass: number, fields: ServiceFields) => void,
): void {
  const dayAt = (offset: number) => (day + offset + 7) % 7;
  const routesById = new Map(routes.map((route) => [route.id, route] as const));
  for (const [routeId, headsign, windowDay, first, last, headway, count] of windows ?? []) {
    const route = routesById.get(routeId);
    const offset = offsets.find((o) => dayAt(o) === windowDay);
    if (!route || count <= 0 || offset === undefined) continue;
    const direction = route.directions?.find((d) => d.headsign === headsign);
    if (windowSkipped(routeId, direction, stopId, windowDay, holidays.has(offset))) continue;
    const base = offset * DAY_MIN;
    for (const pass of windowPasses(first + base, last + base, headway)) {
      offer(`${routeId}|${headsign}`, pass, {
        routeId,
        variant: direction?.variant,
        destination: direction?.destination ?? headsign,
        source: 'gtfs-window',
        headwayMin: headway > 0 ? headway : undefined,
        passesInDay: count,
        windowEdge: pass === first + base ? 'first' : pass === last + base ? 'last' : undefined,
      });
    }
  }

  const offerTrips = (
    key: string,
    fields: Omit<ServiceFields, 'origin'>,
    days: readonly StaticServiceDay[],
    trips: readonly ScheduledTrip[],
    fraction: number,
    originName: string,
    operatorList: boolean,
  ) => {
    for (const offset of offsets) {
      if (!runsOn(days, dayAt(offset)) || (operatorList && holidays.has(offset))) continue;
      for (const [start, duration] of trips) {
        const departure = start + offset * DAY_MIN;
        offer(key, departure + Math.round(fraction * duration), {
          ...fields,
          origin: fraction > 0 ? { name: originName, departureMin: departure } : undefined,
        });
      }
    }
  };
  for (const route of routes) {
    for (const { timetable, direction, fraction } of operatorLegs(route, stopId)) {
      offerTrips(
        `${route.id}|${direction.headsign}`,
        { routeId: route.id, variant: direction.variant, destination: direction.destination ?? direction.headsign, source: 'static-trips' },
        timetable.days,
        timetable.trips,
        fraction,
        timetable.origin,
        true,
      );
    }
    for (const { pattern, fraction, origin, destination } of patternLegs(route, stopId)) {
      offerTrips(
        `${route.id}|${pattern.direction}`,
        { routeId: route.id, destination, source: pattern.trips ? 'static-trips' : 'static-frequency' },
        pattern.days,
        expandFrequencyWindow(pattern),
        fraction,
        origin,
        false,
      );
    }
  }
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

/**
 * Última pasada de hoy (día de servicio) por recorrido y sentido: el «last»
 * de la ventana del programa, el último viaje de la lista del operador (la
 * 201) o el último tren del itinerario EFE. Fuera de la
 * cabecera, las de la lista y del itinerario se interpolan y llevan `origin`.
 */
export function getLastStopServices(input: StopServicesInput & { now: Date; live?: LiveCoverage }): LastStopServices {
  const clock = chileClock(input.now);
  // Minutos desde la medianoche del día de servicio: de madrugada pasan de 1440.
  const shift = clock.minutes < SERVICE_DAY_START_MIN ? DAY_MIN : 0;
  const day = (clock.day + (shift ? 6 : 0)) % 7;
  const nowMin = clock.minutes + shift;
  const latest = new Map<string, NextStopService>();
  eachStopPass(
    input,
    day,
    [0],
    new Set(isChileHoliday(input.now, shift ? -1 : 0) ? [0] : []),
    // Las de después de las 04:00 del día siguiente ya son de mañana.
    (_first, last) => (last < DAY_MIN + SERVICE_DAY_START_MIN ? [last] : []),
    (key, pass, fields) => {
      // La última que ya muestra el bloque en vivo no se repite aquí con otra hora.
      if (shownLive(input.live, key, pass, fields, nowMin, input.now.getTime())) return;
      const current = latest.get(key);
      if (current && current.scheduledMin + shift >= pass) return;
      // De la ventana solo se ofrece su «last»: con una sola pasada en el día, eachStopPass la marca 'first'.
      const windowEdge = fields.source === 'gtfs-window' ? 'last' : undefined;
      latest.set(key, { ...fields, windowEdge, scheduledMin: pass - shift, minutesUntil: Math.max(0, Math.round(pass - nowMin)) });
    },
  );

  const all = [...latest.values()];
  // Ya pasó si su minuto quedó atrás, con segundos, igual que en getNextStopServices.
  const pending = all
    .filter((s) => s.scheduledMin + shift >= nowMin)
    .sort((a, b) => a.scheduledMin - b.scheduledMin || a.routeId.localeCompare(b.routeId));
  const evening = nowMin >= LAST_SERVICES_FROM_MIN;
  const listed = evening ? pending : pending.filter((s) => s.minutesUntil <= LAST_SERVICES_SOON_MIN);
  return { pending: listed, passed: all.length - pending.length, show: evening || listed.length > 0 };
}

/** La próxima pasada de cada recorrido y sentido, por la clave de `eachStopPass`. */
function nextPassesByKey(input: StopServicesInput & { now: Date; live?: LiveCoverage }): Map<string, NextStopService> {
  const { day, minutes: nowMin } = chileClock(input.now);
  const earliest = new Map<string, NextStopService>();
  eachStopPass(
    input,
    day,
    [-1, 0, 1],
    new Set([-1, 0, 1].filter((offset) => isChileHoliday(input.now, offset))),
    (first, last, headway) => {
      const next = nextFromWindow(first, last, headway, nowMin);
      return next === null ? [] : [next];
    },
    (key, pass, fields) => {
      if (pass < nowMin || shownLive(input.live, key, pass, fields, nowMin, input.now.getTime())) return;
      const current = earliest.get(key);
      if (current && current.scheduledMin <= pass) return;
      earliest.set(key, { ...fields, scheduledMin: pass, minutesUntil: Math.max(0, Math.round(pass - nowMin)) });
    },
  );
  return earliest;
}

export function getNextStopServices(
  input: StopServicesInput & { now: Date; limit?: number; live?: LiveCoverage },
): StopServiceSnapshot {
  const services = [...nextPassesByKey(input).values()];
  services.sort((a, b) => a.scheduledMin - b.scheduledMin || a.routeId.localeCompare(b.routeId));
  return { services: services.slice(0, input.limit ?? 8), generatedAt: input.now };
}

/**
 * La próxima pasada por el paradero de un recorrido en un sentido (el del
 * GTFS, o «forward»/«reverse» en el Biotrén), con las mismas fuentes y reglas
 * que «Próximas pasadas». null si no queda ninguna de hoy a mañana.
 */
export function nextPassOf(
  input: StopServicesInput & { now: Date },
  route: Route,
  direction: { directionId: 0 | 1 } | 'forward' | 'reverse',
): NextStopService | null {
  const key =
    typeof direction === 'string'
      ? `${route.id}|${direction}`
      : `${route.id}|${route.directions?.find((d) => d.directionId === direction.directionId)?.headsign}`;
  return nextPassesByKey({ ...input, routes: [route] }).get(key) ?? null;
}

/**
 * Horas del día de servicio `day` con alguna pasada por el paradero, con las
 * fuentes de «Próximas pasadas»: la ventana del programa de la primera a la
 * última y, donde corre ese día, la lista del operador (en festivo la tira
 * usa el programa por hora del GTFS, sin pasar por aquí). `hourly[hora]` vale
 * 1 o 0, sin contar pasadas; las de después de medianoche caen en las horas 0…3.
 */
export function serviceHoursOfDay(input: StopServicesInput, day: number): number[] {
  const hourly = new Array<number>(24).fill(0);
  eachStopPass(input, day, [0], new Set(), windowGrid, (_key, pass) => {
    if (pass >= SERVICE_DAY_START_MIN && pass < DAY_MIN + SERVICE_DAY_START_MIN) hourly[Math.floor(pass / 60) % 24] = 1;
  });
  return hourly;
}
