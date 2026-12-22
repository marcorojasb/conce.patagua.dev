// Lo que no anda como lo común a esta hora (src/realtime/anomalies.ts) llevado
// a las líneas y paraderos del visor. Puro: las líneas entran como argumento.
//
// Un taco fuera de lo común es un trecho entre dos paraderos, con las líneas
// que pasan por todo él; se dibuja sobre el recorrido de una de ellas, cortado
// donde caen sus dos puntas (cutBetween, como los desvíos). Qué tacos se ven
// depende de lo que se mira, como los desvíos (DetourView): con la ficha de
// avisos o la capa de velocidad, todos; con la de una línea, los de esa línea
// (y ese sentido, si hay uno elegido); con la de un paradero, los que pasan
// por él.
//
// Una línea que no pasa o que suele tener GPS y no tiene es un sentido de una
// línea del visor. Los buses con acceso universal de la 201, que la fuente
// sigue aparte, no se dicen: son parte de la 201 y no dicen nada de sus demás
// buses.

import { chileDate, chileWallTime } from '@/lib/chile-time';
import { cutBetween, type DetourView } from '@/lib/detour-map';
import { directionCode } from '@/lib/route-labels';
import { stopCorner } from '@/lib/stop-name';
import { sameStreetName } from '@/lib/streets-along';
import type { Anomalies, LineAnomalyKind } from '@/realtime/anomalies';
import type { LatLngTuple, Route, RouteDirection } from '@/types/transport';

const STOP_PREFIX = 'gtfs-stop-';

/** Un sentido de una línea del visor que pasa por todo el trecho. */
export interface TacoLine {
  routeId: string;
  directionId: 0 | 1;
  /** Código del sentido ("14U"), como lo muestra la micro. */
  code: string;
  color: string;
}

/** Un trecho con un taco fuera de lo común, en paraderos y líneas del visor. */
export interface Taco {
  /** «<paradero>><paradero>» (stop_id del GTFS de las dos puntas). */
  id: string;
  /** Paraderos del visor (`gtfs-stop-…`) del trecho, en orden, con las dos puntas. */
  stopIds: string[];
  fromStopId: string;
  toStopId: string;
  meters: number;
  kmh: number;
  typicalKmh: number;
  /** En el tramo con más: micros más lentas que lo común y cuántas lo recorrieron. */
  micros: number;
  of: number;
  /** Desde cuándo (ms). */
  since: number;
  lines: TacoLine[];
  /** Días de su tipo que respaldan lo normal con que se juzgó; null si no se sabe. */
  days: number | null;
  /**
   * Días anteriores de su tipo en que alguno de sus tramos ya tuvo un taco a
   * esta hora: el mediodía de cada uno (ms), el más reciente primero; vacío si
   * es la primera vez en dos semanas.
   */
  repeats: number[];
}

/** Un sentido de una línea del visor que no anda como lo común a esta hora. */
export interface LineAnomaly {
  /** «<tipo>:<routeId>#<sentido>». */
  id: string;
  kind: LineAnomalyKind;
  routeId: string;
  directionId: 0 | 1;
  code: string;
  color: string;
  /** Destino del sentido («Leonera»), si lo tiene. */
  destination?: string;
  since: number;
  /** Micros con GPS que suele tener a esta hora y las que tiene ahora. */
  expectedMicros: number;
  gpsNow: number;
  /** Solo `no-pasa`: minutos sin pasar por la mitad de su recorrido y su intervalo común. */
  minutes: number | null;
  typicalMinutes: number | null;
  /** Días de su tipo que respaldan lo normal con que se juzgó; null si no se sabe. */
  days: number | null;
}

export interface ResolvedAnomalies {
  at: number;
  /** La fuente no está mandando el GPS de la mayoría de las líneas que suelen tenerlo. */
  outage: boolean;
  tacos: Taco[];
  lines: LineAnomaly[];
}

export const NO_ANOMALIES: ResolvedAnomalies = { at: 0, outage: false, tacos: [], lines: [] };

/** Las fechas en que se repite, de días antes del de la evaluación: el mediodía de Chile de cada una, la más reciente primero. */
function tacoRepeatDays(dates: readonly string[], at: number): number[] {
  const today = chileDate(new Date(at));
  return [...new Set(dates)]
    .filter((d) => d < today)
    .sort()
    .reverse()
    .map((d) => chileWallTime(d, 12 * 60).getTime());
}

