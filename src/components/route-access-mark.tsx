// El Símbolo Internacional de Accesibilidad junto a un recorrido que tiene
// micros con acceso universal de forma recurrente, o de un medio en que todos
// sus vehículos lo tienen (el Biotrén; src/lib/universal-access.ts): en la
// barra, la ficha del recorrido, la del paradero, el buscador y el
// planificador, al lado de la insignia (`routeMarks` de LineRow). Su nombre
// dice por qué. Si el recorrido no lo lleva (o no hay cuenta del GPS), no se
// dibuja nada y la fila no guarda su espacio.

import { AccessSymbol } from '@/components/access-symbol';
import { routeAccessLabel } from '@/lib/universal-access';
import { cn } from '@/lib/utils';
import { useGpsFleet } from '@/realtime/gps-fleet';
import type { Route } from '@/types/transport';

type AccessRoute = Pick<Route, 'code' | 'type' | 'network'>;

/** El nombre del símbolo junto al recorrido si lo lleva; null si no. */
export function useRouteAccessLabel(route: AccessRoute | null | undefined): string | null {
  const fleet = useGpsFleet();
  return route ? routeAccessLabel(fleet, route) : null;
}

/** En una lista: el nombre del símbolo de cada recorrido, sin un hook por fila. */
export function useRouteAccessLabelOf(): (route: AccessRoute | null | undefined) => string | null {
  const fleet = useGpsFleet();
  return (route) => (route ? routeAccessLabel(fleet, route) : null);
}

export function RouteAccessSymbol({ label, className }: { label: string; className?: string }) {
  return <AccessSymbol className={cn('size-3.5', className)} label={label} />;
}

/** El símbolo de un recorrido si lo lleva; nada si no. */
export function RouteAccessMark({ route, className }: { route: AccessRoute; className?: string }) {
  const label = useRouteAccessLabel(route);
  return label ? <RouteAccessSymbol label={label} className={className} /> : null;
}

/**
 * Junto a una línea entera (encabezado de la barra): cuántos de sus recorridos
 * lo llevan, con su nombre; null si ninguno.
 */
export function useLineAccessLabel(routes: readonly AccessRoute[]): string | null {
  const fleet = useGpsFleet();
  const labels = routes.map((route) => routeAccessLabel(fleet, route)).filter((l): l is string => l != null);
  if (labels.length === 0) return null;
  if (routes.length === 1) return labels[0];
  return `Con micros de acceso universal en ${labels.length} de sus ${routes.length} recorridos`;
}
