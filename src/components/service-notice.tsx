// Avisos de servicio (desvíos) en el visor: mientras rige un aviso, un chip
// sobre el mapa que abre su ficha (`?panel=avisos`), y la nota en la ficha de
// cada línea desviada y en la de cada paradero por donde hoy no pasan. Antes
// eran tarjetas que crecían sobre el mapa hasta taparlo (revisión general,
// 8-12-2026). Los datos y lo que comprobó el GPS vienen de
// src/data/service-notices.ts. Quitar los avisos del mapa vale para la visita
// (en memoria: nada va a la URL ni a localStorage).
//
// Aparte, los desvíos que ve el GPS sin que nadie los haya anunciado
// (/api/detours, src/lib/gps-detours.ts): se publican solos, con un texto
// prudente que dice que lo mide el GPS y desde qué hora. Cada uno es un tramo:
// los paraderos por donde no pasan, dónde dejan y retoman el recorrido las
// micros y sus líneas. Si de las últimas micros algunas siguen pasando, las
// fichas no dicen que no pasan: «Pasan menos micros» y cuántas de cada 10
// dejan el recorrido (gpsPassingTenths). Cuando las micros vuelven a pasar sale
// el chip del mapa y, por una hora, las fichas dicen desde qué hora volvieron
// (la primera micro que volvió, no cuándo se supo). Un sentido con aviso
// curado no los repite. Uno que a esta hora es lo de siempre (según lo normal
// por hora y tipo de día del recolector, como una calle de las mañanas
// hábiles) no es novedad: el chip no lo cuenta y las fichas lo dicen, pero se
// sigue mostrando y dibujando, porque esas micros igual no pasan. Mientras el
// recolector no lo sepa, vale lo mismo para uno que «se repite» (sus
// paraderos ya tuvieron aviso otros días a la misma hora). Y para uno junto a
// una feria libre de hoy en esa calle (src/lib/ferias.ts): las fichas llevan
// la etiqueta de la feria y no la de que puede no haber aviso oficial. Si la
// autoridad avisó un corte o un evento ahí (src/lib/official-notices.ts, de
// Transporte Informa Biobío), sigue siendo novedad, pero las fichas llevan la
// etiqueta del aviso, con su calle, su horario y el enlace a su ficha.
//
// Los cortes que avisa la autoridad para hoy se muestran también solos, vea o
// no el GPS un desvío ahí (useCortes): una fila en la ficha de avisos con las
// líneas que pasan por cada uno, una nota en la ficha de esas líneas y en la
// de sus paraderos que quedan cerca, y el chip los cuenta desde dos horas
// antes de que empiecen (las calles se cortan antes). Donde un desvío del GPS
// ya lleva la etiqueta de ese aviso, la nota no se repite.
//
// Todos se dibujan en el mapa mientras se mira su ficha (useDetourDrawings,
// src/lib/detour-map.ts, src/components/map/detour-layer.tsx): con la de avisos
// todos, con la de una línea o un paradero los suyos; «Ver en el mapa» lleva
// el mapa a cada uno.
//
// El chip y la ficha de avisos también dicen lo que no anda como lo común a
// esta hora (src/components/anomaly-notice.tsx): los tacos fuera de lo común,
// las líneas que no pasan y la fuente sin GPS.
//
// Y los paraderos por donde una línea no pasa porque sus micros van por otra
// calle varios días (/api/bypassed-stops, src/lib/bypassed-stops.ts): no son
// un desvío de hoy sino el recorrido oficial que ya no calza con la calle. La
// ficha del paradero y la de la línea lo dicen con su evidencia (días y
// micros) y se dibujan como un desvío sin calle (no se sabe por dónde van);
// la ficha de avisos no los lista ni el chip los cuenta. Una línea que en ese
// paradero ya tiene aviso curado o desvío del GPS no se repite.

import { useMemo, useSyncExternalStore, type ReactNode } from 'react';
import { AlertTriangle, CalendarDays, CheckCircle2, ChevronRight, MapPinned, Megaphone, Store } from 'lucide-react';
import { CauseChip, DetourStrip, FeriaChip, HistoryChip, NOTICE_ICONS, NoNoticeChip, OfficialChip, TenthsMeter } from '@/components/detour-parts';
import { RouteBadge } from '@/components/route-badge';
import { StopRow } from '@/components/stop-row';
import { Button } from '@/components/ui/button';
import { DisclosureSummary } from '@/components/ui/disclosure-summary';
import { FigureRow } from '@/components/ui/figure-row';
import { List } from '@/components/ui/list';
import { Notice } from '@/components/ui/notice';
import { StatusChip } from '@/components/ui/status-chip';
import { GTFS_STOPS } from '@/data/gtfs-stops';
import { ROUTES, useRoutesVersion } from '@/data/routes';
import { SERVICE_NOTICES, type ServiceDetour, type ServiceNotice } from '@/data/service-notices';
import { useResolvedAnomalies } from '@/hooks/use-anomalies';
import { useClock } from '@/hooks/use-clock';
import { useFerias } from '@/hooks/use-ferias';
import { flyMapTo } from '@/hooks/use-view-state';
import {
  bypassDetoursToDraw,
  bypassEvidenceFigures,
  evidenceAcrossLines,
  evidenceAcrossStops,
  resolveBypassedStops,
  stopBypasses,
  type BypassedDirection,
  type BypassedStop,
} from '@/lib/bypassed-stops';
import { detourDrawings, noticeDetoursToDraw, noticeDrawing, type DetourDrawing, type DetourToDraw, type DetourView } from '@/lib/detour-map';
import {
  corteSoon,
  cortesOfDay,
  noticeDirections,
  noticeKind,
  noticeMeters,
  OFFICIAL_NEAR_M,
  type CorteDirection,
} from '@/lib/official-notices';
import { directionCode, directionName } from '@/lib/route-labels';
import {
  activeServiceNotices,
  directionDetour,
  noticeCheckedLabel,
  noticeWhenLabel,
  stopDetours,
} from '@/lib/service-notices';
import {
  gpsAtLabel,
  gpsBackAt,
  gpsDetourRoutine,
  gpsHabitParts,
  gpsPassingTenths,
  gpsRepeatsLabel,
  gpsSinceLabel,
  isNewGpsDetour,
  resolveGpsDetours,
  stopGpsSections,
  stopName,
  sumRecent,
  type GpsDetour,
  type GpsDetourSection,
} from '@/lib/gps-detours';
import { anomalyGroup, anomalyNoticeIds, anomalyTitle, isAnomalyGroup, type ResolvedAnomalies } from '@/lib/anomalies';
import { stopCode } from '@/lib/stop-lines';
import type { StopDetourKind } from '@/lib/stop-schedule-list';
import { cn } from '@/lib/utils';
import { ANOMALIES_IDLE_REFRESH_MS } from '@/realtime/anomalies';
import { useBypassedStops } from '@/realtime/bypassed-stops';
import { useGpsDetourSections } from '@/realtime/gps-detours';
import { indexLiveServices, visorServiceNames } from '@/realtime/live-arrivals';
import { useOfficialNotices, type OfficialNoticeItem } from '@/realtime/official-notices';
import type { Route } from '@/types/transport';

export const CLOCK_MS = 60_000;

