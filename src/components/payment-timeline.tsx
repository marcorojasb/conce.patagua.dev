// Calendario de la marcha blanca del pago electrónico en dos tramos: el de
// ahora, del primer al último día con efectivo a bordo, con hoy marcado y lo
// que queda; y el que sigue, punteado, desde el primer día solo electrónico.
// Va a la vista en la tarifa de las micros BusApp y arriba de «Tarjeta
// BusApp»: el fin del efectivo es el cambio más grande del año para quien paga
// la micro, y antes solo se avisaba en las dos últimas semanas.

import { Clock } from 'lucide-react';
import {
  BUS_CASH_LAST_DAY,
  BUS_ELECTRONIC_ONLY_FROM,
  cashDaysLeft,
  cashPeriodProgress,
} from '@/lib/bus-payment';
import { MONTH_ABBREVIATIONS, formatIsoDate } from '@/lib/chile-time';
import { StatusChip } from '@/components/ui/status-chip';

/** "2026-12-01" → "1 dic", el rótulo corto de los extremos de la barra. */
function dayMonth(iso: string): string {
  const [, month, day] = iso.split('-');
  return `${Number(day)} ${MONTH_ABBREVIATIONS[Number(month) - 1]}`;
}

const CASH_LAST_DAY = formatIsoDate(BUS_CASH_LAST_DAY);
const ELECTRONIC_ONLY = formatIsoDate(BUS_ELECTRONIC_ONLY_FROM);

/** Nada fuera de la marcha blanca: antes y después basta el chip de la etapa. */
export function PaymentTimeline({ now }: { now: Date }) {
  const progress = cashPeriodProgress(now);
  if (!progress) return null;
  const { day, totalDays, daysLeft } = progress;
  // Hoy al medio de su día: el primero no queda pegado al borde ni el último fuera.
  const at = `${((day - 0.5) / totalDays) * 100}%`;
  // Las dos últimas semanas, como avisaba la tarifa: en el tono que avisa y con reloj.
  const warn = cashDaysLeft(now) != null;

  return (
    <div
      className="grid grid-cols-[minmax(0,7fr)_minmax(0,3fr)] gap-x-1 text-nota leading-tight"
      data-payment-timeline
    >
      {/* «hoy» sobre su raya; el lector de pantalla lo oye en el nombre de la barra. */}
      <span aria-hidden className="relative col-start-1 h-3.5 text-muted-foreground">
        <span className="absolute top-0 -translate-x-1/2 font-medium text-foreground" style={{ left: at }}>
          hoy
        </span>
      </span>
      <span aria-hidden />
      <svg
        role="img"
        aria-label={`Marcha blanca: día ${day} de ${totalDays}; efectivo hasta el ${CASH_LAST_DAY}`}
        className="h-3 w-full overflow-visible"
      >
        <rect y="3" width="100%" height="6" rx="3" className="fill-muted-foreground/40" />
        <rect y="3" width={at} height="6" rx="3" className="fill-muted-foreground" />
        <line x1={at} x2={at} y1="0" y2="12" strokeWidth="2" strokeLinecap="round" className="stroke-foreground" />
      </svg>
      {/* Lo que viene, punteado como lo por venir de las etapas (StageSteps). */}
      <span aria-hidden className="flex h-3 items-center">
        <span className="h-1.5 w-full rounded-full bg-[repeating-linear-gradient(90deg,hsl(var(--muted-foreground)/0.55)_0_8px,transparent_8px_12px)]" />
      </span>
      <span className="mt-1 font-medium text-foreground">efectivo o electrónico</span>
      <span className="mt-1 font-medium text-foreground">solo electrónico</span>
      <span className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-muted-foreground">
        <span className="whitespace-nowrap">hasta el {dayMonth(BUS_CASH_LAST_DAY)}</span>
        <StatusChip tone={warn ? 'stale' : 'muted'} icon={warn ? <Clock aria-hidden /> : undefined} className="whitespace-nowrap tabular-nums">
          {daysLeft === 1 ? 'hoy es el último día' : `quedan ${daysLeft} días`}
        </StatusChip>
      </span>
      <span className="mt-0.5 text-muted-foreground">
        desde el <span className="whitespace-nowrap">{ELECTRONIC_ONLY}</span>
      </span>
    </div>
  );
}
