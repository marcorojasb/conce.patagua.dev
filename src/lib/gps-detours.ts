// Desvíos que ve el GPS (src/realtime/gps-detours.ts) llevados a las líneas y
// paraderos del visor. Puro: las líneas, la hora y los avisos curados entran
// como argumentos.
//
// Cada desvío es un tramo: los paraderos por donde no pasan, el último por
// donde pasan antes de dejar el recorrido y el primero al volver, sus líneas
// y, si el recolector lo pudo ajustar a las calles, por dónde van. Lo arma el
// recolector juntando las líneas de cada paradero; uno que terminó (las micros
// volvieron a pasar) se muestra una hora más. Si a esta hora es lo de
// siempre según lo normal por hora y tipo de día del recolector («lo de
// siempre los días hábiles de 07:00 a 09:00»), no es novedad: el chip del mapa
// no lo cuenta, aunque se sigue dibujando y las fichas lo siguen mostrando.
// Mientras el recolector no tenga días suficientes de esa hora, manda «se
// repite»: si sus paraderos ya tuvieron aviso otros días a la misma hora.
//
// Los avisos curados (src/data/service-notices.ts) mandan: traen motivo,
// calles y fuentes. Un sentido que ya tiene aviso curado vigente no repite el
// desvío del GPS, y un tramo con todas sus líneas en avisos curados no sale.

import { GTFS_STOPS } from '@/data/gtfs-stops';
import { SERVICE_NOTICES, type ServiceNotice } from '@/data/service-notices';
import { decodePolyline } from '@/lib/bus-speeds';
import { directionCode } from '@/lib/route-labels';
import { clockLabel, dayLabel, directionDetour } from '@/lib/service-notices';
import type { GpsDetourHabitItem, GpsDetourSectionItem } from '@/realtime/gps-detours';
import type { LatLngTuple, Route } from '@/types/transport';

/** Cuánto se muestra un desvío que terminó (el recolector lo deja en la lista lo mismo). */
export const GPS_ENDED_KEEP_MS = 60 * 60_000;

/** Un sentido de una línea del visor en un desvío. */
export interface GpsDetour {
  sectionId: string;
  routeId: string;
  directionId: 0 | 1;
  /** Código del sentido ("14U"), como lo muestra la micro. */
  code: string;
  color: string;
  /** Paraderos del visor (`gtfs-stop-…`) de este sentido por donde no pasa, en orden. */
  stopIds: string[];
  /** Último paradero de este sentido por donde pasa antes de dejar el recorrido y primero al volver. */
  fromStopId: string | null;
  toStopId: string | null;
  micros: number;
  /** Desde cuándo lo ve el GPS (ms). */
  since: number;
  /** Cuándo volvió a pasar (ms); null mientras sigue. */
  endedAt: number | null;
}

/** Por dónde van las micros de unos sentidos del tramo, por las calles. */
export interface GpsDetourPath {
  lines: { routeId: string; directionId: 0 | 1 }[];
  points: LatLngTuple[];
}

/** Un desvío: un tramo por donde las micros de una o más líneas no están pasando. */
export interface GpsDetourSection {
  id: string;
  /** calle: dejaron de pasar las micros de varias líneas; linea: cambió una línea. */
  kind: 'calle' | 'linea';
  /** Paraderos del visor por donde no pasan, en orden. */
  stopIds: string[];
  fromStopId: string | null;
  toStopId: string | null;
  lines: GpsDetour[];
  micros: number;
  since: number;
  /** Cuándo dio el aviso el recolector (ms). */
  detectedAt: number;
  endedAt: number | null;
  /** Por dónde van, solo con los sentidos que quedan en el tramo; vacío si el recolector no lo pudo ajustar. */
  paths: GpsDetourPath[];
  /**
   * Los días anteriores en que estos paraderos también tuvieron aviso a la
   * misma hora (ms, el más reciente primero): lo que se repite, como una calle
   * de las mañanas, no es novedad. Vacío si no se repite.
   */
  repeats: number[];
  /**
   * Si a esta hora es lo de siempre, según lo normal por hora y tipo de día
   * del recolector: con horas, lo es; con hours null, a esta hora es novedad
   * (aunque se repita). Null mientras el recolector no lo sepa: manda `repeats`.
   */
  habit: GpsDetourHabitItem | null;
}

const STOP_PREFIX = 'gtfs-stop-';
const visorStop = (id: string | null) => (id == null ? null : STOP_PREFIX + id);

/**
 * Los desvíos del GPS que el visor puede mostrar: líneas y paraderos que
 * existen, sin los sentidos que tienen aviso curado y sin los que terminaron
 * hace más de GPS_ENDED_KEEP_MS. Los que siguen van primero; entre ellos, los
 * de más líneas.
 */
