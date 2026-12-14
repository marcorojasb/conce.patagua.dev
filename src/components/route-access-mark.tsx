// El Símbolo Internacional de Accesibilidad junto a un recorrido que tiene
// micros con acceso universal de forma recurrente (src/lib/universal-access.ts):
// en la barra, la ficha del recorrido, la del paradero, el buscador y el
// planificador, tras el nombre o el destino (`routeMarks` de LineRow). Su nombre dice con qué cifra. Sin cuenta del GPS al día, o si
// el recorrido no cumple la regla, no se dibuja nada (y la fila no cambia).

import { AccessSymbol } from '@/components/access-symbol';
import { recurrentAccessLabel, routeAccessOf, type RouteAccess } from '@/lib/universal-access';
import { cn } from '@/lib/utils';
import { useGpsFleet } from '@/realtime/gps-fleet';

/** Los días con acceso universal del recorrido si cumple la regla; null si no (o sin cuenta). */
export function useRecurrentAccess(code: string): RouteAccess | null {
  const access = routeAccessOf(useGpsFleet(), code);
  return access?.recurrent ? access : null;
}

export function RouteAccessSymbol({ access, className }: { access: RouteAccess; className?: string }) {
  return <AccessSymbol className={cn('size-3.5', className)} label={recurrentAccessLabel(access)} />;
}

/** El símbolo de un recorrido si cumple la regla; nada si no. */
export function RouteAccessMark({ code, className }: { code: string; className?: string }) {
  const access = useRecurrentAccess(code);
  return access ? <RouteAccessSymbol access={access} className={className} /> : null;
}

/**
 * Junto a una línea entera (encabezado de la barra): cuántos de sus recorridos
 * cumplen la regla, con su nombre; null si ninguno.
 */
export function useLineAccessLabel(codes: readonly string[]): string | null {
  const fleet = useGpsFleet();
  const recurrent = codes.map((code) => routeAccessOf(fleet, code)).filter((a): a is RouteAccess => a?.recurrent === true);
  if (recurrent.length === 0) return null;
  if (codes.length === 1) return recurrentAccessLabel(recurrent[0]);
  return `Con micros de acceso universal en ${recurrent.length} de sus ${codes.length} recorridos`;
}
