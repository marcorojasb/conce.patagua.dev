// Arriba de la lista: los favoritos de este navegador y el renglón «N en el
// mapa · Quitar todo», que apretado deja en el catálogo solo lo dibujado.

import type { ReactNode, RefObject } from 'react';
import { Map as MapIcon } from 'lucide-react';
import { List } from '@/components/ui/list';
import { SectionLabel } from '@/components/ui/section-label';
import { StopRow } from '@/components/stop-row';
import { linesAtStop, stopCode } from '@/lib/stop-lines';
import { cn } from '@/lib/utils';
import type { Route, StopWithRoutes } from '@/types/transport';
import { ROW_COLUMNS, stopKind, TEXT_BUTTON } from './shared';

export function FavoritesSection({
  routes,
  stops,
  routeItem,
  onSelectStop,
  onClear,
}: {
  routes: readonly Route[];
  stops: readonly StopWithRoutes[];
  routeItem: (route: Route) => ReactNode;
  onSelectStop: (id: string) => void;
  onClear: () => void;
}) {
  return (
    <section aria-label="Favoritos" data-favorites>
      <SectionLabel
        aside={
          <span className="-my-3 flex md:my-0">
            <button type="button" onClick={onClear} className={TEXT_BUTTON}>
              Quitar todos
            </button>
          </span>
        }
      >
        Favoritos · {routes.length + stops.length}
      </SectionLabel>
      {routes.length > 0 && <ul className={cn(ROW_COLUMNS, 'divide-y')}>{routes.map((route) => routeItem(route))}</ul>}
      {stops.length > 0 && (
        <List className={cn(routes.length > 0 && 'border-t')}>
          {stops.map((stop) => (
            <StopRow
              key={stop.id}
              name={stop.name}
              code={stopCode(stop.id)}
              kind={stopKind(stop)}
              lines={linesAtStop(stop.id)}
              maxBadges={5}
              onClick={() => onSelectStop(stop.id)}
            />
          ))}
        </List>
      )}
    </section>
  );
}

export function OnMapSection({
  count,
  offScheduleCount,
  pressed,
  sectionRef,
  onTogglePressed,
  onClearAll,
}: {
  count: number;
  /** De las del mapa, las que «Ahora» saca del dibujo. */
  offScheduleCount: number;
  pressed: boolean;
  sectionRef: RefObject<HTMLElement | null>;
  onTogglePressed: () => void;
  onClearAll: () => void;
}) {
  return (
    // Sin líneas en el mapa no hay renglón ni una nota que explique la casilla.
    <section aria-label="En el mapa" ref={sectionRef} tabIndex={-1} hidden={count === 0} className="outline-none" data-on-map={count}>
      {count > 0 && (
        <div className="flex items-center justify-between gap-2">
          {/* Un filtro, como «Ahora»: apretado, el catálogo muestra solo lo dibujado. */}
          <button
            type="button"
            onClick={onTogglePressed}
            aria-pressed={pressed}
            title={pressed ? 'Mostrando solo las líneas del mapa' : 'Mostrar solo las líneas del mapa'}
            className={cn(
              'flex h-10 items-center gap-1.5 rounded-md border px-2.5 text-cuerpo font-medium tabular-nums transition-colors duration-150 focus-ring motion-reduce:transition-none md:h-8',
              pressed ? 'border-foreground bg-foreground text-background' : 'text-foreground/75 hover:bg-accent hover:text-foreground',
            )}
          >
            <MapIcon className="size-3.5 shrink-0" aria-hidden />
            {count} en el mapa
          </button>
          <button type="button" onClick={onClearAll} className={TEXT_BUTTON}>
            Quitar todo
          </button>
        </div>
      )}
      {offScheduleCount > 0 && (
        <p className="mt-1.5 text-detalle leading-snug text-muted-foreground">{offScheduleCount} fuera de horario</p>
      )}
    </section>
  );
}
