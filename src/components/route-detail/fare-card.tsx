import { Clock, CreditCard, MapPin } from 'lucide-react';
import { DisclosureSummary } from '@/components/ui/disclosure-summary';
import { SectionLabel } from '@/components/ui/section-label';
import { StatusChip } from '@/components/ui/status-chip';
import { wikiUrl } from '@/wiki/map-links';
import { openPanel } from '@/hooks/use-view-state';
import {
  BUS_CASH_LAST_DAY,
  BUS_ELECTRONIC_ONLY_FROM,
  BUS_PAYMENT_START,
  busPaymentPhase,
  cashDaysLeft,
  type BusPaymentPhase,
} from '@/lib/bus-payment';
import { formatIsoDate } from '@/lib/chile-time';
import { routeFare, type Fare } from '@/lib/fares';
import type { Route } from '@/types/transport';

const START = formatIsoDate(BUS_PAYMENT_START);
const CASH_LAST_DAY = formatIsoDate(BUS_CASH_LAST_DAY);
const ELECTRONIC_ONLY = formatIsoDate(BUS_ELECTRONIC_ONLY_FROM);

/** La línea de la etapa del cronograma: corta, para que la tarifa plegada quepa en cuatro líneas. */
function phaseLine(phase: BusPaymentPhase, cashDays: number | null): string {
  if (cashDays === 1) return 'Último día con efectivo a bordo.';
  if (cashDays != null) return `Quedan ${cashDays} días con efectivo a bordo.`;
  if (phase === 'electronic') return 'Solo pago electrónico: ya no se recibe efectivo.';
  if (phase === 'mixed') return `Efectivo a bordo hasta el ${CASH_LAST_DAY}.`;
  return `Pago electrónico desde el ${START}.`;
}

/**
 * Nota de la tarifa con sus fechas («23-feb-2025») sin cortes de línea: el
 * guion común permite cortar ahí y dejaba «23-» en una línea y «feb-2025» en
 * la otra. Un span y no guiones no separables, que no se buscan ni se copian igual.
 */
function FareNote({ note }: { note: string }) {
  return (
    <>
      {note.split(/(\d{1,2}-[a-z]{3}-\d{4})/).map((part, i) =>
        i % 2 === 1 ? (
          <span key={i} className="whitespace-nowrap">
            {part}
          </span>
        ) : (
          part
        ),
      )}
    </>
  );
}

const linkClass =
  'inline-flex min-h-8 items-center gap-1 font-medium text-foreground underline decoration-foreground/30 underline-offset-2 transition-colors hover:decoration-foreground focus-ring max-md:min-h-10';

/** Cómo se paga hoy en un servicio BusApp, según la etapa del cronograma. */
function BusappHowToPay({
  fare,
  phase,
  cashDays,
  onShowRecharge,
}: {
  fare: Fare;
  phase: BusPaymentPhase;
  /** En las dos últimas semanas con efectivo, cuántos días quedan (hoy incluido). */
  cashDays: number | null;
  onShowRecharge: () => void;
}) {
  return (
    <div className="mt-1 text-[12px] leading-snug" data-fare-busapp={phase}>
      <p className={cashDays != null ? 'font-medium' : undefined} data-fare-cash-days={cashDays ?? undefined}>
        {cashDays != null && <Clock className="mr-1 inline size-3 -translate-y-px text-stale" aria-hidden />}
        {phaseLine(phase, cashDays)}
      </p>
      <div className="flex flex-wrap items-center gap-x-4">
        <button type="button" onClick={() => onShowRecharge()} className={linkClass}>
          <MapPin className="size-3" aria-hidden />
          Dónde recargar
        </button>
        <button type="button" onClick={() => openPanel('card')} data-fare-card-link className={linkClass}>
          <CreditCard className="size-3" aria-hidden />
          Tu tarjeta: saldo y recarga
        </button>
      </div>
      <details className="group text-muted-foreground">
        <DisclosureSummary className="min-h-8 items-center hover:text-foreground max-md:min-h-10">
          Cómo pagar
        </DisclosureSummary>
        <ul className="mt-0.5 list-disc space-y-0.5 pl-9">
          {phase !== 'electronic' && (
            <li>
              Marcha blanca del {START} al {CASH_LAST_DAY}: efectivo o pago electrónico. Desde el {ELECTRONIC_ONLY},
              solo pago electrónico.
            </li>
          )}
          <li>
            Tarjeta BusApp ($1.550; la de persona mayor, solo en centros de atención), tarjeta bancaria o celular sin
            contacto (los viajes del día se cobran juntos), o QR de la app BusApp. Estudiantes, con su TNE.
          </li>
          <li>
            <FareNote note={fare.note} />
          </li>
          <li>Cada micro se paga aparte: no hay transbordo gratuito ni integración con el Biotrén.</li>
          {phase === 'mixed' && <li>En la marcha blanca hay validadores que todavía fallan: lleva efectivo por si acaso.</li>}
        </ul>
        <a
          href={wikiUrl('buspay')}
          className="ml-5 mt-1 inline-flex min-h-8 items-center underline decoration-foreground/20 underline-offset-2 transition-colors hover:text-foreground focus-ring max-md:min-h-10"
        >
          Más en el wiki
        </a>
      </details>
    </div>
  );
}

export function FareCard({ route, now, onShowRecharge }: { route: Route; now: Date; onShowRecharge: () => void }) {
  const phase = busPaymentPhase(now);
  const fare = routeFare(route, phase);
  return (
    <section>
      <SectionLabel>Tarifa</SectionLabel>
      <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
        <div className="flex items-baseline gap-1.5">
          <span className="text-[15px] font-semibold tabular-nums">{fare.value}</span>
          <span className="text-[12px] text-muted-foreground">{fare.unit}</span>
        </div>
        {fare.payment && (
          <StatusChip tone="muted" icon={<CreditCard aria-hidden />}>
            {fare.payment}
          </StatusChip>
        )}
      </div>
      {fare.busapp ? (
        <BusappHowToPay fare={fare} phase={phase} cashDays={cashDaysLeft(now)} onShowRecharge={onShowRecharge} />
      ) : (
        <p className="mt-1 text-[12px] leading-snug text-muted-foreground">
          <FareNote note={fare.note} />
        </p>
      )}
    </section>
  );
}
