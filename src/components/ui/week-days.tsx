import { cn } from '@/lib/utils';

// La tira L M M J V S D: qué días de la semana corre algo, con los días
// marcados llenos y los demás en gris. Reemplaza «los martes, viernes y
// sábados» por una forma que se compara de una mirada entre filas. Los días
// van de lunes (0) a domingo (6), como chileClock().day. El lector de
// pantalla lee `label` («martes, viernes y sábado»), no las letras.

const LETTERS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'] as const;

export function WeekDays({
  days,
  label,
  today,
  className,
}: {
  /** Los días marcados, de 0 (lunes) a 6 (domingo). */
  days: readonly number[];
  /** Los días dichos: «lunes a viernes». */
  label: string;
  /** Hoy, si cae en la tira: subrayado en verde. */
  today?: number;
  className?: string;
}) {
  return (
    <span role="img" aria-label={label} className={cn('inline-flex gap-px', className)} data-week-days={days.join('')}>
      {LETTERS.map((letter, i) => {
        const on = days.includes(i);
        return (
          <span
            key={i}
            aria-hidden
            className={cn(
              'grid h-[18px] w-3.5 place-items-center rounded-[3px] text-nota font-semibold leading-none tabular-nums',
              on ? 'bg-foreground text-background' : 'bg-muted text-muted-foreground/70',
              today === i && 'shadow-[inset_0_-2px_0_hsl(var(--live))]',
            )}
            data-on={on || undefined}
          >
            {letter}
          </span>
        );
      })}
    </span>
  );
}
