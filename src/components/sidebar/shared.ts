// Lo que comparten las piezas de la barra de recorridos: los medios del
// filtro, las clases de las filas y de los botones de texto.

import { ROUTES_BY_ID } from '@/data/routes';
import { isInterurban, type GroupSearchResult } from '@/lib/route-labels';
import type { StopKind } from '@/components/stop-row';
import type { Route, StopWithRoutes } from '@/types/transport';

export type ListFilter = 'all' | 'micro' | 'interurban' | 'biotren';

export type ListGroup = GroupSearchResult<Route>;

export interface Catalog {
  biotren: Route[];
  interurban: ListGroup[];
  micro: ListGroup[];
}

export function kindOf(route: Route): Exclude<ListFilter, 'all'> {
  if (route.type === 'biotren') return 'biotren';
  return isInterurban(route) ? 'interurban' : 'micro';
}

export const routeCount = (catalog: Catalog) =>
  catalog.biotren.length + [...catalog.interurban, ...catalog.micro].reduce((n, g) => n + g.routes.length, 0);

/** Estación si para el Biotrén; si no, paradero. */
export const stopKind = (stop: StopWithRoutes): StopKind =>
  stop.routes.some((id) => ROUTES_BY_ID.get(id)?.type === 'biotren') ? 'estacion' : 'paradero';

// En el teléfono el texto queda dentro de un objetivo táctil de 40 px.
export const TEXT_BUTTON =
  'inline-flex min-h-10 min-w-10 items-center gap-1 rounded-sm text-detalle font-medium text-muted-foreground underline-offset-2 hover:text-foreground hover:underline focus-ring md:min-h-0 md:min-w-0';
// Lista de filas en columnas: insignia, texto, estado y casilla. Cada fila
// (subgrid) toma las columnas de la lista, así la insignia «como en la
// micro», que mide lo que su nombre, deja el texto de todas las filas
// alineado en la más ancha. El alto mínimo de una fila (44 px; 40 en el
// computador, más la línea que las separa) va aquí y las filas lo toman: con
// un min-h en cada una o con filas propias, Safari las deja del alto que
// tuvieron a otro ancho.
export const ROW_COLUMNS =
  'grid auto-rows-[minmax(calc(2.75rem+1px),auto)] grid-cols-[max-content_minmax(0,1fr)_auto_auto] items-center gap-x-1.5 md:auto-rows-[minmax(calc(2.5rem+1px),auto)]';
export const ROW_ITEM = 'col-span-full grid grid-cols-subgrid grid-rows-subgrid items-center';
// Fila con acción: el fondo al pasar el puntero sobresale 8 px a la izquierda,
// así el texto queda alineado con el título de la sección (como ListRow).
export const ROW_BUTTON =
  '-ml-2 col-span-3 grid min-w-0 grid-cols-subgrid grid-rows-subgrid items-center rounded-md px-2 py-1.5 text-left transition-colors duration-150 hover:bg-muted/60 focus-ring motion-reduce:transition-none [&>[data-livery]]:justify-start';