/** Los paraderos del trecho en orden: las puntas de sus tramos, sin repetir (un tramo de menos de 5 m no viene). */
function trechoStops(segments: readonly string[]): string[] {
  const out: string[] = [];
  for (const segment of segments) {
    const [from, to] = segment.split('>');
    if (out[out.length - 1] !== from) out.push(from);
    out.push(to);
  }
  return out.map((id) => STOP_PREFIX + id);
}

/** Si el sentido pasa por `from` y después por `to`. */
function passes(direction: RouteDirection, from: string, to: string): boolean {
  const i = direction.stops.findIndex((s) => s.id === from);
  return i >= 0 && direction.stops.findIndex((s, j) => j > i && s.id === to) > i;
}

/**
 * Lo que el visor puede mostrar: tacos con al menos un sentido de sus líneas
 * que pase por sus dos puntas, y sentidos de líneas que existen. Los tacos que
 * más minutos le suman a quien va en una de sus micros van primero (con los
 * de la tarde del 11-12-2026, un trecho de 1,4 km a 4 km/h suma 19 min y uno
 * de 160 m a 2 km/h, 3: lo lento respecto de lo común ponía primero al
 * segundo); las líneas que no pasan, las que llevan más rato primero.
 */
export function resolveAnomalies(anomalies: Anomalies, routes: readonly Route[]): ResolvedAnomalies {
  if (anomalies.at <= 0) return NO_ANOMALIES;
  const byCode = new Map(routes.map((r) => [r.code, r] as const));
  const tacos: Taco[] = [];
  const seenTacos = new Set<string>();
  for (const item of anomalies.tacos) {
    const id = `${item.from}>${item.to}`;
    if (seenTacos.has(id)) continue;
    const fromStopId = STOP_PREFIX + item.from;
    const toStopId = STOP_PREFIX + item.to;
    const lines: TacoLine[] = [];
    for (const code of item.routes) {
      const route = byCode.get(code);
      for (const direction of route?.directions ?? []) {
        if (!passes(direction, fromStopId, toStopId)) continue;
        if (lines.some((l) => l.routeId === route!.id && l.directionId === direction.directionId)) continue;
        lines.push({ routeId: route!.id, directionId: direction.directionId, code: directionCode(route!, direction.directionId), color: route!.color });
      }
    }
    if (lines.length === 0) continue;
    seenTacos.add(id);
    tacos.push({
      id,
      stopIds: trechoStops(item.segments),
      fromStopId,
      toStopId,
      meters: item.meters,
      kmh: item.kmh,
      typicalKmh: item.typicalKmh,
      micros: item.micros,
      of: item.of,
      since: item.since,
      lines,
      days: item.days,
      repeats: tacoRepeatDays(item.repeats, anomalies.at),
    });
  }
  tacos.sort((a, b) => tacoExtraMinutes(b) - tacoExtraMinutes(a) || a.kmh / a.typicalKmh - b.kmh / b.typicalKmh || (a.id < b.id ? -1 : 1));

  const lines: LineAnomaly[] = [];
  const seenLines = new Set<string>();
  for (const item of anomalies.lines) {
    if (item.universal) continue;
    const route = byCode.get(item.route);
    const direction = route?.directions?.find((d) => d.directionId === item.directionId);
    if (!route || !direction) continue;
    const id = `${item.kind}:${route.id}#${item.directionId}`;
    if (seenLines.has(id)) continue;
    seenLines.add(id);
    lines.push({
      id,
      kind: item.kind,
      routeId: route.id,
      directionId: item.directionId,
      code: directionCode(route, item.directionId),
      color: route.color,
      ...(direction.destination ? { destination: direction.destination } : {}),
      since: item.since,
      expectedMicros: item.expectedMicros,
      gpsNow: item.gpsNow,
      minutes: item.minutes,
      typicalMinutes: item.typicalMinutes,
      days: item.days,
    });
  }
  lines.sort((a, b) => (b.minutes ?? 0) - (a.minutes ?? 0) || a.since - b.since || (a.id < b.id ? -1 : 1));
  return { at: anomalies.at, outage: anomalies.outage, tacos, lines };
}

