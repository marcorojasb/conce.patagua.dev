// Calendario de la marcha blanca del pago electrónico: una barra del primer
// al último día con efectivo a bordo, con hoy marcado, y la frase de lo que
// cambia. Va a la vista en la tarifa de las micros BusApp y arriba de «Tarjeta
// BusApp»: el fin del efectivo es el cambio más grande del año para quien paga
// la micro, y antes solo se avisaba en las dos últimas semanas.

import { Clock } from 'lucide-react';
import {
  BUS_CASH_LAST_DAY,
  BUS_ELECTRONIC_ONLY_FROM,
  BUS_PAYMENT_START,
  cashDaysLeft,
  cashPeriodProgress,
} from '@/lib/bus-payment';
import { formatIsoDate } from '@/lib/chile-time';
import { cn } from '@/lib/utils';

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/** "2026-12-01" → "1 dic", el rótulo corto de los extremos de la barra. */
function dayMonth(iso: string): string {
  const [, month, day] = iso.split('-');
  return `${Number(day)} ${MONTHS[Number(month) - 1]}`;
}

const CASH_LAST_DAY = formatIsoDate(BUS_CASH_LAST_DAY);
const ELECTRONIC_ONLY = formatIsoDate(BUS_ELECTRONIC_ONLY_FROM);

/** Nada fuera de la marcha blanca: antes y después basta la línea de la etapa. */
export function PaymentTimeline({ now, className }: { now: Date; className?: string }) {
  const progress = cashPeriodProgress(now);
  if (!progress) return null;
  const { day, totalDays, daysLeft } = progress;
  // Hoy al medio de su día: el primero no queda pegado al borde ni el último fuera.
  const at = `${((day - 0.5) / totalDays) * 100}%`;
  // Las dos últimas semanas, como avisaba la tarifa: en negrita y con reloj.
  const warn = cashDaysLeft(now) != null;

  return (
    <div className={cn('space-y-1', className)} data-payment-timeline>
      {/* Los rótulos repiten lo que dicen la barra (su nombre) y la frase: el lector de pantalla los salta. */}
      <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2 text-[11px] leading-none text-muted-foreground">
        <span aria-hidden className="relative col-start-2 h-3.5">
          <span className="absolute top-0 -translate-x-1/2 font-medium text-foreground" style={{ left: at }}>
            hoy
          </span>
        </span>
        <span aria-hidden className="col-start-1">
          {dayMonth(BUS_PAYMENT_START)}
        </span>
        <svg
          role="img"
          aria-label={`Marcha blanca: día ${day} de ${totalDays}; efectivo hasta el ${CASH_LAST_DAY}`}
          className="h-3 w-full overflow-visible"
        >
          <rect y="3" width="100%" height="6" rx="3" className="fill-muted-foreground/20" />
          <rect y="3" width={at} height="6" rx="3" className="fill-muted-foreground/60" />
          <line x1={at} x2={at} y1="0" y2="12" strokeWidth="2" strokeLinecap="round" className="stroke-foreground" />
        </svg>
        <span aria-hidden>{dayMonth(BUS_CASH_LAST_DAY)}</span>
      </div>
      <p>
        Efectivo o pago electrónico hasta el <span className="whitespace-nowrap">{CASH_LAST_DAY}</span> · desde el{' '}
        <span className="whitespace-nowrap">{ELECTRONIC_ONLY}</span>, solo electrónico ·{' '}
        <span className={cn('whitespace-nowrap tabular-nums', warn && 'font-medium')}>
          {warn && <Clock className="mr-1 inline size-3 -translate-y-px text-stale" aria-hidden />}
          {daysLeft === 1 ? 'hoy es el último día' : `quedan ${daysLeft} días`}
        </span>
      </p>
    </div>
  );
}
