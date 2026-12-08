// "Tarjeta BusApp" (herramienta, ?panel=tarjeta): la tarjeta de quien usa el
// visor, cómo ver su saldo y recargarla en el sitio oficial, y cuántos pasajes
// alcanzan. El número sale de src/lib/busapp-card.ts (en memoria; en el equipo
// solo si se pide) y nunca va a la URL.
//
// El saldo dentro del visor depende de api/card-balance.ts, apagada por
// defecto: si no está activada, el botón principal abre la página de recarga
// de mibusapp.cl con el número ya escrito, que muestra el saldo antes de pagar.
// El pago siempre se hace allá: el visor no arma formularios de pago.

import { useEffect, useId, useState, useSyncExternalStore, type FormEvent } from 'react';
import { ExternalLink, Loader2, ShieldCheck, Wallet } from 'lucide-react';
import { PaymentTimeline } from '@/components/payment-timeline';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Notice } from '@/components/ui/notice';
import { SectionLabel } from '@/components/ui/section-label';
import { SegmentedControl, type SegmentedOption } from '@/components/ui/segmented-control';
import { Switch } from '@/components/ui/switch';
import { BUSAPP_RECHARGE_POINTS, BUSAPP_SERVICE_CENTERS, BUSAPP_SOURCE } from '@/data/busapp-points.generated';
import { useClock } from '@/hooks/use-clock';
import {
  BUSAPP_APP_LINKS,
  BUSAPP_BALANCE_PAGE,
  forgetBusappCard,
  getBusappCard,
  maskCardNumber,
  normalizeCardNumber,
  rechargeUrl,
  setBusappCard,
  setBusappFare,
  subscribeBusappCard,
  tripsFor,
} from '@/lib/busapp-card';
import { formatClp, URBAN_FARES, type FareKind } from '@/lib/fares';
import { cn } from '@/lib/utils';
import { Pictogram } from '@/components/brand/pictogram';

const QUICK_AMOUNTS = [1_000, 2_000, 3_000, 5_000, 10_000];
const RULES = BUSAPP_SOURCE.rechargeRules;

const FARE_OPTIONS: readonly SegmentedOption<FareKind>[] = (Object.keys(URBAN_FARES) as FareKind[]).map((kind) => ({
  value: kind,
  label: kind === 'student' ? 'Estudiante' : URBAN_FARES[kind].label,
  name: `${URBAN_FARES[kind].label}, ${formatClp(URBAN_FARES[kind].amount)}`,
}));

type LookupError = 'disabled' | 'not_found' | 'blocked' | 'not_enabled' | 'rate_limited' | 'failed';

type Lookup =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ok'; balance: number; at: Date }
  | { status: 'error'; error: LookupError };

const LOOKUP_ERROR_TEXT: Record<LookupError, string> = {
  disabled: 'La consulta dentro del visor no está activada: ábrela en mibusapp.cl.',
  not_found: 'mibusapp.cl no encuentra esa tarjeta. Revisa el número impreso en el frente.',
  blocked: 'La tarjeta está bloqueada. Llama al 600 600 0701 o ve a un centro de atención.',
  not_enabled: 'mibusapp.cl dice que esa tarjeta no está habilitada para consultarla o recargarla en línea.',
  rate_limited: 'Demasiadas consultas seguidas. Prueba en un minuto o ábrela en mibusapp.cl.',
  failed: 'No se pudo consultar el saldo ahora. Ábrelo en mibusapp.cl.',
};

const KNOWN_ERRORS = new Set<LookupError>(['disabled', 'not_found', 'blocked', 'not_enabled', 'rate_limited']);

// Si la consulta está activada se pregunta una vez por visita: no depende de la tarjeta.
let lookupEnabled: Promise<boolean> | null = null;