const shows = (view: DetourView, taco: Taco): boolean =>
  view.kind === 'all'
    ? true
    : view.kind === 'route'
      ? taco.lines.some((l) => l.routeId === view.routeId && (view.directionId == null || l.directionId === view.directionId))
      : taco.stopIds.includes(view.stopId);

/** Los tacos de lo que se está mirando. */
export function tacosFor(tacos: readonly Taco[], view: DetourView): Taco[] {
  return tacos.filter((taco) => shows(view, taco));
}

export interface TacoDrawing {
  id: string;
  /** El trecho sobre el recorrido, de punta a punta. */
  path: LatLngTuple[];
}

/**
 * Los tacos dibujados para lo que se mira: en la ficha de una línea, sobre el
 * recorrido de esa línea (el que dibuja el mapa); si no, sobre el de su
 * primera línea. Uno cuyas puntas no están en el visor no se dibuja.
 */
export function tacoDrawings(tacos: readonly Taco[], routes: readonly Route[], view: DetourView): TacoDrawing[] {
  const byId = new Map(routes.map((r) => [r.id, r] as const));
  const out: TacoDrawing[] = [];
  for (const taco of tacosFor(tacos, view)) {
    const own =
      view.kind === 'route'
        ? taco.lines.find((l) => l.routeId === view.routeId && (view.directionId == null || l.directionId === view.directionId))
        : undefined;
    const line = own ?? taco.lines[0];
    const direction = byId.get(line.routeId)?.directions?.find((d) => d.directionId === line.directionId);
    const from = direction?.stops.find((s) => s.id === taco.fromStopId);
    const to = direction?.stops.find((s) => s.id === taco.toStopId);
    if (!direction || !from || !to) continue;
    const path = cutBetween(direction.path, [from.lat, from.lng], [to.lat, to.lng]);
    if (path.length >= 2) out.push({ id: taco.id, path });
  }
  return out;
}

/** Las líneas que no pasan de lo que se mira: con la ficha de una línea, sus sentidos; con la de un paradero, las que pasan por él. */
export function noPassFor(lines: readonly LineAnomaly[], view: DetourView, routes: readonly Route[]): LineAnomaly[] {
  const noPass = lines.filter((l) => l.kind === 'no-pasa');
  if (view.kind === 'all') return noPass;
  if (view.kind === 'route') return noPass.filter((l) => l.routeId === view.routeId && (view.directionId == null || l.directionId === view.directionId));
  const byId = new Map(routes.map((r) => [r.id, r] as const));
  return noPass.filter((l) =>
    byId
      .get(l.routeId)
      ?.directions?.find((d) => d.directionId === l.directionId)
      ?.stops.some((s) => s.id === view.stopId),
  );
}

/** «7 km/h»: los km/h enteros, al menos 1. */
export const kmhLabel = (kmh: number): string => `${Math.max(1, Math.round(kmh))} km/h`;

/** «7 km/h, lo común 19»: la velocidad de ahora en el trecho y la común a esta hora. */
export function tacoSpeedLabel(taco: Pick<Taco, 'kmh' | 'typicalKmh'>): string {
  return `${kmhLabel(taco.kmh)}, lo común ${Math.max(1, Math.round(taco.typicalKmh))}`;
}

/** Minutos de más que toma recorrer el trecho ahora que a la velocidad común (sin redondear): lo que pierde quien va en una de sus micros. */
export function tacoExtraMinutes(taco: Pick<Taco, 'meters' | 'kmh' | 'typicalKmh'>): number {
  const minutesAt = (kmh: number) => (taco.meters * 60) / (Math.max(kmh, 0.1) * 1000);
  return minutesAt(taco.kmh) - minutesAt(taco.typicalKmh);
}

/** Lo que toma recorrer el trecho a la velocidad de ahora y a la común, en segundos y con los km/h que dice el visor. */
export function tacoSeconds(taco: Pick<Taco, 'meters' | 'kmh' | 'typicalKmh'>): { now: number; usual: number } {
  const secondsAt = (kmh: number) => (taco.meters * 3.6) / Math.max(1, Math.round(kmh));
  return { now: secondsAt(taco.kmh), usual: secondsAt(taco.typicalKmh) };
}

/** Lo mismo en minutos enteros (al menos 1). */
export function tacoMinutes(taco: Pick<Taco, 'meters' | 'kmh' | 'typicalKmh'>): { now: number; usual: number } {
  const { now, usual } = tacoSeconds(taco);
  const minutes = (seconds: number) => Math.max(1, Math.round(seconds / 60));
  return { now: minutes(now), usual: minutes(usual) };
}

