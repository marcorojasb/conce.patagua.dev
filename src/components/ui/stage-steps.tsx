import { Check } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

// Etapas de un proyecto en una fila: hecha (punto con visto), en curso (anillo)
// y por venir (punteado, en gris). Para proyectos que todavía no existen
// (tramos futuros) o un trámite con pasos; hasta cinco etapas caben en un
// teléfono. El estado va escrito para el lector de pantalla.

export interface Stage {
  key: string;
  label: ReactNode;
  /** Plazo o estado corto: «hasta 2028», «sin financiamiento». */
  detail?: ReactNode;
  state: 'done' | 'now' | 'next';
}

const STATE_WORD = { done: 'hecha', now: 'en curso', next: 'por venir' } as const;

export function StageSteps({ stages, className }: { stages: Stage[]; className?: string }) {
  return (
    <ol className={cn('grid auto-cols-fr grid-flow-col', className)} data-stage-steps>
      {stages.map((stage, i) => {
        const next = stage.state === 'next';
        const nextAhead = stages[i + 1]?.state === 'next';
        return (
          <li key={stage.key} className="relative flex flex-col items-center gap-1 px-0.5 text-center">
            {i > 0 && <Rail side="left" dashed={next} />}
            {i < stages.length - 1 && <Rail side="right" dashed={nextAhead} />}
            <span aria-hidden className="relative flex size-[18px] items-center justify-center">
              {stage.state === 'done' && (
                <span className="flex size-[18px] items-center justify-center rounded-full bg-foreground text-background">
                  <Check className="size-3" strokeWidth={3} />
                </span>
              )}
              {stage.state === 'now' && <span className="size-[18px] rounded-full border-[5px] border-foreground bg-background" />}
              {next && <span className="size-[18px] rounded-full border-2 border-dashed border-muted-foreground bg-background" />}
            </span>
            <span className={cn('text-detalle font-semibold leading-tight', next && 'text-muted-foreground')}>{stage.label}</span>
            {stage.detail != null && <span className="text-nota leading-tight text-muted-foreground">{stage.detail}</span>}
            <span className="sr-only">({STATE_WORD[stage.state]})</span>
          </li>
        );
      })}
    </ol>
  );
}

function Rail({ side, dashed }: { side: 'left' | 'right'; dashed: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        'absolute top-[8px] h-0.5 w-1/2',
        side === 'left' ? 'left-0' : 'right-0',
        dashed ? 'bg-[repeating-linear-gradient(90deg,hsl(var(--muted-foreground)/0.6)_0_4px,transparent_4px_7px)]' : 'bg-foreground',
      )}
    />
  );
}
