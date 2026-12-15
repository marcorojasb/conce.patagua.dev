// Regenera todos los src/data/gtfs-*.generated.ts de las micros con dos
// fuentes, cada una para lo suyo:
//
// - Red vigente (líneas, recorridos, paraderos, trazados y horario de
//   servicio): la copia del GTFS que publica la app Transapp, en
//   data/transapp/gtfs.json (ver scripts/lib/transapp-gtfs.ts). Se lee del
//   repo: el sync nunca consulta Transapp. La copia la pone al día antes
//   `npm run sync:transapp` con la versión que guarda el recolector
//   (data/transapp/README.md); un servicio nuevo entra solo como línea.
// - Frecuencia: el programa a intervalo fijo del GTFS oficial de la DTPR
//   (GTFS_URL, por defecto el de dtpr.gob.cl, con caché en .cache/gtfs/;
//   GTFS_ZIP_PATH lee un zip local), versión "Gran Concepción20250228", que es
//   de 2025. Cada sentido sale en las ventanas de Transapp con el intervalo y
//   la duración que el programa da a esa hora (la duración, escalada por el
//   largo del trazado nuevo). Las líneas que el programa no tiene quedan sin
//   salidas: solo su horario de servicio.
// - La 302 y la 304 (Coronel–Lota) no están en Transapp: siguen enteras del
//   GTFS de la DTPR.
//
// Las pasadas por cada paradero (ventanas y frecuencia por hora) salen de las
// salidas, repartiendo la duración del viaje a lo largo del trazado.
//
// Run: npm run sync:gtfs   (después corre sync:coverage)

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { distanceMeters, pointToSegmentMeters, type LatLng } from './lib/geo.ts';
import { pairOneWayDirections } from './lib/one-way-pairs.ts';
import { simplifyMeters } from './lib/simplify.ts';
import { writeGeneratedFiles } from './lib/write-generated.ts';
import {
  compareStopServiceWindows,
  renderRoutesModule,
  type GeneratedBusRoute,
  renderScheduleModule,
  renderStopServicesModule,
  type StopServiceWindow,
} from './lib/gtfs-encode.ts';
import {
  DEFAULT_GTFS_URL,
  downloadGtfsZip,
  listZipEntries,
  localGtfsZip,
  parseGtfsTime,
  readGtfsRows,
  readGtfsTable,
} from './lib/gtfs-zip.ts';
import {
  addTripStopTime,
  cleanText,
  emptyTripWindow,
  feedVersionDate,
  finishTripWindow,
  formatGtfsDate,
  mostCommonKey,
  mergeStopPatterns,
  correctTripHeadsign,
  MERGED_ROUTE_REFS,
  mergedTripHeadsign,
  parseHeadsign,
  routeNetwork,
  routeOperator,
  serviceDaysFromCalendar,
  serviceWindow,
  stopNameAndRef,
  type TripDropReason,
  type TripWindowAccumulator,
} from './lib/gtfs-transform.ts';
import {
  DAY_TYPE_OF_DAY,
  decodePolyline,
  hourlyProgram,
  newLineOfService,
  parseTransappCopy,
  pathLength,
  serviceWindows,
  stopFractions,
  stopSourceId,
  synthesizeTrips,
  TRANSAPP_NEW_LINES,
  type TransappDirection,
  type TransappNewLine,
  type TransappRoute,
} from './lib/transapp-gtfs.ts';
import { serviceSpansFromTrips } from '../src/lib/operating-hours.ts';
import { STOP_CODE_RENAMED, UNIVERSAL_ACCESS_SERVICE, visorServiceName } from '../src/realtime/source-names.ts';
import type {
  BusRouteDirection,
  LatLngTuple,
  Paradero,
  RouteSchedule,
  ScheduledTrip,
  ServiceSpans,
} from '../src/types/transport.ts';

const SCRIPT = 'scripts/sync-gtfs-official.ts';
const TRANSAPP_COPY = 'data/transapp/gtfs.json';
// Simplificación de los trazados, en metros contra el segmento (simplifyMeters):
// a zoom 17 son ~3 px, y la línea queda dentro de la calzada. Con 0,00008°
// (~9 m) y contra la recta, las líneas se salían de la calle al acercarse.
const SIMPLIFY_TOLERANCE_M = 3;
// Un paradero de un sentido a más de esto de su trazado es un defecto del feed.
const FAR_STOP_METERS = 100;
// Un sentido que termina a esta distancia o menos de donde terminaba en la DTPR
// conserva el destino de la DTPR.
const SAME_END_METERS = 1000;
const OUT = {
  stops: resolve('src/data/gtfs-stops.generated.ts'),
  routes: resolve('src/data/gtfs-bus-routes.generated.ts'),
  barrel: resolve('src/data/gtfs-concepcion.generated.ts'),
  schedule: resolve('src/data/gtfs-schedule.generated.ts'),
  frequency: resolve('src/data/gtfs-stop-frequency.generated.ts'),
  services: resolve('src/data/gtfs-stop-services.generated.ts'),
};

const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const stopKey = (stopId: string) => `gtfs-stop-${stopId}`;
const routeKey = (routeId: string) => `gtfs-route-${routeId}`;
const round7 = (value: number) => Number(value.toFixed(7));
const suffixOf = (directionId: 0 | 1) => (directionId === 0 ? 'I' : 'R');

