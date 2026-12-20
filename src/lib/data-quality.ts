import { BIOTREN_L1_STOPS, BIOTREN_L2_STOPS } from '../data/biotren.generated.ts';
import { BIOTREN_L1_TRACK, BIOTREN_L2_TRACK } from '../data/biotren-track.generated.ts';
import { GTFS_BUS_ROUTES } from '../data/gtfs-bus-routes.generated.ts';
import { GTFS_STOPS } from '../data/gtfs-stops.generated.ts';
import { ROUTE_DIRECTION_SCHEDULES } from '../data/gtfs-schedule.generated.ts';
import { STATIC_SERVICE_PATTERNS } from '../data/static-service-patterns.ts';
import { KNOWN_FLEETS, URBAN_PERIMETER_FLEET, knownFleetOfRoute } from '../data/fleets.ts';
import { OPERATOR_TIMETABLES } from '../data/operator-timetables.ts';
import { densifyPath, distanceToPathMeters, maxSegmentMeters } from './geo.ts';
import { VISOR_DATE_IN_TEXT } from './chile-time.ts';
import { compareRouteCodes } from './route-labels.ts';
import { fixedIntervalProgram, peakInTransit } from './schedule-program.ts';
import type { LatLngTuple, ScheduledTrip, Stop } from '../types/transport.ts';

/** Título del aviso de un sentido sin horario; scripts/validate-generated-data.ts los agrupa por él. */
export const MISSING_SCHEDULE_TITLE = 'Sentido sin horario';

export type DataQualitySeverity = 'error' | 'warning' | 'info';
export type DataQualityCategory = 'routes' | 'stops' | 'schedules' | 'geometry' | 'simulation';

/** Lo que toca un hallazgo: recorridos (en insignias) o la red entera. */
export interface DataQualitySubject {
  /** Cómo se nombra en la consola: «la 201», «Biotrén L2», «02LH». */
  label: string;
  kind: 'micro' | 'biotren' | 'red';
  /** Recorridos que la herramienta dibuja en insignias, con su código. */
  routes?: Array<{ id: string; code: string }>;
  /** El sentido del GTFS, cuando el hallazgo es de uno («0», «1»). */
  direction?: string;
  /** Lo que las insignias no dicen: el nombre de la línea («Vía Futuro»). */
  name?: string;
}

/** Una cifra contra su referencia: el programa contra la flota real. */
export interface DataQualityBar {
  key: string;
  label: string;
  value: number;
  /** La cifra que avisa (el programa pide más micros que las que hay). */
  over?: boolean;
  /** La referencia (la flota real): la barra oscura. */
  reference?: boolean;
}

/**
 * Un hallazgo se cuenta en piezas (insignias, chips, cifras, barras) y no en
 * una oración: la herramienta las dibuja y `detail` las pone en una línea
 * para la consola (data:validate). Los que solo salen con datos rotos pueden
 * traer `detail` escrito, corto.
 */
export interface DataQualityIssue {
  severity: DataQualitySeverity;
  category: DataQualityCategory;
  title: string;
  detail: string;
  subject?: DataQualitySubject;
  /** Datos sueltos, cada uno un chip: «día hábil», «recta de 8.110 m». */
  facts?: string[];
  figures?: Array<{ key: string; value: string; label: string }>;
  bars?: DataQualityBar[];
  /** Lo que ya hace el visor al respecto, en pocas palabras: «se completa al cargar». */
  handled?: string;
  source?: { label: string; url: string };
  routeId?: string;
  stopId?: string;
}

type IssueParts = Pick<DataQualityIssue, 'subject' | 'facts' | 'figures' | 'bars' | 'handled' | 'source'>;

export interface FixedIntervalRouteRow {
  routeId: string;
  /** route.ref */
  code: string;
  /** [menor, mayor] intervalo de programa entre sus sentidos; null si ese día ninguno es programa. */
  headways: Record<'weekday' | 'saturday' | 'sunday', [number, number] | null>;
  /** Salidas del GTFS en día hábil, ambos sentidos. */
  weekdayTrips: number;
  /** peakInTransit de esas salidas. */
  weekdayPeak: number;
  /** groupPeak: pico en día hábil de todos los recorridos de la flota. */
  fleet: { id: string; buses: number; groupPeak: number } | null;
}

