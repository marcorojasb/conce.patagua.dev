// Los símbolos de un recorrido junto a su insignia (`routeMarks` de LineRow):
// el de eléctrica si tiene micros eléctricas de forma recurrente y el
// Símbolo Internacional de Accesibilidad si las tiene con acceso universal,
// o los de su medio si todos sus vehículos lo son (el Biotrén;
// src/lib/universal-access.ts). Si lleva los dos, van uno sobre otro, la
// eléctrica arriba (SymbolStack, pedido del 15-12-2026). Van en la barra, la
// ficha del recorrido, la del paradero, el buscador, el aeropuerto y el
// planificador. Su nombre dice por qué. Si el recorrido no lleva ninguno (o
// no hay cuenta del GPS), no se dibuja nada y la fila no guarda su espacio.

import { AccessSymbol } from '@/components/access-symbol';
import { ElectricSymbol } from '@/components/brand/pictogram';
import { SymbolStack } from '@/components/symbol-stack';
import { routeAccessLabel, routeElectricLabel } from '@/lib/universal-access';
import { cn } from '@/lib/utils';
import { useGpsFleet, type GpsFleet } from '@/realtime/gps-fleet';
import type { Route } from '@/types/transport';

type AccessRoute = Pick<Route, 'code' | 'type' | 'network'>;

/** Los nombres de los símbolos que lleva un recorrido (null el que no lleva). */
export interface RouteSymbolLabels {
  electric: string | null;
  access: string | null;
}

/** Los símbolos de un recorrido; null si no lleva ninguno. */
export function routeSymbolLabels(fleet: GpsFleet | null, route: AccessRoute): RouteSymbolLabels | null {
  const electric = routeElectricLabel(fleet, route);
  const access = routeAccessLabel(fleet, route);
  return electric || access ? { electric, access } : null;
}

/** Los símbolos junto al recorrido si lleva alguno; null si no. */
export function useRouteSymbols(route: AccessRoute | null | undefined): RouteSymbolLabels | null {
  const fleet = useGpsFleet();
  return route ? routeSymbolLabels(fleet, route) : null;
}

/** En una lista: los símbolos de cada recorrido, sin un hook por fila. */
export function useRouteSymbolsOf(): (route: AccessRoute | null | undefined) => RouteSymbolLabels | null {
  const fleet = useGpsFleet();
  return (route) => (route ? routeSymbolLabels(fleet, route) : null);
}

/** Los símbolos del recorrido, la eléctrica sobre el de acceso universal. */
export function RouteSymbols({ labels, className }: { labels: RouteSymbolLabels; className?: string }) {
  return (
    <SymbolStack>
      {labels.electric && <ElectricSymbol className={cn('size-3.5', className)} label={labels.electric} />}
      {labels.access && <AccessSymbol className={cn('size-3.5', className)} label={labels.access} />}
    </SymbolStack>
  );
}

/** Para `routeMarks`: los símbolos si lleva alguno; null si no (la fila no guarda su espacio). */
export function routeSymbolsNode(labels: RouteSymbolLabels | null, className?: string) {
  return labels ? <RouteSymbols labels={labels} className={className} /> : null;
}

/** Los símbolos de un recorrido si lleva alguno; nada si no. */
export function RouteSymbolsMark({ route, className }: { route: AccessRoute; className?: string }) {
  return routeSymbolsNode(useRouteSymbols(route), className);
}

/**
 * Junto a una línea entera (encabezado de la barra): cuántos de sus recorridos
 * llevan cada símbolo, con su nombre; null si ninguno lleva ninguno.
 */
export function useLineSymbols(routes: readonly AccessRoute[]): RouteSymbolLabels | null {
  const fleet = useGpsFleet();
  const of = (label: (fleet: GpsFleet | null, route: AccessRoute) => string | null, what: string) => {
    const labels = routes.map((route) => label(fleet, route)).filter((l): l is string => l != null);
    if (labels.length === 0) return null;
    if (routes.length === 1) return labels[0];
    return `Con micros ${what} en ${labels.length} de sus ${routes.length} recorridos`;
  };
  const electric = of(routeElectricLabel, 'eléctricas');
  const access = of(routeAccessLabel, 'de acceso universal');
  return electric || access ? { electric, access } : null;
}