function compactColor(color: string | undefined): string | undefined {
  const hex = (color ?? '').trim().replace(/^#/, '');
  return /^[0-9a-fA-F]{6}$/.test(hex) ? `#${hex.toLowerCase()}` : undefined;
}

function increment<K>(map: Map<K, number>, key: K, by = 1): void {
  map.set(key, (map.get(key) ?? 0) + by);
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

// ---------------------------------------------------------------------------
// 1. Copia fija de Transapp y zip de la DTPR
// ---------------------------------------------------------------------------

const transappText = readFileSync(resolve(TRANSAPP_COPY), 'utf8');
const transapp = parseTransappCopy(JSON.parse(transappText));
const transappSha256 = createHash('sha256').update(transappText).digest('hex');
console.log(
  `Transapp: ${TRANSAPP_COPY} · ${transapp.routes.length} filas, ${transapp.stops.length} paraderos · ` +
    `calendario ${transapp.calendarStart}..${transapp.calendarEnd} · sha256 ${transappSha256.slice(0, 12)}…`,
);

const url = process.env.GTFS_URL ?? DEFAULT_GTFS_URL;
const localZip = process.env.GTFS_ZIP_PATH;
console.log(localZip ? `Zip local: ${localZip}` : `Zip: ${url}`);
const zip = localZip ? await localGtfsZip(localZip) : await downloadGtfsZip(url, resolve('.cache/gtfs'));
console.log(`  → ${(zip.size / 1e6).toFixed(1)} MB · sha256 ${zip.sha256.slice(0, 12)}… · ${zip.origin}`);
const entries = await listZipEntries(zip.path);

// ---------------------------------------------------------------------------
// 2. DTPR: tablas chicas
// ---------------------------------------------------------------------------

const feedInfo = entries.has('feed_info.txt') ? (await readGtfsRows(zip.path, entries, 'feed_info.txt'))[0] : undefined;

const calendarRows = await readGtfsRows(zip.path, entries, 'calendar.txt');
const serviceIds = calendarRows.map((row) => row.service_id.trim()).sort(byText);
const serviceIndex = new Map(serviceIds.map((id, index) => [id, index]));
const serviceDays: boolean[][] = serviceIds.map(() => []);
let calendarStart: string | null = null;
let calendarEnd: string | null = null;
for (const row of calendarRows) {
  serviceDays[serviceIndex.get(row.service_id.trim())!] = serviceDaysFromCalendar(row);
  const start = formatGtfsDate(row.start_date);
  const end = formatGtfsDate(row.end_date);
  if (start && (!calendarStart || start < calendarStart)) calendarStart = start;
  if (end && (!calendarEnd || end > calendarEnd)) calendarEnd = end;
}

interface RouteInfo {
  routeId: string;
  ref: string;
  name: string;
  colour?: string;
}

const routeById = new Map<string, RouteInfo>();
let nonBusRoutes = 0;
for (const row of await readGtfsRows(zip.path, entries, 'routes.txt')) {
  if (row.route_type.trim() !== '3') {
    nonBusRoutes += 1;
    continue;
  }
  const routeId = row.route_id.trim();
  const ref = cleanText(row.route_short_name) || routeId;
  routeById.set(routeId, {
    routeId,
    ref,
    name: cleanText(row.route_long_name) || ref,
    colour: compactColor(row.route_color),
  });
}

/** Paraderos del GTFS de la DTPR, por stop_id. */
const dtprStops = new Map<string, Paradero>();
for (const row of await readGtfsRows(zip.path, entries, 'stops.txt')) {
  const lat = Number(row.stop_lat);
  const lng = Number(row.stop_lon);
  const locationType = (row.location_type ?? '').trim();
  if (
    !row.stop_lat?.trim() ||
    !row.stop_lon?.trim() ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    (locationType !== '' && locationType !== '0')
  ) {
    continue;
  }
  const sourceId = row.stop_id.trim();
  const { name } = stopNameAndRef(row.stop_name, row.stop_code, sourceId);
  dtprStops.set(sourceId, { id: stopKey(sourceId), source: 'gtfs', sourceId, name, lat: round7(lat), lng: round7(lng) });
}
const dtprStopList = [...dtprStops.values()].sort((a, b) => byText(a.sourceId!, b.sourceId!));
const dtprStopIndex = new Map(dtprStopList.map((p, index) => [p.sourceId!, index]));

const shapePoints = new Map<string, Array<[number, number, number]>>();
if (entries.has('shapes.txt')) {
  for await (const row of readGtfsTable(zip.path, entries, 'shapes.txt')) {
    const lat = Number(row.shape_pt_lat);
    const lng = Number(row.shape_pt_lon);
    const sequence = Number(row.shape_pt_sequence);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || !Number.isFinite(sequence)) continue;
    const shapeId = row.shape_id.trim();
    const list = shapePoints.get(shapeId) ?? [];
    list.push([sequence, lat, lng]);
    shapePoints.set(shapeId, list);
  }
}
for (const list of shapePoints.values()) list.sort((a, b) => a[0] - b[0]);

interface TripInfo {
  route: RouteInfo;
  /** -1 si el service_id no está en calendar.txt. */
  serviceIdx: number;
  directionId: 0 | 1;
  headsign: string;
  shapeId: string;
  /** Pares [stop_sequence, índice de paradero] en el orden en que llegan. */
  stopPairs: number[];
  window: TripWindowAccumulator;
}

// Rutas del feed que el visor junta con otra (MERGED_ROUTE_REFS): sus viajes
// pasan a la ruta destino. Si el destino ya no viene, quedan aparte.
const routeByRef = new Map([...routeById.values()].map((route) => [route.ref, route]));
const mergedInto = new Map<string, RouteInfo>();
for (const route of routeById.values()) {
  const target = MERGED_ROUTE_REFS[route.ref] ? routeByRef.get(MERGED_ROUTE_REFS[route.ref]) : undefined;
  if (target) mergedInto.set(route.routeId, target);
  else if (MERGED_ROUTE_REFS[route.ref]) console.warn(`  ! ${route.ref}: no viene ${MERGED_ROUTE_REFS[route.ref]}, queda aparte`);
}

const tripById = new Map<string, TripInfo>();
let tripsWithoutCalendar = 0;
for (const row of await readGtfsRows(zip.path, entries, 'trips.txt')) {
  const sourceRoute = routeById.get(row.route_id.trim());
  if (!sourceRoute) continue;
  const route = mergedInto.get(sourceRoute.routeId) ?? sourceRoute;
  const direction = (row.direction_id ?? '').trim();
  if (direction !== '' && direction !== '0' && direction !== '1') {
    throw new Error(`trips.txt: direction_id="${row.direction_id}" en ${row.trip_id}`);
  }
  const serviceIdx = serviceIndex.get(row.service_id.trim()) ?? -1;
  if (serviceIdx === -1) tripsWithoutCalendar += 1;
  const directionId = direction === '1' ? 1 : 0;
  const sourceHeadsign = correctTripHeadsign(sourceRoute.ref, directionId, cleanText(row.trip_headsign));
  const headsign =
    route === sourceRoute ? sourceHeadsign : mergedTripHeadsign(sourceRoute.ref, route.ref, sourceHeadsign);
  tripById.set(row.trip_id.trim(), {
    route,
    serviceIdx,
    directionId,
    headsign,
    shapeId: (row.shape_id ?? '').trim(),
    stopPairs: [],
    window: emptyTripWindow(),
  });
}

// ---------------------------------------------------------------------------
// 3. DTPR: stop_times en streaming (~300 MB) → secuencia y ventana de cada viaje
// ---------------------------------------------------------------------------

console.log('Leyendo stop_times.txt…');
let stopTimeRows = 0;
for await (const row of readGtfsTable(zip.path, entries, 'stop_times.txt')) {
  stopTimeRows += 1;
  const trip = tripById.get(row.trip_id.trim());
  if (!trip) continue;
  const stopIdx = dtprStopIndex.get(row.stop_id.trim());
  if (stopIdx === undefined) continue;
  const sequenceText = row.stop_sequence.trim();
  const sequence = Number(sequenceText);
  if (sequenceText === '' || !Number.isInteger(sequence)) {
    throw new Error(`stop_times.txt: stop_sequence="${row.stop_sequence}" en ${row.trip_id}`);
  }
  trip.stopPairs.push(sequence, stopIdx);
  addTripStopTime(trip.window, sequence, parseGtfsTime(row.arrival_time), parseGtfsTime(row.departure_time));
}
console.log(`  → ${stopTimeRows.toLocaleString('en-US')} filas`);

// ---------------------------------------------------------------------------
// 4. DTPR: recorridos (un sentido por direction_id con su patrón más común) y
//    programa de cada sentido por día de la semana
// ---------------------------------------------------------------------------

function tripPattern(trip: TripInfo): number[] {
  const pairs = trip.stopPairs;
  const order = Array.from({ length: pairs.length / 2 }, (_, k) => k).sort(
    (a, b) => pairs[2 * a] - pairs[2 * b],
  );
  return order.map((k) => pairs[2 * k + 1]);
}

const tripsByRoute = new Map<string, TripInfo[]>();
for (const trip of tripById.values()) {
  const list = tripsByRoute.get(trip.route.routeId) ?? [];
  list.push(trip);
  tripsByRoute.set(trip.route.routeId, list);
}

interface DtprDirection {
  direction: BusRouteDirection;
  /** Trazado sin simplificar. */
  rawPath: LatLng[];
}

function buildDtprDirection(route: RouteInfo, directionId: 0 | 1, trips: TripInfo[]): DtprDirection | null {
  const patternCounts = new Map<string, number>();
  const patterns = new Map<TripInfo, string>();
  for (const trip of trips) {
    const pattern = tripPattern(trip).join(',');
    patterns.set(trip, pattern);
    increment(patternCounts, pattern);
  }
  const pattern = mostCommonKey(patternCounts);
  if (!pattern) return null;
  const mainStops = pattern.split(',').map(Number);
  const shapeCounts = new Map<string, number>();
  const headsignCounts = new Map<string, number>();
  for (const trip of trips) {
    increment(headsignCounts, trip.headsign);
    if (patterns.get(trip) === pattern && trip.shapeId) increment(shapeCounts, trip.shapeId);
  }
  const shape = shapePoints.get(mostCommonKey(shapeCounts) ?? '') ?? [];
  const locate = (idx: number): LatLng => [dtprStopList[idx].lat, dtprStopList[idx].lng];
  const rawPath: LatLng[] = shape.length > 1 ? shape.map(([, lat, lng]) => [lat, lng]) : mainStops.map(locate);
  if (rawPath.length < 2) return null;
  // Los paraderos de las otras secuencias que quedan sobre el trazado también
  // son del sentido (en la DTPR, los de la 201-AU en la 201).
  const otherPatterns = [...patternCounts]
    .filter(([key]) => key !== pattern)
    .sort((a, b) => b[1] - a[1] || byText(a[0], b[0]))
    .map(([key]) => key.split(',').map(Number));
  const merge = mergeStopPatterns(mainStops, otherPatterns, rawPath, locate, FAR_STOP_METERS);
  const headsign = mostCommonKey(headsignCounts) ?? '';
  const { variant, destination } = parseHeadsign(headsign);
  return {
    rawPath,
    direction: {
      directionId,
      headsign,
      ...(variant ? { variant } : {}),
      ...(destination ? { destination } : {}),
      path: simplifyMeters(rawPath, SIMPLIFY_TOLERANCE_M).map(([lat, lng]) => [round7(lat), round7(lng)]),
      stopIds: merge.stops.map((idx) => dtprStopList[idx].id),
    },
  };
}

interface DtprRoute {
  info: RouteInfo;
  operator?: string;
  directions: DtprDirection[];
}

const dtprRoutes: DtprRoute[] = [];
for (const route of [...routeById.values()].sort(
  (a, b) => byText(a.ref.toLowerCase(), b.ref.toLowerCase()) || byText(a.routeId, b.routeId),
)) {
  if (mergedInto.has(route.routeId)) continue;
  const trips = tripsByRoute.get(route.routeId) ?? [];
  const directions = ([0, 1] as const)
    .map((directionId) => buildDtprDirection(route, directionId, trips.filter((t) => t.directionId === directionId)))
    .filter((direction) => direction !== null);
  if (directions.length === 0) continue;
  const operator = routeOperator(trips.map((trip) => trip.headsign));
  dtprRoutes.push({ info: route, ...(operator ? { operator } : {}), directions });
}

const emptySchedule = (): RouteSchedule => [[], [], [], [], [], [], []];
/** Programa de la DTPR por "<routeId>#<direction_id>" (ids del feed). */
const dtprSchedules = new Map<string, RouteSchedule>();
const droppedByRoute = new Map<string, Map<TripDropReason, number>>();
let droppedTrips = 0;
for (const trip of tripById.values()) {
  if (trip.serviceIdx === -1) continue;
  const window = finishTripWindow(trip.window);
  if (!window.ok) {
    droppedTrips += 1;
    const reasons = droppedByRoute.get(trip.route.ref) ?? new Map<TripDropReason, number>();
    increment(reasons, window.reason);
    droppedByRoute.set(trip.route.ref, reasons);
    continue;
  }
  const key = `${trip.route.routeId}#${trip.directionId}`;
  const schedule = dtprSchedules.get(key) ?? emptySchedule();
  serviceDays[trip.serviceIdx].forEach((active, day) => {
    if (active) schedule[day].push([window.startMin, window.durationMin]);
  });
  dtprSchedules.set(key, schedule);
}
const byStart = (a: ScheduledTrip, b: ScheduledTrip) => a[0] - b[0] || a[1] - b[1];
for (const schedule of dtprSchedules.values()) for (const day of schedule) day.sort(byStart);

// Velocidad típica del programa (mediana de los sentidos en día hábil): estima
// cuánto dura el viaje en las líneas que el programa no tiene, solo para el
// «operando ahora».
const programSpeeds: number[] = [];
for (const route of dtprRoutes) {
  for (const { direction, rawPath } of route.directions) {
    const weekday = dtprSchedules.get(`${route.info.routeId}#${direction.directionId}`)?.[0] ?? [];
    if (weekday.length === 0) continue;
    programSpeeds.push(pathLength(rawPath) / median(weekday.map(([, duration]) => duration)));
  }
}
const programSpeedMPerMin = median(programSpeeds);

// ---------------------------------------------------------------------------
// 5. Transapp: paraderos y recorridos de la red vigente
// ---------------------------------------------------------------------------

/** Filas de Transapp por "<servicio>:<I|R>", una por tipo de día. */
const transappRows = new Map<string, TransappRoute[]>();
for (const row of transapp.routes) {
  const key = `${row.name}:${row.direction}`;
  (transappRows.get(key) ?? transappRows.set(key, []).get(key)!).push(row);
}
const usedServices = new Set<string>();

/** Paraderos del visor, por stop_id: los de Transapp y, para la 302/304, los de la DTPR. */
const paraderos = new Map<string, Paradero>();
const transappStopByCode = new Map(transapp.stops.map((stop) => [stop.code, stop]));
const renamedNames: string[] = [];
function transappParadero(code: string): Paradero {
  const sourceId = stopSourceId(code, STOP_CODE_RENAMED);
  const known = paraderos.get(sourceId);
  if (known) return known;
  const stop = transappStopByCode.get(code);
  if (!stop) throw new Error(`Transapp: el paradero ${code} no está en la lista de paraderos`);
  // Mismo nombre que en la DTPR salvo mayúsculas: queda el de la DTPR, que no
  // pone mayúscula a cada palabra ("esq", "de").
  const oldName = dtprStops.get(sourceId)?.name;
  const sameName = oldName !== undefined && oldName.toLocaleLowerCase('es') === stop.name.toLocaleLowerCase('es');
  if (oldName !== undefined && !sameName) renamedNames.push(`${sourceId}: ${oldName} → ${stop.name}`);
  const paradero: Paradero = {
    id: stopKey(sourceId),
    source: 'gtfs',
    sourceId,
    name: sameName ? oldName : stop.name || `Paradero ${code}`,
    lat: round7(stop.lat),
    lng: round7(stop.lon),
  };
  paraderos.set(sourceId, paradero);
  return paradero;
}

interface LineDirection {
  direction: BusRouteDirection;
  rawPath: LatLng[];
  /** Filas de Transapp del sentido (una por tipo de día). */
  rows: TransappRoute[];
  /** Programa de la DTPR que le da la frecuencia (ids del feed), si la línea ya existía. */
  programKey?: string;
  programLength?: number;
}

interface Line {
  route: Omit<GeneratedBusRoute, 'directions' | 'serviceSpans'>;
  directions: LineDirection[];
  source: 'transapp' | 'dtpr';
}

const farStops: string[] = [];

function checkFarStops(ref: string, directionId: number, path: readonly LatLng[], stops: readonly Paradero[]): void {
  for (const stop of stops) {
    const point: LatLng = [stop.lat, stop.lng];
    let distance = Infinity;
    for (let i = 1; i < path.length; i++) distance = Math.min(distance, pointToSegmentMeters(point, path[i - 1], path[i]));
    if (distance > FAR_STOP_METERS) farStops.push(`${stop.sourceId} a ${Math.round(distance)} m de ${ref} sentido ${directionId}`);
  }
}

/** Un sentido desde las filas de Transapp de un servicio. */
function transappDirection(
  ref: string,
  directionId: 0 | 1,
  service: string,
  label: {
    operator?: string;
    variant?: string;
    /** Destino del sentido en la DTPR y su último paradero, si la línea ya existía. */
    dtpr?: { destination?: string; lastStop?: Paradero };
    destination?: string;
  },
  /** Un recorrido de un solo sentido puede venir con el otro sentido en Transapp (la 11M). */
  eitherSuffix = false,
): LineDirection | null {
  const rows =
    transappRows.get(`${service}:${suffixOf(directionId)}`) ??
    (eitherSuffix ? transappRows.get(`${service}:${suffixOf(directionId === 0 ? 1 : 0)}`) : undefined);
  if (!rows) return null;
  usedServices.add(`${rows[0].name}:${rows[0].direction}`);
  const row = rows[0];
  const shape = transapp.shapes[row.shape];
  if (!shape) throw new Error(`Transapp: ${service} no tiene el trazado ${row.shape}`);
  const rawPath = decodePolyline(shape);
  const stops = row.stops.map(transappParadero);
  checkFarStops(ref, directionId, rawPath, stops);
  const stopIds = stops.map((stop) => stop.id);
  // La 201 suma los paraderos propios de sus buses con acceso universal (201 AU).
  const universal = UNIVERSAL_ACCESS_SERVICE[ref];
  const universalRows = universal ? transappRows.get(`${universal}${suffixOf(directionId)}:${suffixOf(directionId)}`) : undefined;
  if (universalRows) {
    usedServices.add(`${universalRows[0].name}:${universalRows[0].direction}`);
    const extra = universalRows[0].stops.map(transappParadero);
    const all = [...stops, ...extra.filter((stop) => !stopIds.includes(stop.id))];
    const indexOf = new Map(all.map((stop, i) => [stop.id, i]));
    const merge = mergeStopPatterns(
      stops.map((_, i) => i),
      [extra.map((stop) => indexOf.get(stop.id)!)],
      rawPath,
      (i) => [all[i].lat, all[i].lng],
      FAR_STOP_METERS,
    );
    stopIds.splice(0, stopIds.length, ...merge.stops.map((i) => all[i].id));
  }
  // Transapp a veces le pone a un sentido el letrero del otro (las 80 de
  // regreso dicen "San Vicente" y terminan en Hualqui): si el sentido termina
  // donde terminaba en la DTPR (a 1 km o menos), queda el destino de la DTPR.
  const last = stops[stops.length - 1];
  const sameEnd =
    label.dtpr?.destination &&
    label.dtpr.lastStop &&
    last &&
    distanceMeters([last.lat, last.lng], [label.dtpr.lastStop.lat, label.dtpr.lastStop.lng]) <= SAME_END_METERS;
  const destination = label.destination ?? (sameEnd ? label.dtpr!.destination! : row.headsign || last?.name || service);
  return {
    rows,
    rawPath,
    direction: {
      directionId: row.direction === 'I' ? 0 : 1,
      // Como el letrero de la DTPR: "<operador> <variante> - <destino>", o
      // solo el destino en los interurbanos sin variante en el letrero.
      headsign: label.variant
        ? `${label.operator ? `${label.operator} ` : ''}${label.variant} - ${destination}`
        : destination,
      ...(label.variant ? { variant: label.variant } : {}),
      destination,
      path: simplifyMeters(rawPath, SIMPLIFY_TOLERANCE_M).map(([lat, lng]) => [round7(lat), round7(lng)]),
      stopIds,
    },
  };
}

const lineName = (directions: readonly LineDirection[]) =>
  [...directions].reverse().map(({ direction }) => direction.headsign).join(' - ');

const lines: Line[] = [];
const droppedDirections: string[] = [];
const replaced = new Set(TRANSAPP_NEW_LINES.flatMap((line) => (line.replaces ? [line.replaces] : [])));

for (const dtpr of dtprRoutes) {
  const { info } = dtpr;
  const base = {
    id: routeKey(info.routeId),
    source: 'gtfs' as const,
    sourceId: info.routeId,
    ref: info.ref,
    ...(dtpr.operator ? { operator: dtpr.operator } : {}),
    network: routeNetwork(info.ref),
    ...(info.colour ? { colour: info.colour } : {}),
  };
  const services = dtpr.directions.map(({ direction }) => visorServiceName(info.ref, direction));
  if (services.every((service) => service === null)) {
    // La fuente en vivo no la sigue y Transapp no la trae (302, 304): queda la de la DTPR.
    for (const { direction, rawPath } of dtpr.directions) {
      checkFarStops(info.ref, direction.directionId, rawPath, direction.stopIds.map((id) => dtprStops.get(id.slice('gtfs-stop-'.length))!));
    }
    lines.push({
      source: 'dtpr',
      route: { ...base, name: info.name },
      directions: dtpr.directions.map(({ direction, rawPath }) => ({
        direction,
        rawPath,
        rows: [],
        programKey: `${info.routeId}#${direction.directionId}`,
        programLength: pathLength(rawPath),
      })),
    });
    for (const { direction } of dtpr.directions) {
      for (const id of direction.stopIds) {
        const stop = dtprStops.get(id.slice('gtfs-stop-'.length))!;
        if (!paraderos.has(stop.sourceId!)) paraderos.set(stop.sourceId!, stop);
      }
    }
    continue;
  }
  const directions: LineDirection[] = [];
  dtpr.directions.forEach(({ direction, rawPath }, i) => {
    const service = services[i];
    const built = service
      ? transappDirection(info.ref, direction.directionId, service, {
          operator: dtpr.operator,
          variant: direction.variant,
          dtpr: {
            destination: direction.destination,
            lastStop: dtprStops.get(direction.stopIds[direction.stopIds.length - 1]?.slice('gtfs-stop-'.length) ?? ''),
          },
        }, dtpr.directions.length === 1)
      : null;
    if (!built) {
      droppedDirections.push(`${info.ref} sentido ${direction.directionId} (${service ?? 'sin nombre en vivo'})`);
      return;
    }
    directions.push({ ...built, programKey: `${info.routeId}#${direction.directionId}`, programLength: pathLength(rawPath) });
  });
  if (directions.length === 0) {
    if (!replaced.has(info.ref)) console.warn(`  ! ${info.ref}: Transapp no trae ningún sentido, se omite`);
    continue;
  }
  directions.sort((a, b) => a.direction.directionId - b.direction.directionId);
  // El nombre oficial (route_long_name de la DTPR) nombra cabeceras que el
  // letrero no dice ("Centinela" en la 70F): el buscador lo usa.
  lines.push({ source: 'transapp', route: { ...base, name: info.name }, directions });
}

// Líneas que el GTFS de la DTPR no tiene: el operador es el de las demás
// líneas del mismo número (o el de la línea que reemplaza).
const operatorsByNumber = new Map<string, Set<string>>();
for (const route of dtprRoutes) {
  if (!route.operator) continue;
  const number = route.info.ref.slice(0, 2);
  (operatorsByNumber.get(number) ?? operatorsByNumber.set(number, new Set()).get(number)!).add(route.operator);
}
function pushNewLine(spec: TransappNewLine): void {
  const dtprByRef = (ref: string | undefined) => dtprRoutes.find((route) => route.info.ref === ref);
  const sameNumber = [...(operatorsByNumber.get(spec.ref.slice(0, 2)) ?? [])];
  const operator =
    dtprByRef(spec.replaces)?.operator ??
    dtprByRef(spec.operatorFrom)?.operator ??
    (sameNumber.length === 1 ? sameNumber[0] : undefined);
  const directions = ([0, 1] as const).flatMap((directionId) => {
    const service = visorServiceName(spec.ref, { directionId });
    if (!service || !spec.directions.includes(directionId)) return [];
    const built = transappDirection(spec.ref, directionId, service, {
      operator,
      variant: spec.ref.endsWith('-Y') ? spec.ref.slice(0, -2) : service,
      destination: spec.destinations?.[directionId],
    });
    if (!built) throw new Error(`Transapp: falta ${service} para la línea nueva ${spec.ref}`);
    const program = spec.programs?.[directionId];
    const programRoute = program ? dtprByRef(program[0]) : undefined;
    const programDirection = programRoute?.directions.find(({ direction }) => direction.directionId === program![1]);
    if (program && !programDirection) throw new Error(`DTPR: falta ${program[0]} sentido ${program[1]} para ${spec.ref}`);
    return [
      programDirection
        ? {
            ...built,
            programKey: `${programRoute!.info.routeId}#${program![1]}`,
            programLength: pathLength(programDirection.rawPath),
          }
        : built,
    ];
  });
  lines.push({
    source: 'transapp',
    route: {
      id: routeKey(spec.ref),
      source: 'gtfs',
      sourceId: spec.ref,
      ref: spec.ref,
      name: lineName(directions),
      ...(operator ? { operator } : {}),
      network: routeNetwork(spec.ref),
    },
    directions,
  });
}
for (const spec of TRANSAPP_NEW_LINES) pushNewLine(spec);
// Servicios nuevos de la app que ninguna línea usa todavía: entran solos, sin
// escribirlos a mano, con el código que les da newLineOfService (el inverso
// del nombre en vivo) y el operador de su número si es uno solo; sus sentidos
// sueltos se juntan abajo con la regla de one-way-pairs. Quedan sin programa
// de la DTPR: solo su horario de servicio, como las de TRANSAPP_NEW_LINES. Uno
// con un nombre de otra forma, o cuyo código ya es de otra línea, queda sin
// línea y el sync sale con error para revisarlo.
const autoLines = new Map<string, { ref: string; directions: (0 | 1)[] }>();
for (const key of transappRows.keys()) {
  if (usedServices.has(key)) continue;
  const [name, suffix] = key.split(':') as [string, TransappDirection];
  const line = newLineOfService(name, suffix);
  if (!line || lines.some((known) => known.route.ref === line.ref)) continue;
  const spec = autoLines.get(line.ref) ?? autoLines.set(line.ref, { ref: line.ref, directions: [] }).get(line.ref)!;
  if (!spec.directions.includes(line.directionId)) spec.directions.push(line.directionId);
}
for (const spec of autoLines.values()) pushNewLine(spec);
// Sentidos sueltos que son la ida y el regreso de un mismo servicio (la 80 de
// Las Galaxias viene así en el GTFS: 80J a San Vicente, 80Q de vuelta…): un
// recorrido con los dos, con el código del par («80JQ», como lo nombra la
// DTPR). La regla está en scripts/lib/one-way-pairs.ts; cada sentido conserva
// su programa y su nombre en la fuente en vivo.
const pairedLines: string[] = [];
const oneWayLines = lines.filter((line) => line.source === 'transapp' && line.directions.length === 1);
const linePairs = pairOneWayDirections(
  oneWayLines.map((line) => ({
    ref: line.route.ref,
    directionId: line.directions[0].direction.directionId,
    operator: line.route.operator,
    colour: line.route.colour,
    path: line.directions[0].rawPath,
    line,
  })),
  new Set(lines.map((line) => line.route.ref)),
);
for (const pair of linePairs) {
  const outbound = pair.outbound.line;
  const inbound = pair.inbound.line;
  lines.splice(lines.indexOf(outbound), 1);
  lines.splice(lines.indexOf(inbound), 1);
  const directions = [...outbound.directions, ...inbound.directions];
  // Dos sentidos que la DTPR no tiene (los nombra su código, no un route_id):
  // el par se nombra por su código, como una línea nueva de dos sentidos.
  const newPair = outbound.route.sourceId === outbound.route.ref && inbound.route.sourceId === inbound.route.ref;
  lines.push({
    source: 'transapp',
    route: {
      ...outbound.route,
      ...(newPair ? { id: routeKey(pair.ref), sourceId: pair.ref } : {}),
      ref: pair.ref,
      network: routeNetwork(pair.ref),
      // Los dos nombres oficiales (route_long_name): el buscador encuentra el par por las cabeceras de cada uno.
      name: newPair ? lineName(directions) : `${outbound.route.name} / ${inbound.route.name}`,
    },
    directions,
  });
  pairedLines.push(`${pair.ref} (${outbound.route.ref} + ${inbound.route.ref}, ${(pair.sharedMeters / 1000).toFixed(1)} km por las mismas calles)`);
}
lines.sort((a, b) => byText(a.route.ref.toLowerCase(), b.route.ref.toLowerCase()));
const unusedServices = [...transappRows.keys()].filter((key) => !usedServices.has(key)).sort(byText);

// ---------------------------------------------------------------------------
// 6. Salidas: ventanas de Transapp con el programa de la DTPR
// ---------------------------------------------------------------------------

/** Si el programa no trae ese día, el más parecido que sí (sábado → hábil, domingo → sábado → hábil). */
const PROGRAM_FALLBACK_DAYS: readonly (readonly number[])[] = [
  [0, 1, 2, 3, 4, 5, 6],
  [1, 0, 2, 3, 4, 5, 6],
  [2, 0, 1, 3, 4, 5, 6],
  [3, 0, 1, 2, 4, 5, 6],
  [4, 0, 1, 2, 3, 5, 6],
  [5, 0, 1, 2, 3, 4, 6],
  [6, 5, 0, 1, 2, 3, 4],
];

const directionSchedules = new Map<string, RouteSchedule>();
const borrowedDays: string[] = [];
const routes: GeneratedBusRoute[] = [];

const directionsWithoutProgram: string[] = [];
for (const line of lines) {
  // Tramos con servicio: los viajes y, en los sentidos sin programa, el horario
  // de servicio de Transapp más la duración estimada del viaje.
  const spanDays: ScheduledTrip[][] = [[], [], [], [], [], [], []];
  for (const lineDirection of line.directions) {
    const { direction, rows, programKey, programLength } = lineDirection;
    const key = `${line.route.id}#${direction.directionId}`;
    const program = programKey ? dtprSchedules.get(programKey) : undefined;
    if (line.source === 'dtpr') {
      if (program) directionSchedules.set(key, program);
      program?.forEach((trips, day) => spanDays[day].push(...trips));
      continue;
    }
    const length = pathLength(lineDirection.rawPath);
    const ratio = program && programLength ? length / programLength : 1;
    const estimate = Math.round(length / programSpeedMPerMin);
    const schedule = emptySchedule();
    const windowsByDay: ServiceSpans = [[], [], [], [], [], [], []];
    for (let day = 0; day < 7; day++) {
      const row = rows.find((r) => r.dayType === DAY_TYPE_OF_DAY[day]);
      if (!row) continue;
      const windows = serviceWindows(row.schedule);
      windowsByDay[day] = windows;
      const fallback = program ? PROGRAM_FALLBACK_DAYS[day].find((d) => program[d].length > 0) : undefined;
      if (!program || fallback === undefined) {
        for (const [start, end] of windows) spanDays[day].push([start, end - start + estimate]);
        continue;
      }
      if (fallback !== day && (day === 0 || day === 5 || day === 6)) {
        borrowedDays.push(`${line.route.ref} ${direction.variant ?? direction.directionId} ${DAY_TYPE_OF_DAY[day]} con el programa del ${'LMXJVSD'[fallback]}`);
      }
      schedule[day] = synthesizeTrips(windows, hourlyProgram(program[fallback])!, ratio);
      spanDays[day].push(...schedule[day]);
    }
    if (schedule.some((day) => day.length > 0)) directionSchedules.set(key, schedule);
    else {
      directionsWithoutProgram.push(`${line.route.ref} ${direction.variant ?? direction.directionId}`);
      // Sin programa: la ficha dice a qué horas sale, sin inventarle salidas.
      direction.serviceWindows = windowsByDay;
    }
  }
  const route: GeneratedBusRoute = { ...line.route, directions: line.directions.map(({ direction }) => direction) };
  if (spanDays.some((trips) => trips.length > 0)) route.serviceSpans = serviceSpansFromTrips(spanDays);
  routes.push(route);
}

// ---------------------------------------------------------------------------
// 7. Pasadas por paradero: ventanas y frecuencia por hora
// ---------------------------------------------------------------------------

const stopFrequency = new Map<string, number[]>();
const stopWindows = new Map<string, StopServiceWindow[]>();
const stopById = new Map([...paraderos.values()].map((stop) => [stop.id, stop]));
let passes = 0;
for (const line of lines) {
  for (const { direction, rawPath } of line.directions) {
    const schedule = directionSchedules.get(`${line.route.id}#${direction.directionId}`);
    if (!schedule) continue;
    const stops = direction.stopIds.map((id) => stopById.get(id)!);
    const fractions = stopFractions(rawPath, stops.map((stop): LatLng => [stop.lat, stop.lng]));
    stops.forEach((stop, i) => {
      const counts = stopFrequency.get(stop.id) ?? new Array<number>(7 * 24).fill(0);
      const list = stopWindows.get(stop.id) ?? [];
      schedule.forEach((trips, day) => {
        const minutes = trips.map(([start, duration]) => start + Math.round(fractions[i] * duration));
        for (const minute of minutes) counts[day * 24 + (Math.floor(minute / 60) % 24)] += 1;
        passes += minutes.length;
        const window = serviceWindow(minutes);
        if (window) list.push([line.route.id, direction.headsign, day, ...window]);
      });
      if (counts.some((value) => value > 0)) stopFrequency.set(stop.id, counts);
      if (list.length > 0) stopWindows.set(stop.id, list);
    });
  }
}
for (const list of stopWindows.values()) list.sort(compareStopServiceWindows);

// ---------------------------------------------------------------------------
// 8. Archivos generados
// ---------------------------------------------------------------------------

const stops = [...paraderos.values()].sort((a, b) => byText(a.sourceId!, b.sourceId!));
const generatedAt = new Date().toISOString();
const publisher = cleanText(feedInfo?.feed_publisher_name) || null;
const feedVersion = cleanText(feedInfo?.feed_version) || null;
const versionDate = feedVersionDate(feedVersion ?? undefined);
const feedStartDate = formatGtfsDate(feedInfo?.feed_start_date) ?? calendarStart;
const feedEndDate = formatGtfsDate(feedInfo?.feed_end_date) ?? calendarEnd;
const transappLines = lines.filter((line) => line.source === 'transapp').length;
const scheduledRoutes = new Set([...directionSchedules.keys()].map((key) => key.slice(0, key.lastIndexOf('#'))));
const withoutProgram = routes.filter((route) => !scheduledRoutes.has(route.id)).map((route) => route.ref);

const source = {
  source: 'GTFS de Transapp (copia fija)',
  network: {
    copy: TRANSAPP_COPY,
    sha256: transappSha256,
    fetchedAt: transapp.fetchedAt,
    calendarStart: transapp.calendarStart,
    calendarEnd: transapp.calendarEnd,
  },
  program: {
    source: 'GTFS oficial DTPR',
    publisher,
    url,
    sha256: zip.sha256,
    feedVersion,
    feedStartDate,
    feedEndDate,
    fetchedAt: zip.fetchedAt,
  },
  generatedAt,
  routes: routes.length,
  stops: stops.length,
  /** Líneas enteras del GTFS de la DTPR (Transapp no las trae). */
  dtprRoutes: lines.filter((line) => line.source === 'dtpr').map((line) => line.route.ref),
  /** Líneas sin programa de la DTPR: solo horario de servicio, sin frecuencia. */
  withoutProgram,
  note:
    `Líneas, recorridos, paraderos y horario de servicio: GTFS que publica la app Transapp ` +
    `(red vigente desde el ${transapp.calendarStart}), copia del ${transapp.fetchedAt.slice(0, 10)}. ` +
    `Frecuencia: programa del GTFS oficial (${publisher ?? 'DTPR'}${versionDate ? `, versión del ${versionDate}` : ''}), ` +
    `que es de 2025; las líneas que no estaban en ese programa no tienen frecuencia. ` +
    `La 302 y la 304 (Coronel–Lota) siguen enteras del GTFS de la DTPR.`,
};

const sourceLine = `// Fuente: red de ${TRANSAPP_COPY} (GTFS de Transapp, ${transapp.calendarStart}..${transapp.calendarEnd}, sha256 ${transappSha256.slice(0, 16)}…)
// y programa de ${source.program.source} · ${feedVersion ?? 'sin feed_version'} · ${url}`;
const banner = (description: string) => `// AUTO-GENERATED by ${SCRIPT} on ${generatedAt}.
${sourceLine}
${description}
// Re-generate: \`npm run sync:gtfs\`.
`;

const stopsFile = `${banner(`// Paraderos (Paradero[]) — paired with gtfs-bus-routes.generated.ts.`)}
import type { Paradero } from '@/types/transport';

export const GTFS_CONCEPCION_SOURCE = ${JSON.stringify(source, null, 2)} as const;

export const GTFS_STOPS: Paradero[] = ${JSON.stringify(stops)};
`;

const routesFile = renderRoutesModule({
  banner: banner(`// Recorridos de micro con sus dos sentidos (directions) — chunk pesado que
// src/data/routes.ts carga en diferido al iniciar.
// serviceSpans: por día (0=lunes), tramos [inicio, fin] con algún viaje en
// curso; ver src/lib/operating-hours.ts. En las líneas sin programa, el
// horario de servicio de Transapp más la duración estimada del viaje.
// Trazados en formato compacto decodificado al cargar: ver scripts/lib/gtfs-encode.ts.`),
  routes,
});

