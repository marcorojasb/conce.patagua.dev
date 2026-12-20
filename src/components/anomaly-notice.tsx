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
// una feria libre de hoy (src/lib/ferias.ts) lo dice en cada nota con la
// etiqueta de la feria («Feria libre · Av. Central · 07:00–16:00», FeriaChip),
// y uno junto a un corte o un evento que avisó la autoridad
// (src/lib/official-notices.ts), con la del aviso («Aviso oficial · Freire ·
// 08:00–14:00», OfficialChip), que lleva a su ficha; uno que ya hubo otros
// días de su tipo a esta hora, con «Se repite · ayer y el martes 15» (como
// los desvíos que se repiten). Sigue siendo un taco y el chip lo cuenta. Lo
// que se compara va en barras
// (CompareBars: minutos de hoy contra los de lo común; cuánto lleva sin pasar
// contra cada cuánto suele pasar) y los datos sueltos en chips con ícono, no
// en oraciones («Mostrar antes que escribir»).

import { useMemo } from 'react';
import { AlertTriangle, BusFront, CalendarDays, Clock, Gauge, Ruler } from 'lucide-react';
import { FeriaChip, HistoryChip, OfficialChip } from '@/components/detour-parts';
import { LineRow } from '@/components/line-row';
import { RouteBadge } from '@/components/route-badge';
import { StreetStretch } from '@/components/street-stretch';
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
import { CompareBars, type CompareBar } from '@/components/ui/compare-bars';
import { List } from '@/components/ui/list';
import { Notice } from '@/components/ui/notice';
import { StatusChip } from '@/components/ui/status-chip';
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
  noPassGapLabel,
  noPassTitle,
  OUTAGE_TITLE,
  tacoDrawings,
  tacoMinutes,
  tacoMinutesLabel,
  tacosFor,
  tacosTitle,
  tacoSpeedLabel,
  tacosLead,
  type LineAnomaly,
  type ResolvedAnomalies,
  type Taco,
  type TacoLine,
} from '@/lib/anomalies';
import type { DetourView } from '@/lib/detour-map';
import { feriasAt } from '@/lib/ferias';
import { gpsRepeatsLabel, gpsSinceLabel, stopPoint } from '@/lib/gps-detours';
import { officialNoticesAt } from '@/lib/official-notices';
import { directionCode, directionName } from '@/lib/route-labels';
import { cn } from '@/lib/utils';
import { formatDistance } from '@/realtime/live-arrivals';
import { useOfficialNotices, type OfficialNoticeItem } from '@/realtime/official-notices';
import type { Route } from '@/types/transport';

const CLOCK_MS = 60_000;
const ALL: DetourView = { kind: 'all' };

/** Lleva el mapa al taco, encuadrado como se dibuja para lo que se mira. */
function showTacoOnMap(taco: Taco, view: DetourView): void {
  const [drawing] = tacoDrawings([taco], ROUTES, view);
  if (drawing) flyMapTo({ kind: 'bounds', path: drawing.path });
}

/** El tramo del taco dibujado: la calle y las que cruza en sus puntas, o sus dos paraderos (StreetStretch). */
const TacoStretch = ({ taco, heading, className }: { taco: Taco; heading?: boolean; className?: string }) => (
  <StreetStretch names={taco.stopIds.map(stopName)} heading={heading} className={className} />
);

const badges = (lines: readonly TacoLine[]): DetourLine[] =>
  lines.map((l) => ({ service: `${l.routeId}#${l.directionId}`, code: l.code, color: l.color, routeId: l.routeId, directionId: l.directionId }));

/** La insignia de un sentido dentro de un título, a la altura de la letra. */
function InlineBadge({ code, color }: { code: string; color: string }) {
  return (
    <span className="mr-1.5 inline-flex align-middle">
      <RouteBadge code={code} color={color} size="sm" />
    </span>
  );
}

/**
 * Cuánto lleva sin pasar contra cada cuánto suele pasar, en barras; sin
 * intervalo común, solo cuánto lleva.
 */
function NoPassBars({ line, className }: { line: LineAnomaly; className?: string }) {
  const gap = line.minutes ?? 0;
  if (line.typicalMinutes == null) return <span className={cn('block', className)}>{capitalize(noPassGapLabel(line))}</span>;
  const usual = Math.max(1, Math.round(line.typicalMinutes));
  const bars: CompareBar[] = [
    { key: 'gap', label: 'sin pasar', value: gap, display: `${gap} min`, tone: 'stale', emphasis: true },
    { key: 'usual', label: 'lo común', value: usual, display: `cada ${usual} min` },
  ];
  return <CompareBars bars={bars} className={className} />;
}

