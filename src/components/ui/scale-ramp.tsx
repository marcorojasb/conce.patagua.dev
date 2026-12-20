// Una escala de datos en una sola regla (leyenda del mapa y manual): un paso
// de color por nivel, en orden y separados por 2 px, y debajo los cortes
// entre un paso y el siguiente («10 · 15 · 20 · 30») o, en una escala sin
// números, el nombre corto de cada paso. Lo que eran cinco filas de la
// leyenda, una por nivel, cabe en dos renglones y se lee como lo que es: una
// escala. Cada paso lleva su nombre completo para el lector de pantalla; los
// rótulos de abajo son solo para el ojo.

import { cn } from '@/lib/utils';

export interface ScaleStep {
  /** Color ya resuelto: el del tema y, si la capa es translúcida, mezclado con la tierra del mapa. */
  color: string;
  /** Nombre completo del paso: «10 a 15 km/h». */
  name: string;
  /** Clave del paso para las pruebas (`data-legend-symbol`). */
  symbol?: string;
}

interface Props {
  /** De izquierda a derecha, en el orden del eje: del menor al mayor valor. */
  steps: readonly ScaleStep[];
  /** Los cortes, uno por borde de la regla (pasos + 1, con las dos puntas); null donde no va rótulo. */
  cuts?: readonly (string | null)[];
  /** En vez de cortes, un nombre corto bajo cada paso. */
  captions?: readonly string[];
  className?: string;
}

export function ScaleRamp({ steps, cuts, captions, className }: Props) {
  const last = steps.length;
  return (
    <div className={cn('min-w-0', className)}>
      <ol className="flex gap-0.5">
        {steps.map((step) => (
          <li
            key={step.name}
            className="h-2 min-w-0 flex-1 first:rounded-l-full last:rounded-r-full"
            style={{ background: step.color }}
            data-legend-symbol={step.symbol}
          >
            <span className="sr-only">{step.name}</span>
          </li>
        ))}
      </ol>
      {cuts && (
        <div aria-hidden className="relative mt-1 h-3.5 leading-[14px] text-muted-foreground tabular-nums">
          {cuts.map(
            (cut, i) =>
              cut != null && (
                <span
                  key={i}
                  // Cada corte, centrado bajo la separación entre sus dos pasos; los de las puntas, alineados a su borde.
                  className={cn('absolute top-0 whitespace-nowrap', i === 0 ? 'left-0' : i === last ? 'right-0' : '-translate-x-1/2')}
                  style={i > 0 && i < last ? { left: `${(i / last) * 100}%` } : undefined}
                >
                  {cut}
                </span>
              ),
          )}
        </div>
      )}
      {captions && (
        <div aria-hidden className="mt-1 flex gap-0.5 leading-[14px] text-muted-foreground">
          {captions.map((caption) => (
            <span key={caption} className="min-w-0 flex-1 text-center">
              {caption}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
