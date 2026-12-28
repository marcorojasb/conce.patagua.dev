import { ArrowRight } from 'lucide-react';
import { PaymentTimeline } from '@/components/payment-timeline';
import { DisclosureSummary } from '@/components/ui/disclosure-summary';
import { SectionLabel } from '@/components/ui/section-label';
import { DataRows, type DataRow } from '@/components/ui/data-rows';
import { StatTile } from '@/components/ui/stat-tile';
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
import { routeFare, type FareSteps } from '@/lib/fares';
import type { Route } from '@/types/transport';
import { Pictogram } from '@/components/brand/pictogram';

const START = formatIsoDate(BUS_PAYMENT_START);
const CASH_LAST_DAY = formatIsoDate(BUS_CASH_LAST_DAY);
const ELECTRONIC_ONLY = formatIsoDate(BUS_ELECTRONIC_ONLY_FROM);

/** Antes y después de la marcha blanca, un chip con la fecha; durante, el calendario (PaymentTimeline). */
function phaseChip(phase: Exclude<BusPaymentPhase, 'mixed'>): string {
  return phase === 'electronic' ? `sin efectivo desde el ${ELECTRONIC_ONLY}` : `pago electrónico desde el ${START}`;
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
  'inline-flex min-h-8 items-center gap-1 font-medium text-foreground underline decoration-foreground/30 underline-offset-2 transition-colors hover:decoration-foreground focus-ring max-md:min-h-10 coarse:min-h-11';

/**
 * Cómo se cobra el tramo, en dos pasos unidos por una flecha: «valida [al
 * subir] → [al bajar] cualquier validador». El lector de pantalla oye la
 * oración entera.
 */
function FareStepsRow({ steps }: { steps: FareSteps }) {
  return (
    <div className="mt-1.5 text-detalle" data-fare-steps>
      <span className="sr-only">{steps.sentence}</span>
      <span aria-hidden className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
        <span className="text-muted-foreground">{steps.lead}</span>
        <StatusChip tone="muted">{steps.steps[0]}</StatusChip>
        <ArrowRight className="size-3.5 shrink-0 text-muted-foreground" />
        <StatusChip tone="muted">{steps.steps[1]}</StatusChip>
        {steps.aside && <span className="text-nota text-muted-foreground">{steps.aside}</span>}
      </span>
    </div>
  );
}

/** Cómo se paga hoy en un servicio BusApp, según la etapa del cronograma. */
function BusappHowToPay({
  phase,
  now,
  onShowRecharge,
}: {
  phase: BusPaymentPhase;
  now: Date;
  onShowRecharge: () => void;
}) {
  // Cada medio de pago con lo que cuesta o lo que hay que saber, en filas: antes, una lista de oraciones.
  const ways: DataRow[] = [
    ...(phase === 'cash-only'
      ? [
          {
            key: 'marcha-blanca',
            what: 'Marcha blanca',
            value: (
              <StatusChip tone="muted">
                <span className="whitespace-nowrap">{START}</span>–<span className="whitespace-nowrap">{CASH_LAST_DAY}</span>
              </StatusChip>
            ),
            note: (
              <>
                Efectivo o pago electrónico; desde el <span className="whitespace-nowrap">{ELECTRONIC_ONLY}</span>, solo electrónico.
              </>
            ),
          },
        ]
      : []),
    { key: 'tarjeta', what: 'Tarjeta BusApp', value: <StatusChip tone="muted">$1.550</StatusChip>, note: 'La de persona mayor, solo en centros de atención.' },
    { key: 'bancaria', what: 'Bancaria o celular', value: <StatusChip tone="muted">sin contacto</StatusChip>, note: 'Los viajes del día se cobran juntos.' },
    { key: 'qr', what: 'QR', value: <StatusChip tone="muted">app BusApp</StatusChip> },
    { key: 'tne', what: 'Estudiantes', value: <StatusChip tone="muted">TNE</StatusChip> },
    { key: 'transbordo', what: 'Transbordo', value: <StatusChip tone="muted">no hay</StatusChip>, note: 'Cada micro se paga aparte, también con el Biotrén.' },
    ...(phase === 'mixed'
      ? [{ key: 'validadores', what: 'Validadores', value: <StatusChip tone="stale">pueden fallar</StatusChip>, note: 'Lleva efectivo por si acaso.' }]
      : []),
  ];
  return (
    <div className="mt-1 text-detalle leading-snug" data-fare-busapp={phase}>
      {phase === 'mixed' ? (
        // data-fare-cash-days: en las dos últimas semanas con efectivo, cuántos días quedan (hoy incluido).
        <div className="mt-2" data-fare-cash-days={cashDaysLeft(now) ?? undefined}>
          <PaymentTimeline now={now} />
        </div>
      ) : (
        <StatusChip tone="muted" icon={<Pictogram kind="tarjeta" />} className="mt-1.5">
          <span>
            <FareNote note={phaseChip(phase)} />
          </span>
        </StatusChip>
      )}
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
      <details className="group text-muted-foreground" data-fare-how>
        <DisclosureSummary className="min-h-8 items-center hover:text-foreground max-md:min-h-10 coarse:min-h-11">
          Cómo pagar
        </DisclosureSummary>
        <DataRows rows={ways} className="mt-1 pl-5" />
        <a
          href={wikiUrl('buspay')}
          className="ml-5 mt-1 inline-flex min-h-8 items-center underline decoration-foreground/20 underline-offset-2 transition-colors hover:text-foreground focus-ring max-md:min-h-10 coarse:min-h-11"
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
      {/* Lo que pagan otros pasajeros (o hasta otro destino), en cifras: antes iba en una oración. */}
      {fare.others.length > 0 && (
        <div className="mt-1.5 grid grid-cols-[repeat(auto-fit,minmax(6.5rem,1fr))] gap-1.5" data-fare-others>
          {fare.others.map((other) => (
            <StatTile key={other.label} compact label={other.label} value={other.amount} />
          ))}
        </div>
      )}
      {fare.facts.length > 0 && (
        <div className="mt-1.5 flex flex-wrap gap-1" data-fare-facts>
          {fare.facts.map((fact) => (
            <StatusChip key={fact} tone="muted">
              {/* Un solo hijo: el chip es flex y separaría «desde» de su fecha. */}
              <span>
                <FareNote note={fact} />
              </span>
            </StatusChip>
          ))}
        </div>
      )}
      {fare.steps && <FareStepsRow steps={fare.steps} />}
      {fare.busapp && <BusappHowToPay phase={phase} now={now} onShowRecharge={onShowRecharge} />}
    </section>
  );
}
