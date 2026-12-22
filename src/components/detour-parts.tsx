// Piezas de los avisos de desvío y de taco que se ven en vez de decirse en una
// frase (pedido del 14-12-2026: menos texto y más dibujo).
//
// CauseChip: por qué hay desvío, en una etiqueta corta. El aviso oficial de
// un corte o un evento ahí (OfficialChip, de Transporte Informa Biobío) va con
// el índigo con que el mapa lo dibuja (--official, OFFICIAL_COLOR), su calle y
// su horario, y lleva a su ficha. La feria libre de hoy (FeriaChip) va con el
// puesto del verde con que el mapa dibuja la feria (--feria, FERIA_COLOR) y
// solo sus calles: de qué esquina a cuál lo dibuja el mapa. «Lo de siempre» y
// «Se repite», en gris. Si no se sabe por qué, «Puede no haber aviso oficial»
// (NoNoticeChip), en el ámbar del desvío.
//
// DetourStrip: el tramo del desvío como lo dibuja el mapa (detour-layer.tsx),
// de arriba abajo en el sentido del recorrido: los dos paraderos donde las
// micros dejan y retoman el recorrido, discos ámbar, y entre ellos, sobre una
// raya gris cortada, los paraderos por donde no pasan (hasta 3 con su nombre;
// más, cuántos, salvo el de la ficha del paradero, que va siempre con su
// nombre y la etiqueta «aquí»). Un lector de pantalla oye cada fila con lo que es.

import type { ReactNode } from 'react';
import { AlertTriangle, Construction, ExternalLink, Flag, History, Megaphone, Store } from 'lucide-react';
import type { Feria } from '@/data/ferias.generated';
import { feriaHours, feriaStreets } from '@/lib/ferias';
import { noticeHours, noticeKind, noticeStreet } from '@/lib/official-notices';
import { cn } from '@/lib/utils';
import type { OfficialNoticeItem } from '@/realtime/official-notices';

type DataAttributes = { [data: `data-${string}`]: string | number | boolean | undefined };

const CHIP_TONES = {
  official: 'border-official/30 bg-official/10 [&_svg]:!text-official',
  feria: 'border-feria/30 bg-feria/10 [&_svg]:!text-feria',
  stale: 'border-stale/30 bg-stale/10 [&_svg]:!text-stale',
  muted: 'border-border bg-muted/60 [&_svg]:!text-muted-foreground',
} as const;

/** Una causa en una etiqueta: ícono, qué es y, separados por «·», sus datos. */
export function CauseChip({
  tone,
  icon,
  label,
  details,
  trailing,
  className,
  ...data
}: {
  tone: keyof typeof CHIP_TONES;
  icon: ReactNode;
  label: string;
  /** Datos cortos; las horas no se cortan entre renglones. */
  details: readonly (string | { hours: string })[];
  /** Al final, tras los datos: la flecha de un enlace que abre otra pestaña. */
  trailing?: ReactNode;
  className?: string;
} & DataAttributes) {
  const parts = details.filter((d) => (typeof d === 'string' ? d : d.hours));
  // La flecha va pegada al último dato: en el teléfono, si la etiqueta cae en dos renglones, sigue a las horas.
  const tail = trailing ? <span className="ml-1 inline-block align-[-0.125em] [&_svg]:!mt-0">{trailing}</span> : null;
  // Un span y no un <p>: también va dentro del resumen plegable de la ficha de avisos (<summary>, solo texto).
  return (
    <span
      {...data}
      className={cn(
        'flex w-fit max-w-full items-start gap-1.5 rounded-md border px-2 py-1 text-detalle leading-snug text-foreground [&_svg]:mt-px [&_svg]:size-3.5 [&_svg]:shrink-0',
        CHIP_TONES[tone],
        className,
      )}
    >
      {icon}
      <span className="min-w-0">
        <span className={cn('font-medium', parts.length === 0 && tail && 'whitespace-nowrap')}>
          {label}
          {parts.length === 0 && tail}
        </span>
        {parts.map((part, i) => {
          const last = i === parts.length - 1 ? tail : null;
          if (typeof part === 'string')
            return (
              <span key={i}>
                {' · '}
                {last ? <span className="whitespace-nowrap">{part}{last}</span> : part}
              </span>
            );
          return (
            <span key={i}>
              {' · '}
              <span className="whitespace-nowrap tabular-nums">{part.hours}{last}</span>
            </span>
          );
        })}
      </span>
    </span>
  );
}

/** El ícono de lo que es un aviso oficial: obras, un evento u otro corte. */
export const NOTICE_ICONS = { obra: Construction, evento: Flag, otro: Megaphone } as const;

