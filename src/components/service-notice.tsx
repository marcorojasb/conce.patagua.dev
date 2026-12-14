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
// una feria libre de hoy en esa calle (src/lib/ferias.ts): las fichas dicen
// «Hoy hay feria libre en …» y no que puede no haber aviso oficial.
//
// Los dos se dibujan en el mapa mientras se mira su ficha (useDetourDrawings,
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

import { useMemo, useSyncExternalStore } from 'react';
import { AlertTriangle, CheckCircle2, ChevronRight, History, MapPinned, Store } from 'lucide-react';
import { RouteBadge } from '@/components/route-badge';
import { StopRow } from '@/components/stop-row';
import { Button } from '@/components/ui/button';
import { DisclosureSummary } from '@/components/ui/disclosure-summary';
import { List } from '@/components/ui/list';
import { Notice } from '@/components/ui/notice';
import { GTFS_STOPS } from '@/data/gtfs-stops';
import { ROUTES, useRoutesVersion } from '@/data/routes';
import { SERVICE_NOTICES, type ServiceDetour, type ServiceNotice } from '@/data/service-notices';
import { useResolvedAnomalies } from '@/hooks/use-anomalies';
import { useClock } from '@/hooks/use-clock';
import { useFerias } from '@/hooks/use-ferias';
import { flyMapTo } from '@/hooks/use-view-state';
import {
  bypassDetoursToDraw,
  bypassEvidenceSentence,
  evidenceAcrossLines,
  evidenceAcrossStops,
  resolveBypassedStops,
  stopBypasses,
  type BypassedDirection,
  type BypassedStop,
} from '@/lib/bypassed-stops';
import { detourDrawings, noticeDetoursToDraw, type DetourDrawing, type DetourToDraw, type DetourView } from '@/lib/detour-map';
import { feriaPlaceAndHours, feriaTodayText } from '@/lib/ferias';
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
  gpsHabitLabel,
  gpsPassingTenths,
  gpsRepeatsLabel,
  gpsSinceLabel,
  isNewGpsDetour,
  resolveGpsDetours,
  routeChange,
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
 * la feria libre de hoy junto a cada uno (las ferias bajan solo si hay
 * desvíos).
 */
