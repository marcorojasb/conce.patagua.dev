import type { KnownFleet } from '@/data/fleets';
import { operatorListRuns, operatorTimetablesOfRoute, type OperatorTimetable } from '@/data/operator-timetables';
import {
  EFE_VALID_FROM,
  STATIC_SERVICE_PATTERNS,
  staticPatternRuns,
  type StaticServicePattern,
} from '@/data/static-service-patterns';
import { formatIsoDate } from '@/lib/chile-time';
import type { NextDeparture, ProgramDaySummary } from '@/lib/route-schedule-summary';
import { measuredDirectionWindow } from '@/lib/measured-edges';
import { directionKey } from '@/lib/measured-frequency';
import { formatServiceClock } from '@/lib/stop-services';
import { gtfsStopPlace } from '@/lib/stop-index';
import type { MeasuredFrequency } from '@/realtime/frequency';
import { directionCode } from '@/lib/route-labels';
import type { LatLngTuple, Route, RouteSchedule, ServiceSpan, ServiceSpans, Stop } from '@/types/transport';
import type { DirectionId } from '@/types/ui-contracts';

// Los horarios salen del mismo índice que las micros estimadas del mapa (GTFS con
// las listas del operador y el Biotrén), pero sin ralear: la ficha muestra el
// programa tal cual, como frecuencia. Las micros se leen por sentido
// ("gtfs-route-835#0") y Biotrén por patrón EFE (un id por sentido y tipo de día).

export const PATTERNS_BY_ROUTE = new Map<string, StaticServicePattern[]>();
for (const pattern of STATIC_SERVICE_PATTERNS) {
  const list = PATTERNS_BY_ROUTE.get(pattern.routeId) ?? [];
  list.push(pattern);
  PATTERNS_BY_ROUTE.set(pattern.routeId, list);
}

/** Un sentido tal como lo muestra la ficha. */
export interface DirectionView {
  /** Clave de su horario: "gtfs-route-835#0" en micros, "forward"/"reverse" en patrones estáticos. */
  key: string;
  /** Sentido GTFS (cambia el mapa); null en los patrones de Biotrén. */
  directionId: DirectionId | null;
  /** Letrero en ese sentido ("30E"; el de la línea si no tiene variante). */
  code: string;
  destination: string;
  /** Solo patrones estáticos (Biotrén): estación de salida. */
  origin?: string;
  stops: Stop[];
  km: number;
  /** Sentido sin frecuencia (línea nueva de 2026): a qué horas sale de su cabecera, por día. */
  serviceWindows?: ServiceSpans;
}

/** Primera y última salida de la cabecera de un sentido según el GPS, en minutos del día de servicio. */
export interface MeasuredDepartures {
  first: number;
  last: number;
}

/**
 * La primera y la última salida de la cabecera de cada sentido (por `key`)
 * que midió el GPS en los días de ese tipo (src/lib/measured-edges.ts); un
 * sentido sin las dos queda fuera. Reemplazan al programa y a las ventanas
 * de Transapp, no a una lista de salidas publicada (la del operador de la
 * 201): esa manda, como en el paradero.
 */
export function measuredDeparturesOf(
  route: Pick<Route, 'id' | 'code'>,
  directions: readonly DirectionView[],
  frequency: MeasuredFrequency | null,
): Map<string, MeasuredDepartures> {
  const byKey = new Map<string, MeasuredDepartures>();
  if (!frequency || operatorTimetablesOfRoute(route.id).length > 0) return byKey;
  for (const direction of directions) {
    if (direction.directionId == null) continue;
    const window = measuredDirectionWindow(frequency, directionKey(route.code, direction.directionId), gtfsStopPlace);
    if (window?.firstDeparture != null && window.lastDeparture != null && window.firstDeparture < window.lastDeparture) {
      byKey.set(direction.key, { first: window.firstDeparture, last: window.lastDeparture });
    }
  }
  return byKey;
}

