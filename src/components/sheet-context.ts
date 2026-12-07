// Lo que una ficha sabe de su hoja inferior en el teléfono (FloatingInfoPanel):
// a qué altura está y cómo pedir más alto cuando lo que la persona acaba de
// pedir (una pestaña, el resultado del planificador) quedaría bajo el borde.
// En escritorio no hay hoja: `snap` es null y `reveal` no hace nada.

import { createContext, useContext } from 'react';
import type { SheetSnap } from '@/lib/sheet-snap';

export interface SheetControls {
  snap: SheetSnap | null;
  /**
   * Sube la hoja a la altura completa si `content` (el área que mostrará lo
   * pedido) se ve con menos de `minPx` de alto.
   */
  reveal: (content: Element | null, minPx?: number) => void;
}

export const SheetContext = createContext<SheetControls>({ snap: null, reveal: () => {} });

export function useSheet(): SheetControls {
  return useContext(SheetContext);
}
