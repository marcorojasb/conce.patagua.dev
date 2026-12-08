// Casilla: elegir varias cosas de una lista (qué líneas van en el mapa, en la
// barra de recorridos). Un grupo dice «a medias» cuando solo algunas de sus
// filas están marcadas. Para prender o apagar una capa o un ajuste, el
// interruptor (Switch); para una sola elección, el selector.
//
// Es un botón con role=checkbox (aria-checked true, false o mixed): los
// lectores dicen «casilla, marcada» y la barra espaciadora la cambia.

import { Check, Minus } from 'lucide-react';
import type { ButtonHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

export type CheckboxState = boolean | 'mixed';

interface Props extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onChange' | 'role' | 'aria-checked'> {
  checked: CheckboxState;
  /** Con el valor nuevo: una casilla a medias se marca entera. */
  onCheckedChange: (checked: boolean) => void;
  /** Se lee siempre: la casilla no tiene texto propio. */
  'aria-label': string;
}

/**
 * El cuadro mide 16 px y el botón 40 px en el teléfono (32 px en el
 * escritorio), así se toca con el dedo sin agrandar la fila. Marcada, en el
 * color del texto con el visto en el del fondo: se nota por forma, no por un
 * color de la marca.
 */
export function Checkbox({ checked, onCheckedChange, className, ...props }: Props) {
  const on = checked !== false;
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked === 'mixed' ? 'mixed' : checked}
      onClick={() => onCheckedChange(checked !== true)}
      className={cn(
        'group/checkbox grid size-10 shrink-0 place-items-center rounded-md focus-ring md:size-8',
        className,
      )}
      {...props}
    >
      <span
        aria-hidden
        className={cn(
          'grid size-4 place-items-center rounded-[4px] border-[1.5px] transition-colors duration-150 motion-reduce:transition-none',
          on
            ? 'border-foreground bg-foreground text-background'
            : 'border-muted-foreground bg-card group-hover/checkbox:border-foreground',
        )}
      >
        {checked === true && <Check className="size-3" strokeWidth={3} />}
        {checked === 'mixed' && <Minus className="size-3" strokeWidth={3} />}
      </span>
    </button>
  );
}
