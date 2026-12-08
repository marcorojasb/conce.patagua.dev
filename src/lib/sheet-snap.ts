// Alturas de la hoja inferior en móvil y cómo cambia con un deslizamiento.
// Tres alturas: asomada (título y acción principal), media y completa. Subir
// avanza una altura; bajar retrocede una y, desde la asomada, descarta la hoja
// (un paso atrás). Bajo el umbral el gesto es un toque y no cambia nada.

export type SheetSnap = 'peek' | 'half' | 'full';

/** Distancia vertical (px) desde la que un arrastre cambia de altura al soltar. */
export const SNAP_DRAG_PX = 40;

const ORDER: readonly SheetSnap[] = ['peek', 'half', 'full'];

/** dy > 0 es hacia abajo (como clientY). */
export function nextSnap(current: SheetSnap, dy: number): SheetSnap | 'dismiss' {
  if (Math.abs(dy) < SNAP_DRAG_PX) return current;
  const index = ORDER.indexOf(current);
  if (dy < 0) return ORDER[Math.min(index + 1, ORDER.length - 1)];
  return index === 0 ? 'dismiss' : ORDER[index - 1];
}

/**
 * Altura a la vista. Con `collapsed` (eligiendo un punto, barra lateral
 * abierta) manda la asomada, salvo que el usuario la haya movido mientras
 * tanto (`collapsedSnap`); al terminar vuelve sola la que tenía (`snap`).
 */
export function shownSnap(snap: SheetSnap, collapsed: boolean, collapsedSnap: SheetSnap | null): SheetSnap {
  if (!collapsed) return snap;
  return collapsedSnap ?? 'peek';
}

/** Toque en la manija: sube una altura; desde la completa vuelve a la media. */
export function toggleSnap(current: SheetSnap): SheetSnap {
  return current === 'full' ? 'half' : current === 'half' ? 'full' : 'half';
}

/** Bajado más que esto, la cabecera de la ficha se encoge (solo la hoja del teléfono). */
export const COMPACT_ENTER_PX = 32;
/** Vuelta casi arriba, la cabecera se abre de nuevo: el hueco evita que tiemble. */
export const COMPACT_EXIT_PX = 4;

/**
 * ¿Cabecera encogida? Encogida deja el eyebrow y el título y esconde la
 * descripción y las acciones (`collapsible` px), que vuelven al subir hasta
 * arriba. Solo se encoge si, sin ellas, todavía queda más de
 * COMPACT_ENTER_PX para bajar: si no, el área crece, el desplazamiento se
 * recorta a casi cero y la cabecera se abriría sola.
 */
export function nextCompact(was: boolean, scrollTop: number, range: number, collapsible: number): boolean {
  if (was) return scrollTop > COMPACT_EXIT_PX;
  return scrollTop > COMPACT_ENTER_PX && range - collapsible > COMPACT_ENTER_PX;
}
