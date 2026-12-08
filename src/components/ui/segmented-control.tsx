// Selector de opciones en fila (Horario / GPS en vivo, Mis líneas / Toda la red,
// filtros, sentido). Un riel gris con la opción elegida en --control-selected
// (blanco en claro, un gris más claro que el riel en oscuro), con sombra y en
// negrita: la elección se ve por forma y peso, no solo por color. La pestaña
// activa de TabsTrigger usa la misma receta.
//
// - variant 'radio': una sola elección (patrón radiogroup de ARIA): un solo
//   tab stop, flechas para moverse y elegir.
// - variant 'toggle': botones con aria-pressed dentro de un role=group (los
//   smokes y consumidores que ya leen aria-pressed siguen igual).

import { useId, type KeyboardEvent, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface SegmentedOption<T extends string> {
  value: T;
  label: ReactNode;
  /** Nombre accesible; sin él, el nombre sale del rótulo visible (sin el meta). */
  name?: string;
  /** Segunda línea corta (11 px), solo en la opción elegida (en --control-selected-muted). */
  meta?: ReactNode;
  icon?: ReactNode;
  title?: string;
}

interface Props<T extends string> {
  label: string;
  value: T | null;
  options: readonly SegmentedOption<T>[];
  onChange: (value: T) => void;
  size?: 'md' | 'sm';
  variant: 'radio' | 'toggle';
  /** 'equal': todas del mismo ancho. 'content': la elegida toma el espacio que sobra. */
  fit?: 'equal' | 'content';
  className?: string;
}

export function SegmentedControl<T extends string>({
  label,
  value,
  options,
  onChange,
  size = 'md',
  variant,
  fit = 'equal',
  className,
}: Props<T>) {
  const radio = variant === 'radio';
  // Chico y con pictogramas (filtro de la barra lateral): pictograma de 14 px
  // al lado del texto; en un riel angosto, arriba del texto (index.css).
  const smallIcons = size === 'sm' && options.some((o) => o.icon != null);
  const focusable = value ?? options[0]?.value;
  const metaId = useId();

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step =
      event.key === 'ArrowRight' || event.key === 'ArrowDown'
        ? 1
        : event.key === 'ArrowLeft' || event.key === 'ArrowUp'
          ? -1
          : 0;
    if (step === 0 || options.length === 0) return;
    event.preventDefault();
    const index = options.findIndex((o) => o.value === value);
    const next = options[(index + step + options.length) % options.length];
    onChange(next.value);
    const radios = event.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]');
    radios[options.indexOf(next)]?.focus();
  };

  return (
    <div
      role={radio ? 'radiogroup' : 'group'}
      aria-label={label}
      onKeyDown={radio ? onKeyDown : undefined}
      data-segmented-icons={smallIcons || undefined}
      className={cn('flex min-w-0 gap-0.5 rounded-lg bg-muted p-0.5', smallIcons && '[container-type:inline-size]', className)}
    >
      {options.map((option) => {
        const checked = option.value === value;
        const showMeta = checked && option.meta != null;
        return (
          <button
            key={option.value}
            type="button"
            role={radio ? 'radio' : undefined}
            aria-checked={radio ? checked : undefined}
            aria-pressed={radio ? undefined : checked}
            // El nombre no incluye el meta ("171 estimadas"): va enlazado aparte, y
            // sin esto el lector lo diría dos veces.
            aria-label={option.name ?? (showMeta && typeof option.label === 'string' ? option.label : undefined)}
            aria-describedby={showMeta ? metaId : undefined}
            title={option.title}
            tabIndex={radio ? (option.value === focusable ? 0 : -1) : undefined}
            onClick={() => onChange(option.value)}
            className={cn(
              'inline-flex items-center whitespace-nowrap rounded-md transition-[color,background-color,box-shadow] duration-150 motion-reduce:transition-none focus-ring',
              // 40 px de alto en el teléfono, como todo objetivo táctil.
              size === 'md' ? 'min-h-10 text-cuerpo md:min-h-7' : 'min-h-10 text-detalle leading-4 md:min-h-6',
              smallIcons ? 'gap-1 px-1' : 'gap-1.5 px-2',
              showMeta ? 'justify-start py-1 text-left' : 'justify-center',
              fit === 'equal' ? 'min-w-0 flex-1' : checked ? 'min-w-0 flex-[1_1_auto]' : 'flex-none',
              // Las no elegidas en foreground/70, como la pestaña inactiva:
              // muted-foreground sobre el riel queda en 4,4:1 (bajo AA) en claro.
              checked
                ? 'bg-control-selected font-semibold text-foreground shadow-sm ring-1 ring-black/5 dark:ring-white/15'
                : 'font-medium text-foreground/70 hover:text-foreground',
            )}
          >
            {option.icon != null && (
              <span aria-hidden className={cn('inline-flex shrink-0', smallIcons ? '[&_svg]:size-3.5' : '[&_svg]:size-4')}>
                {option.icon}
              </span>
            )}
            {showMeta ? (
              <span className="min-w-0">
                <span className="block leading-tight">{option.label}</span>
                <span id={metaId} className="block truncate text-nota font-normal leading-tight text-control-selected-muted">
                  {option.meta}
                </span>
              </span>
            ) : (
              option.label
            )}
          </button>
        );
      })}
    </div>
  );
}
