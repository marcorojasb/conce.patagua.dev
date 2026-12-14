// Lo que no anda como lo común a esta hora en el visor (src/lib/anomalies.ts,
// src/hooks/use-anomalies.ts): en la ficha de avisos, una fila para los tacos
// fuera de lo común y otra para las líneas que no pasan, y, si la fuente no
// manda el GPS de la mayoría de las líneas, una nota arriba; en la ficha de
// una línea, una nota por cada taco por donde pasa y por cada sentido que no
// pasa; en la de un paradero, los tacos que pasan por él y las líneas suyas
// que no pasan. Cada taco tiene «Ver en el mapa», que lo encuadra como se
// dibuja (src/components/map/anomaly-layer.tsx). Se nombra y se da el dato:
// cómo se calcula va en «Sobre estos datos» (AnomalyAbout) y en Fuentes de
// datos. La línea sin GPS no va aquí: la dice la nota de la ficha de la
// línea (gps-alert-note.tsx) cuando la app también lo dice. Un taco junto a
// una feria libre de hoy (src/lib/ferias.ts) lo dice en cada nota: «Hoy hay
// feria libre en …». Sigue siendo un taco y el chip lo cuenta.

import { useMemo } from 'react';
import { AlertTriangle, Store } from 'lucide-react';
import { LineRow } from '@/components/line-row';
import {
  capitalize,
  DETAILS,
  HEADING,
  LineBadges,
  listJoin,
  NoticeSummary,
  ShowOnMapButton,
  stopName,
  type DetourLine,
  type SelectRoute,
} from '@/components/service-notice';
import { List } from '@/components/ui/list';
import { Notice } from '@/components/ui/notice';
import type { Feria } from '@/data/ferias.generated';
import { ROUTES, ROUTES_BY_ID } from '@/data/routes';
import { useResolvedAnomalies } from '@/hooks/use-anomalies';
import { useClock } from '@/hooks/use-clock';
import { useFerias } from '@/hooks/use-ferias';
import { flyMapTo } from '@/hooks/use-view-state';
import {
  FEW_DAYS_LABEL,
  FEW_NORMAL_DAYS,
  fewDays,
  kmhLabel,
  noPassDetail,
  noPassFor,
  noPassTitle,
  OUTAGE_TITLE,
  tacoDrawings,
  tacoMicrosLabel,
  tacoMinutesLabel,
  tacosFor,
  tacosTitle,
  tacoSpeedLabel,
  tacoHeading as tacoHeadingOf,
  tacosLead,
  tacoWhere as tacoWhereOf,
  type LineAnomaly,
  type ResolvedAnomalies,
  type Taco,
  type TacoLine,
} from '@/lib/anomalies';
import type { DetourView } from '@/lib/detour-map';
import { feriasAt, feriaTodayText } from '@/lib/ferias';
import { gpsSinceLabel, stopPoint } from '@/lib/gps-detours';
import { directionName } from '@/lib/route-labels';
import { cn } from '@/lib/utils';
import { formatDistance } from '@/realtime/live-arrivals';
import type { Route } from '@/types/transport';

const CLOCK_MS = 60_000;
const ALL: DetourView = { kind: 'all' };

/** Lleva el mapa al taco, encuadrado como se dibuja para lo que se mira. */
function showTacoOnMap(taco: Taco, view: DetourView): void {
  const [drawing] = tacoDrawings([taco], ROUTES, view);
  if (drawing) flyMapTo({ kind: 'bounds', path: drawing.path });
}

/** «en Paicaví, de Paredes a Gral. Cruz» o «entre … y …» (src/lib/anomalies.ts). */
const tacoWhere = (taco: Taco) => tacoWhereOf(taco, stopName);
const tacoHeading = (taco: Taco) => tacoHeadingOf(taco, stopName);

const badges = (lines: readonly TacoLine[]): DetourLine[] =>
  lines.map((l) => ({ service: `${l.routeId}#${l.directionId}`, code: l.code, color: l.color, routeId: l.routeId, directionId: l.directionId }));

