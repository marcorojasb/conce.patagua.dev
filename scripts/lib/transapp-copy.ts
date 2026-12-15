// La copia del GTFS de la app (data/transapp/gtfs.json) al día, sin hacerlo a
// mano: el recolector guarda cada versión nueva que publica la app y la
// entrega por el binding del visor (`/api/app-gtfs`, worker/velocidad.ts). El
// sync diario (scripts/sync-transapp-gtfs.ts) la pasa a la forma de la copia
// con `copyFromExport` y `formatTransappCopy`, y solo la cambia si
// `reviewTransappCopy` no encuentra nada raro: que no desaparezcan de golpe
// servicios, días o paraderos, que cada recorrido tenga su trazado y paraderos
// conocidos, que los paraderos estén en la zona y que el calendario siga
// vigente. Si algo no cuadra, sigue la copia de antes y la corrida avisa.

import { decodePolyline, parseTransappCopy, type TransappCopy } from './transapp-gtfs.ts';

/** Lo que entrega `/api/app-gtfs` (worker/velocidad.ts, `AppGtfsBody`). */
export interface AppGtfsExport {
  v: 1;
  version: string;
  fetchedAt: string;
  calendar: Record<string, string>[];
  calendarDates: Record<string, string>[];
  routes: Array<{
    name: string;
    direction: string;
    dayType: string | null;
    headsign: string | null;
    shape: string | null;
    schedule: string | null;
    stops: string[];
    variant?: unknown;
  }>;
  stops: Array<{ code: string; name: string | null; lat: number; lon: number; wheelchair: string | null }>;
  shapes: Record<string, string>;
  /** Filas que la intermediaria dejó fuera porque no calzaban. */
  dropped?: number;
}

/** La copia tal como se guarda: el JSON que lee `parseTransappCopy`. */
export interface TransappCopyFile {
  v: 1;
  fetchedAt: string;
  calendar: Record<string, string>[];
  calendarDates: Record<string, string>[];
  routes: Array<{
    name: string;
    direction: string;
    dayType: string | null;
    headsign: string | null;
    shape: string | null;
    schedule: string | null;
    stops: string[];
  }>;
  stops: AppGtfsExport['stops'];
  shapes: Record<string, string>;
}

/**
 * Parte de los servicios (servicio y sentido), de los días de cada uno o de
 * los paraderos que puede faltar de una versión a la siguiente. Más que eso
 * de golpe es más probable un GTFS a medias que un cambio de red, y una
 * persona lo revisa.
 */
export const MAX_LOST_SHARE = 0.05;
/** Grados alrededor de los paraderos de la copia de antes donde puede haber uno nuevo (~30 km). */
export const AREA_MARGIN_DEG = 0.3;

const DAY_ORDER: Record<string, number> = { L: 0, S: 1, D: 2 };
const compareText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** El cuerpo de `/api/app-gtfs` en la forma de la copia: sin versión ni variante, recorridos por servicio, sentido y día. */
export function copyFromExport(body: AppGtfsExport): TransappCopyFile {
  const routes = body.routes.map(({ name, direction, dayType, headsign, shape, schedule, stops }) => ({
    name,
    direction,
    dayType,
    headsign,
    shape,
    schedule,
    stops: [...stops],
  }));
  routes.sort(
    (a, b) =>
      compareText(a.name, b.name) ||
      compareText(a.direction, b.direction) ||
      (DAY_ORDER[a.dayType ?? ''] ?? 9) - (DAY_ORDER[b.dayType ?? ''] ?? 9),
  );
  return {
    v: 1,
    fetchedAt: body.fetchedAt,
    calendar: body.calendar,
    calendarDates: body.calendarDates,
    routes,
    stops: body.stops.map(({ code, name, lat, lon, wheelchair }) => ({ code, name, lat, lon, wheelchair })),
    shapes: body.shapes,
  };
}

/** Un recorrido, un paradero y un trazado por línea: así un cambio de la app se lee en el diff del commit. */
export function formatTransappCopy(copy: TransappCopyFile): string {
  const j = (value: unknown) => JSON.stringify(value);
  const lines = [
    '{',
    `"v":${j(copy.v)},`,
    `"fetchedAt":${j(copy.fetchedAt)},`,
    `"calendar":${j(copy.calendar)},`,
    `"calendarDates":${j(copy.calendarDates)},`,
    '"routes":[',
    copy.routes.map(j).join(',\n'),
    '],',
    '"stops":[',
    copy.stops.map(j).join(',\n'),
    '],',
    '"shapes":{',
    Object.entries(copy.shapes)
      .map(([id, path]) => `${j(id)}:${j(path)}`)
      .join(',\n'),
    '}',
    '}',
  ];
  return `${lines.join('\n')}\n`;
}

export interface CopyReview {
  /** `unchanged`: la versión del recolector no es más nueva que la copia. */
  status: 'unchanged' | 'accepted' | 'rejected';
  /** Por qué no se cambia la copia (vacío si se acepta). */
  problems: string[];
  /** Servicios ("80T:I") que trae la versión nueva y la copia no. */
  addedServices: string[];
  /** Servicios que la copia tenía y la versión nueva no. */
  removedServices: string[];
  stopsBefore: number;
  stopsAfter: number;
  routesBefore: number;
  routesAfter: number;
}

