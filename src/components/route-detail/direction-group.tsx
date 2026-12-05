import { ArrowRight } from 'lucide-react';
import { RouteBadge } from '@/components/route-badge';
import { SegmentedControl } from '@/components/ui/segmented-control';
import type { DirectionView } from '@/components/route-detail/schedule-data';
import { cn } from '@/lib/utils';
import type { Route } from '@/types/transport';
import type { DirectionId } from '@/types/ui-contracts';

/** "Ambos" o un sentido: el mapa dibuja solo ese trazado, sus paraderos y sus micros. */
export function DirectionGroup({
  route,
  directions,
  directionId,
  onChange,
}: {
  route: Route;
  directions: DirectionView[];
  directionId: DirectionId | null;
  onChange: (directionId: DirectionId | null) => void;
}) {
  // toggle (botones con aria-pressed), no radio: el smoke busca el sentido
  // elegido como botón presionado dentro del grupo "Sentido".
  return (
    <SegmentedControl
      variant="toggle"
      label="Sentido"
      value={directionId === null ? 'both' : String(directionId)}
      onChange={(value) => onChange(value === 'both' ? null : (Number(value) as DirectionId))}
      options={[
        { value: 'both', label: 'Ambos' },
        ...directions.map((d) => ({
          value: String(d.directionId),
          label: (
            <span className="flex min-w-0 max-w-full flex-col items-center gap-0.5 py-0.5">
              <RouteBadge code={d.code} color={route.color} />
              {/* El espacio no se pinta (columna flex), pero separa código y destino en el nombre. */}{' '}
              <span data-destination className="max-w-full truncate text-[11px] font-normal leading-tight">
                {d.destination}
              </span>
            </span>
          ),
          // Sin `name`: el nombre sale del texto visible («30E Penco Chico»), que
          // es como lo nombra quien maneja por voz (WCAG 2.5.3). El «hacia» va en el title.
          title: `${d.code} hacia ${d.destination}`,
        })),
      ]}
      // Una sola fila: «Ambos» a su ancho y cada sentido en dos líneas, la
      // insignia arriba y el destino abajo a todo el ancho del segmento. En
      // dos filas el selector ocupaba ~75 px de la hoja y, con el destino al
      // lado de la insignia, este quedaba en 5–7 letras ("Higuer…"). En la
      // elegida el destino va en --control-selected-muted, como un meta.
      className="shrink-0 max-md:[&>button]:min-h-11 [&>button:first-child]:flex-none [&>button:first-child]:px-3 [&>button[aria-pressed=true]_[data-destination]]:text-control-selected-muted"
    />
  );
}

/** Letrero de un sentido: código de ese sentido ("30E") y destino. */
export function DirectionSign({
  route,
  direction,
  className,
}: {
  route: Route;
  direction: DirectionView;
  className?: string;
}) {
  return (
    <span className={cn('flex min-w-0 items-center gap-1.5', className)}>
      <RouteBadge code={direction.code} color={route.color} />
      {/* currentColor atenuado: se lee también dentro de un sentido elegido (invertido). */}
      <ArrowRight className="size-3.5 shrink-0 opacity-60" aria-label="hacia" />
      <span className="truncate">{direction.destination}</span>
    </span>
  );
}