// Avisos quitados del mapa en esta visita (la ficha los sigue mostrando).
let dismissed: ReadonlySet<string> = new Set();
const listeners = new Set<() => void>();
export function dismissNotices(ids: readonly string[]): void {
  dismissed = new Set([...dismissed, ...ids]);
  for (const listener of listeners) listener();
}
export function subscribeDismissed(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
export const getDismissed = () => dismissed;

export interface DetourLine {
  service: string;
  code: string;
  color: string;
  routeId: string;
  directionId: 0 | 1;
}

export type SelectRoute = (routeId: string, directionId?: 0 | 1) => void;

/**
 * Los desvíos que ve el GPS (los que siguen y los que terminaron hace poco),
 * ya llevados a las líneas del visor, sin los que tienen aviso curado y con
 * la feria libre de hoy y el aviso oficial junto a cada uno (las ferias y los
 * avisos oficiales bajan solo si hay desvíos).
 */
function useGpsDetours(now: number): GpsDetourSection[] {
  const items = useGpsDetourSections();
  const ferias = useFerias(items.length > 0);
  const official = useOfficialNotices(items.length > 0);
  const routesVersion = useRoutesVersion();
  // La hora solo cambia qué avisos curados rigen, qué desvíos terminados se siguen mostrando y qué ferias están en la calle: basta con el minuto.
  const minute = Math.floor(now / 60_000);
  return useMemo(() => {
    void routesVersion;
    return resolveGpsDetours(items, ROUTES, minute * 60_000, SERVICE_NOTICES, ferias, official);
  }, [items, routesVersion, minute, ferias, official]);
}

/** Lo que se puede dibujar en el mapa: los desvíos del GPS (detourDrawings deja fuera los que terminaron) y los de los avisos curados vigentes. */
function useDetoursToDraw(now: number): DetourToDraw[] {
  const gps = useGpsDetours(now);
  const routesVersion = useRoutesVersion();
  const minute = Math.floor(now / 60_000);
  return useMemo(() => {
    void routesVersion;
    return [...gps, ...noticeDetoursToDraw(activeServiceNotices(minute * 60_000), ROUTES)];
  }, [gps, routesVersion, minute]);
}

/** Los paraderos por donde las micros van por otra calle, en las líneas del visor. Sin `enabled` no se piden (queda lo que ya llegó). */
function useBypassedDirections(enabled = true): BypassedDirection[] {
  const list = useBypassedStops(enabled);
  const routesVersion = useRoutesVersion();
  return useMemo(() => {
    void routesVersion;
    return list ? resolveBypassedStops(list.lines, ROUTES) : [];
  }, [list, routesVersion]);
}

/** Los paraderos por donde las micros van por otra calle, para dibujar: solo con la ficha de una línea o de un paradero. */
function useBypassToDraw(enabled: boolean): DetourToDraw[] {
  const directions = useBypassedDirections(enabled);
  return useMemo(() => (enabled ? bypassDetoursToDraw(directions, ROUTES) : []), [directions, enabled]);
}

/**
 * Los desvíos dibujados en el mapa para lo que se está mirando; sin nada que
 * mirar (null), ninguno y sin reloj. Los paraderos por donde las micros van
 * por otra calle, solo en la ficha de una línea o de un paradero: la de
 * avisos no los lista. Y los cortes avisados de hoy que la ficha muestra:
 * todos con la de avisos, los de la línea con la suya y los de cerca con la
 * de un paradero (corteShows).
 */
export function useDetourDrawings(view: DetourView | null): DetourDrawing[] {
  const now = useClock(CLOCK_MS, view != null);
  const detours = useDetoursToDraw(now);
  const bypass = useBypassToDraw(view != null && view.kind !== 'all');
  const cortes = useCortes(now);
  const routesVersion = useRoutesVersion();
  return useMemo(() => {
    void routesVersion;
    if (!view) return [];
    const alone = cortes.filter((corte) => corteShows(corte, view, ROUTES)).flatMap((corte) => noticeDrawing(corte.notice) ?? []);
    return [...detourDrawings([...detours, ...bypass], ROUTES, view), ...alone];
  }, [detours, bypass, cortes, view, routesVersion]);
}

export const OFFICIAL_ID = 'cortes-avisados';

/** «Corte avisado» o «3 cortes avisados». */
export const cortesTitle = (count: number): string => (count === 1 ? 'Corte avisado' : `${count} cortes avisados`);

/** Un corte avisado de hoy, con los sentidos de las micros que pasan por él. */
export interface CorteOfDay {
  notice: OfficialNoticeItem;
  directions: readonly CorteDirection[];
  /** Si rige ahora o empieza dentro de dos horas: lo cuenta el chip del mapa. */
  soon: boolean;
}

// Por dónde pasa cada corte: una vez por aviso (cada lista que llega trae avisos nuevos) y versión de las líneas, para todas las fichas.
const corteDirectionsCache = new WeakMap<OfficialNoticeItem, { version: number; directions: CorteDirection[] }>();

function corteDirections(notice: OfficialNoticeItem, version: number): CorteDirection[] {
  const known = corteDirectionsCache.get(notice);
  if (known && known.version === version) return known.directions;
  const directions = noticeDirections(notice, ROUTES);
  corteDirectionsCache.set(notice, { version, directions });
  return directions;
}

/**
 * Los cortes avisados de hoy que no terminaron y por donde pasan micros del
 * visor (los demás no se muestran), con sus sentidos. Los avisos se piden
 * siempre: el chip del mapa los cuenta.
 */
function useCortes(now: number): CorteOfDay[] {
  const notices = useOfficialNotices(true);
  const routesVersion = useRoutesVersion();
  const minute = Math.floor(now / 60_000);
  return useMemo(() => {
    const at = minute * 60_000;
    return cortesOfDay(notices, at).flatMap((notice) => {
      const directions = corteDirections(notice, routesVersion);
      return directions.length > 0 ? [{ notice, directions, soon: corteSoon(notice, at) }] : [];
    });
  }, [notices, routesVersion, minute]);
}

/** Los sentidos del corte que paran en este paradero, si queda a OFFICIAL_NEAR_M o menos del corte; si no, ninguno. */
function corteDirectionsAtStop(corte: CorteOfDay, stopId: string, routes: readonly Route[]): CorteDirection[] {
  const stop = GTFS_STOPS.find((s) => s.id === stopId);
  if (!stop || noticeMeters([stop.lat, stop.lng], corte.notice) > OFFICIAL_NEAR_M) return [];
  return corte.directions.filter((d) =>
    routes
      .find((r) => r.id === d.routeId)
      ?.directions?.find((x) => x.directionId === d.directionId)
      ?.stops.some((s) => s.id === stopId),
  );
}

/** Si la ficha que se mira muestra el corte: la de avisos, la de una línea que pasa por él o la de un paradero cerca donde para una. */
function corteShows(corte: CorteOfDay, view: DetourView, routes: readonly Route[]): boolean {
  if (view.kind === 'all') return true;
  if (view.kind === 'route') {
    return corte.directions.some((d) => d.routeId === view.routeId && (view.directionId == null || d.directionId === view.directionId));
  }
  return corteDirectionsAtStop(corte, view.stopId, routes).length > 0;
}

/** Lleva el mapa al corte. */
function showCorteOnMap(notice: OfficialNoticeItem): void {
  const drawing = noticeDrawing(notice);
  if (drawing && drawing.bounds.length > 0) flyMapTo({ kind: 'bounds', path: drawing.bounds });
}

/** Una línea en insignia: un sentido, o la línea entera (null) si pasan los dos. */
type BadgeLine = Omit<DetourLine, 'directionId'> & { directionId: 0 | 1 | null };

/** Las líneas de un corte como insignias: con el código de la línea si pasan sus dos sentidos («43J/T») y el del sentido si pasa uno. */
function corteLines(directions: readonly CorteDirection[], routes: readonly Route[]): BadgeLine[] {
  const byRoute = new Map<string, Set<0 | 1>>();
  for (const d of directions) byRoute.set(d.routeId, (byRoute.get(d.routeId) ?? new Set<0 | 1>()).add(d.directionId));
  return [...byRoute].flatMap(([routeId, dirs]) => {
    const route = routes.find((r) => r.id === routeId);
    if (!route) return [];
    const directionId = dirs.size > 1 ? null : [...dirs][0];
    return [{ service: routeId, code: directionCode(route, directionId), color: route.color, routeId, directionId }];
  });
}

/** «7 líneas pasan por el corte.» */
export function cortesLead(cortes: readonly Pick<CorteOfDay, 'directions'>[]): string {
  const lines = new Set(cortes.flatMap((c) => c.directions.map((d) => d.routeId))).size;
  const where = cortes.length === 1 ? 'el corte' : 'los cortes';
  return lines === 1 ? `Una línea pasa por ${where}.` : `${lines} líneas pasan por ${where}.`;
}

/** Las insignias de un corte en la ficha de avisos: uno en el centro puede tener decenas de líneas. */
const CORTE_BADGES_MAX = 12;

/** Qué es el corte, como encabezado de su detalle. */
const CORTE_HEADINGS = { obra: 'Trabajos en la calle', evento: 'Evento en la calle', otro: 'Corte de tránsito' } as const;

/**
 * El detalle de los cortes avisados de hoy en la ficha de avisos: por corte,
 * qué es y en qué comuna, la etiqueta del aviso (su calle y su horario, con
 * el enlace a su ficha), las líneas que pasan por él y «Ver en el mapa».
 */
export function CortesDetails({ cortes, now, onSelectRoute }: { cortes: readonly CorteOfDay[]; now: number; onSelectRoute: SelectRoute }) {
  return (
    <div className={DETAILS} data-service-notice-details>
      {cortes.map(({ notice, directions, soon }) => (
        <section key={notice.id} data-official-corte={soon ? 'soon' : 'later'}>
          <h3 className={cn(HEADING, 'flex items-baseline justify-between gap-2')}>
            <span>{CORTE_HEADINGS[noticeKind(notice)]}</span>
            {notice.comuna && <span className="shrink-0 font-normal text-muted-foreground">{notice.comuna}</span>}
          </h3>
          <OfficialChip className="mb-2" notice={notice} now={now} link />
          <LineBadges lines={corteLines(directions, ROUTES)} onSelectRoute={onSelectRoute} max={CORTE_BADGES_MAX} />
          <ShowOnMapButton className="mt-2" onClick={() => showCorteOnMap(notice)} />
        </section>
      ))}
    </div>
  );
}

const ALL: DetourView = { kind: 'all' };

/** Lleva el mapa al desvío, encuadrado como se dibuja para lo que se mira. */
function showDetourOnMap(detour: DetourToDraw | undefined, view: DetourView): void {
  const [drawing] = detour ? detourDrawings([detour], ROUTES, view) : [];
  if (drawing && drawing.bounds.length > 0) flyMapTo({ kind: 'bounds', path: drawing.bounds });
}

/** El desvío de un aviso curado como desvío para dibujar, con las líneas que se le pasan. */
function noticeDetourToDraw(notice: ServiceNotice, detour: ServiceDetour, routes: readonly Route[]): DetourToDraw | undefined {
  return noticeDetoursToDraw([{ ...notice, detours: [detour] }], routes)[0];
}

export function ShowOnMapButton({ onClick, className }: { onClick: () => void; className?: string }) {
  return (
    <Button type="button" size="sm" variant="outline" className={cn('gap-1.5', className)} onClick={onClick} data-detour-show>
      <MapPinned className="size-3.5 text-stale" aria-hidden />
      Ver en el mapa
    </Button>
  );
}

/** Las líneas de un desvío del GPS, o de un paradero por donde van por otra calle, como insignias. */
function gpsLines(detours: readonly Pick<GpsDetour, 'routeId' | 'directionId' | 'code' | 'color'>[]): DetourLine[] {
  return detours.map((d) => ({ service: `${d.routeId}#${d.directionId}`, code: d.code, color: d.color, routeId: d.routeId, directionId: d.directionId }));
}

/** Las líneas de un desvío con su código y color del visor, en el orden del aviso. */
function useDetourLines(detour: ServiceDetour): DetourLine[] {
  const routesVersion = useRoutesVersion();
  return useMemo(() => {
    void routesVersion;
    const services = indexLiveServices(ROUTES);
    return detour.lines.flatMap((service) => {
      const match = services.get(service);
      if (!match) return [];
      const { route, direction } = match;
      return [{ service, code: directionCode(route, direction.directionId), color: route.color, routeId: route.id, directionId: direction.directionId }];
    });
  }, [detour, routesVersion]);
}

/** Las insignias de las líneas, cada una abre su ficha (en su sentido, o la línea entera sin él); con `max`, las primeras y «+N» (como StopLineBadges). */
export function LineBadges({ lines, onSelectRoute, max }: { lines: readonly BadgeLine[]; onSelectRoute: SelectRoute; max?: number }) {
  const shown = max == null ? lines : lines.slice(0, max);
  const more = lines.length - shown.length;
  return (
    <ul className="flex flex-wrap items-center gap-1" aria-label="Líneas">
      {shown.map((line) => (
        <li key={line.service}>
          <button
            type="button"
            className="rounded focus-ring"
            onClick={() => onSelectRoute(line.routeId, line.directionId ?? undefined)}
            aria-label={`Abrir la línea ${line.code}`}
          >
            <RouteBadge code={line.code} color={line.color} size="sm" />
          </button>
        </li>
      ))}
      {more > 0 && (
        <li className="text-nota tabular-nums text-muted-foreground" data-line-badges-more={more}>
          +{more}
          <span className="sr-only"> {more === 1 ? 'línea' : 'líneas'} más</span>
        </li>
      )}
    </ul>
  );
}

function SourceLinks({ notice }: { notice: ServiceNotice }) {
  return (
    <>
      {notice.sources.map((source, i) => (
        <span key={source.url}>
          {i > 0 && ' · '}
          <a href={source.url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
            {source.label}
            <span className="sr-only"> (abre en otra pestaña)</span>
          </a>
        </span>
      ))}
    </>
  );
}

export const HEADING = 'mb-1 text-detalle font-semibold text-foreground';
/** El detalle de un aviso en su ficha: bajo el resumen, alineado con el título (tras el chevron). */
export const DETAILS = 'space-y-3 pb-3 pl-5 pt-2 text-detalle leading-snug';

export function DetourDetails({
  notice,
  now,
  onSelectRoute,
  onSelectStop,
}: {
  notice: ServiceNotice;
  now: number;
  onSelectRoute: SelectRoute;
  onSelectStop: (stopId: string) => void;
}) {
  return (
    <div className={DETAILS} data-service-notice-details>
      {notice.detours.map((detour) => (
        <DetourSection key={detour.label} notice={notice} detour={detour} now={now} onSelectRoute={onSelectRoute} onSelectStop={onSelectStop} />
      ))}
      {notice.announcedDetours.length > 0 && (
        <section>
          <h3 className={HEADING}>También anunciados</h3>
          <ul className="space-y-0.5 text-muted-foreground">
            {notice.announcedDetours.map((d) => (
              <li key={d.label}>
                <span className="text-foreground">{d.label}:</span> {d.via.charAt(0).toLowerCase() + d.via.slice(1)}.
              </li>
            ))}
          </ul>
          <p className="mt-1 text-muted-foreground">El GPS de {noticeCheckedLabel(notice, now)} no los muestra: esas micros seguían por su recorrido.</p>
        </section>
      )}
      <section>
        <h3 className={HEADING}>Calles cortadas</h3>
        <ul className="list-disc space-y-0.5 pl-4 text-muted-foreground">
          {notice.closures.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
      </section>
      <p className="text-muted-foreground">
        Fuente: <SourceLinks notice={notice} />.
      </p>
    </div>
  );
}

function DetourSection({
  notice,
  detour,
  now,
  onSelectRoute,
  onSelectStop,
}: {
  notice: ServiceNotice;
  detour: ServiceDetour;
  now: number;
  onSelectRoute: SelectRoute;
  onSelectStop: (stopId: string) => void;
}) {
  const lines = useDetourLines(detour);
  const stops = detour.skippedStops.flatMap((id) => GTFS_STOPS.filter((s) => s.id === id));
  return (
    <section data-service-detour>
      <h3 className={cn(HEADING, 'flex items-baseline justify-between gap-2')}>
        <span>{detour.label}</span>
        <span className="shrink-0 font-normal text-muted-foreground">GPS, {noticeCheckedLabel(notice, now)}</span>
      </h3>
      <p className="mb-1.5">{detour.via}.</p>
      <LineBadges lines={lines} onSelectRoute={onSelectRoute} />
      <p className="mt-1.5 text-muted-foreground">{detour.evidence}</p>
      {stops.length > 0 && <ShowOnMapButton className="mt-2" onClick={() => showDetourOnMap(noticeDetourToDraw(notice, detour, ROUTES), ALL)} />}
      {stops.length > 0 && (
        <>
          <h4 className="mt-2 text-detalle font-medium text-foreground">Paraderos por donde no pasan</h4>
          <List className="-mx-1 px-1">
            {stops.map((stop) => (
              <StopRow key={stop.id} name={stop.name ?? 'Paradero'} code={stopCode(stop.id)} onClick={() => onSelectStop(stop.id)} />
            ))}
          </List>
        </>
      )}
    </section>
  );
}

export const GPS_ID = 'gps';
export const GPS_TITLE = 'Desvíos que ve el GPS';

/**
 * Avisos vigentes: los curados, los cortes avisados de hoy y, si alguno es
 * novedad, el de los desvíos que ve el GPS (`ids`, lo que cuenta el chip del
 * mapa). Uno que a esta hora es lo de siempre (o se repite) no hace salir el
 * chip. `gps` los trae todos, también los que terminaron hace poco, para la
 * ficha de avisos. `cortes`, los de hoy que no terminaron; el chip los cuenta
 * desde dos horas antes de que empiecen. `anomalies` es lo que no anda como
 * lo común: cada taco y cada línea que no pasa va en `ids`, pero el chip los
 * cuenta como un aviso por tipo (anomalyGroup). `every`: cada cuánto se
 * quiere al día eso último (con el chip solo, menos seguido).
 */
export function useActiveNotices(
  now: number,
  every = ANOMALIES_IDLE_REFRESH_MS,
): { notices: ServiceNotice[]; cortes: CorteOfDay[]; gps: GpsDetourSection[]; anomalies: ResolvedAnomalies; ids: string[] } {
  const notices = activeServiceNotices(now);
  const cortes = useCortes(now);
  const gps = useGpsDetours(now);
  const anomalies = useResolvedAnomalies(true, every);
  const fresh = gps.some(isNewGpsDetour);
  const soon = cortes.some((c) => c.soon);
  return {
    notices,
    cortes,
    gps,
    anomalies,
    ids: [...notices.map((n) => n.id), ...(soon ? [OFFICIAL_ID] : []), ...(fresh ? [GPS_ID] : []), ...anomalyNoticeIds(anomalies)],
  };
}

/** El aviso del chip de cada id: un aviso curado, los desvíos del GPS o un tipo de lo que no anda como lo común. */
const noticeGroup = (id: string): string => anomalyGroup(id) ?? id;

/**
 * Lo que dice el chip: con un aviso, su título (con los cortes avisados,
 * cuántos rigen o empiezan pronto); con más, cuántos son («N avisos de
 * desvío» si todos son desvíos).
 */
export function chipLabel(
  shown: readonly string[],
  notices: readonly ServiceNotice[],
  anomalies: ResolvedAnomalies,
  cortes: readonly Pick<CorteOfDay, 'soon'>[] = [],
): string | null {
  const groups = [...new Set(shown.map(noticeGroup))];
  if (groups.length === 0) return null;
  if (groups.length > 1) {
    const detours = groups.every((g) => g === GPS_ID || notices.some((n) => n.id === g));
    return detours ? `${groups.length} avisos de desvío` : `${groups.length} avisos`;
  }
  // El grupo ya es el aviso («tacos»), no el id de un taco: con solo tacos, el chip dice cuántos.
  const [group] = groups;
  if (isAnomalyGroup(group)) return anomalyTitle(group, anomalies);
  if (group === OFFICIAL_ID) return cortesTitle(cortes.filter((c) => c.soon).length);
  return notices.find((n) => n.id === group)?.title ?? GPS_TITLE;
}

/**
 * Fila de avisos de la barra «Ahora en el mapa» mientras rige alguno: abre la
 * ficha de avisos. Con uno solo dice su título; con más, cuántos son. Antes
 * era un chip suelto bajo el control de micros; ahora es parte de la misma
 * tarjeta (unificación del 11-12-2026).
 */
export function ServiceNoticeRow({ onOpen }: { onOpen: () => void }) {
  const now = useClock(CLOCK_MS);
  const closed = useSyncExternalStore(subscribeDismissed, getDismissed, getDismissed);
  const { notices, cortes, anomalies, ids } = useActiveNotices(now);
  const shown = ids.filter((id) => !closed.has(id));
  const label = chipLabel(shown, notices, anomalies, cortes);
  if (label == null) return null;
  return (
    <button
      type="button"
      onClick={onOpen}
      data-service-notice-chip={new Set(shown.map(noticeGroup)).size}
      className="flex min-h-11 w-full items-center gap-1.5 rounded-b-lg border-t py-1 pl-2.5 pr-2 text-left text-cuerpo first:rounded-t-lg first:border-t-0 font-medium animate-fade-in transition-colors hover:bg-accent focus-ring md:min-h-9"
    >
      <AlertTriangle className="size-3.5 shrink-0 text-stale" aria-hidden />
      <span className="min-w-0 flex-1">{label}</span>
      <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
    </button>
  );
}

/** Por qué hay un tramo (un aviso oficial, o por qué no es novedad), o «nuevo» si no se sabe: cada etiqueta del resumen de la ficha de avisos. */
export type GpsSummaryCause = 'aviso' | 'feria' | 'habitual' | 'repite' | 'nuevo';

/**
 * El resumen de los desvíos del GPS en la ficha de avisos: cuántas líneas
 * dejan su recorrido (`lead`) y por qué, en etiquetas (`causes`): con uno
 * solo, o todos por el mismo aviso oficial o la misma feria, las del tramo
 * (`section`); con varios, cuántos con aviso oficial, cuántos por ferias
 * libres, cuántos lo de siempre, cuántos se repiten y cuántos son nuevos. Que
 * de un nuevo puede no haber aviso oficial lo dice su tramo. Si terminaron
 * todos, en vez de etiquetas una frase (`detail`): cuándo.
 */
export function gpsSummary(
  sections: readonly GpsDetourSection[],
  now: number,
): { lead: string; detail: string | null; causes: { kind: GpsSummaryCause; count: number; section?: GpsDetourSection }[] } {
  const active = sections.filter((s) => s.endedAt == null);
  if (active.length === 0) {
    const last = Math.max(...sections.map((s) => gpsBackAt(s) ?? 0));
    return {
      lead: sections.length === 1 ? 'Terminó el desvío.' : `Terminaron ${sections.length} desvíos.`,
      detail: `Las micros volvieron a pasar ${gpsAtLabel(last, now)}.`,
      causes: [],
    };
  }
  const lines = new Set(active.flatMap((s) => s.lines.map((l) => l.code))).size;
  const where = active.length > 1 ? ` en ${active.length} lugares` : '';
  // Si en alguno siguen pasando algunas micros, no se dice que las líneas dejan su recorrido: sus micros.
  const partial = active.some((s) => (gpsPassingTenths(s.recent) ?? 0) > 0);
  const lead = partial
    ? `Micros de ${lines === 1 ? 'una línea' : `${lines} líneas`} dejan su recorrido${where}.`
    : `${lines === 1 ? 'Una línea deja' : `${lines} líneas dejan`} su recorrido${where}.`;
  // El aviso oficial primero: dice por qué, aunque además haya feria o sea lo de siempre.
  const kindOf = (s: GpsDetourSection): GpsSummaryCause => (s.notice ? 'aviso' : (gpsDetourRoutine(s) ?? 'nuevo'));
  const kinds: GpsSummaryCause[] = ['aviso', 'feria', 'habitual', 'repite', 'nuevo'];
  const counts = kinds.map((kind) => ({ kind, count: active.filter((s) => kindOf(s) === kind).length })).filter((c) => c.count > 0);
  // Uno solo, o todos por el mismo aviso o la misma feria: la etiqueta del tramo, con sus datos.
  const same = (key: (s: GpsDetourSection) => string | number | null) => new Set(active.map(key)).size === 1;
  const oneCause =
    counts.length === 1 &&
    ((counts[0].kind === 'aviso' && same((s) => s.notice?.id ?? null) && same((s) => s.feria?.id ?? null)) ||
      (counts[0].kind === 'feria' && same((s) => s.feria?.id ?? null)));
  if (active.length === 1 || oneCause) {
    return { lead, detail: null, causes: [{ kind: kindOf(active[0]), count: active.length, section: active[0] }] };
  }
  return { lead, detail: null, causes: counts };
}

/**
 * Cuántas de cada 10 micros pasan por esos paraderos, si es una parte: entre
 * 1 y 9. Null si no pasa ninguna, si terminó o si no se sabe (las fichas
 * dicen entonces que no pasan).
 */
function partialTenths(section: Pick<GpsDetourSection, 'endedAt'>, recent: GpsDetourSection['recent']): number | null {
  if (section.endedAt != null) return null;
  const tenths = gpsPassingTenths(recent);
  return tenths != null && tenths > 0 ? tenths : null;
}

/**
 * En un paradero, cuántas de cada 10 micros de las líneas que se lo saltan
 * pasan, si es una parte (partialTenths): lo de las últimas micros de esas
 * líneas, el del tramo si son todas las suyas.
 */
function stopPassingTenths(section: GpsDetourSection, lines: readonly GpsDetour[]): number | null {
  return partialTenths(section, lines.length === section.lines.length ? section.recent : sumRecent(lines));
}

/** «8 de cada 10 micros se desvían» cuando es una parte (`tenths`: las que pasan). */
const leavingText = (tenths: number, gps = '') => `${10 - tenths} de cada 10 micros${gps} se desvían`;

/** Los nombres para dibujar el tramo (DetourStrip): sus puntas y los paraderos por donde no pasan. */
const stripNames = (d: Pick<GpsDetourSection, 'fromStopId' | 'toStopId'>, stopIds: readonly string[]) => ({
  from: d.fromStopId ? stopName(d.fromStopId) : null,
  to: d.toStopId ? stopName(d.toStopId) : null,
  skipped: stopIds.map(stopName),
});

/**
 * Por qué hay desvío, en etiquetas: el aviso oficial de un corte o un evento
 * ahí («Aviso oficial · Abdón Cifuentes · 09:00–16:00»; con `link`, lleva a su
 * ficha); la feria libre de hoy en esa calle («Feria libre · Av. Central ·
 * 07:00–16:00»); lo de siempre a esta hora, según lo normal por hora y tipo de
 * día del recolector («Lo de siempre · días hábiles · 07:00–09:00»), o, si no,
 * que sus paraderos ya tuvieron aviso otros días a la misma hora («Se repite ·
 * ayer»). Pueden ir juntas. Si es novedad y no hay aviso oficial, «Puede no
 * haber aviso oficial» (con lo de otros días, si lo hay: que pasó ayer no lo
 * hace lo de siempre).
 */
function GpsCauses({
  section,
  now,
  link = false,
  className,
}: {
  section: Pick<GpsDetourSection, 'repeats' | 'habit' | 'feria' | 'notice' | 'endedAt'>;
  now: number;
  /** El aviso oficial como enlace a su ficha: no dentro del resumen plegable (es un botón). */
  link?: boolean;
  className?: string;
}) {
  const habit = section.habit ? gpsHabitParts(section.habit) : null;
  const chips: ReactNode[] = [];
  if (section.notice) {
    chips.push(<OfficialChip key="notice" notice={section.notice} now={now} link={link} data-gps-notice={section.notice.id} />);
  }
  if (section.feria) chips.push(<FeriaChip key="feria" feria={section.feria} data-gps-feria={section.feria.id} />);
  if (habit && section.habit?.hours) {
    chips.push(<HistoryChip key="habit" label="Lo de siempre" details={[habit.days, { hours: habit.hours }]} data-gps-habit={section.habit.hours.join('-')} />);
  } else if (section.repeats.length > 0) {
    chips.push(<HistoryChip key="repeats" label="Se repite" details={[gpsRepeatsLabel(section.repeats, now)]} data-gps-repeats={section.repeats.length} />);
  }
  if (isNewGpsDetour(section) && !section.notice) chips.push(<NoNoticeChip key="new" data-gps-new />);
  if (chips.length === 0) return null;
  // Un span: también va dentro del resumen plegable (<summary>, solo texto).
  return <span className={cn('flex flex-wrap gap-1.5', className)}>{chips}</span>;
}

/** Las etiquetas del resumen de la ficha de avisos (gpsSummary). */
export function GpsSummaryCauses({ causes, now }: { causes: ReturnType<typeof gpsSummary>['causes']; now: number }) {
  const [first] = causes;
  if (causes.length === 1 && first.section) return <GpsCauses section={first.section} now={now} />;
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  return (
    <span className="flex flex-wrap gap-1.5">
      {causes.map(({ kind, count }) => {
        if (kind === 'aviso') {
          return <CauseChip key={kind} tone="official" icon={<Megaphone aria-hidden />} label={`${count} con aviso oficial`} details={[]} data-gps-cause={kind} />;
        }
        if (kind === 'feria') {
          return <CauseChip key={kind} tone="feria" icon={<Store aria-hidden />} label={plural(count, 'por feria libre', 'por ferias libres')} details={[]} data-gps-cause={kind} />;
        }
        if (kind === 'nuevo') {
          return <CauseChip key={kind} tone="stale" icon={<AlertTriangle aria-hidden />} label={plural(count, 'nuevo', 'nuevos')} details={[]} data-gps-cause={kind} />;
        }
        const label = kind === 'habitual' ? `${count} lo de siempre` : plural(count, 'se repite', 'se repiten');
        return <HistoryChip key={kind} label={label} details={[]} data-gps-cause={kind} />;
      })}
    </span>
  );
}

/** Resumen de un aviso en su ficha: título, cuándo y de qué se trata (una frase o, en su lugar, etiquetas). */
export function NoticeSummary({ title, lead, detail, causes }: { title: string; lead: string; detail?: string | null; causes?: ReactNode }) {
  return (
    <DisclosureSummary className="min-h-10 py-1 [&>svg]:mt-1">
      <span className="min-w-0 text-detalle leading-snug">
        <span className="flex items-center gap-1.5 text-destacado font-semibold">
          <AlertTriangle className="size-3.5 shrink-0 text-stale" aria-hidden />
          {title}
        </span>
        <span className="mt-0.5 block font-medium">{lead}</span>
        {detail && <span className="block text-muted-foreground">{detail}</span>}
        {causes && <span className="mt-1 block">{causes}</span>}
      </span>
    </DisclosureSummary>
  );
}

export { stopName };

export const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/**
 * El detalle de los desvíos que ve el GPS: por tramo, desde cuándo, por qué
 * hay desvío en etiquetas (el aviso oficial, la feria, lo de siempre, se
 * repite o, si es novedad, que puede no haber aviso oficial), el tramo
 * dibujado, qué líneas y por qué paraderos no pasan.
 */
export function GpsDetourDetails({
  sections,
  now,
  onSelectRoute,
  onSelectStop,
}: {
  sections: readonly GpsDetourSection[];
  now: number;
  onSelectRoute: SelectRoute;
  onSelectStop: (stopId: string) => void;
}) {
  return (
    <div className={DETAILS} data-service-notice-details>
      <p className="text-muted-foreground">Lo mide el GPS de las micros.</p>
      {sections.map((section) => {
        const ended = section.endedAt != null;
        const plural = new Set(section.lines.map((l) => l.code)).size > 1;
        const where = section.stopIds.length === 1 ? 'este paradero' : `estos ${section.stopIds.length} paraderos`;
        const tenths = partialTenths(section, section.recent);
        let title = `No ${plural ? 'pasan' : 'pasa'} por ${where}`;
        if (ended) title = `${plural ? 'Volvieron' : 'Volvió'} a pasar por ${where}`;
        else if (tenths != null) title = `Pasan menos micros por ${where}`;
        const strip = stripNames(section, section.stopIds);
        return (
          <section key={section.id} data-gps-detour={ended ? 'ended' : 'active'} data-gps-passing={tenths ?? undefined}>
            <h3 className={cn(HEADING, 'flex items-baseline justify-between gap-2')}>
              <span className="flex items-baseline gap-1.5">
                {ended && <CheckCircle2 className="size-3.5 shrink-0 translate-y-0.5 text-live" aria-hidden />}
                {title}
              </span>
              <span className="shrink-0 font-normal text-muted-foreground">
                {ended ? gpsAtLabel(gpsBackAt(section)!, now) : gpsSinceLabel(section.since, now)}
              </span>
            </h3>
            {ended ? (
              <p className="mb-1.5 text-muted-foreground">
                {capitalize(gpsSinceLabel(section.since, now))} no {plural ? 'pasaban' : 'pasaba'}.
              </p>
            ) : (
              <>
                <GpsCauses className="mb-2" section={section} now={now} link />
                {/* La lista de paraderos va debajo: en el tramo, solo cuántos. */}
                <DetourStrip className="mb-2" {...strip} countOnly partial={tenths != null} plural={plural || tenths != null} />
                {tenths != null && (
                  <p className="mb-1.5 flex items-start gap-2">
                    <TenthsMeter leaving={10 - tenths} />
                    <span>{leavingText(tenths)}.</span>
                  </p>
                )}
              </>
            )}
            <LineBadges lines={gpsLines(section.lines)} onSelectRoute={onSelectRoute} />
            {!ended && <ShowOnMapButton className="mt-2" onClick={() => showDetourOnMap(section, ALL)} />}
            <List className="-mx-1 mt-1 px-1">
              {section.stopIds.flatMap((id) => {
                const stop = GTFS_STOPS.find((s) => s.id === id);
                return stop ? [<StopRow key={id} name={stop.name ?? 'Paradero'} code={stopCode(id)} onClick={() => onSelectStop(id)} />] : [];
              })}
            </List>
          </section>
        );
      })}
    </div>
  );
}

/**
 * Nota en la ficha de una línea: qué sentido va desviado hoy y por dónde.
 * «Ver en el mapa» de un sentido que no es el que dibuja el mapa cambia
 * primero de sentido: el desvío se dibuja sobre su recorrido.
 */
export function RouteDetourNotice({
  route,
  directionId = null,
  onDirectionChange,
  className,
}: {
  route: Route;
  /** El sentido que dibuja el mapa; null, los dos. */
  directionId?: 0 | 1 | null;
  onDirectionChange?: (directionId: 0 | 1) => void;
  className?: string;
}) {
  const now = useClock(CLOCK_MS);
  const show = (detour: DetourToDraw | undefined, dir: 0 | 1) => {
    if (directionId != null && directionId !== dir) onDirectionChange?.(dir);
    showDetourOnMap(detour, { kind: 'route', routeId: route.id, directionId: dir });
  };
  const hits = (route.directions ?? []).flatMap((direction) => {
    const match = directionDetour(route, direction, now);
    return match ? [{ directionId: direction.directionId, ...match }] : [];
  });
  const gps = useGpsDetours(now).flatMap((section) =>
    section.lines.filter((d) => d.routeId === route.id).map((detour) => ({ section, detour })),
  );
  const bypass = useBypassedDirections().filter((d) => d.routeId === route.id);
  // Un corte que ya va como etiqueta de un desvío del GPS de esta línea no se repite.
  const tagged = new Set(gps.flatMap(({ section }) => (section.endedAt == null && section.notice ? [section.notice.id] : [])));
  const cortes = useCortes(now).flatMap((corte) => {
    if (tagged.has(corte.notice.id)) return [];
    const dirs = [...new Set(corte.directions.filter((d) => d.routeId === route.id).map((d) => d.directionId))];
    return dirs.length > 0 ? [{ corte, dirs }] : [];
  });
  if (hits.length === 0 && gps.length === 0 && bypass.length === 0 && cortes.length === 0) return null;
  const showCorte = (notice: OfficialNoticeItem, dirs: readonly (0 | 1)[]) => {
    if (directionId != null && !dirs.includes(directionId)) onDirectionChange?.(dirs[0]);
    showCorteOnMap(notice);
  };
  return (
    <div className={cn('space-y-1.5', className)} data-route-detour>
      {cortes.map(({ corte: { notice, soon }, dirs }) => {
        const Icon = NOTICE_ICONS[noticeKind(notice)];
        // Si pasa por un solo sentido de los dos, cuál.
        const one = dirs.length === 1 && (route.directions?.length ?? 0) > 1;
        return (
          <Notice key={`corte-${notice.id}`} tone="official" icon={<Icon />} data-official-corte={soon ? 'soon' : 'later'}>
            <p>
              <strong className="font-semibold">
                {one ? `${directionName(route, dirs[0])}: corte avisado en su recorrido` : 'Corte avisado en su recorrido'}
              </strong>
            </p>
            <OfficialChip className="mt-1.5" notice={notice} now={now} link />
            <ShowOnMapButton className="mt-2" onClick={() => showCorte(notice, dirs)} />
          </Notice>
        );
      })}
      {gps.map(({ section, detour: d }) => {
        const stops = d.stopIds.map(stopName);
        if (d.endedAt != null) {
          return (
            <div key={`gps-${section.id}-${d.directionId}`} data-gps-detour="ended">
              <Notice tone="success" icon={<CheckCircle2 />}>
                <p className="flex flex-wrap items-baseline justify-between gap-x-2">
                  <strong className="font-semibold">{directionName(route, d.directionId)}: volvió a su recorrido</strong>
                  <span className="text-muted-foreground">{gpsAtLabel(gpsBackAt(d)!, now)}</span>
                </p>
                <p className="mt-1 text-muted-foreground">
                  {capitalize(gpsSinceLabel(d.since, now))} el GPS veía que no pasaba por {listJoin(stops)}.
                </p>
              </Notice>
            </div>
          );
        }
        // Si de sus últimas micros algunas siguen pasando, se dice de cuántas de cada 10 y no de la línea.
        const tenths = partialTenths(d, d.recent);
        const where = stops.length === 1 ? 'un paradero' : `${stops.length} paraderos`;
        const others = new Set(section.lines.filter((l) => l.routeId !== route.id).map((l) => l.code)).size;
        const evidence = tenths != null ? leavingText(tenths, ' con GPS') : d.micros === 1 ? 'Lo muestra una micro con GPS' : `Lo muestran ${d.micros} micros con GPS`;
        const strip = stripNames(d, d.stopIds);
        return (
          <div key={`gps-${section.id}-${d.directionId}`} data-gps-detour="active" data-gps-passing={tenths ?? undefined}>
            <Notice tone="warning" icon={<AlertTriangle />}>
              <p className="flex flex-wrap items-baseline justify-between gap-x-2">
                <strong className="font-semibold">
                  {directionName(route, d.directionId)}: {tenths != null ? `pasan menos micros por ${where}` : `no pasa por ${where}`}
                </strong>
                <span className="text-muted-foreground">{gpsSinceLabel(d.since, now)}</span>
              </p>
              <GpsCauses className="mt-2" section={section} now={now} link />
              <DetourStrip className="mt-2" {...strip} partial={tenths != null} plural={tenths != null} />
              <p className="mt-2 flex items-start gap-2 text-muted-foreground">
                {tenths != null && <TenthsMeter leaving={10 - tenths} />}
                <span>
                  {evidence}
                  {others > 0 && (others === 1 ? '; otra línea hace lo mismo' : `; otras ${others} líneas hacen lo mismo`)}.
                </span>
              </p>
              <ShowOnMapButton className="mt-2" onClick={() => show(section, d.directionId)} />
            </Notice>
          </div>
        );
      })}
      {hits.map(({ directionId: dir, notice, detour }) => {
        const stops = detour.skippedStops.flatMap((id) => {
          const onRoute = route.directions?.find((d) => d.directionId === dir)?.stops.some((s) => s.id === id);
          const stop = onRoute ? GTFS_STOPS.find((s) => s.id === id) : undefined;
          return stop ? [stop.name ?? stopCode(id) ?? id] : [];
        });
        return (
          <Notice key={`${notice.id}-${dir}`} tone="warning" icon={<AlertTriangle />}>
            <p>
              <strong className="font-semibold">
                {directionName(route, dir)}: desvío. {noticeWhenLabel(notice, now)}.
              </strong>{' '}
              {detour.via}.{stops.length > 0 && ` No pasa por ${listJoin(stops)}.`}
            </p>
            <p className="mt-1 text-muted-foreground">
              {notice.reason}. GPS, {noticeCheckedLabel(notice, now)}. Fuente: <SourceLinks notice={notice} />
            </p>
            {stops.length > 0 && <ShowOnMapButton className="mt-2" onClick={() => show(noticeDetourToDraw(notice, detour, [route]), dir)} />}
          </Notice>
        );
      })}
      {bypass.map((d) => (
        <RouteBypassNotice key={`otra-calle-${d.directionId}`} route={route} direction={d} now={now} onShow={(toDraw) => show(toDraw, d.directionId)} />
      ))}
    </div>
  );
}

/**
 * Un sentido de la línea que no pasa por unos paraderos de su recorrido
 * oficial porque sus micros van por otra calle, con la evidencia. «Ver en el
 * mapa» dibuja el recorrido oficial por donde no pasan y esos paraderos.
 */
function RouteBypassNotice({
  route,
  direction,
  now,
  onShow,
}: {
  route: Route;
  direction: BypassedDirection;
  now: number;
  onShow: (toDraw: DetourToDraw) => void;
}) {
  const names = direction.stops.map((s) => stopName(s.stopId));
  const destination = route.directions?.find((d) => d.directionId === direction.directionId)?.destination;
  const runs = bypassDetoursToDraw([direction], ROUTES).flatMap((group) => group.lines);
  const toDraw: DetourToDraw = { id: `otra-calle:${direction.routeId}#${direction.directionId}`, lines: runs, paths: [], endedAt: null };
  return (
    <div data-route-bypass={direction.directionId}>
      <Notice tone="warning" icon={<AlertTriangle />}>
        {/* El sentido en su insignia y los paraderos dibujados como en un desvío (DetourStrip), sin oraciones. */}
        <p className="font-semibold">
          <span className="mr-1.5 inline-flex align-middle">
            <RouteBadge code={directionCode(route, direction.directionId)} color={route.color} size="sm" />
          </span>
          {destination ? `a ${destination}: va por otra calle` : 'Va por otra calle'}
        </p>
        <DetourStrip className="mt-1.5" from={null} to={null} skipped={names} plural={false} />
        <BypassEvidence className="mt-1.5" {...bypassEvidenceFigures(evidenceAcrossStops(direction.stops), 'ahí', now)} />
        {runs.length > 0 && <ShowOnMapButton className="mt-2" onClick={() => onShow(toDraw)} />}
      </Notice>
    </div>
  );
}

/** Los sentidos de estas líneas que pasan por el paradero y que el desvío deja fuera. */
function detourLinesAtStop(stopId: string, routes: readonly Route[], detour: ServiceDetour): DetourLine[] {
  return routes.flatMap((route) =>
    (route.directions ?? []).flatMap((direction) => {
      if (!direction.stops.some((s) => s.id === stopId)) return [];
      const service = visorServiceNames(route.code, direction).find((name) => detour.lines.includes(name));
      return service
        ? [{ service, code: directionCode(route, direction.directionId), color: route.color, routeId: route.id, directionId: direction.directionId }]
        : [];
    }),
  );
}

/**
 * Los sentidos («routeId#directionId») que no pasan por este paradero: por un
 * aviso vigente, porque el GPS los ve saltárselo hoy (`fewer` si de sus
 * últimas micros algunas siguen pasando, como lo dice el aviso de arriba) o
 * porque sus micros van por otra calle desde hace días. Los lee el Horario
 * del paradero para no prometer una pasada que el aviso de arriba niega. Si
 * hay más de un motivo, manda el aviso curado y después el desvío de hoy.
 */
export function useStopDetouredDirections(stopId: string, routes: readonly Route[], now: number): ReadonlyMap<string, StopDetourKind> {
  const gps = stopGpsSections(stopId, useGpsDetours(now)).filter(({ section }) => section.endedAt == null);
  const bypass = stopBypasses(stopId, useBypassedDirections());
  const out = new Map<string, StopDetourKind>();
  for (const { direction: d } of bypass) out.set(`${d.routeId}#${d.directionId}`, 'bypass');
  for (const { section, lines } of gps) {
    const kind = stopPassingTenths(section, lines) != null ? 'fewer' : 'gps';
    for (const d of lines) {
      const key = `${d.routeId}#${d.directionId}`;
      // En dos desvíos a la vez, manda el que dice que no pasan.
      if (out.get(key) !== 'gps') out.set(key, kind);
    }
  }
  for (const { detour } of stopDetours(stopId, now)) {
    for (const line of detourLinesAtStop(stopId, routes, detour)) out.set(`${line.routeId}#${line.directionId}`, 'notice');
  }
  return out;
}

/** Nota en la ficha de un paradero: las líneas que hoy no pasan por él. */
export function StopDetourNotice({
  stopId,
  routes,
  onSelectRoute,
}: {
  stopId: string;
  routes: readonly Route[];
  onSelectRoute: SelectRoute;
}) {
  const now = useClock(CLOCK_MS);
  const matches = stopDetours(stopId, now);
  const gps = stopGpsSections(stopId, useGpsDetours(now));
  // Una línea que ya tiene aviso curado o desvío del GPS en este paradero no se repite como «va por otra calle».
  const told = new Set([
    ...gps.filter(({ section }) => section.endedAt == null).flatMap(({ lines }) => lines.map((l) => `${l.routeId}#${l.directionId}`)),
    ...matches.flatMap(({ detour }) => detourLinesAtStop(stopId, routes, detour).map((l) => `${l.routeId}#${l.directionId}`)),
  ]);
  const bypass = stopBypasses(stopId, useBypassedDirections()).filter(({ direction: d }) => !told.has(`${d.routeId}#${d.directionId}`));
  // Los cortes de hoy cerca donde para alguna línea que pasa por ellos, salvo los que ya van como etiqueta de un desvío de aquí.
  const tagged = new Set(gps.flatMap(({ section }) => (section.endedAt == null && section.notice ? [section.notice.id] : [])));
  const cortes = useCortes(now).flatMap((corte) => {
    if (tagged.has(corte.notice.id)) return [];
    const directions = corteDirectionsAtStop(corte, stopId, routes);
    return directions.length > 0 ? [{ corte, lines: corteLines(directions, routes) }] : [];
  });
  if (matches.length === 0 && gps.length === 0 && bypass.length === 0 && cortes.length === 0) return null;
  return (
    <div className="space-y-1.5" data-stop-detour>
      {cortes.map(({ corte: { notice, soon }, lines }) => {
        const Icon = NOTICE_ICONS[noticeKind(notice)];
        return (
          <Notice key={`corte-${notice.id}`} tone="official" icon={<Icon />} data-official-corte={soon ? 'soon' : 'later'}>
            <p className="mb-1.5">
              <strong className="font-semibold">Corte avisado cerca</strong>
            </p>
            <LineBadges lines={lines} onSelectRoute={onSelectRoute} />
            <OfficialChip className="mt-2" notice={notice} now={now} link />
            <ShowOnMapButton className="mt-2" onClick={() => showCorteOnMap(notice)} />
          </Notice>
        );
      })}
      {gps.map(({ section, lines }) => {
        // La misma hora que la ficha de avisos: desde cuándo no pasan por el tramo.
        const since = section.since;
        const plural = new Set(lines.map((l) => l.code)).size > 1;
        if (section.endedAt != null) {
          return (
            <div key={section.id} data-gps-detour="ended">
              <Notice tone="success" icon={<CheckCircle2 />}>
                <p className="mb-1.5 flex flex-wrap items-baseline justify-between gap-x-2">
                  <strong className="font-semibold">{plural ? 'Volvieron' : 'Volvió'} a pasar por aquí</strong>
                  <span className="text-muted-foreground">{gpsAtLabel(gpsBackAt(section)!, now)}</span>
                </p>
                <LineBadges lines={gpsLines(lines)} onSelectRoute={onSelectRoute} />
                <p className="mt-1.5 text-muted-foreground">
                  {capitalize(gpsSinceLabel(since, now))} el GPS veía que {plural ? 'no pasaban' : 'no pasaba'} por este paradero.
                </p>
              </Notice>
            </div>
          );
        }
        const micros = Math.max(0, ...lines.map((d) => d.micros));
        const tenths = stopPassingTenths(section, lines);
        const evidence =
          tenths != null
            ? `${capitalize(leavingText(tenths, ' con GPS'))}.`
            : `${micros === 1 ? 'Una micro con GPS se saltó' : `Al menos ${micros} micros con GPS se saltaron`} este paradero.`;
        return (
          <div key={section.id} data-gps-detour="active" data-gps-passing={tenths ?? undefined}>
            <Notice tone="warning" icon={<AlertTriangle />}>
              <p className="flex flex-wrap items-baseline justify-between gap-x-2">
                <strong className="font-semibold">
                  {tenths != null ? 'Pasan menos micros por aquí' : plural ? 'No pasan por aquí' : 'No pasa por aquí'}
                </strong>
                <span className="text-muted-foreground">{gpsSinceLabel(since, now)}</span>
              </p>
              <div className="mt-1.5">
                <LineBadges lines={gpsLines(lines)} onSelectRoute={onSelectRoute} />
              </div>
              <GpsCauses className="mt-2" section={section} now={now} link />
              <DetourStrip
                className="mt-2"
                {...stripNames(section, section.stopIds)}
                here={stopName(stopId)}
                partial={tenths != null}
                plural={plural || tenths != null}
              />
              <p className="mt-2 flex items-start gap-2 text-muted-foreground">
                {tenths != null && <TenthsMeter leaving={10 - tenths} />}
                <span>{evidence}</span>
              </p>
              <ShowOnMapButton className="mt-2" onClick={() => showDetourOnMap(section, { kind: 'stop', stopId })} />
            </Notice>
          </div>
        );
      })}
      {matches.map(({ notice, detour }) => {
        const lines = detourLinesAtStop(stopId, routes, detour);
        if (lines.length === 0) return null;
        return (
          <Notice key={`${notice.id}-${detour.label}`} tone="warning" icon={<AlertTriangle />}>
            <p className="mb-1.5">
              <strong className="font-semibold">Hoy no pasan por aquí. {noticeWhenLabel(notice, now)}.</strong> {detour.via}.
            </p>
            <LineBadges lines={lines} onSelectRoute={onSelectRoute} />
            <p className="mt-1.5 text-muted-foreground">
              {notice.reason}. GPS, {noticeCheckedLabel(notice, now)}. Fuente:{' '}
              <SourceLinks notice={notice} />
            </p>
            <ShowOnMapButton className="mt-2" onClick={() => showDetourOnMap(noticeDetourToDraw(notice, detour, routes), { kind: 'stop', stopId })} />
          </Notice>
        );
      })}
      {bypass.length > 0 && <StopBypassNotice stopId={stopId} entries={bypass} now={now} onSelectRoute={onSelectRoute} />}
    </div>
  );
}

/**
 * Las líneas que no pasan por este paradero porque sus micros van por otra
 * calle desde hace días, con la evidencia: cuántas micros, en cuántos días y
 * si alguna pasó. «Ver en el mapa» solo si hay algo más que el paradero que
 * dibujar (el tramo del recorrido oficial por donde no pasan).
 */
function StopBypassNotice({
  stopId,
  entries,
  now,
  onSelectRoute,
}: {
  stopId: string;
  entries: readonly { direction: BypassedDirection; stop: BypassedStop }[];
  now: number;
  onSelectRoute: SelectRoute;
}) {
  const plural = new Set(entries.map(({ direction }) => direction.code)).size > 1;
  const view: DetourView = { kind: 'stop', stopId };
  const toDraw: DetourToDraw = {
    id: `otra-calle:${stopId}`,
    lines: bypassDetoursToDraw(
      entries.map(({ direction }) => direction),
      ROUTES,
    ).flatMap((group) => group.lines.filter((line) => line.stopIds.includes(stopId))),
    paths: [],
    endedAt: null,
  };
  const [drawing] = detourDrawings([toDraw], ROUTES, view);
  return (
    <div data-stop-bypass={entries.length}>
      <Notice tone="warning" icon={<AlertTriangle />}>
        <p className="mb-1.5">
          <strong className="font-semibold">
            {plural ? 'Estas líneas no pasan por aquí: van por otra calle.' : 'Esta línea no pasa por aquí: va por otra calle.'}
          </strong>
        </p>
        <LineBadges lines={gpsLines(entries.map(({ direction }) => direction))} onSelectRoute={onSelectRoute} />
        <BypassEvidence className="mt-1.5" {...bypassEvidenceFigures(evidenceAcrossLines(entries.map(({ stop }) => stop)), 'aquí', now)} />
        {drawing && drawing.bounds.length > 1 && <ShowOnMapButton className="mt-2" onClick={() => showDetourOnMap(toDraw, view)} />}
      </Notice>
    </div>
  );
}

/**
 * La evidencia de «va por otra calle» en cifras (FigureRow) y, si la última
 * vez no fue ayer, el día en un chip.
 */
function BypassEvidence({ figures, lastDay, className }: ReturnType<typeof bypassEvidenceFigures> & { className?: string }) {
  return (
    <div className={cn('flex flex-wrap items-end gap-x-4 gap-y-1.5', className)} data-bypass-evidence>
      <FigureRow figures={figures} />
      {lastDay && (
        <StatusChip tone="muted" icon={<CalendarDays aria-hidden />}>
          última vez {lastDay}
        </StatusChip>
      )}
    </div>
  );
}

/** «A, B y C». */
export function listJoin(items: readonly string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} y ${items[items.length - 1]}`;
}