/**
 * Lo que toma recorrer el trecho hoy contra lo común, en barras; si en
 * minutos enteros da lo mismo (un trecho corto), la velocidad.
 */
function TacoBars({ taco, className }: { taco: Taco; className?: string }) {
  const { now, usual } = tacoMinutes(taco);
  const bars: CompareBar[] =
    now > usual
      ? [
          { key: 'now', label: 'hoy', value: now, display: `${now} min`, tone: 'stale', emphasis: true },
          { key: 'usual', label: 'lo común', value: usual, display: `${usual} min` },
        ]
      : [
          { key: 'now', label: 'hoy', value: taco.kmh, display: kmhLabel(taco.kmh), tone: 'stale', emphasis: true },
          { key: 'usual', label: 'lo común', value: taco.typicalKmh, display: kmhLabel(taco.typicalKmh) },
        ];
  return <CompareBars bars={bars} className={className} />;
}

/** «pocos días medidos», en un chip punteado: lo normal con que se juzgó todavía es poca muestra. */
function FewDaysChip() {
  return (
    <StatusChip tone="dashed" icon={<CalendarDays aria-hidden />}>
      {FEW_DAYS_LABEL}
    </StatusChip>
  );
}

/** «desde las 18:05», en un chip con reloj. */
function SinceChip({ since, now, className }: { since: number; now: number; className?: string }) {
  return (
    <StatusChip tone="muted" icon={<Clock aria-hidden />} className={cn('whitespace-nowrap', className)}>
      {gpsSinceLabel(since, now)}
    </StatusChip>
  );
}

/** «5 de 6 micros lentas»: cuántas de las que recorrieron el tramo con más iban más lentas que lo común. */
const tacoSlowLabel = (taco: Pick<Taco, 'micros' | 'of'>): string | null =>
  taco.micros > 0 && taco.of > 0 ? `${Math.min(taco.micros, taco.of)} de ${taco.of} micros lentas` : null;

/**
 * Los datos de un taco en chips: desde cuándo (si no va en su título), la
 * velocidad si las barras van en minutos, el largo, cuántas micros lo
 * muestran y «pocos días medidos».
 */