export function resolveGpsDetours(
  items: readonly GpsDetourSectionItem[],
  routes: readonly Route[],
  now: number,
  notices: readonly ServiceNotice[] = SERVICE_NOTICES,
): GpsDetourSection[] {
  if (items.length === 0) return [];
  const byCode = new Map(routes.map((r) => [r.code, r] as const));
  const out: GpsDetourSection[] = [];
  for (const item of items) {
    const endedAt = item.endedAt == null ? null : Date.parse(item.endedAt);
    if (endedAt != null && now - endedAt > GPS_ENDED_KEEP_MS) continue;
    const lines: GpsDetour[] = [];
    // Los paraderos de los sentidos que quedan: los del tramo y sus puntas se muestran solo si alguno pasa por ahí.
    const served = new Set<string>();
    for (const line of item.lines) {
      const route = byCode.get(line.route);
      const direction = route?.directions?.find((d) => d.directionId === line.directionId);
      if (!route || !direction) continue;
      if (directionDetour(route, direction, now, notices)) continue;
      const onRoute = new Set(direction.stops.map((s) => s.id));
      const stopIds = line.stops.map((id) => STOP_PREFIX + id).filter((id) => onRoute.has(id));
      if (stopIds.length === 0) continue;
      for (const id of onRoute) served.add(id);
      const from = visorStop(line.from);
      const to = visorStop(line.to);
      const previous = lines.find((d) => d.routeId === route.id && d.directionId === line.directionId);
      if (previous) {
        previous.stopIds.push(...stopIds.filter((id) => !previous.stopIds.includes(id)));
        previous.micros = Math.max(previous.micros, line.micros);
        previous.since = Math.min(previous.since, Date.parse(line.since));
        continue;
      }
      lines.push({
        sectionId: item.id,
        routeId: route.id,
        directionId: line.directionId,
        code: directionCode(route, line.directionId),
        color: route.color,
        stopIds,
        fromStopId: from && onRoute.has(from) ? from : null,
        toStopId: to && onRoute.has(to) ? to : null,
        micros: line.micros,
        since: Date.parse(line.since),
        endedAt,
      });
    }
    if (lines.length === 0) continue;
    const skipped = new Set(lines.flatMap((l) => l.stopIds));
    let stopIds = item.stops.map((id) => STOP_PREFIX + id).filter((id) => skipped.has(id));
    if (stopIds.length === 0) stopIds = [...skipped];
    const from = visorStop(item.from);
    const to = visorStop(item.to);
    const kept = new Set(lines.map((l) => `${l.routeId}#${l.directionId}`));
    const paths = item.paths.flatMap((path) => {
      const points = decodePolyline(path.points);
      const pathLines = path.lines.flatMap(({ route, directionId }) => {
        const routeId = byCode.get(route)?.id;
        return routeId && kept.has(`${routeId}#${directionId}`) ? [{ routeId, directionId }] : [];
      });
      return points && pathLines.length > 0 ? [{ lines: pathLines, points: points.map(([lat, lng]): LatLngTuple => [lat, lng]) }] : [];
    });
    // Sin todas sus líneas (las demás tienen aviso curado o no están en el visor), las micros y la hora son las de las que quedan.
    const whole = lines.length === item.lines.length;
    out.push({
      id: item.id,
      kind: item.kind,
      stopIds,
      fromStopId: from && served.has(from) ? from : null,
      toStopId: to && served.has(to) ? to : null,
      lines,
      micros: whole ? item.micros : Math.min(item.micros, lines.reduce((sum, l) => sum + l.micros, 0)),
      since: whole ? Date.parse(item.since) : Math.max(Date.parse(item.since), Math.min(...lines.map((l) => l.since))),
      detectedAt: Date.parse(item.detectedAt),
      endedAt,
      paths,
      repeats: [...new Set(item.repeats.map((at) => Date.parse(at)))].filter((at) => at < Date.parse(item.since)).sort((x, y) => y - x),
      habit: item.habit,
    });
  }
  // Los que siguen primero, los nuevos antes de los de siempre; entre ellos, los de más líneas.
  return out.sort(
    (a, b) =>
      Number(a.endedAt != null) - Number(b.endedAt != null) ||
      Number(gpsDetourRoutine(a) != null) - Number(gpsDetourRoutine(b) != null) ||
      b.lines.length - a.lines.length ||
      a.since - b.since,
  );
}

/**
 * Por qué un tramo no es novedad: «habitual» si a esta hora es lo de siempre
 * según lo normal por hora y tipo de día; «repite» si eso no se sabe todavía y
 * sus paraderos tuvieron aviso otros días a la misma hora; null si es novedad.
 */