/** De la primera a la última salida de todos esos sentidos, si el GPS las midió en cada uno; null si no. */
export function measuredRouteDepartures(
  keys: readonly string[],
  departures: ReadonlyMap<string, MeasuredDepartures>,
): MeasuredDepartures | null {
  if (keys.length === 0 || !keys.every((key) => departures.has(key))) return null;
  const all = keys.map((key) => departures.get(key) as MeasuredDepartures);
  return { first: Math.min(...all.map((d) => d.first)), last: Math.max(...all.map((d) => d.last)) };
}

export function routeDirections(route: Route): DirectionView[] {
  if (route.directions && route.directions.length > 0) {
    // map ya copia: sort ordena esa copia, no route.directions.
    return route.directions
      .map(
        (d): DirectionView => ({
          key: `${route.id}#${d.directionId}`,
          directionId: d.directionId,
          code: directionCode(route, d.directionId),
          destination: d.destination ?? d.headsign,
          stops: d.stops,
          km: pathKilometers(d.path),
          ...(d.serviceWindows ? { serviceWindows: d.serviceWindows } : {}),
        }),
      )
      .sort((a, b) => (a.directionId ?? 0) - (b.directionId ?? 0));
  }
  // Biotrén no tiene sentidos en el modelo: salen de sus patrones EFE, que
  // recorren `route.stops` en orden (forward) o al revés (reverse). Manda el
  // primer patrón de cada sentido.
  const firstPattern = new Map<StaticServicePattern['direction'], StaticServicePattern>();
  for (const pattern of PATTERNS_BY_ROUTE.get(route.id) ?? []) {
    if (!firstPattern.has(pattern.direction)) firstPattern.set(pattern.direction, pattern);
  }
  const km = pathKilometers(route.path);
  const views: DirectionView[] = [];
  for (const direction of ['forward', 'reverse'] as const) {
    const pattern = firstPattern.get(direction);
    if (!pattern) continue;
    const [origin, destination] = pattern.directionLabel.split('→').map((part) => part.trim());
    views.push({
      key: direction,
      directionId: null,
      code: route.code,
      origin: destination ? origin : undefined,
      destination: destination || pattern.directionLabel,
      stops: direction === 'forward' ? route.stops : [...route.stops].reverse(),
      km,
    });
  }
  return views;
}

export interface RouteScheduleData {
  /** Un horario por sentido (en Biotrén, por sentido y tipo de día). */
  all: RouteSchedule[];
  /** Horarios de cada sentido, por `DirectionView.key`. */
  byDirection: Map<string, RouteSchedule[]>;
  /** Reconstruido desde una frecuencia anunciada, no salidas publicadas una a una. */
  estimated: boolean;
  /** Listas del operador que reemplazan al GTFS por tipo de día y en festivo (la 201). */
  operatorTimetables: OperatorTimetable[];
}

export function scheduleForRoute(
  route: Route,
  index: Record<string, RouteSchedule>,
): RouteScheduleData | null {
  const byDirection = new Map<string, RouteSchedule[]>();
  const add = (key: string, schedule: RouteSchedule | undefined) => {
    if (schedule) byDirection.set(key, [...(byDirection.get(key) ?? []), schedule]);
  };
  const patterns = PATTERNS_BY_ROUTE.get(route.id);
  if (patterns) {
    for (const pattern of patterns) add(pattern.direction, index[pattern.id]);
  } else {
    for (const directionId of [0, 1]) {
      add(`${route.id}#${directionId}`, index[`${route.id}#${directionId}`]);
    }
  }
  if (byDirection.size === 0) return null;
  return {
    all: [...byDirection.values()].flat(),
    byDirection,
    estimated: patterns?.some((p) => !p.trips) ?? false,
    operatorTimetables: operatorTimetablesOfRoute(route.id),
  };
}

export const DAY_NAMES = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
const DAY_SHORT = ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'];