function useGpsDetours(now: number): GpsDetourSection[] {
  const items = useGpsDetourSections();
  const ferias = useFerias(items.length > 0);
  const routesVersion = useRoutesVersion();
  // La hora solo cambia qué avisos curados rigen, qué desvíos terminados se siguen mostrando y qué ferias están en la calle: basta con el minuto.
  const minute = Math.floor(now / 60_000);
  return useMemo(() => {
    void routesVersion;
    return resolveGpsDetours(items, ROUTES, minute * 60_000, SERVICE_NOTICES, ferias);
  }, [items, routesVersion, minute, ferias]);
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
 * avisos no los lista.
 */
export function useDetourDrawings(view: DetourView | null): DetourDrawing[] {
  const now = useClock(CLOCK_MS, view != null);
  const detours = useDetoursToDraw(now);
  const bypass = useBypassToDraw(view != null && view.kind !== 'all');
  return useMemo(() => (view ? detourDrawings([...detours, ...bypass], ROUTES, view) : []), [detours, bypass, view]);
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

/** Las insignias de las líneas, cada una abre su ficha; con `max`, las primeras y «+N» (como StopLineBadges). */
export function LineBadges({ lines, onSelectRoute, max }: { lines: readonly DetourLine[]; onSelectRoute: SelectRoute; max?: number }) {
  const shown = max == null ? lines : lines.slice(0, max);
  const more = lines.length - shown.length;
  return (
    <ul className="flex flex-wrap items-center gap-1" aria-label="Líneas">
      {shown.map((line) => (
        <li key={line.service}>
          <button
            type="button"
            className="rounded focus-ring"
            onClick={() => onSelectRoute(line.routeId, line.directionId)}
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
 * Avisos vigentes: los curados y, si alguno es novedad, el de los desvíos que
 * ve el GPS (`ids`, lo que cuenta el chip del mapa). Uno que a esta hora es lo
 * de siempre (o se repite) no hace salir el chip. `gps` los trae todos, también
 * los que terminaron hace poco, para la ficha de avisos. `anomalies` es lo que
 * no anda como lo común: cada taco y cada línea que no pasa va en `ids`, pero
 * el chip los cuenta como un aviso por tipo (anomalyGroup). `every`: cada
 * cuánto se quiere al día eso último (con el chip solo, menos seguido).
 */
export function useActiveNotices(
  now: number,
  every = ANOMALIES_IDLE_REFRESH_MS,
): { notices: ServiceNotice[]; gps: GpsDetourSection[]; anomalies: ResolvedAnomalies; ids: string[] } {
  const notices = activeServiceNotices(now);
  const gps = useGpsDetours(now);
  const anomalies = useResolvedAnomalies(true, every);
  const fresh = gps.some(isNewGpsDetour);
  return { notices, gps, anomalies, ids: [...notices.map((n) => n.id), ...(fresh ? [GPS_ID] : []), ...anomalyNoticeIds(anomalies)] };
}

/** El aviso del chip de cada id: un aviso curado, los desvíos del GPS o un tipo de lo que no anda como lo común. */
const noticeGroup = (id: string): string => anomalyGroup(id) ?? id;

/**
 * Lo que dice el chip: con un aviso, su título; con más, cuántos son («N
 * avisos de desvío» si todos son desvíos).
 */
export function chipLabel(shown: readonly string[], notices: readonly ServiceNotice[], anomalies: ResolvedAnomalies): string | null {
  const groups = [...new Set(shown.map(noticeGroup))];
  if (groups.length === 0) return null;
  if (groups.length > 1) {
    const detours = groups.every((g) => g === GPS_ID || notices.some((n) => n.id === g));
    return detours ? `${groups.length} avisos de desvío` : `${groups.length} avisos`;
  }
  // El grupo ya es el aviso («tacos»), no el id de un taco: con solo tacos, el chip dice cuántos.
  const [group] = groups;
  if (isAnomalyGroup(group)) return anomalyTitle(group, anomalies);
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
  const { notices, anomalies, ids } = useActiveNotices(now);
  const shown = ids.filter((id) => !closed.has(id));
  const label = chipLabel(shown, notices, anomalies);
  if (label == null) return null;
  return (
    <button
      type="button"
      onClick={onOpen}
      data-service-notice-chip={new Set(shown.map(noticeGroup)).size}
      className="flex min-h-11 w-full items-center gap-1.5 rounded-b-lg border-t py-1 pl-2.5 pr-2 text-left text-cuerpo font-medium animate-fade-in transition-colors hover:bg-accent focus-ring md:min-h-9"
    >
      <AlertTriangle className="size-3.5 shrink-0 text-stale" aria-hidden />
      <span className="min-w-0 flex-1">{label}</span>
      <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
    </button>
  );
}

/**
 * Por qué no son novedad unos tramos, en una frase: «uno es por una feria
 * libre de hoy y 2 se repiten otros días a esta hora». Lo de siempre y lo que
 * se repite van juntos como antes: si alguno solo se repite, se dice eso.
 */
function routineClauses(routine: readonly GpsDetourSection[]): string {
  const ferias = routine.filter((s) => gpsDetourRoutine(s) === 'feria').length;
  const others = routine.filter((s) => gpsDetourRoutine(s) !== 'feria');
  const habitual = others.every((s) => gpsDetourRoutine(s) === 'habitual');
  const clauses: string[] = [];
  if (ferias > 0) clauses.push(ferias === 1 ? 'uno es por una feria libre de hoy' : `${ferias} son por ferias libres de hoy`);
  const n = others.length;
  if (n > 0 && habitual) clauses.push(n === 1 ? 'uno es lo de siempre a esta hora' : `${n} son lo de siempre a esta hora`);
  else if (n > 0) clauses.push(n === 1 ? 'uno se repite otros días a esta hora' : `${n} se repiten otros días a esta hora`);
  return capitalize(clauses.join(' y '));
}

/** El resumen de los desvíos del GPS en la ficha de avisos: cuántas líneas dejan su recorrido y si es por una feria, lo de siempre o se repite, o que terminaron. */
export function gpsSummary(sections: readonly GpsDetourSection[], now: number): { lead: string; detail: string } {
  const active = sections.filter((s) => s.endedAt == null);
  if (active.length === 0) {
    const last = Math.max(...sections.map((s) => gpsBackAt(s) ?? 0));
    return {
      lead: sections.length === 1 ? 'Terminó el desvío.' : `Terminaron ${sections.length} desvíos.`,
      detail: `Las micros volvieron a pasar ${gpsAtLabel(last, now)}.`,
    };
  }
  const lines = new Set(active.flatMap((s) => s.lines.map((l) => l.code))).size;
  const where = active.length > 1 ? ` en ${active.length} lugares` : '';
  const routine = active.filter((s) => gpsDetourRoutine(s) != null);
  const kinds = new Set(routine.map((s) => gpsDetourRoutine(s)));
  // Si todos los que no son novedad lo son por lo normal por hora, se dice así; si alguno solo se repite, se dice eso.
  const habitual = routine.every((s) => gpsDetourRoutine(s) === 'habitual');
  let detail = 'Puede no haber aviso oficial.';
  if (routine.length === active.length) {
    if (active.length === 1) {
      const [only] = active;
      if (only.feria) detail = feriaTodayText(only.feria);
      else
        detail = habitual ? `Lo de siempre: ${gpsHabitLabel(only.habit!)}.` : `Se repite: ${gpsRepeatsLabel(only.repeats, now)} pasó lo mismo a esta hora.`;
    } else if (kinds.size === 1 && kinds.has('feria')) {
      const ferias = new Set(active.map((s) => s.feria!.id));
      detail =
        ferias.size === 1
          ? `Los ${active.length} son por la feria libre de hoy en ${feriaPlaceAndHours(active[0].feria!)}.`
          : `Los ${active.length} son por ferias libres de hoy.`;
    } else if (!kinds.has('feria')) {
      detail = habitual
        ? `Los ${active.length} son lo de siempre a esta hora.`
        : `Los ${active.length} se repiten: pasó lo mismo otros días a esta hora.`;
    } else {
      detail = `${routineClauses(routine)}.`;
    }
  } else if (routine.length > 0) {
    detail = `${routineClauses(routine)}. ${detail}`;
  }
  // Si en alguno siguen pasando algunas micros, no se dice que las líneas dejan su recorrido: sus micros.
  const partial = active.some((s) => (gpsPassingTenths(s.recent) ?? 0) > 0);
  const lead = partial
    ? `Micros de ${lines === 1 ? 'una línea' : `${lines} líneas`} dejan su recorrido${where}.`
    : `${lines === 1 ? 'Una línea deja' : `${lines} líneas dejan`} su recorrido${where}.`;
  return { lead, detail };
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

/**
 * Lo que hacen las micros cuando es una parte: «8 de cada 10 dejan el
 * recorrido después de … y lo retoman en …; las demás siguen pasando», o
 * «pasan 2 de cada 10» si no se sabe por dónde se van.
 */
function partialChange(tenths: number, from: string | null, to: string | null): string {
  const leaving = 10 - tenths;
  const change = routeChange(from, to, leaving > 1, false);
  return change ? `${leaving} de cada 10 ${change}; las demás siguen pasando` : `${tenths === 1 ? 'pasa' : 'pasan'} ${tenths} de cada 10`;
}

/**
 * Lo que se sabe del desvío fuera de hoy: si hay feria libre en esa calle,
 * «Hoy hay feria libre en Reconquista, de Bremen a Curanilahue,
 * 09:30–15:30.»; si a esta hora es lo de siempre, según lo normal por hora y
 * tipo de día del recolector, «Lo de siempre: los días hábiles de 07:00 a
 * 09:00, las micros no pasan por ahí»; si no, y sus paraderos ya tuvieron
 * aviso otros días a la misma hora, «Se repite: ayer, a la misma hora, las
 * micros tampoco pasaban por ahí». La feria y lo de otros días pueden ir
 * juntos. Se dice de las micros y no de una línea: es lo de esos paraderos,
 * juntando sus líneas.
 */
function GpsRoutine(props: {
  section: Pick<GpsDetourSection, 'repeats' | 'habit' | 'feria'>;
  here?: boolean;
  partial?: boolean;
  now: number;
  className?: string;
}) {
  const { section, className } = props;
  if (!section.feria) return <GpsHistory {...props} />;
  return (
    <>
      <p className={cn('flex items-baseline gap-1.5 text-muted-foreground', className)} data-gps-feria={section.feria.id}>
        <Store className="size-3.5 shrink-0 translate-y-0.5" aria-hidden />
        <span>{feriaTodayText(section.feria)}</span>
      </p>
      <GpsHistory {...props} />
    </>
  );
}

/** Lo de otros días: «Lo de siempre: …» o «Se repite: …»; nada si no se sabe. */
function GpsHistory({
  section,
  here = false,
  partial = false,
  now,
  className,
}: {
  section: Pick<GpsDetourSection, 'repeats' | 'habit'>;
  here?: boolean;
  /** Si hoy siguen pasando algunas micros: se dice que pasan menos, no que no pasan. */
  partial?: boolean;
  now: number;
  className?: string;
}) {
  const where = here ? 'aquí' : 'ahí';
  if (section.habit?.hours) {
    return (
      <p className={cn('flex items-baseline gap-1.5 text-muted-foreground', className)} data-gps-habit={section.habit.hours.join('-')}>
        <History className="size-3.5 shrink-0 translate-y-0.5" aria-hidden />
        <span>
          Lo de siempre: {gpsHabitLabel(section.habit)}, {partial ? 'pasan menos micros' : 'las micros no pasan'} por {where}.
        </span>
      </p>
    );
  }
  if (section.repeats.length === 0) return null;
  return (
    <p className={cn('flex items-baseline gap-1.5 text-muted-foreground', className)} data-gps-repeats={section.repeats.length}>
      <History className="size-3.5 shrink-0 translate-y-0.5" aria-hidden />
      <span>
        Se repite: {gpsRepeatsLabel(section.repeats, now)}, a la misma hora,{' '}
        {partial ? 'también pasaban menos micros' : 'las micros tampoco pasaban'} por {where}.
      </span>
    </p>
  );
}

/** Resumen de un aviso en su ficha: título, cuándo y de qué se trata. */
export function NoticeSummary({ title, lead, detail }: { title: string; lead: string; detail: string }) {
  return (
    <DisclosureSummary className="min-h-10 py-1 [&>svg]:mt-1">
      <span className="min-w-0 text-detalle leading-snug">
        <span className="flex items-center gap-1.5 text-destacado font-semibold">
          <AlertTriangle className="size-3.5 shrink-0 text-stale" aria-hidden />
          {title}
        </span>
        <span className="mt-0.5 block font-medium">{lead}</span>
        <span className="block text-muted-foreground">{detail}</span>
      </span>
    </DisclosureSummary>
  );
}

export { stopName };

export const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** El detalle de los desvíos que ve el GPS: por tramo, qué líneas no pasan, por dónde se van y desde cuándo. */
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
        const change =
          tenths != null ? partialChange(tenths, section.fromStopId, section.toStopId) : routeChange(section.fromStopId, section.toStopId, plural, ended);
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
              <p className="mb-1.5">
                {capitalize(gpsSinceLabel(section.since, now))} {change || `no ${plural ? 'pasaban' : 'pasaba'}`}.
              </p>
            ) : (
              <>
                {change && <p className="mb-1.5">{capitalize(change)}.</p>}
                <GpsRoutine className="mb-1.5" section={section} partial={tenths != null} now={now} />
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
  if (hits.length === 0 && gps.length === 0 && bypass.length === 0) return null;
  return (
    <div className={cn('space-y-1.5', className)} data-route-detour>
      {gps.map(({ section, detour: d }) => {
        const stops = d.stopIds.map(stopName);
        // Si de sus últimas micros algunas siguen pasando, se dice de cuántas de cada 10 y no de la línea.
        const tenths = partialTenths(d, d.recent);
        const leaving = tenths == null ? 1 : 10 - tenths;
        const change = routeChange(d.fromStopId, d.toStopId, leaving > 1, d.endedAt != null);
        const those = stops.length === 1 ? 'ese paradero' : 'esos paraderos';
        if (d.endedAt != null) {
          return (
            <div key={`gps-${section.id}-${d.directionId}`} data-gps-detour="ended">
              <Notice tone="success" icon={<CheckCircle2 />}>
                <p>
                  <strong className="font-semibold">
                    {directionName(route, d.directionId)}: volvió a su recorrido {gpsAtLabel(gpsBackAt(d)!, now)}.
                  </strong>{' '}
                  {capitalize(gpsSinceLabel(d.since, now))} el GPS veía que no pasaba por {listJoin(stops)}.
                </p>
              </Notice>
            </div>
          );
        }
        const others = new Set(section.lines.filter((l) => l.routeId !== route.id).map((l) => l.code)).size;
        const shown = d.micros === 1 ? 'Lo muestra una micro' : `Lo muestran ${d.micros} micros`;
        const skippers = d.micros === 1 ? `Lo muestra una micro que se saltó ${those}` : `Lo muestran ${d.micros} micros que se saltaron ${those}`;
        let what = change || `no pasa por ${listJoin(stops)}`;
        let detail = change ? `No pasa por ${listJoin(stops)}. ${shown}` : skippers;
        if (tenths != null) {
          what = `${leaving} de cada 10 micros ${change || `no ${leaving > 1 ? 'pasan' : 'pasa'} por ${listJoin(stops)}`}`;
          detail = change
            ? `${leaving > 1 ? 'Se saltan' : 'Se salta'} ${listJoin(stops)}; las demás siguen pasando. ${shown}`
            : `Las demás siguen pasando. ${skippers}`;
        }
        return (
          <div key={`gps-${section.id}-${d.directionId}`} data-gps-detour="active" data-gps-passing={tenths ?? undefined}>
            <Notice tone="warning" icon={<AlertTriangle />}>
              <p>
                <strong className="font-semibold">
                  {directionName(route, d.directionId)}: el GPS ve que {what}
                </strong>{' '}
                {gpsSinceLabel(d.since, now)}.
              </p>
              <p className="mt-1 text-muted-foreground">
                {detail}
                {others > 0 && (others === 1 ? '; otra línea hace lo mismo' : `; otras ${others} líneas hacen lo mismo`)}.
                {!section.feria && ' Puede no haber aviso oficial.'}
              </p>
              <GpsRoutine className="mt-1" section={section} partial={partialTenths(section, section.recent) != null} now={now} />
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
  const n = names.length;
  const runs = bypassDetoursToDraw([direction], ROUTES).flatMap((group) => group.lines);
  const toDraw: DetourToDraw = { id: `otra-calle:${direction.routeId}#${direction.directionId}`, lines: runs, paths: [], endedAt: null };
  return (
    <div data-route-bypass={direction.directionId}>
      <Notice tone="warning" icon={<AlertTriangle />}>
        <p>
          <strong className="font-semibold">
            {directionName(route, direction.directionId)}: va por otra calle y no pasa por {n === 1 ? 'un paradero' : `${n} paraderos`}.
          </strong>{' '}
          {capitalize(listJoin(names))}.
        </p>
        <p className="mt-1 text-muted-foreground">
          {bypassEvidenceSentence(evidenceAcrossStops(direction.stops), n === 1 ? 'ese paradero' : 'esos paraderos', now)}
        </p>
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
  if (matches.length === 0 && gps.length === 0 && bypass.length === 0) return null;
  return (
    <div className="space-y-1.5" data-stop-detour>
      {gps.map(({ section, lines }) => {
        // La misma hora que la ficha de avisos: desde cuándo no pasan por el tramo.
        const since = section.since;
        const plural = new Set(lines.map((l) => l.code)).size > 1;
        if (section.endedAt != null) {
          return (
            <div key={section.id} data-gps-detour="ended">
              <Notice tone="success" icon={<CheckCircle2 />}>
                <p className="mb-1.5">
                  <strong className="font-semibold">
                    {plural ? 'Volvieron' : 'Volvió'} a pasar por aquí {gpsAtLabel(gpsBackAt(section)!, now)}.
                  </strong>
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
        const change =
          tenths != null ? partialChange(tenths, section.fromStopId, section.toStopId) : routeChange(section.fromStopId, section.toStopId, plural, false);
        return (
          <div key={section.id} data-gps-detour="active" data-gps-passing={tenths ?? undefined}>
            <Notice tone="warning" icon={<AlertTriangle />}>
              <p className="mb-1.5">
                <strong className="font-semibold">
                  El GPS ve que {tenths != null ? 'pasan menos micros' : plural ? 'estas líneas no pasan' : 'esta línea no pasa'} por aquí{' '}
                  {gpsSinceLabel(since, now)}.
                </strong>
                {change && ` ${capitalize(change)}.`}
              </p>
              <LineBadges lines={gpsLines(lines)} onSelectRoute={onSelectRoute} />
              <p className="mt-1.5 text-muted-foreground">
                {micros === 1 ? 'Una micro se saltó' : `Al menos ${micros} micros se saltaron`} este paradero.
                {!section.feria && ' Puede no haber aviso oficial.'}
              </p>
              <GpsRoutine className="mt-1" section={section} here partial={tenths != null} now={now} />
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
        <p className="mt-1.5 text-muted-foreground">
          {bypassEvidenceSentence(evidenceAcrossLines(entries.map(({ stop }) => stop)), 'aquí', now, plural ? ' de estas líneas' : '')}
        </p>
        {drawing && drawing.bounds.length > 1 && <ShowOnMapButton className="mt-2" onClick={() => showDetourOnMap(toDraw, view)} />}
      </Notice>
    </div>
  );
}

/** «A, B y C». */
export function listJoin(items: readonly string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} y ${items[items.length - 1]}`;
}