/** «21 min» y «1 min»; si en minutos enteros da lo mismo (un trecho corto), «45 s» y «15 s», de 5 en 5. */
export function tacoTimeLabels(taco: Pick<Taco, 'meters' | 'kmh' | 'typicalKmh'>): { now: string; usual: string } {
  const minutes = tacoMinutes(taco);
  if (minutes.now > minutes.usual) return { now: `${minutes.now} min`, usual: `${minutes.usual} min` };
  const seconds = tacoSeconds(taco);
  const label = (value: number) => `${Math.max(5, Math.round(value / 5) * 5)} s`;
  return { now: label(seconds.now), usual: label(seconds.usual) };
}

/** «21 min en vez de 1»; null si en minutos enteros da lo mismo. */
export function tacoMinutesLabel(taco: Pick<Taco, 'meters' | 'kmh' | 'typicalKmh'>): string | null {
  const { now, usual } = tacoMinutes(taco);
  return now > usual ? `${now} min en vez de ${usual}` : null;
}

/** Dónde está un trecho según los nombres de sus paraderos: la calle por donde va y las que cruza en sus dos puntas. */
export interface TrechoPlace {
  street: string;
  from: string;
  to: string;
}

/** El lado de la calle al final del nombre de un paradero («Edyce Oriente»): sobra para nombrar la calle que cruza. */
const SIDE = /\s+(?:Norte|Sur|Oriente|Poniente)$/;
const crossName = (cross: string): string => {
  const bare = cross.replace(SIDE, '');
  return /\p{L}/u.test(bare) ? bare : cross;
};

/** Si el nombre de un paradero nombra la calle: una de las dos de su esquina o, si no es de esquina, el nombre entero (con su lado). */
function names(name: string, street: string): boolean {
  const corner = stopCorner(name);
  return corner ? sameStreetName(street, corner.street) || sameStreetName(street, corner.cross) : sameStreetName(street, name);
}

/**
 * La calle del trecho y las que cruza en sus puntas, cuando los nombres de sus
 * paraderos lo dicen: los de las dos puntas son esquinas de una misma calle
 * («Gran Bretaña esq. Edyce Oriente» … «Gran Bretaña esq. Bb Oriente») y la
 * nombran al menos dos tercios de sus paraderos. Null si no: el trecho dobla,
 * una punta no es esquina o la fuente escribe la calle de otra forma en cada
 * punta («Autopista Concepción» y «Autopista Concep Talcahuano»).
 */
export function trechoPlace(stopNames: readonly string[]): TrechoPlace | null {
  if (stopNames.length < 2) return null;
  const first = stopCorner(stopNames[0]);
  const last = stopCorner(stopNames[stopNames.length - 1]);
  if (!first || !last) return null;
  // El nombre dice primero la calle del paradero y después la que cruza, pero no siempre.
  for (const [street, fromCross] of [
    [first.street, first.cross],
    [first.cross, first.street],
  ]) {
    const toCross = sameStreetName(street, last.street) ? last.cross : sameStreetName(street, last.cross) ? last.street : null;
    if (toCross == null) continue;
    if (stopNames.filter((name) => names(name, street)).length * 3 < stopNames.length * 2) continue;
    const from = crossName(fromCross);
    const to = crossName(toCross);
    if (sameStreetName(from, to)) return null;
    return { street, from, to };
  }
  return null;
}

/** «Gran Bretaña, de Edyce a Bb» si los nombres de sus paraderos lo dicen; si no, «entre <primer paradero> y <último>». */
export function trechoLabel(stopNames: readonly string[]): string {
  const place = trechoPlace(stopNames);
  return place ? `${place.street}, de ${place.from} a ${place.to}` : `entre ${stopNames[0]} y ${stopNames[stopNames.length - 1]}`;
}

/** El lugar en pocas palabras, para nombrar varios: la calle del trecho; si no, la del primer paradero o su nombre. */
export function trechoShortName(stopNames: readonly string[]): string {
  return trechoPlace(stopNames)?.street ?? stopCorner(stopNames[0])?.street ?? stopNames[0];
}

