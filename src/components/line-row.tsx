// Fila de línea del sistema gráfico (manual: /wiki/sistema-grafico-interfaz,
// «Filas de paradero y de línea»): la insignia, el sentido como en un letrero
// («a Santa Juana») o, sin sentido, el nombre corto, y a la derecha la llegada
// o lo que la fila necesite. La misma en la ficha del paradero, la del
// recorrido, el buscador, el planificador, la ficha de un lugar y el wiki.

import type { ReactNode } from 'react';
import { RouteBadge } from '@/components/route-badge';
import { ToDestination } from '@/components/to-destination';
import { ListRow, ListRowText } from '@/components/ui/list';
import { cn } from '@/lib/utils';

export interface LineIdentity {
  /** Lo que se lee en la insignia: routePillCode para la línea, directionCode para un sentido. */
  code: string;
  color: string;
  /** Destino del sentido: se lee «a <destino>». */
  destination?: string;
  /** Sin sentido: el nombre corto del recorrido (routeShortName). */
  name?: string;
}

/** Minutos para que llegue: en vivo (GPS) o estimada por la fuente sin GPS. */
export interface LineArrival {
  minutes: number;
  live: boolean;
}

/**
 * Insignia y sentido en un renglón: «[10A] a Centinela». Para usar dentro de
 * otro contenedor (resultado del buscador, renglón de un paradero). El
 * espacio entre las dos partes no se dibuja (la fila es flexible) pero sí se
 * lee: «10A a Centinela», no «10Aa Centinela».
 */
export function LineLabel({
  code,
  color,
  destination,
  name,
  size = 'md',
  className,
}: LineIdentity & { size?: 'sm' | 'md'; className?: string }) {
  return (
    <span className={cn('flex min-w-0 items-center gap-2', className)}>
      <RouteBadge code={code} color={color} size={size} />{' '}
      {destination != null ? (
        <ToDestination destination={destination} />
      ) : (
        name != null && <span className="min-w-0 truncate">{name}</span>
      )}
    </span>
  );
}

/**
 * Minutos de una llegada, alineados a la derecha. En vivo van en verde; sin
 * GPS, con «~» delante: la diferencia no queda solo en el color.
 */
export function ArrivalTime({ minutes, live, className }: LineArrival & { className?: string }) {
  const text = minutes <= 0 ? 'llegando' : `${minutes} min`;
  return (
    <span
      className={cn('shrink-0 text-right font-semibold tabular-nums', live ? 'text-live' : 'text-foreground', className)}
      title={live ? 'En vivo, con GPS' : 'Estimada por la fuente, sin GPS'}
    >
      {!live && <span aria-hidden>~</span>}
      {text}
      <span className="sr-only">{live ? ', en vivo' : ', estimada sin GPS'}</span>
    </span>
  );
}

interface LineRowProps extends LineIdentity {
  /** Segunda línea, a 12 px y en gris: tipo, operador, distancia, fuente. */
  detail?: ReactNode;
  arrival?: LineArrival;
  /** A la derecha, si no es una llegada: una hora, un estado o el chevron. */
  trailing?: ReactNode;
  onClick?: () => void;
  className?: string;
}

/** Fila de una List: botón con onClick, contenido sin él (ListRow). */
export function LineRow({ code, color, destination, name, detail, arrival, trailing, onClick, className, ...data }: LineRowProps) {
  const title =
    destination != null ? <ToDestination destination={destination} /> : name != null ? name : null;
  return (
    <ListRow onClick={onClick} className={className} {...data}>
      <RouteBadge code={code} color={color} />{' '}
      <ListRowText title={title}>{detail}</ListRowText>
      {arrival && <ArrivalTime {...arrival} className="text-[15px]" />}
      {trailing}
    </ListRow>
  );
}
