import { FigureRow, type Figure } from '@/components/ui/figure-row';
import { cn } from '@/lib/utils';

// Salidas por hora: una barra por hora y, debajo, las cifras que importan
// (cuántas en la hora punta y a qué horas, y cuántas ahora) en una fila de
// cifras, no en una oración. Las barras de la hora punta van más oscuras y la
// de ahora, llena.

const AXIS_HOURS = [0, 3, 6, 9, 12, 15, 18, 21];
/** Con más horas empatadas en el máximo, nombrarlas no ayuda a leer el gráfico. */
const MAX_PEAK_HOURS_LISTED = 3;

export function HourlyChart({
  hourly,
  currentHour,
  dayName,
  evenlySpaced,
}: {
  hourly: number[];
  currentHour: number | null;
  dayName: string;
  /** Salidas a intervalo fijo: la hora "con más salidas" sería un efecto del corte por hora. */
  evenlySpaced: boolean;
}) {
  const max = Math.max(...hourly, 1);
  const total = hourly.reduce((a, b) => a + b, 0);
  const peaks = hourly.flatMap((count, hour) => (count === max ? [hour] : []));
  const hh = (h: number) => `${String(h).padStart(2, '0')}:00`;
  const plural = (n: number) => `${n} ${n === 1 ? 'salida' : 'salidas'}`;
  // A intervalo parejo no hay una hora punta: no se dice nada.
  const showPeak = !evenlySpaced && total > 2;
  const peakMarked = showPeak && peaks.length <= MAX_PEAK_HOURS_LISTED;
  const listJoin = (items: string[]) => (items.length > 1 ? `${items.slice(0, -1).join(', ')} y ${items[items.length - 1]}` : items[0]);

  const figures: Figure[] = [];
  if (showPeak) {
    figures.push({
      key: 'punta',
      value: max,
      label: peakMarked ? `${peaks.length > 1 ? 'en horas punta' : 'en hora punta'} · ${listJoin(peaks.map(hh))}` : `en ${peaks.length} horas punta`,
    });
  }
  if (currentHour !== null && !(peakMarked && peaks.length === 1 && peaks[0] === currentHour)) {
    figures.push({ key: 'ahora', value: hourly[currentHour], label: `ahora · ${hh(currentHour)}` });
  }

  return (
    <div className="rounded-md border bg-card p-3">
      <div
        role="group"
        aria-label={`Salidas por hora, ${dayName}`}
        className="flex h-28 items-end gap-[2px]"
      >
        {hourly.map((count, hour) => {
          const label = `${hh(hour)} · ${plural(count)}`;
          const isCurrent = hour === currentHour;
          return (
            <div
              key={hour}
              role="img"
              aria-label={isCurrent ? `${label} (hora actual)` : label}
              title={label}
              className="flex h-full min-w-0 flex-1 flex-col justify-end"
            >
              <div
                className={cn(
                  'w-full rounded-t-[3px]',
                  count === 0
                    ? 'bg-border'
                    : isCurrent
                      ? 'bg-foreground'
                      : peakMarked && count === max
                        ? 'bg-foreground/60'
                        : 'bg-foreground/30',
                )}
                style={{ height: count === 0 ? 2 : `${Math.max((count / max) * 100, 6)}%` }}
              />
            </div>
          );
        })}
      </div>
      <div className="mt-1 flex gap-[2px] text-nota tabular-nums text-muted-foreground" aria-hidden>
        {hourly.map((_, hour) => (
          <span
            key={hour}
            className="min-w-0 flex-1 overflow-visible whitespace-nowrap"
          >
            {AXIS_HOURS.includes(hour) ? String(hour).padStart(2, '0') : ''}
          </span>
        ))}
      </div>
      {figures.length > 0 && <FigureRow figures={figures} className="mt-2" data-hourly-figures />}
    </div>
  );
}
