// La jornada de un sentido en una tira: de las 04:00 a las 02:00 del día
// siguiente, con la misma escala para todos los sentidos de la ficha. Un
// servicio a intervalo fijo es una barra de la primera a la última salida;
// uno con salidas publicadas una a una (la 201, el Biotrén), una marca por
// salida: se ve a qué horas se juntan y dónde quedan huecos. Una raya dice
// la hora de ahora. No repite en palabras lo que ya dice la fila.

import type { CSSProperties } from 'react';
import { routeColorVars } from '@/lib/route-colors';
import type { ServiceSpan } from '@/types/transport';

/** La tira empieza a las 04:00 y termina a las 02:00 del día siguiente, en minutos del día de servicio. */
export const STRIP_START = 4 * 60;
export const STRIP_END = 26 * 60;
const AXIS_HOURS = [6, 12, 18, 24];

/** Dónde cae una hora en la tira, de 0 a 100; lo de antes o después queda en el borde. */
export function stripPosition(minutes: number): number {
  return (Math.min(STRIP_END, Math.max(STRIP_START, minutes)) - STRIP_START) / ((STRIP_END - STRIP_START) / 100);
}

const INK = 'bg-[var(--route)] dark:bg-[var(--route-dark)]';

export function ServiceDayStrip({
  color,
  spans = [],
  departures = [],
  nowMinutes,
  className = 'mt-1.5',
}: {
  /** Color de identidad de la línea. */
  color: string;
  /** Tramos del día con servicio continuo. */
  spans?: readonly ServiceSpan[];
  /** Salidas publicadas una a una, en minutos del día de servicio. */
  departures?: readonly number[];
  /** La hora de ahora, si la tira es la de hoy. */
  nowMinutes: number | null;
  /** El margen de arriba: en una fila de tabla no lleva. */
  className?: string;
}) {
  return (
    <div aria-hidden className={`relative h-3 ${className}`} style={routeColorVars(color) as CSSProperties} data-service-strip>
      <span className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-border" />
      {spans.map(([start, end]) => (
        <span
          key={start}
          className={`absolute top-1/2 h-1.5 min-w-[3px] -translate-y-1/2 rounded-full ${INK}`}
          style={{ left: `${stripPosition(start)}%`, width: `${stripPosition(end) - stripPosition(start)}%` }}
          data-strip-span
        />
      ))}
      {departures.map((minutes, i) => (
        <span
          key={i}
          className={`absolute inset-y-0.5 w-0.5 -translate-x-1/2 rounded-full ${INK}`}
          style={{ left: `${stripPosition(minutes)}%` }}
          data-strip-departure
        />
      ))}
      {nowMinutes !== null && nowMinutes >= STRIP_START && nowMinutes <= STRIP_END && (
        <span
          className="absolute inset-y-0 w-px -translate-x-1/2 bg-foreground"
          style={{ left: `${stripPosition(nowMinutes)}%` }}
          data-strip-now
        />
      )}
    </div>
  );
}

/** Las horas de la tira, una vez bajo todos los sentidos. */
export function ServiceDayAxis() {
  return (
    <div aria-hidden className="relative h-4 text-nota tabular-nums text-muted-foreground">
      {AXIS_HOURS.map((hour) => (
        <span key={hour} className="absolute top-0.5 -translate-x-1/2" style={{ left: `${stripPosition(hour * 60)}%` }}>
          {String(hour % 24).padStart(2, '0')}
        </span>
      ))}
    </div>
  );
}