/** «62M a San Vicente: no pasa hace 38 min · suele pasar cada 9.» (y «· pocos días medidos» si lo normal tiene pocos días). */
function noPassText(line: LineAnomaly): string {
  const route = ROUTES_BY_ID.get(line.routeId);
  return `${route ? directionName(route, line.directionId) : line.code}: ${noPassDetail(line)}.`;
}

/**
 * «Recorrerlo toma 21 min en vez de 1 · desde las 18:05» (o, si en minutos da
 * lo mismo, «7 km/h, lo común 19 · …»), con «· pocos días medidos» si lo
 * normal de algún tramo tiene pocos días.
 */
function tacoDetail(taco: Taco, now: number): string {
  const minutes = tacoMinutesLabel(taco);
  const text = `${minutes ? `Recorrerlo toma ${minutes}` : capitalize(tacoSpeedLabel(taco))} · ${gpsSinceLabel(taco.since, now)}`;
  return fewDays(taco) ? `${text} · ${FEW_DAYS_LABEL}` : text;
}

/** «Recorrer sus 1,4 km toma 21 min en vez de 1.» o, si en minutos da lo mismo, «815 m a 7 km/h; lo común a esta hora, 19 km/h.». */
function tacoTimeText(taco: Taco): string {
  const minutes = tacoMinutesLabel(taco);
  return minutes
    ? `Recorrer sus ${formatDistance(taco.meters)} toma ${minutes}.`
    : `${formatDistance(taco.meters)} a ${kmhLabel(taco.kmh)}; lo común a esta hora, ${kmhLabel(taco.typicalKmh)}.`;
}

/**
 * La feria libre de hoy junto a cada taco, por sus paraderos (cualquiera, en
 * la calle o en un estacionamiento: las dos juntan autos y gente). Las ferias
 * bajan solo si hay tacos.
 */
function useTacoFerias(tacos: readonly Taco[], now: number): ReadonlyMap<string, Feria> {
  const ferias = useFerias(tacos.length > 0);
  const minute = Math.floor(now / 60_000);
  return useMemo(() => {
    const out = new Map<string, Feria>();
    if (ferias.length === 0) return out;
    for (const taco of tacos) {
      const points = taco.stopIds.flatMap((id) => {
        const point = stopPoint(id);
        return point ? [point] : [];
      });
      const [feria] = feriasAt(points, taco.since, minute * 60_000, ferias);
      if (feria) out.set(taco.id, feria);
    }
    return out;
  }, [tacos, ferias, minute]);
}

/** «Hoy hay feria libre en …», junto a un taco. */
function TacoFeria({ feria, className }: { feria: Feria | undefined; className?: string }) {
  if (!feria) return null;
  return (
    <p className={cn('flex items-baseline gap-1.5 text-muted-foreground', className)} data-taco-feria={feria.id}>
      <Store className="size-3.5 shrink-0 translate-y-0.5" aria-hidden />
      <span>{feriaTodayText(feria)}</span>
    </p>
  );
}

/** Cuántas filas suma a la ficha de avisos lo que no anda como lo común (la nota de la fuente sin GPS no es una fila). */
export function anomalyRowCount(anomalies: ResolvedAnomalies): number {
  return (anomalies.tacos.length > 0 ? 1 : 0) + (noPassFor(anomalies.lines, ALL, ROUTES).length > 0 ? 1 : 0);
}

/** Nota arriba de la ficha de avisos mientras la fuente no manda el GPS de la mayoría de las líneas. */
export function OutageNotice({ anomalies, className }: { anomalies: ResolvedAnomalies; className?: string }) {
  if (!anomalies.outage) return null;
  return (
    <Notice tone="warning" icon={<AlertTriangle />} className={className} data-gps-outage>
      <p>
        <strong className="font-semibold">{OUTAGE_TITLE}.</strong> El mapa estima las micros y las llegadas van estimadas.
      </p>
    </Notice>
  );
}

/**
 * Filas de la ficha de avisos: los tacos fuera de lo común, cada uno con dónde,
 * a cuánto van, lo común a esta hora, desde cuándo y sus líneas; y las líneas
 * que no pasan, cada una con cuánto lleva sin pasar y cada cuánto suele pasar.
 */