/** El nombre de un paradero del visor (`gtfs-stop-…`): lo pone quien llama, para que esto siga puro. */
export type StopNameOf = (stopId: string) => string;

const joinNames = (items: readonly string[]) => (items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} y ${items[items.length - 1]}`);

/**
 * Varios tacos en pocas palabras, en el orden en que vienen: «Gran Bretaña,
 * Instituto Forestal y 8 más». Hasta tres lugares se nombran todos.
 */
export function tacosLead(tacos: readonly Pick<Taco, 'stopIds'>[], nameOf: StopNameOf): string {
  const placeOf = (taco: Pick<Taco, 'stopIds'>) => trechoShortName(taco.stopIds.map(nameOf));
  const places = [...new Set(tacos.map(placeOf))];
  if (places.length <= 3) return joinNames(places);
  const shown = places.slice(0, 2);
  return `${shown.join(', ')} y ${tacos.filter((t) => !shown.includes(placeOf(t))).length} más`;
}

/** Un taco sobre la lista de paraderos de un sentido: del paradero `from` al `to` (posiciones en la lista). */
export interface TacoSpan {
  taco: Taco;
  from: number;
  to: number;
}

/**
 * Los tacos por donde pasan las micros de la línea `routeId` en el sentido
 * `direction`, con dónde caen en su lista de paraderos, en el orden del
 * recorrido. Uno de otro sentido o con una punta fuera de la lista no va.
 */
export function tacoSpans(tacos: readonly Taco[], routeId: string, direction: Pick<RouteDirection, 'directionId' | 'stops'>): TacoSpan[] {
  const stops = direction.stops;
  const spans: TacoSpan[] = [];
  for (const taco of tacos) {
    if (!taco.lines.some((l) => l.routeId === routeId && l.directionId === direction.directionId)) continue;
    const from = stops.findIndex((s) => s.id === taco.fromStopId);
    const to = stops.findIndex((s, i) => i > from && s.id === taco.toStopId);
    if (from >= 0 && to > from) spans.push({ taco, from, to });
  }
  return spans.sort((a, b) => a.from - b.from);
}

/**
 * Los tacos que cruza, aunque sea en parte, una micro de la línea `routeId`
 * en el sentido `direction` entre los paraderos `boardId` y `alightId`, en el
 * orden en que los cruza. Uno de otro sentido o fuera del tramo no cuenta.
 */
export function tacosOnLeg(
  tacos: readonly Taco[],
  routeId: string,
  direction: Pick<RouteDirection, 'directionId' | 'stops'>,
  boardId: string,
  alightId: string,
): Taco[] {
  const stops = direction.stops;
  const board = stops.findIndex((s) => s.id === boardId);
  const alight = stops.findIndex((s, i) => i > board && s.id === alightId);
  if (board < 0 || alight < 0) return [];
  return tacoSpans(tacos, routeId, direction)
    .filter((span) => span.from < alight && span.to > board)
    .map((span) => span.taco);
}

/** «Lo muestran 5 de las 6 micros que pasaron.»; null si no se sabe cuántas. */
export function tacoMicrosLabel(taco: Pick<Taco, 'micros' | 'of'>): string | null {
  if (taco.micros <= 0 || taco.of <= 0) return null;
  if (taco.micros >= taco.of) return `Lo muestran las ${taco.of} micros que pasaron.`;
  return `Lo muestran ${taco.micros} de las ${taco.of} micros que pasaron.`;
}

/**
 * Con tan pocos días de su tipo, lo normal con que se juzgó todavía es poca
 * muestra: se dice, en vez de callar (los detectores hablan desde el primer
 * día de su tipo). Sin el dato, nada.
 */
export const FEW_NORMAL_DAYS = 2;
export const FEW_DAYS_LABEL = 'pocos días medidos';

/** Si lo normal con que se juzgó tiene pocos días de su tipo. */
export const fewDays = (item: { days: number | null }): boolean => item.days != null && item.days <= FEW_NORMAL_DAYS;

/** «no pasa hace 38 min · suele pasar cada 9», con «· pocos días medidos» si lo normal tiene pocos días. */
export function noPassDetail(line: Pick<LineAnomaly, 'minutes' | 'typicalMinutes' | 'days'>): string {
  return fewDays(line) ? `${noPassLabel(line)} · ${FEW_DAYS_LABEL}` : noPassLabel(line);
}

/** «no pasa hace 35 min»: solo cuánto lleva sin pasar (donde cada cuánto suele pasar ya va al lado). */
export const noPassGapLabel = (line: Pick<LineAnomaly, 'minutes'>): string => `no pasa hace ${line.minutes ?? 0} min`;

/** «no pasa hace 35 min · suele pasar cada 8»; sin intervalo común, solo lo primero. */
export function noPassLabel(line: Pick<LineAnomaly, 'minutes' | 'typicalMinutes'>): string {
  const gap = noPassGapLabel(line);
  return line.typicalMinutes == null ? gap : `${gap} · suele pasar cada ${Math.max(1, Math.round(line.typicalMinutes))}`;
}

/** Clave de un sentido del visor, «routeId#directionId», como la de los desvíos de un paradero. */
export const directionKeyOf = (line: Pick<LineAnomaly, 'routeId' | 'directionId'>): string => `${line.routeId}#${line.directionId}`;

