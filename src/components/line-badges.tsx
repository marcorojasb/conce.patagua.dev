// Las insignias de varias líneas seguidas, cada una como botón que abre su
// ficha: las de un taco, un desvío o un corte (service-notice.tsx,
// anomaly-notice.tsx) y las de un operador (floating-tools-panel.tsx).

import { useState } from 'react';
import { RouteBadge } from '@/components/route-badge';

export type SelectRoute = (routeId: string, directionId?: 0 | 1) => void;

/** Una línea en insignia: un sentido, o la línea entera (null) si van los dos. */
export interface BadgeLine {
  /** Clave de la fila: el servicio o el sentido. */
  service: string;
  code: string;
  color: string;
  routeId: string;
  directionId: 0 | 1 | null;
}

/** Las insignias de una fila de la ficha de avisos: un taco o un desvío del centro puede tener decenas de líneas; las demás, al tocar «+N». */
export const SHEET_BADGES = 12;

/**
 * Las insignias de las líneas, cada una abre su ficha (en su sentido, o la
 * línea entera sin él); con `max`, las primeras y «+N» (como StopLineBadges),
 * que con `expandable` se toca para verlas todas.
 */
export function LineBadges({
  lines,
  onSelectRoute,
  max,
  expandable = false,
  className,
}: {
  lines: readonly BadgeLine[];
  onSelectRoute: SelectRoute;
  max?: number;
  expandable?: boolean;
  className?: string;
}) {
  const [all, setAll] = useState(false);
  // Por una o dos no vale la pena el «+N»: ocupa lo mismo que ellas.
  const cut = max != null && !all && lines.length > max + (expandable ? 2 : 0);
  const shown = cut ? lines.slice(0, max) : lines;
  const more = lines.length - shown.length;
  return (
    // Con el dedo, cada insignia se toca en 32 px de alto sin verse más grande.
    <div className={className}>
      <ul className="flex flex-wrap items-center gap-1 coarse:-my-1.5 coarse:gap-y-0" aria-label="Líneas">
        {shown.map((line) => (
          <li key={line.service}>
            <button
              type="button"
              className="block rounded focus-ring coarse:py-1.5"
              onClick={() => onSelectRoute(line.routeId, line.directionId ?? undefined)}
              aria-label={`Abrir la línea ${line.code}`}
            >
              <RouteBadge code={line.code} color={line.color} size="sm" />
            </button>
          </li>
        ))}
        {more > 0 && (
          <li className="text-nota tabular-nums text-muted-foreground" data-line-badges-more={more}>
            {expandable ? (
              <button
                type="button"
                className="block rounded text-foreground/70 focus-ring coarse:py-1.5"
                onClick={() => setAll(true)}
                aria-label={`Ver las otras ${more} líneas`}
              >
                <span className="flex h-5 items-center rounded bg-muted px-1.5 font-medium hover:bg-accent">+{more}</span>
              </button>
            ) : (
              <>
                +{more}
                <span className="sr-only"> {more === 1 ? 'línea' : 'líneas'} más</span>
              </>
            )}
          </li>
        )}
      </ul>
    </div>
  );
}