function TacoChips({
  taco,
  now,
  since = true,
  details = false,
  few = fewDays(taco),
  className,
}: {
  taco: Taco;
  now: number;
  since?: boolean;
  /** Velocidad, largo y micros: en la ficha de avisos; las notas de línea y paradero van con lo justo. */
  details?: boolean;
  few?: boolean;
  className?: string;
}) {
  const slow = tacoSlowLabel(taco);
  const chips = [
    since && <SinceChip key="since" since={taco.since} now={now} />,
    details && tacoMinutesLabel(taco) && (
      <StatusChip key="kmh" tone="muted" icon={<Gauge aria-hidden />}>
        {tacoSpeedLabel(taco)}
      </StatusChip>
    ),
    details && (
      <StatusChip key="m" tone="muted" icon={<Ruler aria-hidden />}>
        {formatDistance(taco.meters)}
      </StatusChip>
    ),
    details && slow && (
      <StatusChip key="slow" tone="muted" icon={<BusFront aria-hidden />}>
        {slow}
      </StatusChip>
    ),
    few && <FewDaysChip key="few" />,
  ].filter(Boolean);
  if (chips.length === 0) return null;
  return (
    <div className={cn('flex flex-wrap items-center gap-1', className)} data-taco-chips>
      {chips}
    </div>
  );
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

/** Lo que hay junto a un taco: el aviso oficial de un corte o un evento y la feria libre de hoy. */
interface TacoCauses {
  notice: OfficialNoticeItem | null;
  feria: Feria | null;
}

/**
 * El aviso oficial y la feria libre de hoy junto a cada taco, por sus
 * paraderos (la feria, en la calle o en un estacionamiento: las dos juntan
 * autos y gente). Los avisos y las ferias bajan solo si hay tacos.
 */
function useTacoCauses(tacos: readonly Taco[], now: number): ReadonlyMap<string, TacoCauses> {
  const ferias = useFerias(tacos.length > 0);
  const official = useOfficialNotices(tacos.length > 0);
  const minute = Math.floor(now / 60_000);
  return useMemo(() => {
    const out = new Map<string, TacoCauses>();
    if (ferias.length === 0 && official.length === 0) return out;
    for (const taco of tacos) {
      const points = taco.stopIds.flatMap((id) => {
        const point = stopPoint(id);
        return point ? [point] : [];
      });
      const [feria = null] = feriasAt(points, taco.since, minute * 60_000, ferias);
      const [notice = null] = officialNoticesAt(points, taco.since, minute * 60_000, official);
      if (feria || notice) out.set(taco.id, { notice, feria });
    }
    return out;
  }, [tacos, ferias, official, minute]);
}

/** «Se repite · ayer y el martes 15»: otros días de su tipo con un taco en el trecho a esta hora. */
function TacoRepeatsChip({ taco, now }: { taco: Taco; now: number }) {
  if (taco.repeats.length === 0) return null;
  return <HistoryChip label="Se repite" details={[gpsRepeatsLabel(taco.repeats, now)]} data-taco-repeats={taco.repeats.length} />;
}

/**
 * Lo que hay junto a un taco, en sus etiquetas: el aviso oficial (enlace a su
 * ficha), la feria libre de hoy y si se repite otros días a esta hora.
 */
function TacoCauseChips({ taco, causes, now, className }: { taco: Taco; causes: TacoCauses | undefined; now: number; className?: string }) {
  if (!causes && taco.repeats.length === 0) return null;
  return (
    <div className={cn('flex flex-wrap gap-1.5', className)}>
      {causes?.notice && <OfficialChip notice={causes.notice} now={now} link data-taco-notice={causes.notice.id} />}
      {causes?.feria && <FeriaChip feria={causes.feria} data-taco-feria={causes.feria.id} />}
      <TacoRepeatsChip taco={taco} now={now} />
    </div>
  );
}

/** En el resumen de los tacos: si se repite (uno solo) o cuántos se repiten. */
function TacosRepeatSummary({ tacos, now }: { tacos: readonly Taco[]; now: number }) {
  const repeating = tacos.filter((t) => t.repeats.length > 0).length;
  if (repeating === 0) return null;
  // Un span: va dentro del resumen plegable (<summary>, solo texto).
  return (
    <span className="flex flex-wrap gap-1.5">
      {tacos.length === 1 ? (
        <TacoRepeatsChip taco={tacos[0]} now={now} />
      ) : (
        <HistoryChip label={`${repeating} ${repeating === 1 ? 'se repite' : 'se repiten'}`} details={[]} data-taco-repeats-count={repeating} />
      )}
    </span>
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
      <p className="font-semibold">{OUTAGE_TITLE}</p>
      <div className="mt-1.5 flex flex-wrap gap-1">
        <StatusChip tone="estimate">micros estimadas</StatusChip>
        <StatusChip tone="estimate">llegadas estimadas</StatusChip>
      </div>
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
  const causes = useTacoCauses(tacos, now);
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
            lead={`${tacosLead(tacos, stopName)}.`}
            detail={
              tacos.length === 1
                ? tacoDetail(tacos[0], now)
                : `${capitalize(gpsSinceLabel(first, now))}${allFew ? ` · ${FEW_DAYS_LABEL}` : ''}.`
            }
            causes={tacos.some((t) => t.repeats.length > 0) ? <TacosRepeatSummary tacos={tacos} now={now} /> : undefined}
          />
          <div className={DETAILS} data-service-notice-details>
            {tacos.map((taco) => (
              <section key={taco.id} data-taco={taco.id} data-few-days={fewDays(taco) || undefined}>
                <h3 className={cn(HEADING, 'flex items-start justify-between gap-2')}>
                  <TacoStretch taco={taco} heading />
                  <SinceChip className="mt-px shrink-0 font-normal" since={taco.since} now={now} />
                </h3>
                <TacoBars taco={taco} className="my-1.5" />
                <TacoChips taco={taco} now={now} since={false} details few={fewDays(taco) && !allFew} className="mb-1.5" />
                <TacoCauseChips className="mb-1.5" taco={taco} causes={causes.get(taco.id)} now={now} />
                <LineBadges lines={badges(taco.lines)} onSelectRoute={onSelectRoute} />
                <ShowOnMapButton className="mt-2" onClick={() => showTacoOnMap(taco, ALL)} />
              </section>
            ))}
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
                  detail={
                    <span className="mt-1 flex w-full flex-col items-start gap-1">
                      <NoPassBars line={line} className="w-full" />
                      {fewDays(line) && <FewDaysChip />}
                    </span>
                  }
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

/** La nota de un sentido que no pasa: quién, cuánto lleva contra cada cuánto suele pasar y «pocos días medidos». */
function NoPassNote({ line }: { line: LineAnomaly }) {
  return (
    <>
      <p className="font-semibold">
        <InlineBadge code={line.code} color={line.color} />
        {line.destination ? `a ${line.destination} no pasa` : 'no pasa'}
      </p>
      <NoPassBars line={line} className="mt-1.5" />
      {fewDays(line) && (
        <div className="mt-1.5">
          <FewDaysChip />
        </div>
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
  const causes = useTacoCauses(tacos, now);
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
  // En una línea de dos sentidos, cada nota empieza por la insignia del suyo y su destino.
  const who = (dir: 0 | 1) => {
    if (!twoWay) return null;
    const destination = route.directions?.find((d) => d.directionId === dir)?.destination;
    return (
      <>
        <InlineBadge code={directionCode(route, dir)} color={route.color} />
        {destination ? `a ${destination}: ` : ''}
      </>
    );
  };
  return (
    <div className={cn('space-y-1.5', className)} data-route-anomaly>
      {noPass.map((line) => (
        <Notice key={line.id} tone="warning" icon={<AlertTriangle />} data-route-no-pass={line.directionId} data-few-days={fewDays(line) || undefined}>
          <NoPassNote line={line} />
        </Notice>
      ))}
      {[...groups].map(([dir, list]) => {
        if (list.length === 1) {
          const [taco] = list;
          return (
            <Notice key={taco.id} tone="warning" icon={<AlertTriangle />} data-route-taco={taco.id} data-few-days={fewDays(taco) || undefined}>
              <p>
                <strong className="font-semibold">
                  {who(dir)}
                  {twoWay ? 'taco' : 'Taco'} fuera de lo común
                </strong>
              </p>
              <TacoStretch taco={taco} className="mt-1" />
              <TacoBars taco={taco} className="mt-1.5" />
              <TacoChips taco={taco} now={now} className="mt-1.5" />
              <TacoCauseChips className="mt-1.5" taco={taco} causes={causes.get(taco.id)} now={now} />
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
                {twoWay ? tacosTitle(list.length).toLowerCase() : tacosTitle(list.length)}
              </strong>
            </p>
            <ul className="mt-1.5 space-y-2.5">
              {list.map((taco) => (
                <li key={taco.id} data-route-taco={taco.id} data-few-days={fewDays(taco) || undefined}>
                  <TacoStretch taco={taco} />
                  <TacoBars taco={taco} className="mt-1" />
                  <TacoChips taco={taco} now={now} few={fewDays(taco) && !allFew} className="mt-1" />
                  <TacoCauseChips className="mt-1" taco={taco} causes={causes.get(taco.id)} now={now} />
                  <ShowOnMapButton className="mt-1.5" onClick={() => show(taco, dir)} />
                </li>
              ))}
            </ul>
            {allFew && (
              <div className="mt-2">
                <FewDaysChip />
              </div>
            )}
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
  const causes = useTacoCauses(tacos, now);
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
          <NoPassNote line={line} />
        </Notice>
      ))}
      {tacos.map((taco) => {
        const lines = stopping(taco);
        return (
          <Notice key={taco.id} tone="warning" icon={<AlertTriangle />} data-stop-taco={taco.id} data-few-days={fewDays(taco) || undefined}>
            <p>
              <strong className="font-semibold">Taco fuera de lo común</strong>
            </p>
            <TacoStretch taco={taco} className="mb-1.5 mt-1" />
            <TacoBars taco={taco} className="mb-1.5" />
            <TacoChips taco={taco} now={now} className="mb-1.5" />
            <TacoCauseChips className="mb-1.5" taco={taco} causes={causes.get(taco.id)} now={now} />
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
  // Cada nota y cuándo se dice.
  const terms: readonly { term: string; rule: string }[] = [
    { term: 'Taco fuera de lo común', rule: '3 micros o más a 70 % o menos de lo común en tramos seguidos, y la mediana muy por debajo de lo que varía el tramo.' },
    { term: 'Se repite', rule: 'Alguno de sus tramos tuvo taco a esta hora (±1 h) otro día de su tipo, en las últimas 2 semanas.' },
    { term: 'No pasa', rule: 'Hay micros con GPS, pero ninguna cruza la mitad del recorrido en mucho más que su intervalo común.' },
    { term: capitalize(FEW_DAYS_LABEL), rule: `Lo común tiene ${FEW_NORMAL_DAYS} días o menos de su tipo: hábil, sábado o domingo.` },
  ];
  return (
    <div className="space-y-1.5" data-route-anomaly-about>
      <p>Cada 5 min, el GPS contra lo normal de días anteriores en cada tramo y línea, a esa hora y tipo de día. Se dice si ya se cumplía 5 min antes.</p>
      <dl className="space-y-1">
        {terms.map(({ term, rule }) => (
          <div key={term}>
            <dt className="font-medium text-foreground">{term}</dt>
            <dd>{rule}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
