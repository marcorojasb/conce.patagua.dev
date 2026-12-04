import { Fragment, useEffect, useRef } from 'react';
import { DirectionSign } from '@/components/route-detail/direction-group';
import { formatHeadway, type DayDepartures, type DirectionView } from '@/components/route-detail/schedule-data';
import { formatServiceClock } from '@/lib/stop-services';
import { cn } from '@/lib/utils';
import type { Route } from '@/types/transport';

export interface BoardBlock {
  direction: DirectionView;
  departures: DayDepartures;
}

const SOURCE_NOUN: Record<DayDepartures['source'], string> = {
  operator: 'lista del operador',
  efe: 'itinerario de\u00a0EFE',
};

/** Con menos alto que esto la pestaña no se ve (hoja móvil a media altura). */
const MIN_VIEW_PX = 96;
/** Quietud del alto antes de medir: la hoja móvil crece con una transición de 300 ms. */
const SETTLE_MS = 150;

const hh = (hour: number) => String(hour % 24).padStart(2, '0');
const mm = (minutes: number) => String(Math.floor(minutes) % 60).padStart(2, '0');

interface HourRow {
  /** Hora, o la primera de un tramo sin salidas. */
  from: number;
  /** Última hora del tramo sin salidas (igual a `from` en una hora con salidas). */
  to: number;
  minutes: number[];
}

/**
 * Horas de la primera a la última salida. Las horas seguidas sin ninguna van
 * en una sola fila («13–16 │ sin salidas»): el hueco se ve sin alargar la tabla.
 */
function byHour(minutes: number[]): HourRow[] {
  const rows: HourRow[] = [];
  for (const minute of minutes) {
    const hour = Math.floor(minute / 60);
    const last = rows.at(-1);
    if (last?.from === hour) {
      last.minutes.push(minute);
      continue;
    }
    if (last && hour > last.to + 1) rows.push({ from: last.to + 1, to: hour - 1, minutes: [] });
    rows.push({ from: hour, to: hour, minutes: [minute] });
  }
  return rows;
}

/**
 * Salidas publicadas una a una (la lista del operador de la 201, el
 * itinerario de EFE), por hora: «06 │ 30 40 50». Hoy, las pasadas van
 * atenuadas y la próxima marcada; al abrir, se lleva a la vista.
 */
