import { PaymentTimeline } from '@/components/payment-timeline';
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
import { formatIsoDate, VISOR_DATE_IN_TEXT } from '@/lib/chile-time';
import { routeFare, type Fare } from '@/lib/fares';
import type { Route } from '@/types/transport';
import { Pictogram } from '@/components/brand/pictogram';

const START = formatIsoDate(BUS_PAYMENT_START);
const CASH_LAST_DAY = formatIsoDate(BUS_CASH_LAST_DAY);
const ELECTRONIC_ONLY = formatIsoDate(BUS_ELECTRONIC_ONLY_FROM);

/** Antes y después de la marcha blanca, una línea; durante, el calendario (PaymentTimeline). */
function phaseLine(phase: Exclude<BusPaymentPhase, 'mixed'>): string {
  return phase === 'electronic' ? 'Solo pago electrónico: ya no se recibe efectivo.' : `Pago electrónico desde el ${START}.`;
}

/**
 * Texto de la tarifa con sus fechas («23 feb 2025») sin cortes de línea: se
 * cortaban en «23 feb» y «2025». Un span y no espacios no separables, que no
 * se buscan ni se copian igual.
 */
function FareNote({ note }: { note: string }) {
  return (
    <>
      {note.split(VISOR_DATE_IN_TEXT).map((part, i) =>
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
  now,
  onShowRecharge,
}: {
  fare: Fare;
  phase: BusPaymentPhase;
  now: Date;
  onShowRecharge: () => void;
}) {
  return (
    <div className="mt-1 text-detalle leading-snug" data-fare-busapp={phase}>
      {phase === 'mixed' ? (
        // data-fare-cash-days: en las dos últimas semanas con efectivo, cuántos días quedan (hoy incluido).
        <div className="mt-2" data-fare-cash-days={cashDaysLeft(now) ?? undefined}>
          <PaymentTimeline now={now} />
        </div>
      ) : (
        <p>
          <FareNote note={phaseLine(phase)} />
        </p>
      )}
      {fare.validation && <p className="mt-1">{fare.validation}</p>}
      <div className="flex flex-wrap items-center gap-x-4">
        <button type="button" onClick={() => onShowRecharge()} className={linkClass}>
          <Pictogram kind="recarga" className="size-3" />
          Dónde recargar
        </button>
        <button type="button" onClick={() => openPanel('card')} data-fare-card-link className={linkClass}>
          <Pictogram kind="tarjeta" className="size-3" />
          Tu tarjeta: saldo y recarga
        </button>
      </div>
      <details className="group text-muted-foreground">
        <DisclosureSummary className="min-h-8 items-center hover:text-foreground max-md:min-h-10">
          Cómo pagar
        </DisclosureSummary>
        <ul className="mt-0.5 list-disc space-y-0.5 pl-9">
          {phase === 'cash-only' && (
            <li>
              <FareNote
                note={`Marcha blanca del ${START} al ${CASH_LAST_DAY}: efectivo o pago electrónico. Desde el ${ELECTRONIC_ONLY}, solo pago electrónico.`}
              />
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
      <SectionLabel icon={<Pictogram kind="tarjeta" />}>Tarifa</SectionLabel>
      <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
        <div className="flex items-baseline gap-1.5">
          <span className="text-destacado font-semibold tabular-nums">{fare.value}</span>
          <span className="text-detalle text-muted-foreground">{fare.unit}</span>
        </div>
        {fare.payment && (
          <StatusChip tone="muted" icon={<Pictogram kind="tarjeta" />}>
            {fare.payment}
          </StatusChip>
        )}
      </div>
      {fare.busapp ? (
        <BusappHowToPay fare={fare} phase={phase} now={now} onShowRecharge={onShowRecharge} />
      ) : (
        <p className="mt-1 text-detalle leading-snug text-muted-foreground">
          <FareNote note={fare.note} />
        </p>
      )}
    </section>
  );
}