function fetchLookupEnabled(): Promise<boolean> {
  lookupEnabled ??= fetch('/api/card-balance')
    .then(async (res) => {
      if (!res.ok) return false;
      const body: unknown = await res.json();
      return typeof body === 'object' && body !== null && (body as { enabled?: unknown }).enabled === true;
    })
    .catch(() => false);
  return lookupEnabled;
}

async function lookupBalance(card: string): Promise<Lookup> {
  let res: Response;
  try {
    res = await fetch('/api/card-balance', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ cardNumber: card }),
      cache: 'no-store',
    });
  } catch {
    return { status: 'error', error: 'failed' };
  }
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    // Se decide con el estado.
  }
  const record = typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {};
  if (res.ok && typeof record.balance === 'number' && Number.isFinite(record.balance)) {
    return { status: 'ok', balance: record.balance, at: new Date() };
  }
  const error = typeof record.error === 'string' && KNOWN_ERRORS.has(record.error as LookupError) ? (record.error as LookupError) : 'failed';
  return { status: 'error', error };
}

function timeLabel(at: Date): string {
  return at.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/Santiago' });
}

const LINK_CLASS =
  'inline-flex min-h-11 items-center gap-1 font-medium underline decoration-foreground/30 underline-offset-2 transition-colors hover:decoration-foreground focus-ring md:min-h-8';