export interface DataQualityReport {
  issues: DataQualityIssue[];
  summary: Record<DataQualitySeverity, number>;
  routeCount: number;
  /** routeCount por tipo: los del GTFS son micros; el Biotrén, sus dos líneas. */
  routeCounts: { micro: number; biotren: number };
  stopCount: number;
  scheduledRouteCount: number;
  simulatedRouteCount: number;
  /** Recorridos con algún día de programa a intervalo fijo, en orden de código. */
  programs: FixedIntervalRouteRow[];
}

const PROGRAM_DAYS = { weekday: 0, saturday: 5, sunday: 6 } as const;
const OPERATOR_DAYS = { weekday: 'lunes a viernes', saturday: 'sábado', sunday: 'domingo' } as const;
/** Qué cuenta la flota real, cuando la ficha lo dice (como en la ficha del recorrido). */
const FLEET_MEASURE = { total: 'flota con reserva', minimum: 'flota mínima' } as const;

function clock(minutes: number): string {
  const m = ((minutes % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/** Metros como los demás números de la herramienta: "8.110 m". */
function meters(value: number): string {
  return `${Math.round(value).toLocaleString('es-CL')} m`;
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function number(value: number): string {
  return value.toLocaleString('es-CL');
}

function subjectText({ label, direction, name }: DataQualitySubject): string {
  return [label, direction !== undefined && `sentido ${direction}`, name && !label.includes(name) && `(${name})`]
    .filter(Boolean)
    .join(' ');
}

/** Las piezas en una línea, para la consola: «la 201 · día hábil · programa 85 · flota real 23 · …». */
export function issuePartsText(parts: IssueParts): string {
  return [
    parts.subject && subjectText(parts.subject),
    ...(parts.facts ?? []),
    ...(parts.figures ?? []).map((figure) => `${figure.value} ${figure.label}`),
    ...(parts.bars ?? []).map((bar) => `${bar.label} ${number(bar.value)}`),
    parts.handled,
    parts.source?.label,
  ]
    .filter(Boolean)
    .join(' · ');
}

function issue(
  issues: DataQualityIssue[],
  severity: DataQualitySeverity,
  category: DataQualityCategory,
  title: string,
  detail: string | IssueParts,
  refs: Pick<DataQualityIssue, 'routeId' | 'stopId'> = {},
) {
  if (typeof detail === 'string') issues.push({ severity, category, title, detail, ...refs });
  else issues.push({ severity, category, title, detail: issuePartsText(detail), ...detail, ...refs });
}

function routeSubject(route: { id: string; ref: string }, direction?: string): DataQualitySubject {
  return { label: route.ref, kind: 'micro', routes: [{ id: route.id, code: route.ref }], direction };
}

export function summarizeIssues(issues: readonly DataQualityIssue[]): Record<DataQualitySeverity, number> {
  return {
    error: issues.filter((i) => i.severity === 'error').length,
    warning: issues.filter((i) => i.severity === 'warning').length,
    info: issues.filter((i) => i.severity === 'info').length,
  };
}

export interface DataQualityEntry {
  category: DataQualityCategory;
  title: string;
  issues: DataQualityIssue[];
}

/** Solo dice qué recorrido toca (y su sentido o un dato suelto): va junto a los del mismo título. */
function onlyNamesARoute(issue: DataQualityIssue): boolean {
  return issue.subject?.routes?.length === 1 && !issue.figures && !issue.bars && !issue.handled && !issue.source;
}

/**
 * Los hallazgos del mismo título que solo nombran un recorrido (diez sentidos
 * sin horario) van en una fila, con una insignia por recorrido, en vez de diez
 * filas iguales. Quedan donde salía el primero.
 */
export function groupIssues(issues: readonly DataQualityIssue[]): DataQualityEntry[] {
  const entries: DataQualityEntry[] = [];
  const groups = new Map<string, DataQualityEntry>();
  for (const issue of issues) {
    const key = `${issue.severity}|${issue.category}|${issue.title}`;
    const group = onlyNamesARoute(issue) ? groups.get(key) : undefined;
    if (group) {
      group.issues.push(issue);
      continue;
    }
    const entry = { category: issue.category, title: issue.title, issues: [issue] };
    entries.push(entry);
    if (onlyNamesARoute(issue)) groups.set(key, entry);
  }
  return entries;
}

export function buildDataQualityReport(): DataQualityReport {
  const issues: DataQualityIssue[] = [];
  const gtfsRouteIds = new Set(GTFS_BUS_ROUTES.map((route) => route.id));
  const biotrenRouteIds = ['bt-l1', 'bt-l2'];
  const routeIds = new Set([...biotrenRouteIds, ...gtfsRouteIds]);
  const stopIds = new Set(GTFS_STOPS.map((stop) => stop.id));
  // Los horarios GTFS van por sentido: `<routeId>#<directionId>`.
  const directionScheduleIds = new Set(Object.keys(ROUTE_DIRECTION_SCHEDULES));
  const scheduleRouteIds = new Set(
    Array.from(directionScheduleIds, (key) => key.slice(0, key.lastIndexOf('#'))),
  );
  const directionIds = new Set<string>();

  if (GTFS_BUS_ROUTES.length === 0) {
    issue(issues, 'error', 'routes', 'GTFS sin recorridos', 'No se cargó ningún recorrido de micro del GTFS.');
  }
  if (GTFS_STOPS.length === 0) {
    issue(issues, 'error', 'stops', 'GTFS sin paraderos', 'No se cargó ningún paradero del GTFS.');
  }
  if (directionScheduleIds.size === 0) {
    issue(issues, 'error', 'schedules', 'Horarios vacíos', 'No se cargó el horario de ningún sentido.');
  }

  for (const route of GTFS_BUS_ROUTES) {
    const directions = route.directions ?? [];
    if (directions.length === 0) {
      issue(issues, 'error', 'routes', 'Recorrido sin sentidos', { subject: routeSubject(route) }, { routeId: route.id });
    }
    for (const direction of directions) {
      const subject = routeSubject(route, String(direction.directionId));
      const scheduleId = `${route.id}#${direction.directionId}`;
      directionIds.add(scheduleId);
      if (direction.path.length < 2) {
        issue(issues, 'error', 'geometry', 'Sentido sin trazado para dibujar', { subject, facts: [`${direction.path.length} puntos`] }, {
          routeId: route.id,
        });
      }
      for (const stopId of direction.stopIds) {
        if (!stopIds.has(stopId)) {
          issue(
            issues,
            'error',
            'stops',
            'Paradero que no está en el mapa',
            { subject, facts: [`paradero ${stopId}`] },
            { routeId: route.id, stopId },
          );
        }
      }
      if (!directionScheduleIds.has(scheduleId)) {
        issue(
          issues,
          'warning',
          'schedules',
          MISSING_SCHEDULE_TITLE,
          { subject },
          { routeId: route.id },
        );
      }
    }
    if (!route.serviceSpans) {
      issue(
        issues,
        'warning',
        'schedules',
        'Recorrido sin horas de servicio',
        { subject: routeSubject(route), facts: ['siempre «fuera de horario»'] },
        { routeId: route.id },
      );
    }
  }

  for (const scheduleId of directionScheduleIds) {
    if (!directionIds.has(scheduleId)) {
      const routeId = scheduleId.slice(0, scheduleId.lastIndexOf('#'));
      issue(
        issues,
        'error',
        'schedules',
        'Horario de un sentido que no existe',
        `Hay horario para ${scheduleId}, pero ningún recorrido cargado tiene ese sentido.`,
        { routeId },
      );
    }
  }

  const routeQualityInputs: Array<{
    id: string;
    subject: DataQualitySubject;
    path: LatLngTuple[];
    stops: Array<Pick<Stop, 'id' | 'lat' | 'lng'>>;
    rawMaxSegmentMeters: number;
    maxStopDistanceMeters: number;
  }> = [
    {
      id: 'bt-l1',
      subject: { label: 'Biotrén L1', kind: 'biotren', routes: [{ id: 'bt-l1', code: 'L1' }] },
      path: BIOTREN_L1_TRACK,
      stops: BIOTREN_L1_STOPS,
      rawMaxSegmentMeters: 4_000,
      maxStopDistanceMeters: 120,
    },
    {
      id: 'bt-l2',
      subject: { label: 'Biotrén L2', kind: 'biotren', routes: [{ id: 'bt-l2', code: 'L2' }] },
      path: BIOTREN_L2_TRACK,
      stops: BIOTREN_L2_STOPS,
      rawMaxSegmentMeters: 4_000,
      maxStopDistanceMeters: 120,
    },
  ];

  for (const route of routeQualityInputs) {
    if (route.path.length < 2) {
      issue(issues, 'error', 'geometry', 'Recorrido sin trazado para dibujar', { subject: route.subject, facts: [`${route.path.length} puntos`] }, {
        routeId: route.id,
      });
      continue;
    }
    const rawMax = maxSegmentMeters(route.path);
    if (rawMax > route.rawMaxSegmentMeters) {
      issue(
        issues,
        'warning',
        'geometry',
        'Tramo largo en el trazado de la fuente',
        { subject: route.subject, facts: [`recta de ${meters(rawMax)}`], handled: 'se completa al cargar' },
        { routeId: route.id },
      );
    }
    const normalizedMax = maxSegmentMeters(densifyPath(route.path, 300));
    if (normalizedMax > 320) {
      issue(
        issues,
        'error',
        'geometry',
        'Tramo largo aun con puntos agregados',
        { subject: route.subject, facts: [`recta de ${meters(normalizedMax)}`] },
        { routeId: route.id },
      );
    }
    for (const stop of route.stops) {
      const distance = distanceToPathMeters([stop.lat, stop.lng], route.path);
      if (distance > route.maxStopDistanceMeters) {
        issue(
          issues,
          'error',
          'geometry',
          'Paradero lejos del trazado',
          { subject: route.subject, facts: [`paradero ${stop.id}`, `a ${meters(distance)}`] },
          { routeId: route.id, stopId: stop.id },
        );
      }
    }
  }

  const staticRouteIds = new Set(STATIC_SERVICE_PATTERNS.map((pattern) => pattern.routeId));
  for (const routeId of staticRouteIds) {
    if (!routeIds.has(routeId)) {
      issue(
        issues,
        'error',
        'simulation',
        'Itinerario sin recorrido',
        `${routeId} tiene un itinerario transcrito para estimar sus pasadas, pero no existe como recorrido.`,
        { routeId },
      );
    }
  }
  // Cuántos tienen programa o itinerario lo dice la casilla «Con horario» de la herramienta.
  const simulatedRouteCount = new Set([...scheduleRouteIds, ...staticRouteIds]).size;

  const programs = checkFixedIntervalPrograms(issues, gtfsRouteIds, directionScheduleIds);

  return {
    issues,
    summary: summarizeIssues(issues),
    routeCount: routeIds.size,
    routeCounts: { micro: gtfsRouteIds.size, biotren: biotrenRouteIds.length },
    stopCount: stopIds.size,
    scheduledRouteCount: scheduleRouteIds.size,
    simulatedRouteCount,
    programs,
  };
}

/**
 * El GTFS es un programa a intervalo fijo, no un itinerario (ver
 * schedule-program.ts): cuántos sentidos lo son, cuántas micros pondría en
 * ruta a la vez contra la flota real y qué datos curados lo reemplazan. Todo
 * sobre el GTFS crudo: diagnostica el feed, no lo que muestra el visor.
 */
function checkFixedIntervalPrograms(
  issues: DataQualityIssue[],
  gtfsRouteIds: ReadonlySet<string>,
  directionScheduleIds: ReadonlySet<string>,
): FixedIntervalRouteRow[] {
  const keysByRoute = new Map<string, string[]>();
  for (const key of directionScheduleIds) {
    const routeId = key.slice(0, key.lastIndexOf('#'));
    keysByRoute.set(routeId, [...(keysByRoute.get(routeId) ?? []), key]);
  }
  const tripsOf = (routeIds: readonly string[], day: number): ScheduledTrip[] =>
    routeIds.flatMap((routeId) => (keysByRoute.get(routeId) ?? []).flatMap((key) => ROUTE_DIRECTION_SCHEDULES[key][day]));

  let weekdayDirections = 0;
  let programDirections = 0;
  let weekdayTrips = 0;
  let programTrips = 0;
  for (const key of directionScheduleIds) {
    const trips = ROUTE_DIRECTION_SCHEDULES[key][PROGRAM_DAYS.weekday];
    if (trips.length === 0) continue;
    weekdayDirections += 1;
    weekdayTrips += trips.length;
    if (fixedIntervalProgram(trips)) {
      programDirections += 1;
      programTrips += trips.length;
    }
  }
  if (programDirections > 0) {
    const pct = ((programTrips / weekdayTrips) * 100).toLocaleString('es-CL', {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    });
    // De la primera a la última salida: es un programa, no un itinerario.
    issue(issues, 'warning', 'schedules', 'Programa a intervalo fijo', {
      figures: [
        { key: 'sentidos', value: `${programDirections} de ${weekdayDirections}`, label: 'sentidos de día hábil' },
        { key: 'viajes', value: `${pct} %`, label: 'de los viajes' },
      ],
      handled: 'las fichas dan frecuencia, no salidas',
    });
  }

  const urbanRouteIds = GTFS_BUS_ROUTES.filter((route) => route.network === URBAN_PERIMETER_FLEET.network).map(
    (route) => route.id,
  );
  const urban = peakInTransit(tripsOf(urbanRouteIds, PROGRAM_DAYS.weekday));
  const urbanOver = urban.peak > URBAN_PERIMETER_FLEET.buses;
  issue(issues, urbanOver ? 'warning' : 'info', 'simulation', 'Flota implícita de la red urbana', {
    subject: { label: 'red urbana', kind: 'red' },
    facts: ['día hábil', `a las ${clock(urban.at ?? 0)}`],
    bars: [
      { key: 'programa', label: 'programa', value: urban.peak, over: urbanOver },
      { key: 'flota', label: 'flota inscrita', value: URBAN_PERIMETER_FLEET.buses, reference: true },
    ],
    source: { label: URBAN_PERIMETER_FLEET.sourceLabel, url: URBAN_PERIMETER_FLEET.sourceUrl },
  });

  const groupPeaks = new Map<string, number>();
  for (const fleet of KNOWN_FLEETS) {
    for (const routeId of fleet.routeIds) {
      if (!gtfsRouteIds.has(routeId)) {
        issue(
          issues,
          'error',
          'simulation',
          'Flota de un recorrido que no existe',
          `${capitalize(fleet.label)}: el recorrido ${routeId} no está entre los recorridos cargados.`,
        );
      }
    }
    const weekday = peakInTransit(tripsOf(fleet.routeIds, PROGRAM_DAYS.weekday)).peak;
    groupPeaks.set(fleet.id, weekday);
    const over = weekday > fleet.buses;
    const routes = fleet.routeIds.flatMap((id) => {
      const route = GTFS_BUS_ROUTES.find((r) => r.id === id);
      return route ? [{ id, code: route.ref }] : [];
    });
    issue(
      issues,
      over ? 'warning' : 'info',
      'simulation',
      over ? 'Flota implícita sobre la real' : 'Flota implícita dentro de la real',
      {
        subject: { label: capitalize(fleet.label), kind: 'micro', routes, name: fleet.name },
        facts: [
          'día hábil',
          ...(fleet.measure ? [FLEET_MEASURE[fleet.measure]] : []),
          ...(fleet.sharedOutsideGtfs ?? []).map((code) => `comparte con la ${code}`),
        ],
        bars: [
          { key: 'programa', label: 'programa', value: weekday, over },
          { key: 'flota', label: 'flota real', value: fleet.buses, reference: true },
        ],
        handled: over ? 'el mapa ralea sus salidas' : undefined,
        source: { label: fleet.sourceLabel, url: fleet.sourceUrl },
      },
      { routeId: fleet.routeIds[0] },
    );
  }

  const timetablesByRoute = new Map<string, typeof OPERATOR_TIMETABLES>();
  const holidayKeys = new Set<string>();
  for (const timetable of OPERATOR_TIMETABLES) {
    if (timetable.holidays) {
      // Una sola lista de festivo por sentido: con dos, el visor tomaría la primera.
      if (holidayKeys.has(timetable.scheduleKey)) {
        issue(
          issues,
          'error',
          'schedules',
          'Dos listas del operador para los festivos',
          `${timetable.label}: el sentido ${timetable.scheduleKey} ya tiene otra lista para los festivos.`,
        );
      }
      holidayKeys.add(timetable.scheduleKey);
    }
    if (!directionScheduleIds.has(timetable.scheduleKey)) {
      issue(
        issues,
        'error',
        'schedules',
        'Lista del operador de un sentido que no está en el GTFS',
        `${timetable.label}: el sentido ${timetable.scheduleKey} no tiene horario cargado.`,
      );
      continue;
    }
    const routeId = timetable.scheduleKey.slice(0, timetable.scheduleKey.lastIndexOf('#'));
    timetablesByRoute.set(routeId, [...(timetablesByRoute.get(routeId) ?? []), timetable]);
  }
  for (const [routeId, timetables] of timetablesByRoute) {
    const code = GTFS_BUS_ROUTES.find((route) => route.id === routeId)?.ref ?? routeId;
    // Una línea por tipo de día con lista, en el orden de PROGRAM_DAYS.
    for (const [kind, day] of Object.entries(PROGRAM_DAYS) as [keyof typeof PROGRAM_DAYS, number][]) {
      const ofDay = timetables.filter((t) => t.days.includes(kind));
      if (ofDay.length === 0) continue;
      const operatorTrips = ofDay.reduce((sum, t) => sum + t.trips.length, 0);
      const gtfsTrips = ofDay.reduce((sum, t) => sum + ROUTE_DIRECTION_SCHEDULES[t.scheduleKey][day].length, 0);
      // «kupos.cl · 25 nov 2026»: sitio de la lista y fecha en que se leyó.
      const [{ sourceUrl, sourceLabel }] = ofDay;
      const readOn = [new URL(sourceUrl).hostname.replace(/^www\./, ''), sourceLabel.match(VISOR_DATE_IN_TEXT)?.[0]]
        .filter(Boolean)
        .join(' · ');
      issue(
        issues,
        'info',
        'schedules',
        'Itinerario del operador',
        {
          subject: { label: code, kind: 'micro', routes: [{ id: routeId, code }] },
          facts: [`${OPERATOR_DAYS[kind]}${ofDay.every((t) => t.holidays) ? ' y festivos' : ''}`],
          bars: [
            { key: 'operador', label: 'lista del operador', value: operatorTrips, reference: true },
            { key: 'programa', label: 'programa', value: gtfsTrips },
          ],
          handled: 'el visor usa la del operador',
          source: { label: readOn, url: sourceUrl },
        },
        { routeId },
      );
    }
  }

  const rows: FixedIntervalRouteRow[] = [];
  for (const route of GTFS_BUS_ROUTES) {
    const keys = keysByRoute.get(route.id) ?? [];
    const headways = {} as FixedIntervalRouteRow['headways'];
    for (const [name, day] of Object.entries(PROGRAM_DAYS) as [keyof typeof PROGRAM_DAYS, number][]) {
      const intervals = keys.flatMap((key) => fixedIntervalProgram(ROUTE_DIRECTION_SCHEDULES[key][day])?.headwayMin ?? []);
      headways[name] = intervals.length > 0 ? [Math.min(...intervals), Math.max(...intervals)] : null;
    }
    if (!headways.weekday && !headways.saturday && !headways.sunday) continue;
    const weekdayRouteTrips = tripsOf([route.id], PROGRAM_DAYS.weekday);
    const fleet = knownFleetOfRoute(route.id);
    rows.push({
      routeId: route.id,
      code: route.ref,
      headways,
      weekdayTrips: weekdayRouteTrips.length,
      weekdayPeak: peakInTransit(weekdayRouteTrips).peak,
      fleet: fleet ? { id: fleet.id, buses: fleet.buses, groupPeak: groupPeaks.get(fleet.id) ?? 0 } : null,
    });
  }
  return rows.sort((a, b) => compareRouteCodes(a.code, b.code));
}
