import { forwardRef, type KeyboardEvent } from 'react';
import { Search, X } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

interface Props {
  value: string;
  onChange: (value: string) => void;
  /** Lo que se escribe: «Línea o destino». */
  placeholder: string;
  'aria-label': string;
  /** «Borrar búsqueda» o, donde el campo se abre y se cierra, «Cerrar». */
  clearLabel?: string;
  /** La «×» se ve aunque no haya texto (donde cierra el campo). */
  alwaysClear?: boolean;
  onClear?: () => void;
  onKeyDown?: (event: KeyboardEvent<HTMLInputElement>) => void;
}

/** El campo que filtra una lista a la vista: lupa a la izquierda y «×» a la derecha (barra de recorridos, paradero con muchas líneas). */
export const FilterField = forwardRef<HTMLInputElement, Props>(function FilterField(
  { value, onChange, placeholder, clearLabel = 'Borrar búsqueda', alwaysClear = false, onClear, onKeyDown, ...props },
  ref,
) {
  const clearable = alwaysClear || value !== '';
  return (
    <div className="relative min-w-0 flex-1">
      <Search aria-hidden className="pointer-events-none absolute inset-y-0 left-2.5 my-auto size-3.5 text-muted-foreground" />
      <Input
        ref={ref}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={onKeyDown}
        placeholder={placeholder}
        aria-label={props['aria-label']}
        className={cn('pl-8', clearable ? 'pr-10 md:pr-8' : 'pr-2')}
      />
      {clearable && (
        <button
          type="button"
          onClick={onClear}
          aria-label={clearLabel}
          className="absolute inset-y-0 right-0 my-auto grid size-10 place-items-center rounded-md text-muted-foreground hover:text-foreground focus-ring md:right-1.5 md:size-6"
        >
          <X className="size-3.5" />
        </button>
      )}
    </div>
  );
});