const percent = (part: number, whole: number) => `${Math.round((part / Math.max(1, whole)) * 100)} %`;

/**
 * Revisa la versión nueva contra la copia de hoy. `today` es la fecha de
 * Chile (AAAA-MM-DD): un calendario que ya terminó no sirve.
 */
export function reviewTransappCopy(currentJson: unknown, next: AppGtfsExport, today: string): CopyReview {
  const current = parseTransappCopy(currentJson);
  const servicesOf = (copy: Pick<TransappCopy, 'routes'>) => new Set(copy.routes.map((r) => `${r.name}:${r.direction}`));
  const daysOf = (copy: Pick<TransappCopy, 'routes'>) => new Set(copy.routes.map((r) => `${r.name}:${r.direction}:${r.dayType}`));
  const before = servicesOf(current);
  const review: CopyReview = {
    status: 'rejected',
    problems: [],
    addedServices: [],
    removedServices: [],
    stopsBefore: current.stops.length,
    stopsAfter: next.stops.length,
    routesBefore: current.routes.length,
    routesAfter: next.routes.length,
  };
  if (!(Date.parse(next.fetchedAt) > Date.parse(current.fetchedAt))) {
    review.status = 'unchanged';
    return review;
  }
  const problems = review.problems;
  if ((next.dropped ?? 0) > 0) problems.push(`${next.dropped} filas no calzan con la forma de la copia y la intermediaria las dejó fuera`);

  let parsed: TransappCopy;
  try {
    parsed = parseTransappCopy(copyFromExport(next));
  } catch (error) {
    problems.push(error instanceof Error ? error.message : String(error));
    return review;
  }
  const after = servicesOf(parsed);
  review.addedServices = [...after].filter((s) => !before.has(s)).sort();
  review.removedServices = [...before].filter((s) => !after.has(s)).sort();

  const lostServices = review.removedServices.length;
  if (lostServices > before.size * MAX_LOST_SHARE) {
    problems.push(`faltan ${lostServices} de ${before.size} servicios (${percent(lostServices, before.size)}): ${review.removedServices.slice(0, 12).join(', ')}`);
  }
  const daysAfter = daysOf(parsed);
  const lostDays = [...daysOf(current)].filter((d) => !daysAfter.has(d) && after.has(d.split(':').slice(0, 2).join(':')));
  if (lostDays.length > current.routes.length * MAX_LOST_SHARE) {
    problems.push(`${lostDays.length} servicios pierden un tipo de día: ${lostDays.slice(0, 12).join(', ')}`);
  }
  const stopCodes = new Set(parsed.stops.map((s) => s.code));
  const lostStops = current.stops.filter((s) => !stopCodes.has(s.code)).length;
  if (lostStops > current.stops.length * MAX_LOST_SHARE) {
    problems.push(`faltan ${lostStops} de ${current.stops.length} paraderos (${percent(lostStops, current.stops.length)})`);
  }

  const noShape: string[] = [];
  const shortRoute: string[] = [];
  const unknownStop: string[] = [];
  const usedStops = new Set<string>();
  for (const route of parsed.routes) {
    const label = `${route.name}:${route.direction}:${route.dayType}`;
    const path = parsed.shapes[route.shape];
    let points = 0;
    try {
      points = path ? decodePolyline(path).length : 0;
    } catch {
      points = 0;
    }
    if (points < 2) noShape.push(label);
    if (route.stops.length < 2) shortRoute.push(label);
    if (route.stops.some((code) => !stopCodes.has(code))) unknownStop.push(label);
    for (const code of route.stops) usedStops.add(code);
  }
  if (noShape.length > 0) problems.push(`${noShape.length} recorridos sin trazado: ${noShape.slice(0, 12).join(', ')}`);
  if (shortRoute.length > 0) problems.push(`${shortRoute.length} recorridos con menos de 2 paraderos: ${shortRoute.slice(0, 12).join(', ')}`);
  if (unknownStop.length > 0) problems.push(`${unknownStop.length} recorridos con paraderos que la lista no trae: ${unknownStop.slice(0, 12).join(', ')}`);

  const lats = current.stops.map((s) => s.lat);
  const lons = current.stops.map((s) => s.lon);
  const [south, north] = [Math.min(...lats) - AREA_MARGIN_DEG, Math.max(...lats) + AREA_MARGIN_DEG];
  const [west, east] = [Math.min(...lons) - AREA_MARGIN_DEG, Math.max(...lons) + AREA_MARGIN_DEG];
  const away = parsed.stops.filter((s) => usedStops.has(s.code) && (s.lat < south || s.lat > north || s.lon < west || s.lon > east));
  if (away.length > 0) problems.push(`${away.length} paraderos fuera de la zona: ${away.slice(0, 8).map((s) => s.code).join(', ')}`);

  if (parsed.calendarEnd < today) problems.push(`el calendario terminó el ${parsed.calendarEnd}`);

  review.status = problems.length === 0 ? 'accepted' : 'rejected';
  return review;
}