export function AnomalyRows({
  anomalies,
  now,
  open,
  onSelectRoute,
}: {
  anomalies: ResolvedAnomalies;
  now: number;
  open: boolean;
  onSelectRoute: SelectRoute;
}) {
  const { tacos } = anomalies;
  const ferias = useTacoFerias(tacos, now);
  const noPass = noPassFor(anomalies.lines, ALL, ROUTES);
  const first = tacos.length > 0 ? Math.min(...tacos.map((t) => t.since)) : 0;
  const codes = [...new Set(noPass.map((l) => l.code))];
  // Si todos se juzgaron con pocos días (lo normal recién empieza), se dice una vez arriba y no en cada uno.
  const allFew = tacos.length > 1 && tacos.every(fewDays);
  return (
    <>
      {tacos.length > 0 && (
        <details className="group py-2" open={open} data-service-notice="tacos">
          <NoticeSummary
            title={tacosTitle(tacos.length)}
            lead={`${tacos.length === 1 ? tacoHeading(tacos[0]) : tacosLead(tacos, stopName)}.`}
            detail={
              tacos.length === 1
                ? tacoDetail(tacos[0], now)
                : `${capitalize(gpsSinceLabel(first, now))}${allFew ? ` · ${FEW_DAYS_LABEL}` : ''}.`
            }
          />
          <div className={DETAILS} data-service-notice-details>
            {tacos.map((taco) => {
              const notes = [
                tacoMinutesLabel(taco) ? `A ${kmhLabel(taco.kmh)}; lo común a esta hora, ${kmhLabel(taco.typicalKmh)}.` : null,
                tacoMicrosLabel(taco),
                fewDays(taco) && !allFew ? `${capitalize(FEW_DAYS_LABEL)}.` : null,
              ].filter(Boolean);
              return (
                <section key={taco.id} data-taco={taco.id} data-few-days={fewDays(taco) || undefined}>
                  <h3 className={cn(HEADING, 'flex items-baseline justify-between gap-2')}>
                    <span>{tacoHeading(taco)}</span>
                    <span className="shrink-0 font-normal text-muted-foreground">{gpsSinceLabel(taco.since, now)}</span>
                  </h3>
                  <p className="mb-1.5">{tacoTimeText(taco)}</p>
                  {notes.length > 0 && <p className="mb-1.5 text-muted-foreground">{notes.join(' ')}</p>}
                  <TacoFeria className="mb-1.5" feria={ferias.get(taco.id)} />
                  <LineBadges lines={badges(taco.lines)} onSelectRoute={onSelectRoute} />
                  <ShowOnMapButton className="mt-2" onClick={() => showTacoOnMap(taco, ALL)} />
                </section>
              );
            })}
          </div>
        </details>
      )}
      {noPass.length > 0 && (
        <details className="group py-2" open={open} data-service-notice="no-pasa">
          <NoticeSummary
            title={noPassTitle(noPass)}
            lead={`${noPass.length === 1 && ROUTES_BY_ID.get(noPass[0].routeId) ? directionName(ROUTES_BY_ID.get(noPass[0].routeId)!, noPass[0].directionId) : listJoin(codes)}.`}
            detail={noPass.length === 1 ? `${capitalize(noPassDetail(noPass[0]))}.` : `Hace ${Math.min(...noPass.map((l) => l.minutes ?? 0))} min o más.`}
          />
          <div className={DETAILS} data-service-notice-details>
            <List lines className="-mx-1 px-1">
              {noPass.map((line) => (
                <LineRow
                  key={line.id}
                  code={line.code}
                  color={line.color}
                  destination={line.destination}
                  detail={capitalize(noPassDetail(line))}
                  onClick={() => onSelectRoute(line.routeId, line.directionId)}
                  data-no-pass={line.id}
                  data-few-days={fewDays(line) || undefined}
                />
              ))}
            </List>
          </div>
        </details>
      )}
    </>
  );
}