export function DeparturesBoard({
  route,
  blocks,
  nowMinutes,
}: {
  route: Route;
  blocks: BoardBlock[];
  /** Minuto del día en Chile si el día que se muestra es hoy; si no, null (nada pasado ni próximo). */
  nowMinutes: number | null;
}) {
  const nextRef = useRef<HTMLTimeElement>(null);

  useEffect(() => {
    // Solo el viewport del ScrollArea de la pestaña: scrollIntoView movería
    // también los ancestros con overflow oculto (la hoja móvil, el mapa).
    const row = nextRef.current?.closest('tr');
    const viewport = row?.closest<HTMLElement>('[data-radix-scroll-area-viewport]');
    if (!row || !viewport) return undefined;
    let timer = 0;
    // La hoja móvil a media altura deja la pestaña casi sin alto y al
    // expandirse crece con una transición: se mide cuando el alto se queda
    // quieto, una sola vez; después manda quien desplaza.
    const observer = new ResizeObserver(() => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        const view = viewport.getBoundingClientRect();
        if (view.height < MIN_VIEW_PX) return;
        observer.disconnect();
        const box = row.getBoundingClientRect();
        if (box.top >= view.top && box.bottom <= view.top + (view.height * 2) / 3) return;
        // Con el encabezado del bloque (sentido y «Próxima…») si debajo caben la
        // próxima y una fila más; si no, la próxima a un tercio.
        const head = (row.closest('table') ?? row).getBoundingClientRect().top - 8;
        const delta =
          box.bottom + box.height - head <= view.height ? head - view.top : box.top - view.top - view.height / 3;
        const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
        viewport.scrollTo({ top: viewport.scrollTop + delta, behavior: reduce ? 'auto' : 'smooth' });
      }, SETTLE_MS);
    });
    observer.observe(viewport);
    return () => {
      observer.disconnect();
      window.clearTimeout(timer);
    };
  }, []);

  const today = nowMinutes === null ? null : Math.floor(nowMinutes);
  // Con dos bloques, la próxima del primero es la que se lleva a la vista.
  const scrollTarget = blocks.findIndex(({ departures }) => today !== null && departures.minutes.some((m) => m >= today));
  const sources = [...new Set(blocks.map(({ departures }) => departures.sourceLabel))];

  return (
    <div data-departures-board>
      {/* items-start: en dos columnas la tabla más corta no se estira (sus filas crecerían). */}
      <div className={cn('grid items-start gap-x-4 gap-y-5', blocks.length > 1 && 'lg:grid-cols-2')}>
        {blocks.map(({ direction, departures }, index) => {
          const next = today === null ? undefined : departures.minutes.find((m) => m >= today);
          const count = departures.minutes.length;
          return (
            <table key={direction.key} className="w-full border-collapse text-[14px] leading-5 tabular-nums">
              <caption className="pb-2 text-left text-[12px] leading-snug text-muted-foreground">
                {/* Sin ancho propio: un destino largo se corta en vez de ensanchar la tabla sobre la otra columna. */}
                <div className="w-0 min-w-full">
                  <DirectionSign route={route} direction={direction} className="mb-1 text-sm font-medium text-foreground" />
                  <span className="block">
                    Sale de {departures.origin} · {count}&nbsp;{count === 1 ? 'salida' : 'salidas'} ·{' '}
                    {SOURCE_NOUN[departures.source]}
                  </span>
                  {today !== null && (
                    <span className="block font-medium text-foreground">
                      {next === undefined
                        ? 'Sin más salidas hoy'
                        : `Próxima ${formatServiceClock(next)} · ${next === today ? 'sale ahora' : `en ${formatHeadway(next - today)}`}`}
                    </span>
                  )}
                </div>
              </caption>
              <thead className="sr-only">
                <tr>
                  <th scope="col">Hora</th>
                  <th scope="col">Minutos</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {byHour(departures.minutes).map(({ from, to, minutes }) => (
                  <tr key={from} className="h-8">
                    <th
                      scope="row"
                      className="w-9 whitespace-nowrap border-r py-1.5 pr-2 text-left align-top font-normal text-muted-foreground"
                    >
                      {from === to ? hh(from) : `${hh(from)}–${hh(to)}`}
                    </th>
                    <td className="py-1.5 pl-2.5 align-top">
                      {minutes.length === 0 ? (
                        <span className="text-[12px] text-muted-foreground">sin salidas</span>
                      ) : (
                        minutes.map((minute, i) => {
                          const past = today !== null && minute < today;
                          const isNext = minute === next;
                          return (
                            <Fragment key={minute}>
                              {i > 0 && ' '}
                              <time
                                ref={isNext && index === scrollTarget ? nextRef : undefined}
                                dateTime={formatServiceClock(minute)}
                                data-past={past || undefined}
                                aria-current={isNext ? 'time' : undefined}
                                className={cn(
                                  'inline-block',
                                  past && 'text-muted-foreground',
                                  // Mismo ancho que las demás: el fondo sobresale sin correr la fila.
                                  isNext ? '-ml-1 mr-0.5 rounded bg-muted px-1 font-semibold text-foreground' : 'mr-1.5',
                                )}
                              >
                                {mm(minute)}
                                {isNext && <span className="sr-only"> (próxima)</span>}
                              </time>
                            </Fragment>
                          );
                        })
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          );
        })}
      </div>
      {sources.map((source) => (
        <p key={source} className="mt-3 text-[12px] leading-snug text-muted-foreground">
          {source}
        </p>
      ))}
    </div>
  );
}
