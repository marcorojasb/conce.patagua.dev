// Resumen de las micros del mapa para la barra «Ahora en el mapa»: una fila
// por línea con lo que dibuja el mapa de ella y por qué. Junta el estado de
// la consulta del GPS (gpsStatusByRoute), la cobertura por sentido
// (gps-coverage.ts: con GPS, pausa, sin GPS, fuera de servicio) y cuántas
// estimadas dibuja la simulación en cada línea. Las líneas que la fuente no
// sigue (Biotrén, 302/304) van al final, siempre estimadas.

import type { DirectionCoverage, GpsCoverage } from '@/realtime/gps-coverage';
import type { GpsSelection, RouteGpsStatus } from '@/realtime/route-vehicles';
import type { Route } from '@/types/transport';
import type { GpsLineStatus, GpsModeView } from '@/types/ui-contracts';

type LineInfo = Pick<Route, 'id' | 'code' | 'color'>;

function row(
  route: LineInfo,
  status: GpsLineStatus['status'],
  vehicles = 0,
  estimated = 0,
  lastSignalAgeMs?: number,
): GpsLineStatus {
  return {
    routeId: route.id,
    code: route.code,
    color: route.color,
    status,
    vehicles,
    estimated,
    ...(lastSignalAgeMs != null ? { lastSignalAgeMs } : {}),
  };
}

