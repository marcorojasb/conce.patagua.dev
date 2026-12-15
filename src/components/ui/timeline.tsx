import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

// Línea de tiempo vertical: la historia de un contrato, un proyecto o un
// servicio, una fecha por hito. Lo hecho va con punto lleno; lo que falta,
// con punto punteado y en gris. El estado también va escrito para el lector
// de pantalla, no solo en el punto.

export interface TimelineEvent {
  key: string;
  /** La fecha o el plazo: «30 oct 2025», «sin fecha». */
  when: ReactNode;
  title: ReactNode;
  /** Chips, insignias o un enlace; nunca una oración larga. */
  detail?: ReactNode;
  state: 'done' | 'next';
}

export function Timeline({ events, className }: { events: TimelineEvent[]; className?: string }) {
  return (
    <ol className={cn('grid', className)} data-timeline>
      {events.map((event, i) => {
        const last = i === events.length - 1;
        const done = event.state === 'done';
        return (
          <li key={event.key} className="grid grid-cols-[1rem_1fr] gap-x-2">
            <span aria-hidden className="relative flex justify-center">
              {!last && <span className="absolute bottom-0 top-3.5 w-px bg-border" />}
              <span
                className={cn(
                  'relative mt-1 size-2.5 rounded-full border-2',
                  done ? 'border-foreground bg-foreground' : 'border-dashed border-muted-foreground bg-background',
                )}
              />
            </span>
            <div className={cn('min-w-0', !last && 'pb-2.5')}>
              <div className="flex flex-wrap items-baseline gap-x-2">
                <span className="text-detalle tabular-nums text-muted-foreground">{event.when}</span>
                <span className={cn('text-cuerpo font-medium', !done && 'text-muted-foreground')}>{event.title}</span>
                <span className="sr-only">{done ? '(hecho)' : '(pendiente)'}</span>
              </div>
              {event.detail != null && <div className="mt-1 flex flex-wrap items-center gap-1">{event.detail}</div>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
