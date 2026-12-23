import { Crosshair, Map as MapIcon, MapPinned } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { SHEET_TOOL } from '@/components/sheet-context';
import { cn } from '@/lib/utils';

/** Las fichas llevan a lo más tres botones de acción (plan de unificación, G2). */
export const MAX_SHEET_ACTIONS = 3;

/**
 * Fila de acciones de una ficha: la misma en paradero, línea, lugar, terminal,
 * aeropuerto, corredor, bus rural y proyecto. Hasta tres botones iguales, con
 * borde y del mismo ancho, en una sola fila; con uno solo, ocupa la mitad. Lo
 * que no es una acción sobre el mapa o el viaje (favorito, compartir, wiki,
 * OpenStreetMap, reportar) va en íconos junto a la «×» (`headerTools`).
 * Antes cada ficha tenía su fila: tres en el paradero, cuatro en dos filas en
 * un lugar, dos distintos en el corredor.
 */
export function SheetActions({ children }: { children: ReactNode }) {
  return (
    <div
      data-sheet-actions
      className={cn(
        'grid auto-cols-[minmax(0,1fr)] grid-flow-col gap-1.5 [&>*]:w-full [&>*]:min-w-0 [&>*]:gap-1.5 [&>*]:px-2 [&>:only-child]:w-[calc(50%-0.1875rem)]',
        // Bajo 390 px cada botón mide lo que su texto (el espacio que sobra se
        // reparte parejo) y van más juntos, con íconos de 14 px: en tercios
        // iguales «Desde aquí» se cortaba a 360 px. Así caben enteros hasta
        // 320 px; bajo 300 (teléfonos plegables) van sin ícono.
        'max-[389px]:auto-cols-auto max-[389px]:gap-1 max-[389px]:[&>*]:gap-1 max-[389px]:[&>*]:px-1 max-[389px]:[&>*_svg]:size-3.5 max-[299px]:[&>*_svg]:hidden',
      )}
    >
      {children}
    </div>
  );
}

/**
 * Las acciones de una ficha con pestañas (la de una línea), al lado del título:
 * la principal con su texto y «Centrar» con su ícono. En su propia fila, más las
 * pestañas, dejaban el contenido bajo el borde de la media altura.
 */
export function TitleActions({ children }: { children: ReactNode }) {
  return (
    <div data-sheet-actions className="flex shrink-0 items-center gap-1.5 [&>*]:gap-1.5 max-[299px]:[&>*]:gap-0">
      {children}
    </div>
  );
}

/** «Centrar»: lleva el mapa a lo que muestra la ficha. El nombre accesible dice el resto; `iconOnly`, al lado del título. */
export function CenterOnMapButton({ onClick, iconOnly = false }: { onClick: () => void; iconOnly?: boolean }) {
  if (iconOnly) {
    return (
      <Button type="button" size="iconSm" variant="outline" aria-label="Centrar en el mapa" title="Centrar en el mapa" onClick={onClick}>
        <Crosshair className="size-4 shrink-0" aria-hidden />
      </Button>
    );
  }
  return (
    <Button type="button" size="sm" variant="outline" aria-label="Centrar en el mapa" title="Centrar en el mapa" onClick={onClick}>
      <Crosshair className="size-3.5 shrink-0" aria-hidden />
      <span className="truncate">Centrar</span>
    </Button>
  );
}

/** El lugar en OpenStreetMap, como ícono junto a la «×»: no es una acción del viaje. */
export function OsmLinkTool({ href }: { href: string }) {
  return (
    <Button asChild size="icon" variant="ghost" className={SHEET_TOOL}>
      <a href={href} target="_blank" rel="noopener noreferrer" title="Ver en OpenStreetMap">
        <MapIcon className="size-[18px]" aria-hidden />
        <span className="sr-only">Ver en OSM (abre en otra pestaña)</span>
      </a>
    </Button>
  );
}

/**
 * El lugar de un aviso (el tramo de calle, el desvío, el corte) con «Ver en el
 * mapa» a su lado, en su ícono: repetido con su texto bajo cada uno, el botón
 * pesaba más que el dato. Sin `onShow` (nada que dibujar), solo el lugar.
 */
export function WithMapButton({ onShow, className, children }: { onShow?: () => void; className?: string; children: ReactNode }) {
  return (
    <div className={cn('flex items-start gap-2', className)}>
      <div className="min-w-0 flex-1">{children}</div>
      {onShow && (
        <Button
          type="button"
          size="iconSm"
          variant="outline"
          className="shrink-0"
          aria-label="Ver en el mapa"
          title="Ver en el mapa"
          onClick={onShow}
          data-detour-show
        >
          <MapPinned className="size-4 text-stale" aria-hidden />
        </Button>
      )}
    </div>
  );
}
