// Piezas de los avisos de desvío y de taco que se ven en vez de decirse en una
// frase (pedido del 14-12-2026: menos texto y más dibujo).
//
// CauseChip: por qué un desvío no es novedad, en una etiqueta corta. La feria
// libre de hoy (FeriaChip) va con el puesto del verde con que el mapa dibuja
// la feria (--feria, FERIA_COLOR) y solo sus calles: de qué esquina a cuál lo
// dibuja el mapa. «Lo de siempre» y «Se repite», en gris. Si no se sabe por
// qué, «Puede no haber aviso oficial» (NoNoticeChip), en el ámbar del desvío.
//
// DetourStrip: el tramo del desvío como lo dibuja el mapa (detour-layer.tsx),
// de arriba abajo en el sentido del recorrido: los dos paraderos donde las
// micros dejan y retoman el recorrido, discos ámbar, y entre ellos, sobre una
// raya gris cortada, los paraderos por donde no pasan (hasta 3 con su nombre;
// más, cuántos, salvo el de la ficha del paradero, que va siempre con su
// nombre). Un lector de pantalla oye cada fila con lo que es.

import type { ReactNode } from 'react';
import { AlertTriangle, History, Store } from 'lucide-react';
import type { Feria } from '@/data/ferias.generated';
import { feriaHours, feriaStreets } from '@/lib/ferias';
import { cn } from '@/lib/utils';

type DataAttributes = { [data: `data-${string}`]: string | number | boolean | undefined };

const CHIP_TONES = {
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
  className,
  ...data
}: {
  tone: keyof typeof CHIP_TONES;
  icon: ReactNode;
  label: string;
  /** Datos cortos; las horas no se cortan entre renglones. */
  details: readonly (string | { hours: string })[];
  className?: string;
} & DataAttributes) {
  const parts = details.filter((d) => (typeof d === 'string' ? d : d.hours));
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
        <span className="font-medium">{label}</span>
        {parts.map((part, i) => (
          <span key={i}>
            {' · '}
            {typeof part === 'string' ? part : <span className="whitespace-nowrap tabular-nums">{part.hours}</span>}
          </span>
        ))}
      </span>
    </span>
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

/** Un desvío que es novedad: no se sabe por qué. */
export function NoNoticeChip({ className, ...data }: { className?: string } & DataAttributes) {
  return <CauseChip {...data} tone="stale" icon={<AlertTriangle aria-hidden />} label="Puede no haber aviso oficial" details={[]} className={className} />;
}

/** Hasta cuántos paraderos saltados van con su nombre; más, solo cuántos. */
export const STRIP_NAMED_STOPS = 3;

/** La raya entre dos paraderos: gris y cortada, centrada en los discos (6 px). */
const RAIL = 'absolute left-[5px] border-l-2 border-dashed border-muted-foreground/50';

type StripRow = { kind: 'end' | 'skipped'; label: string; spoken: string; here?: boolean };

/**
 * El tramo: `from` y `to`, los nombres de los paraderos donde dejan y retoman
 * el recorrido (null si no se sabe); `skipped`, los nombres de los paraderos
 * por donde no pasan, en orden; con `countOnly`, solo cuántos (la ficha de
 * avisos los lista debajo). `here`: el paradero de la ficha, si es uno de
 * ellos: va con su nombre aunque los demás vayan contados («2 paraderos ·
 * aquí · un paradero»). `partial`: de esas micros, algunas siguen pasando.
 */
export function DetourStrip({
  from,
  to,
  skipped,
  here,
  countOnly = false,
  partial = false,
  plural,
  className,
}: {
  from: string | null;
  to: string | null;
  skipped: readonly string[];
  here?: string;
  countOnly?: boolean;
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
  const at = here == null || countOnly ? -1 : skipped.indexOf(here);
  if (skipped.length <= STRIP_NAMED_STOPS && !countOnly) rows.push(...skipped.map(named));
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
              {row.here && <span className="font-normal text-muted-foreground"> · aquí</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