/**
 * «Aviso oficial · Abdón Cifuentes · 09:00–16:00», con el ícono de lo que es
 * (obras, un evento u otro corte). Con `link`, es el enlace a su ficha en
 * Transporte Informa Biobío o a su post en X, que abre otra pestaña; sin él, solo la etiqueta
 * (dentro del resumen plegable, que es un botón, no va un enlace).
 */
export function OfficialChip({
  notice,
  now,
  link = false,
  className,
  ...data
}: {
  notice: Pick<OfficialNoticeItem, 'url' | 'kind' | 'streets' | 'comuna' | 'from' | 'to'> & Partial<Pick<OfficialNoticeItem, 'source' | 'estimatedEnd'>>;
  now: number;
  link?: boolean;
  className?: string;
} & DataAttributes) {
  const Icon = NOTICE_ICONS[noticeKind(notice)];
  const chip = (
    <CauseChip
      {...(link ? {} : data)}
      tone="official"
      icon={<Icon aria-hidden />}
      label="Aviso oficial"
      details={[noticeStreet(notice), { hours: noticeHours(notice, now) }]}
      trailing={link ? <ExternalLink aria-hidden /> : undefined}
      className={link ? 'transition-colors group-hover:bg-official/20' : className}
    />
  );
  if (!link) return chip;
  return (
    <a
      {...data}
      href={notice.url}
      target="_blank"
      rel="noopener noreferrer"
      title={notice.source === 'x' ? 'Ver el post en X' : 'Ver el aviso en Transporte Informa'}
      className={cn('group block w-fit max-w-full rounded-md focus-ring', className)}
    >
      {chip}
      <span className="sr-only"> (abre en otra pestaña)</span>
    </a>
  );
}

/** «Feria libre · Av. Central · 07:00–16:00». */
export function FeriaChip({
  feria,
  className,
  ...data
}: { feria: Pick<Feria, 'street' | 'opens' | 'closes'>; className?: string } & DataAttributes) {
  return (
    <CauseChip
      {...data}
      tone="feria"
      icon={<Store aria-hidden />}
      label="Feria libre"
      details={[feriaStreets(feria), { hours: feriaHours(feria) }]}
      className={className}
    />
  );
}

/** «Lo de siempre · días hábiles · 07:00–09:00» o «Se repite · ayer». */
export function HistoryChip({
  label,
  details,
  className,
  ...data
}: { label: string; details: readonly (string | { hours: string })[]; className?: string } & DataAttributes) {
  return <CauseChip {...data} tone="muted" icon={<History aria-hidden />} label={label} details={details} className={className} />;
}

/** Un desvío que es novedad: no se sabe por qué. `brief`: «Nuevo», donde lo de que puede no haber aviso oficial ya va dicho arriba. */
export function NoNoticeChip({ brief = false, className, ...data }: { brief?: boolean; className?: string } & DataAttributes) {
  return (
    <CauseChip
      {...data}
      tone="stale"
      icon={<AlertTriangle aria-hidden />}
      label={brief ? 'Nuevo' : 'Puede no haber aviso oficial'}
      details={[]}
      className={className}
    />
  );
}

/**
 * Cuántas de cada 10 micros se desvían, en diez marcas: en ámbar las que se
 * desvían, en gris las que siguen pasando. Va junto a la cifra escrita, que es
 * la que oye un lector de pantalla.
 */
export function TenthsMeter({ leaving, className }: { leaving: number; className?: string }) {
  return (
    <span aria-hidden className={cn('mt-[3px] inline-flex shrink-0 gap-px', className)} data-tenths-meter={leaving}>
      {Array.from({ length: 10 }, (_, i) => (
        <span key={i} className={cn('h-2.5 w-1 rounded-[1px]', i < leaving ? 'bg-stale' : 'bg-muted-foreground/30')} />
      ))}
    </span>
  );
}

/** Hasta cuántos paraderos saltados van con su nombre; más, solo cuántos. */
export const STRIP_NAMED_STOPS = 3;

/** El disco de los paraderos saltados, centrado en la raya, para una fila hecha aparte (`middle`), que va 20 px a la derecha. */
export const StripDot = () => <span aria-hidden className="absolute -left-[17.5px] top-1/2 size-[7px] -translate-y-1/2 rounded-full bg-muted-foreground" />;

/** La raya entre dos paraderos: gris y cortada, centrada en los discos (6 px). */
const RAIL = 'absolute left-[5px] border-l-2 border-dashed border-muted-foreground/50';

