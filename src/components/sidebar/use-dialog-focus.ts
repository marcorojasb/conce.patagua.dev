import { useEffect, type RefObject } from 'react';

/**
 * La barra como diálogo en el teléfono: al abrir, el foco entra al diálogo
 * (no al buscador: abriría el teclado); al cerrarla (Escape, Atrás, tocar
 * fuera) vuelve al botón de la barra, salvo que lo que la cerró haya abierto
 * una ficha y el foco ya esté en ella.
 */
export function useDialogFocus(dialog: boolean, dialogRef: RefObject<HTMLElement | null>, asideRef: RefObject<HTMLElement | null>) {
  useEffect(() => {
    if (!dialog) return undefined;
    dialogRef.current?.focus({ preventScroll: true });
    const aside = asideRef.current;
    return () => {
      window.requestAnimationFrame(() => {
        const active = document.activeElement;
        if (active && active !== document.body && !aside?.contains(active)) return;
        document.querySelector<HTMLElement>('[data-sidebar-toggle]')?.focus({ preventScroll: true });
      });
    };
  }, [dialog, dialogRef, asideRef]);
}