export type DayGroup = 'weekday' | 'saturday' | 'sunday';
export const DAY_GROUPS: Array<{ id: DayGroup; label: string }> = [
  { id: 'weekday', label: 'Lun–Vie' },
  { id: 'saturday', label: 'Sáb' },
  { id: 'sunday', label: 'Dom' },
];

export function groupOfDay(day: number): DayGroup {
  if (day === 5) return 'saturday';
  if (day === 6) return 'sunday';
  return 'weekday';
}

/** Día que representa al grupo: hoy si cae en él; si no, lunes / sábado / domingo. */
export function representativeDay(group: DayGroup, today: number): number {
  if (groupOfDay(today) === group) return today;
  return group === 'weekday' ? 0 : group === 'saturday' ? 5 : 6;
}

/** Salidas de un sentido publicadas una a una: la lista del operador o el itinerario de EFE. */
export interface DayDepartures {
  source: 'operator' | 'efe';
  /** De dónde salen ("Santa Juana", "Hualqui"). */
  origin: string;
  /** Minutos desde la medianoche, en orden. */
  minutes: number[];
  /** Pie del tablero, en un chip con su enlace: quién publica la lista y de cuándo. */
  citation: BoardCitation;
  /** Lo que la lista no trae, en un chip al pie: «solo cabecera a cabecera». */
  caveat?: string;
  /** La lista se leyó con salidas ya fuera de la venta: pueden faltar las primeras (chip en su bloque). */
  firstMayBeMissing?: true;
}

export interface BoardCitation {
  /** «Transportes Santa Juana · kupos.cl», «EFE · itinerario». */
  label: string;
  /** «25 nov 2026», «desde 15 jul 2026». */
  date: string;
  href: string;
}

/** El itinerario de EFE trae solo los trenes que van de una punta a la otra de la línea. */
const EFE_BOARD_CAVEAT = 'solo cabecera a cabecera';

/**
 * Salidas que la ficha puede listar hora por hora. Un sentido del GTFS da null
 * aunque sus salidas no sean parejas: sigue siendo un programa, no un
 * itinerario. La 201 tiene lista los días que la vende el operador (en
 * feriado, la de los festivos: la misma regla que «Ahora» en Info), y el
 * Biotrén, la de EFE.
 */
export function departuresForDay(
  route: Route,
  direction: DirectionView,
  day: number,
  holiday = false,
): DayDepartures | null {
  const group = groupOfDay(day);
  const timetable = operatorTimetablesOfRoute(route.id).find(
    (t) => t.scheduleKey === direction.key && operatorListRuns(t, group, holiday),
  );
  if (timetable) {
    return {
      source: 'operator',
      origin: timetable.origin,
      minutes: timetable.trips.map(([start]) => start),
      citation: { label: timetable.boardSource, date: formatIsoDate(timetable.readOn), href: timetable.sourceUrl },
      firstMayBeMissing: timetable.firstMayBeMissing,
    };
  }
  if (route.type !== 'biotren') return null;
  // En festivo, el patrón que corre según BIOTREN_HOLIDAY (la L1, el del domingo; la L2, ninguno).
  const pattern = PATTERNS_BY_ROUTE.get(route.id)?.find(
    (p) => p.direction === direction.key && staticPatternRuns(p, group, holiday) && p.confidence === 'official',
  );
  if (!pattern?.trips) return null;
  return {
    source: 'efe',
    // Todos los patrones de un sentido salen de la misma estación (la de routeDirections).
    origin: direction.origin ?? pattern.directionLabel,
    minutes: pattern.trips.map(([start]) => start),
    citation: { label: 'EFE · itinerario', date: `desde ${EFE_VALID_FROM}`, href: pattern.sourceUrl },
    caveat: EFE_BOARD_CAVEAT,
  };
}

export function formatHeadway(minutes: number): string {
  const m = Math.round(minutes);
  if (m < 60) return `${m} min`;
  return m % 60 === 0 ? `${m / 60} h` : `${Math.floor(m / 60)} h ${m % 60} min`;
}

