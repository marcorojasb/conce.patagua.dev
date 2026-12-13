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

import { cutBetween, type DetourView } from '@/lib/detour-map';
import { directionCode } from '@/lib/route-labels';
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
 * que pase por sus dos puntas, y sentidos de líneas que existen. Los tacos más
 * lentos respecto de lo común van primero; las líneas que no pasan, las que
 * llevan más rato primero.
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
    });
  }
  tacos.sort((a, b) => a.kmh / a.typicalKmh - b.kmh / b.typicalKmh || b.meters - a.meters || (a.id < b.id ? -1 : 1));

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

/** El aviso del chip al que va cada cosa: todos los tacos son uno, y todas las líneas que no pasan otro; null si no es de aquí. */
export function anomalyGroup(id: string): 'tacos' | 'no-pasa' | typeof OUTAGE_ID | null {
  if (id === OUTAGE_ID) return OUTAGE_ID;
  if (id.startsWith(TACO_PREFIX)) return 'tacos';
  if (id.startsWith('no-pasa:')) return 'no-pasa';
  return null;
}

/** El título de un aviso del chip: «Taco fuera de lo común», «2 líneas no pasan»… */
export function anomalyTitle(group: NonNullable<ReturnType<typeof anomalyGroup>>, anomalies: ResolvedAnomalies): string {
  if (group === 'tacos') return tacosTitle(anomalies.tacos.length);
  if (group === 'no-pasa') return noPassTitle(anomalies.lines.filter((l) => l.kind === 'no-pasa'));
  return OUTAGE_TITLE;
}

const ALL: DetourView = { kind: 'all' };

/** Qué tacos dibuja el mapa: con la capa de velocidad, todos; si no, los de lo que se mira, como los desvíos. */
export function tacoView(detourView: DetourView | null, speeds: boolean): DetourView | null {
  return speeds ? ALL : detourView;
}
