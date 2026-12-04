import { ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** Resumen de un <details> con chevron que gira al abrirse; el <details> lleva la clase `group`. */
export function DisclosureSummary({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <summary
      className={cn(
        'flex cursor-pointer list-none items-start gap-1.5 rounded-sm focus-ring [&::-webkit-details-marker]:hidden',
        className,
      )}
    >
      <ChevronRight
        aria-hidden
        className="mt-px size-3.5 shrink-0 text-muted-foreground transition-transform group-open:rotate-90"
      />
      {children}
    </summary>
  );
}
