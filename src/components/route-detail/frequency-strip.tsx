// La jornada de un sentido según el GPS, en la misma escala de horas que la
// tira del día (ServiceDayStrip): una barra por hora con micros medidas, tan
// alta como micros pasan en esa hora (60 / minutos entre micros), con la misma
// altura máxima para todos los sentidos de la ficha. Se ve la punta, el
// mediodía y cómo se espacian de noche. Las horas sin dato quedan vacías.

import type { CSSProperties } from 'react';
import { STRIP_END, STRIP_START, stripPosition } from '@/components/route-detail/service-day-strip';
import { serviceHourStart, serviceMinute } from '@/lib/measured-frequency';
import { routeColorVars } from '@/lib/route-colors';

const INK = 'bg-[var(--route)] dark:bg-[var(--route-dark)]';

export function FrequencyStrip({
  color,
  headways,
  hours,
  maxPerHour,
  nowMinutes,
}: {
  /** Color de identidad de la línea. */
  color: string;
  /** Minutos entre micros por hora de reloj (0 a 23). */
  headways: readonly (number | null)[];
  /** Las horas que se dibujan (measuredHours). */
  hours: readonly number[];
  /** Micros por hora que llenan la barra: la más alta de los sentidos de la ficha. */
  maxPerHour: number;
  /** La hora de ahora (minutos de reloj), si la tira es la de hoy. */
  nowMinutes: number | null;
}) {
  const now = nowMinutes == null ? null : serviceMinute(nowMinutes);
  return (
    <div aria-hidden className="relative mt-1.5 h-5" style={routeColorVars(color) as CSSProperties} data-frequency-strip>
      <span className="absolute inset-x-0 bottom-0 h-px bg-border" />
      {hours.map((hour) => {
        const minutes = headways[hour];
        if (minutes == null) return null;
        const start = serviceHourStart(hour);
        if (start < STRIP_START || start >= STRIP_END) return null;
        const left = stripPosition(start);
        const share = Math.min(1, 60 / minutes / maxPerHour);
        return (
          <span
            key={hour}
            className={`absolute bottom-0 rounded-t-[2px] ${INK}`}
            style={{
              left: `calc(${left}% + 1px)`,
              width: `calc(${stripPosition(start + 60) - left}% - 2px)`,
              height: `${Math.max(12, share * 100)}%`,
            }}
            data-frequency-hour={hour}
          />
        );
      })}
      {now !== null && now >= STRIP_START && now <= STRIP_END && (
        <span
          className="absolute inset-y-0 w-px -translate-x-1/2 bg-foreground"
          style={{ left: `${stripPosition(now)}%` }}
          data-strip-now
        />
      )}
    </div>
  );
}

/** Micros por hora de la hora más seguida entre varios sentidos: la altura máxima común de sus tiras. */
export function maxPerHour(headways: readonly (readonly (number | null)[] | null)[], hours: readonly (readonly number[])[]): number {
  let best = 0;
  headways.forEach((byHour, i) => {
    for (const hour of hours[i] ?? []) {
      const minutes = byHour?.[hour];
      if (minutes != null) best = Math.max(best, 60 / minutes);
    }
  });
  return best || 1;
}
