// Fila de paradero del sistema gráfico (manual: /wiki/sistema-grafico-interfaz,
// «Filas de paradero y de línea»): el pictograma de lo que es (paradero,
// estación, terminal), el nombre, el código y lo que queda a pie, y debajo
// las líneas que se detienen. Compacta, las insignias en un renglón; completa,
// una línea por renglón con su sentido y, si viene, su llegada. La misma en
// Cerca de ti, la ficha de un lugar, el buscador, el planificador y el wiki.

import type { ReactNode } from 'react';
import type { PictogramId } from '@/brand/pictograms';
import { Pictogram } from '@/components/brand/pictogram';
import { ArrivalTime, LineLabel, type LineArrival, type LineIdentity } from '@/components/line-row';
import { RouteBadge } from '@/components/route-badge';
import { ListRow } from '@/components/ui/list';
import { walkLabel } from '@/lib/nearby';
import { cn } from '@/lib/utils';

export type StopKind = 'paradero' | 'estacion' | 'terminal';

const KIND_PICTOGRAM: Record<StopKind, PictogramId> = { paradero: 'paradero', estacion: 'biotren', terminal: 'terminal' };

export interface StopLine extends LineIdentity {
  arrival?: LineArrival;
}

interface StopRowContentProps {
  name: string;
  /** Código del paradero en mono (37477). */
  code?: string;
  kind?: StopKind;
  /** Metros en línea recta: «250 m · 4 min a pie». */
  meters?: number;
  lines?: readonly StopLine[];
  /** Compacta: insignias en un renglón. Completa: una línea por renglón, con su sentido y su llegada. */
  density?: 'compact' | 'full';
  /** En la compacta, cuántas insignias antes de «+N». */
  maxBadges?: number;
  trailing?: ReactNode;
}

/** Insignias de las líneas en un renglón y, pasado `max`, «+N». */
export function StopLineBadges({ lines, max = 6, className }: { lines: readonly LineIdentity[]; max?: number; className?: string }) {
  const shown = lines.slice(0, max);
  const more = lines.length - shown.length;
  return (
    <span className={cn('flex flex-wrap items-center gap-1', className)}>
      {shown.map((line) => (
        <RouteBadge key={line.code} code={line.code} color={line.color} size="sm" />
      ))}
      {more > 0 && (
        <span className="text-nota tabular-nums text-muted-foreground">
          +{more}
          <span className="sr-only"> {more === 1 ? 'línea' : 'líneas'} más</span>
        </span>
      )}
    </span>
  );
}

/**
 * Lo de adentro de una fila de paradero, sin el contenedor: para un resultado
 * del buscador (CommandItem) o cualquier botón que no sea una ListRow.
 */
export function StopRowContent({
  name,
  code,
  kind = 'paradero',
  meters,
  lines = [],
  density = 'compact',
  maxBadges = 6,
  trailing,
}: StopRowContentProps) {
  return (
    <>
      <Pictogram kind={KIND_PICTOGRAM[kind]} className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="min-w-0">
          <span className="block break-words text-balance text-cuerpo font-medium leading-5">{name}</span>
          {(code != null || meters != null) && (
            <span className="block text-detalle leading-4 tabular-nums text-muted-foreground">
              {code && <span className="font-mono">{code}</span>}
              {code && meters != null && ' · '}
              {meters != null && walkLabel(meters)}
            </span>
          )}
        </span>
        {lines.length > 0 &&
          (density === 'compact' ? (
            <StopLineBadges lines={lines} max={maxBadges} />
          ) : (
            <span className="flex flex-col gap-1 text-cuerpo">
              {lines.map((line) => (
                <span key={line.code} className="flex min-w-0 items-center gap-2">
                  <LineLabel
                    code={line.code}
                    color={line.color}
                    destination={line.destination}
                    name={line.name}
                    ends={line.ends}
                    size="sm"
                    className="flex-1"
                  />
                  {line.arrival && <ArrivalTime {...line.arrival} className="text-cuerpo" />}
                </span>
              ))}
            </span>
          ))}
      </span>
      {trailing}
    </>
  );
}

interface StopRowProps extends StopRowContentProps {
  onClick?: () => void;
  className?: string;
  /** Bajo la fila, dentro del mismo renglón de la lista (las próximas micros en Cerca de ti). */
  after?: ReactNode;
}

/** Fila de una List: botón con onClick, contenido sin él (ListRow). Los data-* pasan a la fila. */
export function StopRow({ onClick, className, after, ...props }: StopRowProps) {
  const { name, code, kind, meters, lines, density, maxBadges, trailing, ...data } = props;
  return (
    <ListRow onClick={onClick} className={cn('items-start', className)} after={after} {...data}>
      <StopRowContent
        name={name}
        code={code}
        kind={kind}
        meters={meters}
        lines={lines}
        density={density}
        maxBadges={maxBadges}
        trailing={trailing}
      />
    </ListRow>
  );
}
