// El pie de la barra de recorridos y el del índice del wiki: cinco enlaces en
// un renglón, que cabe en un teléfono de 320 px.

/** El renglón. */
export const FOOTER_ROW =
  'flex items-center justify-between gap-x-2 whitespace-nowrap border-t px-3 text-nota text-muted-foreground md:py-2.5 md:text-detalle md:coarse:py-0';
/**
 * Cada enlace. Con el dedo, 44 px de alto también en una tableta o con el
 * teléfono acostado: con los 16 del texto y en dos renglones, la zona de toque
 * de index.css se montaba en el de encima («Planificador» abría Contacto).
 */
export const FOOTER_LINK =
  'inline-flex min-h-11 min-w-10 items-center justify-center rounded-sm hover:text-foreground focus-ring md:min-h-0 md:min-w-0 md:coarse:min-h-11';