export default function BusappCardTool({ onShowRecharge }: { onShowRecharge: () => void }) {
  const { card, remembered, fare } = useSyncExternalStore(subscribeBusappCard, getBusappCard, getBusappCard);
  const [editing, setEditing] = useState(false);
  const [lookup, setLookup] = useState<Lookup>({ status: 'idle' });
  const [canLookup, setCanLookup] = useState(false);
  // El día de la marcha blanca cambia a medianoche: con el panel abierto basta un tic por minuto.
  const now = useClock(60_000);

  useEffect(() => {
    let cancelled = false;
    void fetchLookupEnabled().then((enabled) => {
      if (!cancelled) setCanLookup(enabled);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const showForm = !card || editing;
  const fareAmount = URBAN_FARES[fare].amount;

  const onLookup = async () => {
    if (!card) return;
    setLookup({ status: 'loading' });
    setLookup(await lookupBalance(card));
  };

  return (
    <div className="space-y-4 text-detalle" data-busapp-card={card ? 'set' : 'empty'}>
      <PaymentTimeline now={new Date(now)} />
      <section aria-label="Tu tarjeta">
        {/* Con el formulario a la vista, su rótulo ("Número de la tarjeta") hace de título. */}
        {!showForm && <SectionLabel>Tu tarjeta</SectionLabel>}
        {showForm ? (
          <CardForm
            initialRemember={remembered}
            onCancel={card ? () => setEditing(false) : undefined}
            onSave={(next, remember) => {
              setBusappCard(next, remember);
              setEditing(false);
              setLookup({ status: 'idle' });
            }}
          />
        ) : (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2 rounded-md border px-3 py-2">
              <div className="min-w-0">
                <div className="font-mono text-cuerpo leading-5 font-medium tracking-wide" data-busapp-card-masked>
                  {maskCardNumber(card)}
                </div>
                <div className="text-nota text-muted-foreground">
                  {remembered ? 'Recordada en este equipo' : 'Solo en esta pestaña'}
                </div>
              </div>
              <div className="flex shrink-0 gap-1">
                <Button type="button" variant="ghost" size="sm" onClick={() => setEditing(true)}>
                  Cambiar
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    forgetBusappCard();
                    setLookup({ status: 'idle' });
                  }}
                >
                  Olvidar
                </Button>
              </div>
            </div>

            {canLookup && (
              <BalanceBlock lookup={lookup} fareAmount={fareAmount} fareLabel={URBAN_FARES[fare].label} onLookup={onLookup} />
            )}

            <a
              href={rechargeUrl(card)}
              target="_blank"
              rel="noopener noreferrer"
              data-busapp-recharge-link
              className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-md bg-primary px-4 text-cuerpo leading-5 font-medium text-primary-foreground shadow-sm transition-colors hover:bg-primary/90 focus-ring md:h-9"
            >
              <Wallet className="size-4" aria-hidden />
              {canLookup ? 'Recargar en mibusapp.cl' : 'Ver saldo y recargar en mibusapp.cl'}
              <ExternalLink className="size-3.5" aria-hidden />
            </a>
            <p className="text-nota leading-snug text-muted-foreground">
              Se abre el sitio oficial con tu número ya escrito: muestra el saldo, eliges el monto ({formatClp(RULES.min)} a{' '}
              {formatClp(RULES.max)}) y pagas con transferencia desde tu banco. El visor no ve el pago.
            </p>
          </div>
        )}
        {!card && (
          <p className="mt-2 text-nota text-muted-foreground">
            ¿Prefieres no escribirlo aquí?{' '}
            <a href={BUSAPP_BALANCE_PAGE} target="_blank" rel="noopener noreferrer" className={LINK_CLASS}>
              Consultar saldo en mibusapp.cl
              <ExternalLink className="size-3" aria-hidden />
            </a>
          </p>
        )}
      </section>

      <section>
        <SectionLabel>¿Cuánto te alcanza?</SectionLabel>
        <SegmentedControl
          label="Tarifa"
          variant="radio"
          size="sm"
          value={fare}
          options={FARE_OPTIONS}
          onChange={setBusappFare}
        />
        <table className="mt-2 w-full text-left tabular-nums" data-busapp-trips>
          <caption className="sr-only">Pasajes de {formatClp(fareAmount)} por monto de recarga</caption>
          <thead className="text-nota text-muted-foreground">
            <tr>
              <th scope="col" className="py-1 font-normal">
                Cargas
              </th>
              <th scope="col" className="py-1 text-right font-normal">
                Pasajes de {formatClp(fareAmount)}
              </th>
            </tr>
          </thead>
          <tbody>
            {QUICK_AMOUNTS.map((amount) => (
              <tr key={amount} className="border-t">
                <td className="py-1">{formatClp(amount)}</td>
                <td className="py-1 text-right">{tripsFor(amount, fareAmount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-1.5 text-nota leading-snug text-muted-foreground">
          Tarifa urbana. Cada micro se paga aparte (no hay transbordo) y hacia Tomé o Dichato el pasaje cuesta más. Saldo
          máximo en la tarjeta: {formatClp(RULES.maxBalance)}.
        </p>
      </section>

      <section>
        <SectionLabel>Recargar en persona</SectionLabel>
        <p className="leading-snug">
          {BUSAPP_SERVICE_CENTERS.length} centros de atención y {BUSAPP_RECHARGE_POINTS.length.toLocaleString('es-CL')}{' '}
          comercios del Gran Concepción.
        </p>
        <Button type="button" variant="outline" size="sm" className="mt-1.5" onClick={onShowRecharge}>
          <Pictogram kind="recarga" className="size-3.5" />
          Ver dónde recargar en el mapa
        </Button>
      </section>

      <section>
        <SectionLabel>App BusApp</SectionLabel>
        <p className="leading-snug">Paga con QR desde el celular y revisa tus movimientos con tu cuenta.</p>
        <div className="mt-1 flex gap-4">
          <a href={BUSAPP_APP_LINKS.android} target="_blank" rel="noopener noreferrer" className={LINK_CLASS}>
            Android
            <ExternalLink className="size-3" aria-hidden />
          </a>
          <a href={BUSAPP_APP_LINKS.ios} target="_blank" rel="noopener noreferrer" className={LINK_CLASS}>
            iPhone
            <ExternalLink className="size-3" aria-hidden />
          </a>
        </div>
      </section>

      <Notice icon={<ShieldCheck />}>
        Tu número queda en esta pestaña{remembered ? ' y en este equipo, porque pediste recordarlo' : ''}: no va a la URL, al
        historial ni a un servidor del visor
        {canLookup
          ? ', salvo al tocar "Consultar saldo": pasa una vez por el visor hacia mibusapp.cl, sin guardarse ni registrarse'
          : ''}
        . Los enlaces a mibusapp.cl lo llevan en el enlace, como su propio botón "Recargar esta tarjeta".
      </Notice>
    </div>
  );
}

function CardForm({
  initialRemember,
  onSave,
  onCancel,
}: {
  initialRemember: boolean;
  onSave: (card: string, remember: boolean) => void;
  onCancel?: () => void;
}) {
  const inputId = useId();
  const hintId = useId();
  const [value, setValue] = useState('');
  const [remember, setRemember] = useState(initialRemember);
  const [invalid, setInvalid] = useState(false);

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const card = normalizeCardNumber(value);
    if (!card) {
      setInvalid(true);
      return;
    }
    onSave(card, remember);
  };

  return (
    <form onSubmit={onSubmit} className="space-y-2" data-busapp-card-form>
      <label htmlFor={inputId} className="block font-medium">
        Número de la tarjeta
      </label>
      <Input
        id={inputId}
        value={value}
        onChange={(event) => {
          setValue(event.target.value);
          setInvalid(false);
        }}
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        maxLength={32}
        aria-invalid={invalid || undefined}
        aria-describedby={hintId}
        className={cn('font-mono uppercase', invalid && 'border-[color:hsl(var(--destructive-text))]')}
      />
      <p id={hintId} className={cn('text-nota leading-snug', invalid ? 'text-destructive' : 'text-muted-foreground')}>
        {invalid
          ? 'Escribe el número impreso en el frente: letras y números, de 6 a 20.'
          : 'Está impreso en el frente de la tarjeta (letras y números).'}
      </p>
      <label className="flex min-h-10 items-center justify-between gap-3 md:min-h-8">
        <span>
          Recordar en este equipo
          <span className="block text-nota text-muted-foreground">Si no, se olvida al cerrar la pestaña.</span>
        </span>
        <Switch checked={remember} onCheckedChange={setRemember} aria-label="Recordar en este equipo" />
      </label>
      <div className="flex gap-2">
        <Button type="submit" size="sm">
          Usar esta tarjeta
        </Button>
        {onCancel && (
          <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
            Cancelar
          </Button>
        )}
      </div>
    </form>
  );
}

function BalanceBlock({
  lookup,
  fareAmount,
  fareLabel,
  onLookup,
}: {
  lookup: Lookup;
  fareAmount: number;
  fareLabel: string;
  onLookup: () => void;
}) {
  return (
    <div className="rounded-md border px-3 py-2" data-busapp-balance={lookup.status} aria-live="polite">
      {lookup.status === 'ok' ? (
        <div className="flex items-end justify-between gap-2">
          <div>
            <div className="text-nota text-muted-foreground">Saldo a las {timeLabel(lookup.at)}</div>
            <div className="text-titulo font-semibold tabular-nums">{formatClp(lookup.balance)}</div>
            <div className="text-nota text-muted-foreground">
              {tripsFor(lookup.balance, fareAmount)} pasajes de {fareLabel.toLowerCase()} ({formatClp(fareAmount)})
            </div>
          </div>
          <Button type="button" variant="ghost" size="sm" onClick={onLookup}>
            Actualizar
          </Button>
        </div>
      ) : (
        <div className="space-y-1.5">
          <Button type="button" variant="outline" size="sm" onClick={onLookup} disabled={lookup.status === 'loading'}>
            {lookup.status === 'loading' && <Loader2 className="size-3.5 animate-spin" aria-hidden />}
            {lookup.status === 'loading' ? 'Consultando…' : 'Consultar saldo'}
          </Button>
          {lookup.status === 'error' && <p className="text-nota leading-snug">{LOOKUP_ERROR_TEXT[lookup.error]}</p>}
        </div>
      )}
    </div>
  );
}