const barrelFile = `// AUTO-GENERATED by ${SCRIPT} on ${generatedAt}.
// Barrel — re-exports from the split files. Prefer importing from
// gtfs-stops.generated.ts directly to avoid bundling the heavy bus-routes
// chunk into your module.

export { GTFS_STOPS, GTFS_CONCEPCION_SOURCE } from './gtfs-stops.generated';
export { GTFS_BUS_ROUTES } from './gtfs-bus-routes.generated';
`;

const totalEntries = Array.from(directionSchedules.values()).reduce(
  (acc, schedule) => acc + schedule.reduce((sum, day) => sum + day.length, 0),
  0,
);

const scheduleFile = renderScheduleModule({
  banner: banner(`// Salidas por día de la semana: las ventanas de Transapp con el intervalo
// y la duración del programa de la DTPR a esa hora. Cada viaje es
// [startMinutesFromMidnight, durationMinutes] (pueden pasar de 1440).
// 0=Monday, 1=Tuesday, ..., 6=Sunday.
// ROUTE_SCHEDULES junta ambos sentidos; ROUTE_DIRECTION_SCHEDULES los separa.
// Formato compacto decodificado al cargar: ver scripts/lib/gtfs-encode.ts.`),
  directionSchedules,
  meta: {
    generatedAt,
    routes: scheduledRoutes.size,
    directions: directionSchedules.size,
    totalEntries,
    droppedTrips,
  },
});

