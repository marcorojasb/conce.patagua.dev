import { Clock, CreditCard, MapPin } from 'lucide-react';
import { SectionLabel } from '@/components/ui/section-label';
import { StatusChip } from '@/components/ui/status-chip';
import { wikiUrl } from '@/wiki/map-links';
import { openPanel } from '@/hooks/use-view-state';
import { busPaymentPhase, cashDaysLeft, type BusPaymentPhase } from '@/lib/bus-payment';
import { routeFare } from '@/lib/fares';
import type { Route } from '@/types/transport';

/** Cómo se paga hoy en un servicio BusApp, según la etapa del cronograma. */
function BusappHowToPay({
  phase,
  cashDays,
  onShowRecharge,
}: {
  phase: BusPaymentPhase;
  /** En las dos últimas semanas con efectivo, cuántos días quedan (hoy incluido). */
  cashDays: number | null;
  onShowRecharge: () => void;
}) {
  return (
    <div className="mt-2 border-t pt-2 text-[11px] leading-snug" data-fare-busapp={phase}>
      <p className="font-medium text-foreground" data-fare-cash-days={cashDays ?? undefined}>
        {cashDays != null && <Clock className="mr-1 inline size-3 -translate-y-px text-stale" aria-hidden />}
        {cashDays === 1
          ? 'Último día con efectivo a bordo: desde mañana, 1-03-2027, solo pago electrónico.'
          : cashDays != null
            ? `Quedan ${cashDays} días con efectivo a bordo: desde el 1-03-2027, solo pago electrónico.`
            : phase === 'electronic'
              ? 'Solo pago electrónico: ya no se recibe efectivo a bordo.'
              : phase === 'mixed'
                ? 'Marcha blanca: efectivo o pago electrónico hasta el 28-02-2027; desde el 1-03-2027, solo electrónico.'
                : 'Pago electrónico desde el 1-12-2026 (marcha blanca con efectivo hasta el 28-02-2027).'}
      </p>
      <ul className="mt-1 list-disc space-y-0.5 pl-4 text-muted-foreground">
        <li>
          Tarjeta BusApp ($1.550; la de persona mayor, solo en centros de atención), tarjeta bancaria o celular sin
          contacto (los viajes del día se cobran juntos), o QR de la app BusApp. Estudiantes, con su TNE.
        </li>
        <li>Cada micro se paga aparte: no hay transbordo gratuito ni integración con el Biotrén.</li>
        {phase === 'mixed' && <li>En la marcha blanca hay validadores que todavía fallan: lleva efectivo por si acaso.</li>}
      </ul>
      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
        <button
          type="button"
          onClick={() => onShowRecharge()}
          className="inline-flex min-h-8 items-center gap-1 font-medium text-foreground underline decoration-foreground/30 underline-offset-2 transition-colors hover:decoration-foreground focus-ring max-md:min-h-10"
        >
          <MapPin className="size-3" aria-hidden />
          Dónde recargar
        </button>
        <button
          type="button"
          onClick={() => openPanel('card')}
          data-fare-card-link
          className="inline-flex min-h-8 items-center gap-1 font-medium text-foreground underline decoration-foreground/30 underline-offset-2 transition-colors hover:decoration-foreground focus-ring max-md:min-h-10"
        >
          <CreditCard className="size-3" aria-hidden />
          Tu tarjeta: saldo y recarga
        </button>
        <a
          href={wikiUrl('buspay')}
          className="inline-flex min-h-8 items-center text-muted-foreground underline decoration-foreground/20 underline-offset-2 transition-colors hover:text-foreground focus-ring max-md:min-h-10"
        >
          Más en el wiki
        </a>
      </div>
    </div>
  );
}

export function FareCard({ route, now, onShowRecharge }: { route: Route; now: Date; onShowRecharge: () => void }) {
  const phase = busPaymentPhase(now);
  const fare = routeFare(route, phase);
  return (
    <section>
      <SectionLabel>Tarifa</SectionLabel>
      <div className="rounded-md border bg-card p-2.5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div className="flex items-baseline gap-1.5">
            <span className="text-[15px] font-semibold tabular-nums">{fare.value}</span>
            <span className="text-[11px] text-muted-foreground">{fare.unit}</span>
          </div>
          {fare.payment && (
            <StatusChip tone="muted" icon={<CreditCard aria-hidden />}>
              {fare.payment}
            </StatusChip>
          )}
        </div>
        <p className="mt-1.5 text-[11px] leading-snug text-muted-foreground">{fare.note}</p>
        {fare.busapp && <BusappHowToPay phase={phase} cashDays={cashDaysLeft(now)} onShowRecharge={onShowRecharge} />}
      </div>
    </section>
  );
}
