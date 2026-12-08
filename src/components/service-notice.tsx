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
// prudente que dice que lo mide el GPS y desde qué hora, y se quitan solos
// cuando una micro vuelve a pasar. Un sentido con aviso curado no los repite.

import { useMemo, useSyncExternalStore } from 'react';
import { AlertTriangle, ChevronRight } from 'lucide-react';
import { RouteBadge } from '@/components/route-badge';
import { StopRow } from '@/components/stop-row';
import { DisclosureSummary } from '@/components/ui/disclosure-summary';
import { List } from '@/components/ui/list';
import { Notice } from '@/components/ui/notice';
import { GTFS_STOPS } from '@/data/gtfs-stops';
import { ROUTES, useRoutesVersion } from '@/data/routes';
import type { ServiceDetour, ServiceNotice } from '@/data/service-notices';
import { useClock } from '@/hooks/use-clock';
import { directionCode } from '@/lib/route-labels';
import {
  activeServiceNotices,
  directionDetour,
  noticeCheckedLabel,
  noticeWhenLabel,
  stopDetours,
} from '@/lib/service-notices';
import { gpsDetourPlaces, gpsSinceLabel, resolveGpsDetours, stopGpsDetours, type GpsDetour } from '@/lib/gps-detours';
import { stopCode } from '@/lib/stop-lines';
import { cn } from '@/lib/utils';
import { useGpsDetourItems } from '@/realtime/gps-detours';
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

interface DetourLine {
  service: string;
  code: string;
  color: string;
  routeId: string;
  directionId: 0 | 1;
}

export type SelectRoute = (routeId: string, directionId?: 0 | 1) => void;

/** Los desvíos que ve el GPS, ya llevados a las líneas del visor y sin los que tienen aviso curado. */
function useGpsDetours(now: number): GpsDetour[] {
  const items = useGpsDetourItems();
  const routesVersion = useRoutesVersion();
  // La hora solo cambia qué avisos curados rigen: basta con el minuto.
  const minute = Math.floor(now / 60_000);
  return useMemo(() => {
    void routesVersion;
    return resolveGpsDetours(items, ROUTES, minute * 60_000);
  }, [items, routesVersion, minute]);
}