const frequencyBody = Array.from(stopFrequency.entries())
  .sort((a, b) => byText(a[0], b[0]))
  .map(([id, counts]) => {
    let last = counts.length - 1;
    while (last >= 0 && counts[last] === 0) last--;
    return `  ${JSON.stringify(id)}: [${counts.slice(0, last + 1).join(',')}]`;
  })
  .join(',\n');
const frequencyFile = `${banner(`// Hourly bus frequency at every paradero. Each entry is a flat 168-element
// array — \`arr[day * 24 + hour]\` is the number of buses scheduled to pass
// during that hour (trailing zeros trimmed). Day index: 0=Monday..6=Sunday.
// Pasada = salida + la parte de la duración del viaje hasta el paradero
// (por metros del trazado), módulo 24, en el día del servicio.`)}
export const STOP_FREQUENCY: Record<string, number[]> = {
${frequencyBody},
};

export const STOP_FREQUENCY_META = {
  generatedAt: ${JSON.stringify(generatedAt)},
  paraderos: ${stopFrequency.size},
  arrivals: ${passes},
} as const;
`;

const totalWindows = Array.from(stopWindows.values()).reduce((acc, list) => acc + list.length, 0);
const servicesFile = renderStopServicesModule({
  banner: banner(`// Compact programmed service windows by stop.
