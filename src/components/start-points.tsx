// Por dónde partir con el mapa vacío (el visor abre sin líneas): cuatro
// puertas con su ícono y, si la barra de recorridos no está a la vista, los
// favoritos a un toque, con los avisos de servicio al lado. Va en la barra
// «Ahora en el mapa» mientras no hay nada que contar (micros-control.tsx) y en
// la tarjeta de inicio. Son a lo más dos filas bajas: en un teléfono todo lo que
// mida de más se le quita al mapa.

import type { ReactNode } from 'react';
import { Route as RouteIcon, Star } from 'lucide-react';
import { Pictogram } from '@/components/brand/pictogram';
import { RouteBadge } from '@/components/route-badge';
import { ServiceNoticeRow } from '@/components/service-notice';
import { ScrollRow } from '@/components/ui/scroll-row';
import { useFavoriteItems } from '@/hooks/use-favorite-items';
import { routePillCode } from '@/lib/route-labels';
import { cn } from '@/lib/utils';
import type { StartActions } from '@/types/ui-contracts';

const CHIP =
  'flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-1.5 transition-colors hover:bg-accent focus-ring focus-visible:ring-inset md:min-h-9';

function Tile({ icon, label, onClick }: { icon: ReactNode; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-w-0 flex-col items-center justify-center gap-0.5 rounded-md px-0.5 py-1 text-nota font-medium leading-tight transition-colors hover:bg-accent focus-ring"
    >
      <span aria-hidden className="grid size-5 place-items-center text-foreground/80 [&_svg]:size-5">
        {icon}
      </span>
      {label}
    </button>
  );
}

export function StartPoints({ actions, onOpenNotices, className }: { actions: StartActions; onOpenNotices?: () => void; className?: string }) {
  const { onOpenLines, onShowStops, onOpenPlanner, onShowAll, onSelectRoute, onSelectStop } = actions;
  const favorites = useFavoriteItems();
  // Con la barra a la vista sus líneas y sus favoritos ya están al lado.
  const showFavorites = onOpenLines != null && favorites.routes.length + favorites.stops.length > 0;
  return (
    <div className={className}>
      {/* Los 48 px van en la fila: con min-h en cada acceso, Safari no los vuelve a medir al girar el teléfono. */}
      <div className="grid auto-cols-fr grid-flow-col grid-rows-[minmax(3rem,auto)] gap-0.5 p-0.5" data-start-tiles>
        {onOpenLines && <Tile icon={<Pictogram kind="micro" />} label="Líneas" onClick={onOpenLines} />}
        <Tile icon={<Pictogram kind="paradero" />} label="Paraderos" onClick={onShowStops} />
        <Tile icon={<RouteIcon />} label="Planificar" onClick={onOpenPlanner} />
        {onShowAll && <Tile icon={<Pictogram kind="red" />} label="Toda la red" onClick={onShowAll} />}
      </div>
      {showFavorites ? (
        <div className="flex border-t">
          <ScrollRow className="flex-1 px-1.5" role="group" aria-label="Favoritos" data-start-favorites>
            <Star aria-hidden className="mx-0.5 size-3.5 shrink-0 fill-current text-muted-foreground" />
            {favorites.routes.map((route) => (
              <button key={route.id} type="button" onClick={() => onSelectRoute(route.id)} aria-label={`Línea ${routePillCode(route)}`} className={cn(CHIP, 'min-w-11 justify-center px-0.5')}>
                <RouteBadge code={routePillCode(route)} color={route.color} />
              </button>
            ))}
            {favorites.stops.map((stop) => (
              <button key={stop.id} type="button" onClick={() => onSelectStop(stop.id)} className={cn(CHIP, 'text-cuerpo font-medium')}>
                <Pictogram kind="paradero" className="size-4 shrink-0 text-muted-foreground" />
                {stop.name}
              </button>
            ))}
          </ScrollRow>
          {onOpenNotices && <ServiceNoticeRow onOpen={onOpenNotices} compact />}
        </div>
      ) : (
        onOpenNotices && <ServiceNoticeRow onOpen={onOpenNotices} />
      )}
    </div>
  );
}
