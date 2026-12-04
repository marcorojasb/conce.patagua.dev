import { Fragment, useEffect, useId, useRef } from 'react';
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

// Desde `sm` la ficha es un panel a la derecha (FloatingInfoPanel): su alto no
// depende de `data-snap`, que solo mueve la hoja del teléfono.
const DESKTOP_QUERY = '(min-width: 640px)';
/** Quietud del alto antes de medir: la hoja móvil crece con una transición de 300 ms. */
const SETTLE_MS = 150;
/** Degradado de los bordes de la pestaña (`scroll-fade-y`): lo que queda ahí se ve a medias. */
const FADE_PX = 20;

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
  const boardRef = useRef<HTMLDivElement>(null);
  const idPrefix = useId();
  const today = nowMinutes === null ? null : Math.floor(nowMinutes);
  // Bloques con próxima hoy: al cambiar (sentido, día) se vuelve a llevar a la vista.
  const scrollKey =
    blocks
      .filter(({ departures }) => today !== null && departures.minutes.some((m) => m >= today))
      .map(({ direction }) => direction.key)
      .join(' ') || null;
  const sources = [...new Set(blocks.map(({ departures }) => departures.sourceLabel))];

  // Al abrir, al cambiar de sentido o al volver a hoy, no con cada minuto.
  useEffect(() => {
    const board = boardRef.current;
    const viewport = board?.closest<HTMLElement>('[data-radix-scroll-area-viewport]');
    if (scrollKey === null || !board || !viewport) return undefined;
    // En el teléfono la pestaña se ve poco o nada con la hoja a media altura:
    // se espera a que la expandan y a que termine de crecer (su alto real,
    // `data-snap`, no un umbral de píxeles que depende del equipo).
    const sheet = board.closest<HTMLElement>('[data-snap]');
    const desktop = window.matchMedia(DESKTOP_QUERY);
    let timer = 0;
    const stop = () => {
      resize.disconnect();
      snap.disconnect();
      window.clearTimeout(timer);
    };
    const measure = () => {
      if (sheet && !desktop.matches && sheet.dataset.snap !== 'full') return;
      stop();
      // Se busca ahora y no al montar: el minuto pudo pasar o el sentido cambiar mientras tanto.
      const view = viewport.getBoundingClientRect();
      const all = [...board.querySelectorAll<HTMLElement>('[data-board-block]')].flatMap((block) => {
        const row = block.querySelector('[aria-current="time"]')?.closest('tr');
        const head = block.querySelector('[data-board-head]')?.getBoundingClientRect();
        const blockTop = block.getBoundingClientRect().top;
        return row && head ? [{ row, box: row.getBoundingClientRect(), head, blockTop }] : [];
      });
      // Apilados cuenta el primer bloque con próxima; en dos columnas, los dos.
      const firstTop = Math.min(...all.map((t) => t.blockTop));
      const targets = all.filter((t) => t.blockTop - firstTop < 1);
      // Si se ven enteras (bajo su encabezado, si está pegado), no se mueve nada.
      const seen = ({ box, head }: (typeof all)[number]) =>
        box.top >= Math.max(view.top, head.bottom) && box.bottom <= view.bottom;
      if (targets.length === 0 || targets.every(seen)) return;
      // Manda la más alta: en dos columnas la otra queda más abajo, a la vista.
      const { row, box, head, blockTop } = targets.reduce((a, b) => (b.box.top < a.box.top ? b : a));
      // El bloque desde su encabezado si caben la próxima y una fila más sobre
      // el degradado de abajo; si no, la próxima bajo el encabezado pegado,
      // con la fila anterior.
      const before = row.previousElementSibling?.getBoundingClientRect().height ?? 0;
      const delta =
        box.bottom + box.height - blockTop <= view.height - FADE_PX
          ? blockTop - view.top
          : box.top - view.top - head.height - before;
      // Solo el viewport de la pestaña: scrollIntoView movería también los
      // ancestros con overflow oculto (la hoja móvil, el mapa).
      const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
      viewport.scrollTo({ top: viewport.scrollTop + delta, behavior: reduce ? 'auto' : 'smooth' });
    };
    const settle = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(measure, SETTLE_MS);
    };
    const resize = new ResizeObserver(settle);
    const snap = new MutationObserver(settle);
    resize.observe(viewport);
    if (sheet) snap.observe(sheet, { attributeFilter: ['data-snap'] });
    return stop;
  }, [scrollKey]);

  return (
    <div ref={boardRef} data-departures-board>
      {/* items-start: en dos columnas el bloque más corto no se estira (sus filas crecerían). */}
      <div className={cn('grid items-start gap-x-4 gap-y-2', blocks.length > 1 && 'lg:grid-cols-2')}>
        {blocks.map(({ direction, departures }, index) => {
          const next = today === null ? undefined : departures.minutes.find((m) => m >= today);
          const headId = `${idPrefix}-${index}-head`;
          const noteId = `${idPrefix}-${index}-note`;
          return (
            // min-w-0 y destino en varias líneas: «Mercado Talcahuano» se lee entero en dos columnas sin ensanchar la suya.
            <div key={direction.key} data-board-block={direction.key} className="min-w-0">
              {/* Pegado arriba mientras su tabla está a la vista: las horas nunca
                  quedan sin su sentido. pt-4 lo deja bajo el degradado de arriba. */}
              <div
                id={headId}
                data-board-head
                className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 bg-background pb-1.5 pt-4"
              >
                <DirectionSign
                  route={route}
                  direction={direction}
                  className="text-sm font-medium text-foreground [&>span:last-child]:whitespace-normal"
                />
                {today !== null && (
                  <span className="text-[12px] font-medium tabular-nums text-foreground">
                    {next === undefined
                      ? 'Sin más salidas hoy'
                      : `Próxima ${formatServiceClock(next)} · ${next === today ? 'sale ahora' : `en ${formatHeadway(next - today)}`}`}
                    {next !== undefined && next > departures.minutes[0] && (
                      <span className="sr-only"> · las anteriores ya salieron</span>
                    )}
                  </span>
                )}
              </div>
              <p id={noteId} className="pb-2 text-[12px] leading-snug text-muted-foreground">
                Sale de {departures.origin} · {SOURCE_NOUN[departures.source]}
              </p>
              <table
                aria-labelledby={headId}
                aria-describedby={noteId}
                className="w-full border-collapse text-[14px] leading-5 tabular-nums"
              >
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
            </div>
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