// Tuple: [routeId, headsign, day, firstMin, lastMin, medianHeadwayMin, count].
// Day index: 0=Monday..6=Sunday. Minutos de pasada (salida + la parte de la
// duración hasta el paradero) desde la medianoche del día de servicio.
// Formato compacto decodificado al cargar: ver scripts/lib/gtfs-encode.ts.`),
  windowsByStop: stopWindows,
  meta: {
    generatedAt,
    paraderos: stopWindows.size,
    windows: totalWindows,
    rawVisits: passes,
  },
});

// Mismas fuentes → archivos intactos (las marcas de tiempo no cuentan como
// cambio). Ojo: los sync OSM reescriben en cada corrida, así que el PR diario
// se abre o actualiza igual; esto solo evita ruido en los archivos GTFS.
const outputs = [
  { path: OUT.stops, content: stopsFile },
  { path: OUT.routes, content: routesFile },
  { path: OUT.barrel, content: barrelFile },
  { path: OUT.schedule, content: scheduleFile },
  { path: OUT.frequency, content: frequencyFile },
  { path: OUT.services, content: servicesFile },
];
const changedOutputs = writeGeneratedFiles(outputs);
const written = outputs.map(({ path, content }, i) => ({
  path,
  raw: Buffer.byteLength(content),
  gzip: gzipSync(content).length,
  changed: changedOutputs[i],
}));