/** Las líneas de un desvío del GPS como insignias. */
function gpsLines(detours: readonly GpsDetour[]): DetourLine[] {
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

function LineBadges({ lines, onSelectRoute }: { lines: readonly DetourLine[]; onSelectRoute: SelectRoute }) {
  return (
    <ul className="flex flex-wrap gap-1" aria-label="Líneas">
      {lines.map((line) => (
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

const HEADING = 'mb-1 text-detalle font-semibold text-foreground';
/** El detalle de un aviso en su ficha: bajo el resumen, alineado con el título (tras el chevron). */
const DETAILS = 'space-y-3 pb-3 pl-5 pt-2 text-detalle leading-snug';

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

/** Avisos vigentes: los curados y, si hay, el de los desvíos que ve el GPS. */
export function useActiveNotices(now: number): { notices: ServiceNotice[]; gps: GpsDetour[]; ids: string[] } {
  const notices = activeServiceNotices(now);
  const gps = useGpsDetours(now);
  return { notices, gps, ids: [...notices.map((n) => n.id), ...(gps.length > 0 ? [GPS_ID] : [])] };
}

/**
 * Chip sobre el mapa mientras rige algún aviso: una línea que abre la ficha de
 * avisos. Con uno solo dice su título; con más, cuántos son.
 */
export function ServiceNoticeChip({ onOpen }: { onOpen: () => void }) {
  const now = useClock(CLOCK_MS);
  const closed = useSyncExternalStore(subscribeDismissed, getDismissed, getDismissed);
  const { notices, ids } = useActiveNotices(now);
  const shown = ids.filter((id) => !closed.has(id));
  if (shown.length === 0) return null;
  const label =
    shown.length > 1 ? `${shown.length} avisos de desvío` : (notices.find((n) => n.id === shown[0])?.title ?? GPS_TITLE);
  return (
    <button
      type="button"
      onClick={onOpen}
      data-service-notice-chip={shown.length}
      className="surface-control flex min-h-11 max-w-[min(20rem,calc(100vw-4.5rem))] items-center gap-1.5 border-stale/40 py-1 pl-3 pr-2 text-left text-cuerpo font-medium animate-fade-in transition-colors hover:bg-accent focus-ring md:min-h-9"
    >
      <AlertTriangle className="size-3.5 shrink-0 text-stale" aria-hidden />
      <span className="min-w-0">{label}</span>
      <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
    </button>
  );
}

export function countLines(detours: readonly GpsDetour[]): number {
  return new Set(detours.map((d) => d.code)).size;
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

/** El detalle de los desvíos que ve el GPS: por paradero, qué líneas no pasan y desde cuándo. */
export function GpsDetourDetails({
  detours,
  now,
  onSelectRoute,
  onSelectStop,
}: {
  detours: readonly GpsDetour[];
  now: number;
  onSelectRoute: SelectRoute;
  onSelectStop: (stopId: string) => void;
}) {
  const places = gpsDetourPlaces(detours);
  return (
    <div className={DETAILS} data-service-notice-details>
      <p className="text-muted-foreground">Lo mide el GPS de las micros. Se quita solo cuando una vuelve a pasar.</p>
      {places.map((place) => (
        <section key={place.stopIds.join(' ')} data-gps-detour>
          <h3 className={cn(HEADING, 'flex items-baseline justify-between gap-2')}>
            <span>No pasan por {place.stopIds.length === 1 ? 'este paradero' : `estos ${place.stopIds.length} paraderos`}</span>
            <span className="shrink-0 font-normal text-muted-foreground">{gpsSinceLabel(place.since, now)}</span>
          </h3>
          <LineBadges lines={gpsLines(place.lines)} onSelectRoute={onSelectRoute} />
          <List className="-mx-1 mt-1 px-1">
            {place.stopIds.flatMap((id) => {
              const stop = GTFS_STOPS.find((s) => s.id === id);
              return stop ? [<StopRow key={id} name={stop.name ?? 'Paradero'} code={stopCode(id)} onClick={() => onSelectStop(id)} />] : [];
            })}
          </List>
        </section>
      ))}
    </div>
  );
}

/** «24F a Candelaria», el sentido desviado como junto a su insignia, o el código si no tiene destino. */
function directionName(route: Route, directionId: 0 | 1): string {
  const direction = route.directions?.find((d) => d.directionId === directionId);
  return direction?.destination ? `${directionCode(route, directionId)} a ${direction.destination}` : directionCode(route, directionId);
}

/** Nota en la ficha de una línea: qué sentido va desviado hoy y por dónde. */
export function RouteDetourNotice({ route, className }: { route: Route; className?: string }) {
  const now = useClock(CLOCK_MS);
  const hits = (route.directions ?? []).flatMap((direction) => {
    const match = directionDetour(route, direction, now);
    return match ? [{ directionId: direction.directionId, ...match }] : [];
  });
  const gps = useGpsDetours(now).filter((d) => d.routeId === route.id);
  if (hits.length === 0 && gps.length === 0) return null;
  return (
    <div className={cn('space-y-1.5', className)} data-route-detour>
      {gps.map((d) => {
        const stops = d.stopIds.map((id) => GTFS_STOPS.find((s) => s.id === id)?.name ?? stopCode(id) ?? id);
        return (
          <div key={`gps-${d.directionId}`} data-gps-detour>
            <Notice tone="warning" icon={<AlertTriangle />}>
              <p>
                <strong className="font-semibold">
                  {directionName(route, d.directionId)}: el GPS ve que no pasa por {listJoin(stops)}
                </strong>{' '}
                {gpsSinceLabel(d.since, now)}.
              </p>
              <p className="mt-1 text-muted-foreground">
                Lo muestran {d.micros} micros que se saltaron {stops.length === 1 ? 'ese paradero' : 'esos paraderos'}; puede no haber aviso
                oficial. Se quita solo cuando una micro vuelve a pasar.
              </p>
            </Notice>
          </div>
        );
      })}
      {hits.map(({ directionId, notice, detour }) => {
        const stops = detour.skippedStops.flatMap((id) => {
          const onRoute = route.directions?.find((d) => d.directionId === directionId)?.stops.some((s) => s.id === id);
          const stop = onRoute ? GTFS_STOPS.find((s) => s.id === id) : undefined;
          return stop ? [stop.name ?? stopCode(id) ?? id] : [];
        });
        return (
          <Notice key={`${notice.id}-${directionId}`} tone="warning" icon={<AlertTriangle />}>
            <p>
              <strong className="font-semibold">
                {directionName(route, directionId)}: desvío. {noticeWhenLabel(notice, now)}.
              </strong>{' '}
              {detour.via}.{stops.length > 0 && ` No pasa por ${listJoin(stops)}.`}
            </p>
            <p className="mt-1 text-muted-foreground">
              {notice.reason}. GPS, {noticeCheckedLabel(notice, now)}. Fuente: <SourceLinks notice={notice} />
            </p>
          </Notice>
        );
      })}
    </div>
  );
}

/** Nota en la ficha de un paradero: las líneas que hoy no pasan por él. */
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
 * Los sentidos («routeId#directionId») que hoy no pasan por este paradero:
 * por un aviso vigente o porque el GPS los ve saltárselo. Los lee el Horario
 * del paradero para no prometer una pasada que el aviso de arriba niega.
 */
export function useStopDetouredDirections(
  stopId: string,
  routes: readonly Route[],
  now: number,
): ReadonlyMap<string, 'notice' | 'gps'> {
  const gps = stopGpsDetours(stopId, useGpsDetours(now));
  const out = new Map<string, 'notice' | 'gps'>();
  for (const d of gps) out.set(`${d.routeId}#${d.directionId}`, 'gps');
  for (const { detour } of stopDetours(stopId, now)) {
    for (const line of detourLinesAtStop(stopId, routes, detour)) out.set(`${line.routeId}#${line.directionId}`, 'notice');
  }
  return out;
}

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
  const gps = stopGpsDetours(stopId, useGpsDetours(now));
  if (matches.length === 0 && gps.length === 0) return null;
  const gpsSince = Math.min(...gps.map((d) => d.since));
  const gpsMicros = Math.max(0, ...gps.map((d) => d.micros));
  return (
    <div className="space-y-1.5" data-stop-detour>
      {gps.length > 0 && (
        <div data-gps-detour>
          <Notice tone="warning" icon={<AlertTriangle />}>
            <p className="mb-1.5">
              <strong className="font-semibold">
                El GPS ve que {gps.length === 1 ? 'esta línea no pasa' : 'estas líneas no pasan'} por aquí {gpsSinceLabel(gpsSince, now)}.
              </strong>
            </p>
            <LineBadges lines={gpsLines(gps)} onSelectRoute={onSelectRoute} />
            <p className="mt-1.5 text-muted-foreground">
              {gpsMicros === 1 ? 'Una micro se saltó' : `Al menos ${gpsMicros} micros se saltaron`} este paradero; puede no haber aviso oficial. La
              fuente en vivo puede anunciarlas igual.
            </p>
          </Notice>
        </div>
      )}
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
              {notice.reason}. La fuente en vivo puede anunciarlas igual. GPS, {noticeCheckedLabel(notice, now)}. Fuente:{' '}
              <SourceLinks notice={notice} />
            </p>
          </Notice>
        );
      })}
    </div>
  );
}

/** «A, B y C». */
function listJoin(items: readonly string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} y ${items[items.length - 1]}`;
}