/** Las líneas que no pasan por sentido del visor («routeId#directionId»). */
export function noPassByDirection(lines: readonly LineAnomaly[]): Map<string, LineAnomaly> {
  return new Map(lines.filter((l) => l.kind === 'no-pasa').map((l) => [directionKeyOf(l), l] as const));
}

/** «Taco fuera de lo común» o «3 tacos fuera de lo común». */
export const tacosTitle = (count: number): string => (count === 1 ? 'Taco fuera de lo común' : `${count} tacos fuera de lo común`);

/** «Una línea no pasa» o «3 líneas no pasan», contando las líneas (un sentido o los dos). */
export function noPassTitle(lines: readonly Pick<LineAnomaly, 'routeId'>[]): string {
  const count = new Set(lines.map((l) => l.routeId)).size;
  return count === 1 ? 'Una línea no pasa' : `${count} líneas no pasan`;
}

export const OUTAGE_TITLE = 'Sin GPS en la mayoría de las líneas';

/** Cada cosa que el chip de avisos del mapa cuenta (o que se quita del mapa): un taco, una línea que no pasa, la fuente sin GPS. */
export function anomalyNoticeIds(anomalies: ResolvedAnomalies): string[] {
  return [
    ...(anomalies.outage ? [OUTAGE_ID] : []),
    ...anomalies.tacos.map((t) => `${TACO_PREFIX}${t.id}`),
    ...anomalies.lines.filter((l) => l.kind === 'no-pasa').map((l) => l.id),
  ];
}

export const OUTAGE_ID = 'outage';
const TACO_PREFIX = 'taco:';

/** Los avisos del chip de lo que no anda como lo común: los tacos, las líneas que no pasan y la fuente sin GPS. */
export type AnomalyGroup = 'tacos' | 'no-pasa' | typeof OUTAGE_ID;
const ANOMALY_GROUPS: ReadonlySet<string> = new Set<AnomalyGroup>(['tacos', 'no-pasa', OUTAGE_ID]);

/** Si un aviso del chip (lo que da anomalyGroup) es de lo que no anda como lo común. */
export const isAnomalyGroup = (group: string): group is AnomalyGroup => ANOMALY_GROUPS.has(group);

/** El aviso del chip al que va cada cosa: todos los tacos son uno, y todas las líneas que no pasan otro; null si no es de aquí. */
export function anomalyGroup(id: string): AnomalyGroup | null {
  if (id === OUTAGE_ID) return OUTAGE_ID;
  if (id.startsWith(TACO_PREFIX)) return 'tacos';
  if (id.startsWith('no-pasa:')) return 'no-pasa';
  return null;
}

/** El título de un aviso del chip: «Taco fuera de lo común», «2 líneas no pasan»… */
export function anomalyTitle(group: AnomalyGroup, anomalies: ResolvedAnomalies): string {
  if (group === 'tacos') return tacosTitle(anomalies.tacos.length);
  if (group === 'no-pasa') return noPassTitle(anomalies.lines.filter((l) => l.kind === 'no-pasa'));
  return OUTAGE_TITLE;
}

const ALL: DetourView = { kind: 'all' };

/** Qué tacos dibuja el mapa: con la capa de velocidad, todos; si no, los de lo que se mira, como los desvíos. */
export function tacoView(detourView: DetourView | null, speeds: boolean): DetourView | null {
  return speeds ? ALL : detourView;
}