type StripRow = { kind: 'end' | 'skipped'; label: string; spoken: string; here?: boolean };

/**
 * El tramo: `from` y `to`, los nombres de los paraderos donde dejan y retoman
 * el recorrido (null si no se sabe); `skipped`, los nombres de los paraderos
 * por donde no pasan, en orden. `here`: el paradero de la ficha, si es uno de
 * ellos: va con su nombre y «aquí» aunque los demás vayan contados (filas
 * «2 paraderos», «<nombre> aquí», «un paradero»). `partial`: de esas micros,
 * algunas siguen pasando. `middle`: lo que va en vez de la fila de los
 * paraderos saltados (en la ficha de avisos, cuántos son y, al tocarlo, su
 * lista entre las dos puntas).
 */
export function DetourStrip({
  from,
  to,
  skipped,
  here,
  middle,
  partial = false,
  plural,
  className,
}: {
  from: string | null;
  to: string | null;
  skipped: readonly string[];
  here?: string;
  middle?: ReactNode;
  partial?: boolean;
  plural: boolean;
  className?: string;
}) {
  const verb = (one: string, many: string) => (plural ? many : one);
  const skip = (where: string) => (partial ? `Pasan menos micros por ${where}` : `No ${verb('pasa', 'pasan')} por ${where}`);
  const count = (n: number) => (n === 1 ? 'un paradero' : `${n} paraderos`);
  const counted = (n: number): StripRow => ({ kind: 'skipped', label: count(n), spoken: skip(count(n)) });
  const named = (name: string): StripRow =>
    name === here ? { kind: 'skipped', label: name, spoken: `${skip(name)}, aquí`, here: true } : { kind: 'skipped', label: name, spoken: skip(name) };
  const rows: StripRow[] = [];
  if (from) rows.push({ kind: 'end', label: from, spoken: `${verb('Deja', 'Dejan')} el recorrido después de ${from}` });
  // El paradero de la ficha va siempre con su nombre; los demás, contados si son muchos.
  const at = here == null ? -1 : skipped.indexOf(here);
  if (middle) rows.push({ kind: 'skipped', label: '', spoken: '' });
  else if (skipped.length <= STRIP_NAMED_STOPS) rows.push(...skipped.map(named));
  else if (at >= 0) {
    if (at > 0) rows.push(counted(at));
    rows.push(named(skipped[at]));
    if (at < skipped.length - 1) rows.push(counted(skipped.length - at - 1));
  } else if (skipped.length > 0) rows.push(counted(skipped.length));
  if (to) rows.push({ kind: 'end', label: to, spoken: `Lo ${verb('retoma', 'retoman')} en ${to}` });
  if (rows.length === 0) return null;
  return (
    <ol className={cn('text-detalle leading-snug', className)} data-detour-strip={skipped.length}>
      {rows.map((row, i) => {
        // El medio del primer renglón de la fila (12 px de letra a 1,375), de donde salen la raya y el disco.
        const center = i === 0 ? 8 : 12;
        const dot = row.kind === 'end' ? 10 : 7;
        if (middle && row.kind === 'skipped') {
          return (
            <li key="middle" className="relative pl-5" data-strip-row="skipped">
              <span aria-hidden className={cn(RAIL, 'inset-y-0')} />
              {middle}
            </li>
          );
        }
        return (
          <li key={`${row.kind}-${i}`} className={cn('relative pl-5', i > 0 && 'pt-1')} data-strip-row={row.kind}>
            {/* La raya gris cortada une los paraderos, como el tramo saltado en el mapa. */}
            {i > 0 && <span aria-hidden className={RAIL} style={{ top: 0, height: center }} />}
            {i < rows.length - 1 && <span aria-hidden className={RAIL} style={{ top: center, bottom: 0 }} />}
            <span
              aria-hidden
              className={cn('absolute rounded-full', row.kind === 'end' ? 'bg-stale' : 'bg-muted-foreground')}
              style={{ top: center - dot / 2, left: 6 - dot / 2, width: dot, height: dot }}
            />
            <span className="sr-only">{row.spoken}</span>
            <span aria-hidden className={cn(row.kind === 'end' || row.here ? 'text-foreground' : 'text-muted-foreground', row.here && 'font-medium')}>
              {row.label}
              {/* Una etiqueta y no « · aquí»: al partir el nombre en dos renglones, el «·» quedaba colgando. */}
              {row.here && (
                <>
                  {' '}
                  <span className="inline-block rounded-sm bg-foreground/10 px-1 text-nota font-medium leading-4 text-foreground">aquí</span>
                </>
              )}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
