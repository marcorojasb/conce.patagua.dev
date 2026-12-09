// Cortes de ancho del visor, los mismos `screens` de Tailwind (sm 640, md 768,
// lg 1024) para que JS y CSS cambien de diseño en el mismo píxel.
//
// - Bajo 640 (teléfono): las fichas son una hoja inferior y la leyenda se
//   esconde con una ficha abierta.
// - 640 a 767: la ficha sigue siendo hoja inferior, pero hay ancho para la
//   leyenda y el panel de capas va junto a su botón.
// - Desde 768 (md): barra lateral acoplada y fichas como panel a la derecha.
// - Desde 1024 (lg): la leyenda parte abierta.
// - Bajo 360 (teléfono chico, `max-[359px]:` en las clases): las insignias van
//   sin el nombre de la línea y lo que en otro ancho se corta pasa de renglón.

export const SM = 640;
export const MD = 768;
export const LG = 1024;
/** Teléfono chico (iPhone SE de 320 px): bajo este ancho. */
export const SMALL_PHONE = 360;

export const SM_QUERY = `(min-width: ${SM}px)`;
export const DESKTOP_QUERY = `(min-width: ${MD}px)`;
export const LG_QUERY = `(min-width: ${LG}px)`;
export const NARROW_QUERY = `(max-width: ${SM - 1}px)`;
export const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

/** Lectura puntual (fuera de React o en un evento); en un componente, useMediaQuery. */
export function matchesMedia(query: string, fallback = false): boolean {
  return typeof window === 'undefined' || !window.matchMedia ? fallback : window.matchMedia(query).matches;
}