export function gpsDetourRoutine(section: Pick<GpsDetourSection, 'repeats' | 'habit'>): 'habitual' | 'repite' | null {
  if (section.habit) return section.habit.hours ? 'habitual' : null;
  return section.repeats.length > 0 ? 'repite' : null;
}

/** Si el tramo es novedad: sigue y a esta hora no es lo de siempre (ni se repite, mientras eso no se sepa). */
export const isNewGpsDetour = (section: Pick<GpsDetourSection, 'endedAt' | 'repeats' | 'habit'>): boolean =>
  section.endedAt == null && gpsDetourRoutine(section) == null;

const DAY_TYPE_LABELS = ['los días hábiles', 'los sábados', 'los domingos y festivos'] as const;

/** «los días hábiles de 07:00 a 09:00»; la medianoche es 00:00. Vacío si a esta hora es novedad. */
export function gpsHabitLabel(habit: GpsDetourHabitItem): string {
  if (!habit.hours) return '';
  const clock = (h: number) => `${String(h % 24).padStart(2, '0')}:00`;
  return `${DAY_TYPE_LABELS[habit.dayType]} de ${clock(habit.hours[0])} a ${clock(habit.hours[1])}`;
}

/**
 * Los días en que se repite, dichos desde `now`, el más reciente primero:
 * «ayer», «ayer y el martes 8», «ayer, el martes 8 y el lunes 7»; con más de
 * tres, «ayer y otros 4 días».
 */
export function gpsRepeatsLabel(repeats: readonly number[], now: number): string {
  const days = [...new Set(repeats.map((at) => dayLabel(at, now)))];
  if (days.length > 3) return `${days[0]} y otros ${days.length - 1} días`;
  return days.length <= 1 ? (days[0] ?? '') : `${days.slice(0, -1).join(', ')} y ${days[days.length - 1]}`;
}

/** Los sentidos de los desvíos que siguen. */
export function activeGpsDetours(sections: readonly GpsDetourSection[]): GpsDetour[] {
  return sections.filter((s) => s.endedAt == null).flatMap((s) => s.lines);
}

/** Los sentidos que se saltan este paradero. */
export function stopGpsDetours(stopId: string, detours: readonly GpsDetour[]): GpsDetour[] {
  return detours.filter((d) => d.stopIds.includes(stopId));
}

/** Los desvíos que pasan por este paradero, cada uno con los sentidos que se lo saltan. */
export function stopGpsSections(stopId: string, sections: readonly GpsDetourSection[]): { section: GpsDetourSection; lines: GpsDetour[] }[] {
  return sections.flatMap((section) => {
    const lines = stopGpsDetours(stopId, section.lines);
    return lines.length > 0 ? [{ section, lines }] : [];
  });
}

/** «desde las 08:30», o «desde ayer a las 22:10» si empezó otro día. */
export function gpsSinceLabel(since: number, now: number): string {
  const day = dayLabel(since, now);
  return day === 'hoy' ? `desde las ${clockLabel(since)}` : `desde ${day} a las ${clockLabel(since)}`;
}

/** «a las 20:15», o «ayer a las 23:50» si fue otro día. */
export function gpsAtLabel(at: number, now: number): string {
  const day = dayLabel(at, now);
  return day === 'hoy' ? `a las ${clockLabel(at)}` : `${day} a las ${clockLabel(at)}`;
}

/** El nombre de un paradero del visor (`gtfs-stop-…`) como lo dicen las fichas; sin él, su código. */
export const stopName = (id: string) => GTFS_STOPS.find((s) => s.id === id)?.name ?? /^gtfs-stop-(.+)$/.exec(id)?.[1] ?? id;

/**
 * Por dónde se van: «dejan el recorrido después de Lientur esq. Freire y lo
 * retoman en O'Higgins esq. Orompello», con lo que se sepa de las dos puntas.
 * Vacío si no se sabe ninguna.
 */
export function routeChange(from: string | null, to: string | null, plural: boolean, ended: boolean): string {
  const verb = (one: string, many: string) => (plural ? many : one);
  const leave = ended ? verb('dejaba', 'dejaban') : verb('deja', 'dejan');
  const retake = ended ? verb('retomaba', 'retomaban') : verb('retoma', 'retoman');
  if (from && to) return `${leave} el recorrido después de ${stopName(from)} y lo ${retake} en ${stopName(to)}`;
  if (from) return `${leave} el recorrido después de ${stopName(from)}`;
  if (to) return `lo ${retake} en ${stopName(to)}`;
  return '';
}
