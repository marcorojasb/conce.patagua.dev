// Avisos de servicio (desvíos) en el visor: la tarjeta sobre el mapa mientras
// rige un aviso, y la nota en la ficha de cada línea desviada y en la de cada
// paradero por donde hoy no pasan. Los datos y lo que comprobó el GPS vienen
// de src/data/service-notices.ts. Cerrar la tarjeta vale para la visita (en
// memoria: nada va a la URL ni a localStorage).

import { useMemo, useState, useSyncExternalStore } from 'react';
import { ChevronDown, AlertTriangle, X } from 'lucide-react';
import { RouteBadge } from '@/components/route-badge';
import { StopRow } from '@/components/stop-row';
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
import { stopCode } from '@/lib/stop-lines';
import { cn } from '@/lib/utils';
import { indexLiveServices, visorServiceNames } from '@/realtime/live-arrivals';
import type { Route } from '@/types/transport';

const CLOCK_MS = 60_000;

// Avisos cerrados en esta visita.
let dismissed: ReadonlySet<string> = new Set();
const listeners = new Set<() => void>();
function dismissNotice(id: string): void {
  dismissed = new Set([...dismissed, id]);
  for (const listener of listeners) listener();
}
function subscribeDismissed(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
const getDismissed = () => dismissed;

interface DetourLine {
  service: string;
  code: string;
  color: string;
  routeId: string;
  directionId: 0 | 1;
}

type SelectRoute = (routeId: string, directionId?: 0 | 1) => void;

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

const HEADING = 'mb-1 text-[12px] font-semibold text-foreground';

function DetourDetails({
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
    <div className="space-y-3 border-t px-3 pb-3 pt-2 text-[12px] leading-snug" data-service-notice-details>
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
          <h4 className="mt-2 text-[12px] font-medium text-foreground">Paraderos por donde no pasan</h4>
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

/** Tarjeta sobre el mapa, una por aviso vigente y no cerrado. */
export function ServiceNoticeCards({
  onSelectRoute,
  onSelectStop,
}: {
  onSelectRoute: SelectRoute;
  onSelectStop: (stopId: string) => void;
}) {
  const now = useClock(CLOCK_MS);
  const closed = useSyncExternalStore(subscribeDismissed, getDismissed, getDismissed);
  const notices = activeServiceNotices(now).filter((n) => !closed.has(n.id));
  if (notices.length === 0) return null;
  return (
    <>
      {notices.map((notice) => (
        <ServiceNoticeCard key={notice.id} notice={notice} now={now} onSelectRoute={onSelectRoute} onSelectStop={onSelectStop} />
      ))}
    </>
  );
}

function ServiceNoticeCard({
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
  const [open, setOpen] = useState(false);
  const titleId = `service-notice-${notice.id}`;
  return (
    <section
      aria-labelledby={titleId}
      data-service-notice={notice.id}
      className="surface-control w-[min(20rem,calc(100vw-4.5rem))] border-stale/40 text-[13px] animate-fade-in"
    >
      <div className="flex items-start justify-between gap-2 pl-3 pr-1 pt-1">
        <h2 id={titleId} className="flex min-w-0 items-center gap-1.5 pt-2 font-semibold md:pt-1.5">
          <AlertTriangle className="size-3.5 shrink-0 text-stale" aria-hidden />
          <span>{notice.title}</span>
        </h2>
        <button
          type="button"
          onClick={() => dismissNotice(notice.id)}
          aria-label={`Cerrar el aviso: ${notice.title}`}
          className="grid size-10 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-ring md:size-8"
        >
          <X className="size-4" />
        </button>
      </div>
      <div className="px-3 pb-2 text-[12px] leading-snug">
        <p className="font-medium">{noticeWhenLabel(notice, now)}.</p>
        <p className="mt-0.5 text-muted-foreground">{notice.summary}</p>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={`${titleId}-details`}
          onClick={() => setOpen((v) => !v)}
          className="-ml-1 mt-1 inline-flex min-h-8 items-center gap-1 rounded px-1 font-medium text-foreground underline-offset-2 hover:underline focus-ring"
        >
          {open ? 'Ocultar detalle' : 'Ver líneas, paraderos y calles'}
          <ChevronDown className={cn('size-3.5 transition-transform motion-reduce:transition-none', open && 'rotate-180')} aria-hidden />
        </button>
      </div>
      <div id={`${titleId}-details`} hidden={!open}>
        {open && <DetourDetails notice={notice} now={now} onSelectRoute={onSelectRoute} onSelectStop={onSelectStop} />}
      </div>
    </section>
  );
}

/** «Hacia Candelaria» del sentido desviado, o el código si no tiene destino. */
function directionName(route: Route, directionId: 0 | 1): string {
  const direction = route.directions?.find((d) => d.directionId === directionId);
  return direction?.destination ? `Hacia ${direction.destination} (${directionCode(route, directionId)})` : directionCode(route, directionId);
}

/** Nota en la ficha de una línea: qué sentido va desviado hoy y por dónde. */
export function RouteDetourNotice({ route, className }: { route: Route; className?: string }) {
  const now = useClock(CLOCK_MS);
  const hits = (route.directions ?? []).flatMap((direction) => {
    const match = directionDetour(route, direction, now);
    return match ? [{ directionId: direction.directionId, ...match }] : [];
  });
  if (hits.length === 0) return null;
  return (
    <div className={cn('space-y-1.5', className)} data-route-detour>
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
  if (matches.length === 0) return null;
  return (
    <div className="space-y-1.5" data-stop-detour>
      {matches.map(({ notice, detour }) => {
        const lines: DetourLine[] = routes.flatMap((route) =>
          (route.directions ?? []).flatMap((direction) => {
            if (!direction.stops.some((s) => s.id === stopId)) return [];
            const service = visorServiceNames(route.code, direction).find((name) => detour.lines.includes(name));
            return service
              ? [{ service, code: directionCode(route, direction.directionId), color: route.color, routeId: route.id, directionId: direction.directionId }]
              : [];
          }),
        );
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