/** "cada 5 min"; "cada 15–30 min" si van de un intervalo a otro. */
export function formatHeadwayRange(min: number, max: number): string {
  if (min === max) return `cada ${formatHeadway(min)}`;
  if (max < 60) return `cada ${min}–${max} min`;
  return `cada ${formatHeadway(min)}–${formatHeadway(max)}`;
}

/** "cada 5 min"; "cada 15–30 min" si los sentidos salen a distinto intervalo. */
export function formatProgramHeadway({ headwayMin, headwayMax }: ProgramDaySummary): string {
  return formatHeadwayRange(headwayMin, headwayMax);
}

/** "~10 min"; "~8–10 min" si va de una espera a otra. */
export function formatWaitRange(min: number, max: number): string {
  return min === max ? `~${formatHeadway(min)}` : max < 60 ? `~${min}–${max} min` : `~${formatHeadway(min)}–${formatHeadway(max)}`;
}

/** Tipo de día de la medición del GPS (0 hábil, 1 sábado, 2 domingo o festivo) que corresponde a un grupo de días. */
export function dayTypeOfGroup(group: DayGroup, holiday: boolean): 0 | 1 | 2 {
  if (holiday || group === 'sunday') return 2;
  return group === 'saturday' ? 1 : 0;
}

export function formatNext(next: NextDeparture, today: number): string {
  const clock = formatServiceClock(next.minutes);
  if (next.dayOffset === 0) return clock;
  if (next.dayOffset === 1) return `mañana ${clock}`;
  return `${DAY_SHORT[(today + next.dayOffset) % 7]} ${clock}`;
}

export function formatRange(first: number | null, last: number | null): string | null {
  if (first === null || last === null) return null;
  return `${formatServiceClock(first)}–${formatServiceClock(last)}`;
}

/** Ventanas ordenadas, juntas las que se tocan o se pisan. */
export function mergeWindows(windows: readonly ServiceSpan[]): ServiceSpan[] {
  const merged: ServiceSpan[] = [];
  for (const [start, end] of [...windows].sort((a, b) => a[0] - b[0])) {
    const last = merged[merged.length - 1];
    if (last && start <= last[1]) last[1] = Math.max(last[1], end);
    else merged.push([start, end]);
  }
  return merged;
}

/** Ventanas de salida, juntas las que se tocan: "06:00–09:00 y 16:00–19:00"; null sin ninguna. */
export function formatWindows(windows: readonly ServiceSpan[]): string | null {
  const ranges = mergeWindows(windows).map(([start, end]) => formatRange(start, end)!);
  if (ranges.length === 0) return null;
  return ranges.length === 1 ? ranges[0] : `${ranges.slice(0, -1).join(', ')} y ${ranges[ranges.length - 1]}`;
}

/** Ventanas de un día juntando los sentidos sin frecuencia del recorrido. */
export function windowsOfDay(directions: readonly DirectionView[], day: number): ServiceSpan[] {
  return directions.flatMap((direction) => direction.serviceWindows?.[day] ?? []);
}

/** Aviso de las líneas sin frecuencia: qué se sabe y qué no. */
export function formatKm(km: number): string {
  return `${km.toLocaleString('es-CL', { maximumFractionDigits: 1 })} km`;
}

export function pathKilometers(path: LatLngTuple[]): number {
  let km = 0;
  for (let i = 1; i < path.length; i++) {
    const [a, b] = [path[i - 1], path[i]];
    const R = 6371;
    const dLat = ((b[0] - a[0]) * Math.PI) / 180;
    const dLng = ((b[1] - a[1]) * Math.PI) / 180;
    const lat1 = (a[0] * Math.PI) / 180;
    const lat2 = (b[0] * Math.PI) / 180;
    const x =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
    km += 2 * R * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
  }
  return km;
}

export function stopsNoun(route: Route, count: number): string {
  if (route.type === 'biotren') return count === 1 ? 'estación' : 'estaciones';
  return count === 1 ? 'paradero' : 'paraderos';
}

