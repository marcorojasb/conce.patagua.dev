// Barra de tiempo de una opción del planificador (src/lib/journey-bar.ts):
// cada trecho es una pieza de 8 px de alto, tan larga como sus minutos y
// separada de la siguiente por 2 px. A pie son puntos, la espera va en gris,
// cada micro o tren en el color de su insignia y, al final, una línea delgada
// con tope llega hasta donde termina el viaje un día lento (el mismo rango
// del total: «48–58 min»). El ancho es el de la opción en la escala común de
// la lista. Debajo van las cifras, cada una con su pictograma (peatón 620 m,
// reloj de arena ~4 min, micro 34 min), que el lector de pantalla oye con su
// nombre: la barra es solo para comparar de una mirada y no la lee.

import type { CSSProperties, ReactNode } from 'react';
import type { JourneyBar as Bar } from '@/lib/journey-bar';
import { routeColorVars } from '@/lib/route-colors';
import { cn } from '@/lib/utils';

/** Una pieza llena (espera o micro): con las puntas redondas. */
const SOLID = 'h-2 min-w-[4px] basis-0 rounded-full';

export function JourneyBar({ bar, scale, className }: { bar: Bar; scale: number; className?: string }) {
  const width = scale > 0 ? Math.min(100, ((bar.minutes + bar.slowExtra) / scale) * 100) : 100;
  return (
    <span aria-hidden className={cn('flex h-2 items-center gap-0.5', className)} style={{ width: `${width}%` }} data-planner-bar>
      {bar.pieces.map((piece, i) => {
        const grow: CSSProperties = { flexGrow: piece.minutes };
        if (piece.kind === 'walk') {
          // Al menos un punto entero, por corta que sea la caminata.
          return <span key={i} className="walk-dots-x h-2 min-w-[6px] basis-0" style={grow} data-bar-piece="walk" />;
        }
        if (piece.kind === 'wait') {
          return <span key={i} className={cn(SOLID, 'bg-muted-foreground/35')} style={grow} data-bar-piece="wait" />;
        }
        return (
          <span
            key={i}
            className={cn(SOLID, 'bg-[var(--route)] dark:bg-[var(--route-dark)]')}
            style={{ ...grow, ...(routeColorVars(piece.color) as CSSProperties) }}
            data-bar-piece="ride"
          />
        );
      })}
      {/* Como el rango del total («48–58 min»): desde 2 min. Una línea con tope, como la de un rango en un gráfico. */}
      {bar.slowExtra >= 2 && (
        <span className="relative h-2 min-w-[6px] basis-0" style={{ flexGrow: bar.slowExtra }} data-bar-piece="slow">
          <span className="absolute inset-x-0 top-1/2 h-0.5 -translate-y-1/2 rounded-full bg-muted-foreground" />
          <span className="absolute inset-y-0 right-0 w-0.5 rounded-full bg-muted-foreground" />
        </span>
      )}
    </span>
  );
}

/** Dos micros de ejemplo para la muestra de «cada micro en su color» (la 201 y la L1). */
const LEGEND_RIDES = ['#0f766e', '#0284c7'];

/**
 * Qué es cada pieza de la barra, con la pieza misma al lado: va en «Sobre
 * estos datos» del planificador, en vez de una oración que la describe.
 */
export function JourneyBarLegend({ className }: { className?: string }) {
  const items: { key: string; swatch: ReactNode; label: string }[] = [
    { key: 'walk', swatch: <span className="walk-dots-x h-2 w-5" />, label: 'a pie' },
    { key: 'wait', swatch: <span className={cn(SOLID, 'w-5 grow-0 basis-auto bg-muted-foreground/35')} />, label: 'espera' },
    {
      key: 'ride',
      swatch: (
        <span className="flex items-center gap-0.5">
          {LEGEND_RIDES.map((color) => (
            <span
              key={color}
              className={cn(SOLID, 'w-3.5 grow-0 basis-auto bg-[var(--route)] dark:bg-[var(--route-dark)]')}
              style={routeColorVars(color) as CSSProperties}
            />
          ))}
        </span>
      ),
      label: 'cada micro en su color',
    },
    {
      key: 'slow',
      swatch: (
        <span className="relative h-2 w-5">
          <span className="absolute inset-x-0 top-1/2 h-0.5 -translate-y-1/2 rounded-full bg-muted-foreground" />
          <span className="absolute inset-y-0 right-0 w-0.5 rounded-full bg-muted-foreground" />
        </span>
      ),
      label: 'hasta un día lento',
    },
  ];
  return (
    <ul className={cn('flex flex-wrap items-center gap-x-3 gap-y-1', className)} data-planner-bar-legend>
      {items.map((item) => (
        <li key={item.key} className="inline-flex items-center gap-1.5" data-bar-legend={item.key}>
          <span aria-hidden className="flex shrink-0 items-center">
            {item.swatch}
          </span>
          {item.label}
        </li>
      ))}
    </ul>
  );
}