/** "sin GPS ahora" o, si la fuente lista micros con señal vieja, "última señal hace 22 min". */
export function noGpsText(line: Pick<GpsLineStatus, 'lastSignalAgeMs'>): string {
  if (line.lastSignalAgeMs == null) return 'sin GPS ahora';
  const minutes = Math.floor(line.lastSignalAgeMs / 60_000);
  if (minutes < 60) return `sin GPS ahora · última señal hace ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  return `sin GPS ahora · última señal hace ${hours} h`;
}

/** El estado de la línea por sus sentidos: primero lo que dibuja, después por qué no. */
function lineStatus(entry: RouteGpsStatus | undefined, states: readonly DirectionCoverage[]): GpsLineStatus['status'] {
  if (entry === 'live') return 'live';
  // Sin cobertura todavía, lo que dice la consulta.
  if (states.length === 0) return entry ?? 'pending';
  if (states.includes('no-gps')) return entry === 'unavailable' ? 'unavailable' : 'estimated';
  if (states.includes('pause')) return 'no-gps';
  if (states.every((s) => s === 'off')) return 'off';
  return entry === 'unavailable' ? 'unavailable' : 'pending';
}

/**
 * Filas en este orden: las consultadas en orden de prioridad (la
 * seleccionada primero) y luego las que la fuente no sigue. Sin cobertura
 * todavía, una consultada sin micros está "pending".
 */
export function summarizeGpsLines(
  selection: Pick<GpsSelection, 'routeByPair' | 'untracked'>,
  routesById: ReadonlyMap<string, LineInfo>,
  statusByRoute: ReadonlyMap<string, { status: RouteGpsStatus; vehicles: number; lastSignalAgeMs?: number }>,
  coverage: GpsCoverage | null = null,
  estimatedByRoute: ReadonlyMap<string, number> = new Map(),
): GpsLineStatus[] {
  const rows: GpsLineStatus[] = [];
  const statesByRoute = new Map<string, DirectionCoverage[]>();
  for (const [key, state] of coverage?.byDirection ?? []) {
    const routeId = key.slice(0, key.lastIndexOf('#'));
    const states = statesByRoute.get(routeId) ?? [];
    states.push(state);
    statesByRoute.set(routeId, states);
  }
  const seen = new Set<string>();
  for (const { routeId } of selection.routeByPair.values()) {
    if (seen.has(routeId)) continue;
    seen.add(routeId);
    const route = routesById.get(routeId);
    if (!route) continue;
    const entry = statusByRoute.get(routeId);
    const status = lineStatus(entry?.status, statesByRoute.get(routeId) ?? []);
    rows.push(row(route, status, entry?.vehicles ?? 0, estimatedByRoute.get(routeId) ?? 0, entry?.lastSignalAgeMs));
  }
  for (const route of selection.untracked) rows.push(row(route, 'untracked', 0, estimatedByRoute.get(route.id) ?? 0));
  return rows;
}

/** Líneas que sí se consultan (las que pueden tener GPS). */
export function queriedLines(lines: readonly GpsLineStatus[]): GpsLineStatus[] {
  return lines.filter((line) => line.status !== 'untracked');
}

/**
 * Clave del resumen: cambia solo si cambia algo que se muestra (estados,
 * conteos, hora de la consulta, carga o falla), no con cada tic del reloj.
 */
export function gpsViewKey(view: GpsModeView): string {
  const lines = view.lines
    .map(
      (l) =>
        `${l.routeId}:${l.status}:${l.vehicles}:${l.estimated ?? 0}:${l.lastSignalAgeMs == null ? '' : Math.floor(l.lastSignalAgeMs / 60_000)}`,
    )
    .join(',');
  return [view.active, view.loading, view.failure, view.fetchedAt, view.vehicles, view.estimated, view.stale, view.sourceDown, lines].join(
    '|',
  );
}

/**
 * Lo que dice la barra, en orden: nada en el mapa; el GPS no está para nadie
 * (todo estimado); micros a la vista; todavía consultando; ninguna micro
 * (pausas o fuera de servicio). `queried` (líneas consultadas) acompaña a
 * todos.
 */
export type GpsHeadline = (
  | { state: 'no-lines' }
  | { state: 'down' }
  | { state: 'live'; liveLines: number }
  | { state: 'loading' }
  | { state: 'empty'; paused: boolean }
) & { queried: number };

export function gpsHeadline(view: Pick<GpsModeView, 'failure' | 'lines' | 'vehicles' | 'estimated' | 'sourceDown'>): GpsHeadline {
  const queried = queriedLines(view.lines);
  const counts = { queried: queried.length };
  if (view.lines.length === 0 && view.vehicles === 0) return { state: 'no-lines', ...counts };
  // Con alguna micro con GPS a la vista no se dice que no hay GPS: los sentidos sin él ya van estimados.
  if ((view.sourceDown || view.failure === 'unconfigured') && view.vehicles === 0) return { state: 'down', ...counts };
  if (view.vehicles > 0 || view.estimated > 0) {
    return { state: 'live', liveLines: queried.filter((l) => l.status === 'live').length, ...counts };
  }
  if (queried.some((l) => l.status === 'pending')) return { state: 'loading', ...counts };
  return { state: 'empty', paused: queried.some((l) => l.status === 'no-gps'), ...counts };
}

const COMPACT_ROW_TEXT: Partial<Record<GpsLineStatus['status'], string>> = {
  'no-gps': 'sin GPS ahora',
  estimated: 'sin GPS ahora · estimadas',
  unavailable: 'no se pudo consultar · estimadas',
  untracked: 'sin GPS · estimadas',
  off: 'sin micros a esta hora',
};

/** "401: sin GPS ahora · estimadas" si la línea elegida no tiene micros con GPS por una razón que se puede decir. */
export function selectedLineNotice(
  lines: readonly GpsLineStatus[],
  selectedRouteId: string | null,
  labelOf: (line: GpsLineStatus) => string,
): string | null {
  const selected = selectedRouteId ? lines.find((l) => l.routeId === selectedRouteId) : undefined;
  const text = selected?.status === 'no-gps' ? noGpsText(selected) : selected ? COMPACT_ROW_TEXT[selected.status] : undefined;
  return selected && text ? `${labelOf(selected)}: ${text}` : null;
}

/**
 * Una línea para la barra compacta (teléfono con una ficha abierta): solo
 * cuando el GPS no está simplemente funcionando, para que el mapa nunca
 * quede sin explicación. Primero lo que afecta a todo, después la línea
 * elegida, después el resto. null si no hay nada que decir.
 */
export function compactGpsNotice(
  view: Pick<GpsModeView, 'failure' | 'lines' | 'vehicles' | 'estimated' | 'sourceDown'>,
  selectedRouteId: string | null,
  labelOf: (line: GpsLineStatus) => string,
): string | null {
  const headline = gpsHeadline(view);
  if (headline.state === 'down') return 'Sin GPS ahora · micros estimadas';
  const selected = selectedLineNotice(view.lines, selectedRouteId, labelOf);
  if (selected) return selected;
  if (headline.state === 'no-lines') return 'Sin líneas en el mapa';
  if (headline.state === 'empty') return headline.paused ? 'Ninguna micro con GPS ahora' : 'Sin micros a esta hora';
  return null;
}