/** Tile «Ahora» de Info: valor y detalle, cada uno en una línea. */
export interface NowStatus {
  value: string;
  detail: string;
}

/**
 * Qué dice «Ahora». Solo una lista de salidas una a una (la del operador o el
 * itinerario de EFE) permite nombrar la próxima; con el programa del GTFS se
 * dice hasta qué hora sale, nunca una salida proyectada de un intervalo fijo.
 */
export function nowStatus({
  operatingNow,
  listed,
  last,
  next,
  today,
}: {
  operatingNow: boolean;
  /** Hoy rige una lista de salidas: la del operador o el itinerario de EFE. */
  listed: boolean;
  /** Última salida del día de servicio de hoy (puede pasar de 1440). */
  last: number | null;
  next: NextDeparture | null;
  today: number;
}): NowStatus {
  const nextLabel = next ? formatNext(next, today) : null;
  if (!operatingNow) {
    return { value: 'Sin servicio', detail: nextLabel ? `vuelve ${nextLabel}` : 'sin salidas programadas' };
  }
  const value = !next || next.dayOffset > 0 ? 'Últimos viajes' : 'En servicio';
  if (listed) return { value, detail: next && next.dayOffset === 0 ? `próxima salida ${nextLabel}` : 'sin más salidas hoy' };
  return { value, detail: last !== null ? `última salida ${formatServiceClock(last)}` : 'programado' };
}

const LIST = new Intl.ListFormat('es', { type: 'conjunction' });

/** Qué cuenta la cifra de flota: en el tile, corto para que quepa en una línea; en las notas, entero. */
const FLEET_MEASURE = {
  total: { tile: 'con reserva', note: 'total, con reserva' },
  minimum: { tile: 'mínima', note: 'mínima, sin reserva' },
} as const;

/** Con más nombres que estos (recorridos y servicios fuera del GTFS), el tile cuenta los recorridos y la lista va a las notas. */
const FLEET_TILE_MAX_CODES = 3;

/**
 * Detalle del tile Flota, en una línea: qué cuenta la cifra, si la ficha lo
 * dice, y con qué otros servicios se comparte, para que no se lea como la
 * flota propia.
 */
export function fleetDetail(
  fleet: KnownFleet,
  routeId: string,
  codeOf: (routeId: string) => string | undefined,
): string {
  const measure = fleet.measure ? FLEET_MEASURE[fleet.measure].tile : null;
  const partners = fleet.routeIds.flatMap((id) => (id === routeId ? [] : (codeOf(id) ?? [])));
  const outside = (fleet.sharedOutsideGtfs ?? []).map((code) => `la ${code}`);
  const others = [
    ...(partners.length + outside.length > FLEET_TILE_MAX_CODES ? [`${partners.length} recorridos`] : partners),
    ...outside,
  ];
  const shared = others.length > 0 ? `compartida con ${LIST.format(others)}` : null;
  return [measure, shared].filter(Boolean).join(' · ');
}

/**
 * "Flota real de la 401, 401Y, 411 y 421 (Tomé): 65 buses", con lo que cuenta la cifra y,
 * cuando el tile solo los cuenta, todos los servicios que la comparten.
 */
export function fleetClause(fleet: KnownFleet, codeOf: (routeId: string) => string | undefined): string {
  const measure = fleet.measure ? ` (${FLEET_MEASURE[fleet.measure].note})` : '';
  const codes = fleet.routeIds.flatMap((id) => codeOf(id) ?? []);
  const outside = (fleet.sharedOutsideGtfs ?? []).map((code) => `la ${code} (fuera del GTFS)`);
  const sharing =
    codes.length - 1 > FLEET_TILE_MAX_CODES || outside.length > 0
      ? `, compartida por ${LIST.format([...codes, ...outside])}`
      : '';
  return `Flota real de ${fleet.label}: ${fleet.buses} buses${measure}${sharing}`;
}
