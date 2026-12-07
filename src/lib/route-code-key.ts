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