// ---------------------------------------------------------------------------
// 9. Resumen
// ---------------------------------------------------------------------------

const kb = (bytes: number) => `${(bytes / 1024).toFixed(1)} KB`;
console.log(`\nRed: Transapp ${transapp.calendarStart}..${transapp.calendarEnd} · programa: DTPR ${feedVersion ?? '?'}`);
console.log(
  `  líneas: ${routes.length} (${transappLines} de Transapp, ${lines.length - transappLines} de la DTPR, ${nonBusRoutes} no-bus en la DTPR)`,
);
console.log(
  `  sentidos: ${routes.reduce((acc, r) => acc + r.directions.length, 0)} · de un solo sentido: ${
    routes.filter((r) => r.directions.length === 1).map((r) => r.ref).join(', ') || '—'
  }`,
);
console.log(`  líneas nuevas: ${TRANSAPP_NEW_LINES.map((line) => line.ref).join(', ')}`);
console.log(`  líneas nuevas de la app, sumadas solas: ${[...autoLines.keys()].join(', ') || '—'}`);
console.log(`  sentidos sueltos juntados en un recorrido: ${pairedLines.join(', ') || '—'}`);
console.log(`  sentidos sin programa de la DTPR (solo horario de servicio): ${directionsWithoutProgram.join(', ') || '—'}`);
console.log(`  paraderos: ${stops.length} (de ${transapp.stops.length} en Transapp y ${dtprStops.size} en la DTPR)`);
console.log(`  velocidad típica del programa: ${((programSpeedMPerMin * 60) / 1000).toFixed(1)} km/h`);
if (droppedDirections.length > 0) console.log(`  sentidos de la DTPR que Transapp ya no trae: ${droppedDirections.join(', ')}`);
if (borrowedDays.length > 0) {
  console.log('  días que el programa no trae y toman el de otro día:');
  for (const line of borrowedDays) console.log(`    ${line}`);
}
console.log(`  viajes de la DTPR descartados: ${droppedTrips}${tripsWithoutCalendar ? ` · ${tripsWithoutCalendar} sin calendario` : ''}`);
for (const [ref, reasons] of Array.from(droppedByRoute.entries()).sort((a, b) => byText(a[0], b[0]))) {
  console.log(`    ${ref}: ${Array.from(reasons.entries()).map(([reason, n]) => `${n} ${reason}`).join(', ')}`);
}
if (unusedServices.length > 0) {
  console.log(`  ! servicios de Transapp que ninguna línea usa (su nombre no tiene la forma de uno en vivo o su código ya es de otra línea): ${unusedServices.join(', ')}`);
}
if (farStops.length > 0) {
  console.log(`  ! paraderos a más de ${FAR_STOP_METERS} m del trazado de su sentido:`);
  for (const line of farStops) console.log(`    ${line}`);
}
console.log(`  paraderos con otro nombre en Transapp: ${renamedNames.length}`);
console.log(`  pasadas: ${passes.toLocaleString('en-US')} · ventanas por paradero: ${totalWindows.toLocaleString('en-US')}`);
console.log('Archivos:');
for (const file of written) {
  console.log(
    `  ${file.changed ? 'escrito ' : 'sin cambios'} ${file.path.slice(process.cwd().length + 1)} · ${kb(file.raw)} (${kb(file.gzip)} gzip)`,
  );
}
if (unusedServices.length > 0) process.exitCode = 1;
