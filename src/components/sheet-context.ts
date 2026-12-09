// Lo que una ficha sabe de su hoja inferior en el teléfono (FloatingInfoPanel):
// a qué altura está y cómo pedir más alto cuando lo que la persona acaba de
// pedir (una pestaña, el resultado del planificador) quedaría bajo el borde,
// o cómo bajarla para que se vea el mapa. En escritorio no hay hoja: `snap`
// es null y `reveal` y `lower` no hacen nada.

import { createContext, useContext } from 'react';
import type { SheetSnap } from '@/lib/sheet-snap';

export interface SheetControls {
  snap: SheetSnap | null;
  /**
   * Sube la hoja a la altura completa si `content` (el área que mostrará lo
   * pedido) se ve con menos de `minPx` de alto.
   */
  reveal: (content: Element | null, minPx?: number) => void;
  /**
   * Baja la hoja de la altura completa a la media, para que se vea el mapa
   * (una micro tocada en la lista). Devuelve si la movió: la altura nueva se
   * anima y el mapa tapado se mide cuando termina.
   */
  lower: () => boolean;
}

export const SheetContext = createContext<SheetControls>({ snap: null, reveal: () => {}, lower: () => false });

export function useSheet(): SheetControls {
  return useContext(SheetContext);
}

/**
 * Los íconos de la cabecera de una ficha (estrella, Compartir, wiki, Reportar
 * y la «×»): todos del mismo tamaño, para que queden en una línea y a la misma
 * distancia (`Button size="icon"`: 40 px en el teléfono, 36 en el computador,
 * 44 con el dedo). FloatingInfoPanel los centra en la primera línea de la
 * cabecera. Bajo 360 px se dibujan de 36 (la zona para el dedo sigue de 44,
 * por la regla de index.css): con cinco íconos de 44, a la insignia de la
 * línea le quedaban 42 px y se cortaba.
 */
export const SHEET_TOOL = 'coarse:size-11 coarse:max-[359px]:size-9 text-muted-foreground hover:text-foreground';
