// Sin imports: lo usan también el Worker (worker/link-preview.ts) y scripts de Node.

/**
 * Clave para comparar códigos tal como los escribe la gente o los trae otra
 * fuente: sin mayúsculas, espacios, guiones, barras ni ceros a la izquierda
 * ("02A" = "2a", "201 AU" = "201-AU", "30Q/E" = "30QE", lo que muestra la
 * píldora de la línea).
 */
export function routeCodeKey(code: string): string {
  const key = code.toUpperCase().replace(/[\s/-]+/g, '').replace(/^0+(?=\d)/, '');
  return MERGED_CODE_KEYS[key] ?? key;
}

// Códigos que ya no son un recorrido aparte: la 201-AU es la 201 con sus buses
// de acceso universal (MERGED_ROUTE_REFS en scripts/lib/gtfs-transform.ts).
// Enlaces, búsquedas y listas guardadas con el código viejo llegan a la 201.
const MERGED_CODE_KEYS: Readonly<Record<string, string>> = { '201AU': '201' };

interface VariantRoute {
  code: string;
  directions?: readonly { directionId: 0 | 1; variant?: string }[];
}

/**
 * El recorrido y el sentido de un letrero que no es el código de ningún
 * recorrido («80J» en la 80JQ, «70H» en la 70KH), con la clave de
 * routeCodeKey. Si dos lo llevan, el que va y vuelve gana a su variante de un
 * solo sentido (la 80J-Y también dice «80J»); con los mismos sentidos, el
 * primero. Así llegan los enlaces, las listas guardadas y los datos con el
 * código de un sentido que el GTFS traía suelto. null si ninguno lo lleva.
 */
export function routeOfVariant<R extends VariantRoute>(routes: Iterable<R>, key: string): { route: R; directionId: 0 | 1 } | null {
  let best: { route: R; directionId: 0 | 1 } | null = null;
  for (const route of routes) {
    const direction = route.directions?.find((d) => d.variant && routeCodeKey(d.variant) === key);
    if (!direction) continue;
    if (!best || (route.directions?.length ?? 0) > (best.route.directions?.length ?? 0)) best = { route, directionId: direction.directionId };
  }
  return best;
}