/** Si la ficha de una línea tiene alguna nota de lo que no anda como lo común (la lee «Sobre estos datos»). */
export function useRouteAnomalies(route: Route): { tacos: Taco[]; noPass: LineAnomaly[] } {
  const anomalies = useResolvedAnomalies();
  const view: DetourView = { kind: 'route', routeId: route.id, directionId: null };
  return { tacos: tacosFor(anomalies.tacos, view), noPass: noPassFor(anomalies.lines, view, ROUTES) };
}

/**
 * Notas arriba de la ficha de una línea: cada sentido que no pasa y los tacos
 * fuera de lo común por donde pasa, una nota por sentido (en la punta de la
 * tarde del 11-12-2026 muchas líneas cruzaban 3 tacos a la vez: una nota por
 * taco empujaba la ficha hacia abajo). «Ver en el mapa» de un taco del
 * sentido que no dibuja el mapa cambia primero de sentido.
 */
export function RouteAnomalyNote({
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
  const { tacos, noPass } = useRouteAnomalies(route);
  const ferias = useTacoFerias(tacos, now);
  if (tacos.length === 0 && noPass.length === 0) return null;
  const twoWay = (route.directions?.length ?? 0) > 1;
  // Cada taco va en el sentido de esta línea que lo cruza (el que dibuja el mapa, si es uno de ellos).
  const groups = new Map<0 | 1, Taco[]>();
  for (const taco of tacos) {
    const own = taco.lines.filter((l) => l.routeId === route.id).map((l) => l.directionId);
    const dir = directionId != null && own.includes(directionId) ? directionId : own[0];
    groups.set(dir, [...(groups.get(dir) ?? []), taco]);
  }
  const show = (taco: Taco, dir: 0 | 1) => {
    if (directionId != null && directionId !== dir) onDirectionChange?.(dir);
    showTacoOnMap(taco, { kind: 'route', routeId: route.id, directionId: dir });
  };
  const who = (dir: 0 | 1) => (twoWay ? `${directionName(route, dir)}: ` : '');
  return (
    <div className={cn('space-y-1.5', className)} data-route-anomaly>
      {noPass.map((line) => (
        <Notice key={line.id} tone="warning" icon={<AlertTriangle />} data-route-no-pass={line.directionId} data-few-days={fewDays(line) || undefined}>
          <p className="font-medium">{noPassText(line)}</p>
        </Notice>
      ))}
      {[...groups].map(([dir, list]) => {
        if (list.length === 1) {
          const [taco] = list;
          return (
            <Notice key={taco.id} tone="warning" icon={<AlertTriangle />} data-route-taco={taco.id} data-few-days={fewDays(taco) || undefined}>
              <p>
                <strong className="font-semibold">
                  {twoWay ? `${who(dir)}taco` : 'Taco'} fuera de lo común {tacoWhere(taco)}.
                </strong>
              </p>
              <p className="mt-1 text-muted-foreground">{tacoDetail(taco, now)}</p>
              <TacoFeria className="mt-1" feria={ferias.get(taco.id)} />
              <ShowOnMapButton className="mt-2" onClick={() => show(taco, dir)} />
            </Notice>
          );
        }
        const allFew = list.every(fewDays);
        return (
          <Notice key={`taco-${dir}`} tone="warning" icon={<AlertTriangle />} data-route-taco-group={dir} data-few-days={allFew || undefined}>
            <p>
              <strong className="font-semibold">
                {who(dir)}
                {twoWay ? tacosTitle(list.length).toLowerCase() : tacosTitle(list.length)}.
              </strong>
            </p>
            <ul className="mt-1.5 space-y-2.5">
              {list.map((taco) => (
                <li key={taco.id} data-route-taco={taco.id} data-few-days={fewDays(taco) || undefined}>
                  <p className="font-medium">{tacoHeading(taco)}</p>
                  <p className="text-muted-foreground">{allFew ? tacoDetail({ ...taco, days: null }, now) : tacoDetail(taco, now)}</p>
                  <TacoFeria feria={ferias.get(taco.id)} />
                  <ShowOnMapButton className="mt-1.5" onClick={() => show(taco, dir)} />
                </li>
              ))}
            </ul>
            {allFew && <p className="mt-2 text-muted-foreground">{capitalize(FEW_DAYS_LABEL)}.</p>}
          </Notice>
        );
      })}
    </div>
  );
}

/**
 * En la ficha de un paradero, un taco de una avenida pasa por casi todas sus
 * líneas: van las primeras y «+N», como en las filas de paradero; todas, en
 * la ficha de avisos.
 */
const STOP_BADGES = 5;

/** Notas en la ficha de un paradero: los tacos fuera de lo común que pasan por él y sus líneas que no pasan. */
export function StopAnomalyNotice({ stopId, onSelectRoute }: { stopId: string; onSelectRoute: SelectRoute }) {
  const now = useClock(CLOCK_MS);
  const anomalies = useResolvedAnomalies();
  const view: DetourView = { kind: 'stop', stopId };
  const tacos = tacosFor(anomalies.tacos, view);
  const ferias = useTacoFerias(tacos, now);
  const noPass = noPassFor(anomalies.lines, view, ROUTES);
  if (tacos.length === 0 && noPass.length === 0) return null;
  /** Los sentidos del taco que paran aquí. */
  const stopping = (taco: Taco) =>
    taco.lines.filter((l) =>
      ROUTES_BY_ID.get(l.routeId)
        ?.directions?.find((d) => d.directionId === l.directionId)
        ?.stops.some((s) => s.id === stopId),
    );
  return (
    <div className="space-y-1.5" data-stop-anomaly>
      {noPass.map((line) => (
        <Notice key={line.id} tone="warning" icon={<AlertTriangle />} data-stop-no-pass={line.id} data-few-days={fewDays(line) || undefined}>
          <p className="font-medium">{noPassText(line)}</p>
        </Notice>
      ))}
      {tacos.map((taco) => {
        const lines = stopping(taco);
        return (
          <Notice key={taco.id} tone="warning" icon={<AlertTriangle />} data-stop-taco={taco.id} data-few-days={fewDays(taco) || undefined}>
            <p className="mb-1.5">
              <strong className="font-semibold">Taco fuera de lo común {tacoWhere(taco)}.</strong>
            </p>
            <p className="mb-1.5 text-muted-foreground">{tacoDetail(taco, now)}</p>
            <TacoFeria className="mb-1.5" feria={ferias.get(taco.id)} />
            {lines.length > 0 && <LineBadges lines={badges(lines)} onSelectRoute={onSelectRoute} max={STOP_BADGES} />}
            <ShowOnMapButton className="mt-2" onClick={() => showTacoOnMap(taco, view)} />
          </Notice>
        );
      })}
    </div>
  );
}

/** Rótulo de la fuente de las notas en el resumen de «Sobre estos datos». */
export const ANOMALY_SOURCE = 'GPS de las micros contra lo normal a esta hora, cada 5 min';

/** De dónde salen las notas de tacos y líneas que no pasan, en «Sobre estos datos» de la ficha de una línea (solo si hay alguna). */
export function AnomalyAbout() {
  return (
    <p data-route-anomaly-about>
      «Taco fuera de lo común» y «no pasa hace…» salen de comparar cada 5 minutos el GPS de las micros con lo normal de
      cada tramo y de cada línea a esa hora y ese tipo de día, sumado con lo que midió el GPS los días anteriores. Hay
      taco fuera de lo común cuando al menos tres micros van a 70 % o menos de lo común en tramos seguidos y la mediana de
      todas queda muy por debajo de lo que cambia ese tramo de un día a otro y de una micro a otra. Una línea no pasa
      cuando tiene micros con GPS, pero ninguna cruza la mitad de su recorrido en mucho más que su intervalo común. Cada
      cosa se dice si ya se cumplía 5 minutos antes. «Pocos días medidos»: lo normal con que se comparó tiene a lo más{' '}
      {FEW_NORMAL_DAYS} días de su tipo (día hábil, sábado o domingo).
    </p>
  );
}
