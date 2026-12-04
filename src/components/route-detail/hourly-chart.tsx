import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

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
  const showPeak = !evenlySpaced && total > 2;

  let peakText: ReactNode = null;
  if (evenlySpaced && total > 2) {
    peakText = 'Salidas a intervalo parejo: no hay una hora con más salidas.';
  } else if (showPeak && peaks.length <= MAX_PEAK_HOURS_LISTED) {
    const hours = peaks.map(hh);
    const list = hours.length > 1 ? `${hours.slice(0, -1).join(', ')} y ${hours[hours.length - 1]}` : hours[0];
    peakText = (
      <>
        {peaks.length > 1 ? 'Horas con más salidas: ' : 'Hora con más salidas: '}
        <span className="font-medium text-foreground">{list}</span> ({plural(max)}
        {peaks.length > 1 ? ' c/u' : ''})
      </>
    );
  } else if (showPeak) {
    peakText = `Hasta ${plural(max)} por hora, en ${peaks.length} horas del día.`;
  }
  const nowText =
    currentHour !== null && !(showPeak && peaks.length === 1 && peaks[0] === currentHour)
      ? `ahora (${hh(currentHour)}): ${plural(hourly[currentHour])}`
      : null;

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
                      : 'bg-foreground/30',
                )}
                style={{ height: count === 0 ? 2 : `${Math.max((count / max) * 100, 6)}%` }}
              />
            </div>
          );
        })}
      </div>
      <div className="mt-1 flex gap-[2px] text-[11px] tabular-nums text-muted-foreground" aria-hidden>
        {hourly.map((_, hour) => (
          <span
            key={hour}
            className="min-w-0 flex-1 overflow-visible whitespace-nowrap"
          >
            {AXIS_HOURS.includes(hour) ? String(hour).padStart(2, '0') : ''}
          </span>
        ))}
      </div>
      {(peakText || nowText) && (
        <p className="mt-2 text-[11px] text-muted-foreground">
          {peakText}
          {peakText && nowText && ' · '}
          {nowText}
        </p>
      )}
    </div>
  );
}
