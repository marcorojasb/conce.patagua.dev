// Los atributos de una micro o de un recorrido (eléctrica, acceso universal)
// uno sobre otro, la eléctrica arriba (pedido de quien administra el sitio,
// 15-12-2026: «una arriba de la otra del signo de discapacidad»). Con uno
// solo, va solo, centrado en la fila; sin ninguno, nada. El mapa los apila
// igual en la esquina de la micro (electricBadgeOrigin) y el globo junto a su
// destino.

import { Children, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

export function SymbolStack({ children, className }: { children: ReactNode; className?: string }) {
  const items = Children.toArray(children);
  if (items.length === 0) return null;
  if (items.length === 1) return <>{items[0]}</>;
  return (
    <span data-symbol-stack className={cn('inline-flex shrink-0 flex-col items-center gap-0.5', className)}>
      {items}
    </span>
  );
}
