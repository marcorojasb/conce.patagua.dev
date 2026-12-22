// Por dónde partir con el mapa vacío (el visor abre sin líneas): cuatro
// puertas con su ícono y, si la barra de recorridos no está a la vista, los
// favoritos a un toque. Va en la barra «Ahora en el mapa» mientras no hay
// nada que contar (micros-control.tsx) y en la tarjeta de inicio.

import type { ReactNode } from 'react';
import { Route as RouteIcon, Star } from 'lucide-react';
import { Pictogram } from '@/components/brand/pictogram';
import { VehicleSwatch } from '@/components/map/map-swatches';
import { RouteBadge } from '@/components/route-badge';
import { useFavoriteItems } from '@/hooks/use-favorite-items';
import { routePillCode } from '@/lib/route-labels';
import { cn } from '@/lib/utils';
import type { StartActions } from '@/types/ui-contracts';

/** Más que eso tapa mapa: el resto está en la barra de recorridos, a un «+N». */
const MAX_FAVORITES_SHOWN = 6;

const CHIP = 'flex min-h-11 items-center gap-1.5 rounded-md text-left transition-colors hover:bg-accent focus-ring md:min-h-9';

function Tile({ icon, label, onClick }: { icon: ReactNode; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-14 min-w-0 flex-col items-center justify-center gap-1 rounded-md px-0.5 py-1.5 text-nota font-medium leading-tight transition-colors hover:bg-accent focus-ring"
    >
      <span aria-hidden className="grid size-5 place-items-center text-foreground/80 [&_svg]:size-5">
        {icon}
      </span>
      {label}
    </button>
  );
}

export function StartPoints({ actions, className }: { actions: StartActions; className?: string }) {
  const { onOpenLines, onShowStops, onOpenPlanner, onShowAll, onSelectRoute, onSelectStop } = actions;
  const favorites = useFavoriteItems();
  // Con la barra a la vista sus líneas y sus favoritos ya están al lado.
  const routes = onOpenLines ? favorites.routes.slice(0, MAX_FAVORITES_SHOWN) : [];
  const stops = onOpenLines ? favorites.stops.slice(0, MAX_FAVORITES_SHOWN - routes.length) : [];
  const shown = routes.length + stops.length;
  const more = favorites.routes.length + favorites.stops.length - shown;
  return (
    <div className={className}>
      <div className="grid auto-cols-fr grid-flow-col gap-0.5" data-start-tiles>
        {onOpenLines && <Tile icon={<Pictogram kind="micro" />} label="Líneas" onClick={onOpenLines} />}
        <Tile icon={<Pictogram kind="paradero" />} label="Paraderos" onClick={onShowStops} />
        <Tile icon={<RouteIcon />} label="Planificar" onClick={onOpenPlanner} />
        {onShowAll && <Tile icon={<VehicleSwatch kind="gps" size={20} />} label="Toda la red" onClick={onShowAll} />}
      </div>
      {shown > 0 && (
        <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 border-t px-1.5 py-1" role="group" aria-label="Favoritos" data-start-favorites>
          <Star aria-hidden className="size-3.5 shrink-0 fill-current text-muted-foreground" />
          {routes.map((route) => (
            <button key={route.id} type="button" onClick={() => onSelectRoute(route.id)} aria-label={`Línea ${routePillCode(route)}`} className={cn(CHIP, 'min-w-11 justify-center')}>
              <RouteBadge code={routePillCode(route)} color={route.color} />
            </button>
          ))}
          {stops.map((stop) => (
            <button key={stop.id} type="button" onClick={() => onSelectStop(stop.id)} className={cn(CHIP, 'px-1.5 text-cuerpo font-medium leading-tight')}>
              <Pictogram kind="paradero" className="size-4 shrink-0 text-muted-foreground" />
              {stop.name}
            </button>
          ))}
          {more > 0 && (
            <button type="button" onClick={onOpenLines} aria-label={`${more} favoritos más`} className={cn(CHIP, 'min-w-11 justify-center text-detalle font-medium text-muted-foreground tabular-nums')}>
              +{more}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
