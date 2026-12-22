// Botón de menú corto: el valor elegido y, al tocarlo, sus opciones. Para una
// elección que se cambia poco (cuándo, en qué orden, para quién es el pasaje):
// una fila de SegmentedControl a todo el ancho por cada una empujaba el
// resultado fuera de la pantalla del teléfono. Si las opciones se comparan o se
// cambian a cada rato (el sentido, Mis líneas / Toda la red), va SegmentedControl.
//
// Debajo hay un `select` del sistema, invisible y del tamaño del botón: el
// teléfono abre su propia lista, y el teclado y el lector de pantalla no
// necesitan nada más.

import type { ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface SelectChipOption<T extends string> {
  value: T;
  /** Lo que se lee en el botón. */
  label: string;
  /** Lo que dice la lista, si es más que el botón («Estudiante (TNE)»). */
  option?: string;
}

interface Props<T extends string> {
  /** Qué se elige: el nombre accesible y el título de la lista. */
  label: string;
  value: T;
  options: readonly SelectChipOption<T>[];
  onChange: (value: T) => void;
  icon?: ReactNode;
  /** Se eligió algo distinto de lo de siempre: el botón va con fondo y borde oscuro. */
  changed?: boolean;
  className?: string;
}

export function SelectChip<T extends string>({ label, value, options, onChange, icon, changed = false, className }: Props<T>) {
  const current = options.find((option) => option.value === value);
  return (
    <span
      className={cn(
        'relative inline-flex h-10 min-w-0 items-center gap-1.5 whitespace-nowrap rounded-md border px-2.5 text-detalle font-medium leading-4 transition-colors md:h-8 [&_svg]:size-3.5 [&_svg]:shrink-0',
        'has-[select:hover]:bg-accent has-[select:focus-visible]:ring-2 has-[select:focus-visible]:ring-ring has-[select:focus-visible]:ring-offset-1',
        changed ? 'border-foreground/60 bg-muted' : 'border-input bg-background',
        className,
      )}
      data-select-chip={value}
    >
      {icon && (
        <span aria-hidden className={cn('inline-flex', !changed && 'text-muted-foreground')}>
          {icon}
        </span>
      )}
      <span aria-hidden>{current?.label}</span>
      <ChevronDown aria-hidden className="-mr-0.5 text-muted-foreground" />
      <select
        aria-label={label}
        value={value}
        onChange={(event) => onChange(event.target.value as T)}
        // Con el dedo, 16 px (el iPhone amplía la página con menos) y 44 de alto.
        className="absolute inset-x-0 -inset-y-0.5 w-full cursor-pointer appearance-none text-cuerpo opacity-0 coarse:text-base"
      >
        <optgroup label={label}>
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.option ?? option.label}
            </option>
          ))}
        </optgroup>
      </select>
    </span>
  );
}
