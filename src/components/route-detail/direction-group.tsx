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
          label: <DirectionSign route={route} direction={d} />,
          name: `${d.code} → ${d.destination}`,
          title: `${d.code} hacia ${d.destination}`,
        })),
      ]}
      // "Ambos" a su ancho, a la izquierda, y los dos sentidos uno bajo el
      // otro a todo lo ancho que queda: en una fila el destino quedaba en
      // 5–7 letras ("Higuer…") y no se leía hacia dónde va cada uno. En
      // móvil la flecha cede su lugar al destino.
      className="grid shrink-0 grid-cols-[auto_minmax(0,1fr)] max-md:[&_svg]:hidden [&>button:first-child]:row-span-2 [&>button:first-child]:h-auto [&>button:not(:first-child)]:justify-start"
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
