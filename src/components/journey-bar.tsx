// Barra de tiempo de una opción del planificador (src/lib/journey-bar.ts):
// a pie punteado, la espera en gris, cada micro o tren en el color de su
// insignia y, al final con borde discontinuo, lo que suma un día lento.
// El ancho es el de la opción en la escala común de la lista. Lo mismo va
// escrito al lado («9 min a pie · espera ~4 · micro 34»): la barra es solo
// para comparar de una mirada y el lector de pantalla no la lee.

import type { CSSProperties } from 'react';
import type { JourneyBar as Bar } from '@/lib/journey-bar';
import type { Journey } from '@/lib/journeys';
import { routeColorVars } from '@/lib/route-colors';
import { cn } from '@/lib/utils';

const PIECE = 'h-2 min-w-[3px] basis-0';

export function JourneyBar({ journey, bar, scale, className }: { journey: Journey; bar: Bar; scale: number; className?: string }) {
  const width = scale > 0 ? Math.min(100, ((bar.minutes + bar.slowExtra) / scale) * 100) : 100;
  return (
    <span aria-hidden className={cn('flex items-center gap-0.5', className)} style={{ width: `${width}%` }} data-planner-bar>
      {bar.pieces.map((piece, i) => {
        const grow: CSSProperties = { flexGrow: piece.minutes };
        if (piece.kind === 'walk') {
          return (
            <span
              key={i}
              className="h-0 min-w-[4px] basis-0 border-t-2 border-dotted border-muted-foreground"
              style={grow}
              data-bar-piece="walk"
            />
          );
        }
        if (piece.kind === 'wait') {
          return <span key={i} className={cn(PIECE, 'rounded-[2px] bg-muted-foreground/35')} style={grow} data-bar-piece="wait" />;
        }
        const { route } = journey.legs[piece.leg].trip;
        return (
          <span
            key={i}
            className={cn(PIECE, 'rounded-[2px] bg-[var(--route)] dark:bg-[var(--route-dark)]')}
            style={{ ...grow, ...(routeColorVars(route.color) as CSSProperties) }}
            data-bar-piece="ride"
          />
        );
      })}
      {/* Como el rango del total («48–58 min»): desde 2 min. */}
      {bar.slowExtra >= 2 && (
        <span
          className={cn(PIECE, 'rounded-[2px] border border-dashed border-muted-foreground/70')}
          style={{ flexGrow: bar.slowExtra }}
          data-bar-piece="slow"
        />
      )}
    </span>
  );
}
