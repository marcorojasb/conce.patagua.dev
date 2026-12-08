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
import type { LiveryName } from '@/lib/route-labels';

/**
 * Contenedor de la fila para la forma de la insignia con nombre (RouteBadge):
 * dos pisos si la fila es angosta, un renglón desde 28 rem. Va en la fila
 * entera (no en la insignia, que se mediría a sí misma).
 */
export const LINE_ROW_CONTAINER = '[container-type:inline-size]';

export interface LineIdentity {
  /** Lo que se lee en la insignia: routePillCode para la línea, directionCode para un sentido. */
  code: string;
  color: string;
  /** Destino del sentido: se lee «a <destino>». */
  destination?: string;
  /** Sin sentido: el nombre corto del recorrido (routeShortName). */
  name?: string;
  /** El sentido termina en este paradero: «termina aquí», en gris. */
  ends?: boolean;
  /** Nombre de la línea bajo el código de la insignia (routeLineName: «San Remo»). */
  lineName?: string;
  /** La insignia «como en la micro», con el nombre al lado (routeLiveryName); manda sobre lineName. */
  livery?: LiveryName | readonly [];
}

/** Minutos para que llegue: en vivo (GPS) o estimada por la fuente sin GPS. */
export interface LineArrival {
  minutes: number;
  live: boolean;
  /** Con GPS, pero de un dato viejo: sin el verde (y sin «~», que es «sin GPS»). */
  stale?: boolean;
  /** En vez de los minutos, la hora de salida de la cabecera («sale 14:32»). */
  label?: string;
}

/** Lo que se lee después de la insignia: «a destino», «termina aquí» o el nombre. */
function lineTitle({ destination, name, ends }: Pick<LineIdentity, 'destination' | 'name' | 'ends'>): ReactNode {
  if (ends) return <span className="min-w-0 truncate font-normal text-muted-foreground">termina aquí</span>;
  if (destination != null) return <ToDestination destination={destination} />;
  if (name != null) return <span className="min-w-0 truncate">{name}</span>;
  return null;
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
  ends,
  lineName,
  size = 'md',
  className,
}: LineIdentity & { size?: 'sm' | 'md'; className?: string }) {
  return (
    <span className={cn('flex min-w-0 items-center gap-2', className)}>
      <RouteBadge code={code} color={color} name={lineName} size={size} /> {lineTitle({ destination, name, ends })}
    </span>
  );
}

/**
 * Minutos de una llegada, alineados a la derecha. En vivo van en verde; sin
 * GPS, con «~» delante: la diferencia no queda solo en el color.
 */
export function ArrivalTime({ minutes, live, stale, label, className }: LineArrival & { className?: string }) {
  const green = live && !stale && label == null;
  const estimate = !live && label == null;
  return (
    <span
      className={cn('shrink-0 text-right font-semibold tabular-nums', green ? 'text-live' : 'text-foreground', className)}
      title={label != null ? 'Espera en la cabecera' : live ? (stale ? 'Con GPS, dato viejo' : 'En vivo, con GPS') : 'Estimada por la fuente, sin GPS'}
    >
      {estimate && <span aria-hidden>~</span>}
      {/* Con un dato viejo no se sabe si llega o ya pasó: «debía llegar», no «llegando». */}
      {label ?? (minutes <= 0 ? (stale ? 'debía llegar' : 'llegando') : `${minutes} min`)}
      {label == null && <span className="sr-only">{live ? (stale ? ', dato viejo' : ', en vivo') : ', estimada sin GPS'}</span>}
    </span>
  );
}

interface LineRowContentProps extends LineIdentity {
  /** Segunda línea, a 12 px y en gris: tipo, operador, distancia, fuente. */
  detail?: ReactNode;
  /** Símbolos tras el sentido (acceso universal, eléctrica). */
  marks?: ReactNode;
  arrival?: LineArrival;
  /** A la derecha, si no es una llegada: una hora, un estado o el chevron. */
  trailing?: ReactNode;
  /**
   * El nombre corto en hasta dos renglones parejos en vez de cortado: en la
   * barra de recorridos, donde el segundo destino es lo que distingue la fila.
   */
  wrapName?: boolean;
}

/**
 * Lo de adentro de una fila de línea, sin el contenedor: para un botón que
 * no es una ListRow (el viaje del planificador, que despliega su pase).
 */
export function LineRowContent({ code, color, destination, name, ends, lineName, livery, detail, marks, arrival, trailing, wrapName }: LineRowContentProps) {
  const wraps = wrapName && name != null && destination == null && !ends;
  const title = wraps ? name : lineTitle({ destination, name, ends });
  return (
    <>
      <RouteBadge code={code} color={color} name={lineName} livery={livery} />{' '}
      <ListRowText
        wrap={wraps}
        title={
          marks ? (
            <span className="flex min-w-0 items-center gap-1.5">
              {title}
              {marks}
            </span>
          ) : (
            title
          )
        }
      >
        {detail}
      </ListRowText>
      {arrival && <ArrivalTime {...arrival} className="text-[15px]" />}
      {trailing}
    </>
  );
}

interface LineRowProps extends LineRowContentProps {
  onClick?: () => void;
  className?: string;
}

/** Fila de una List: botón con onClick, contenido sin él (ListRow). Los data-* pasan a la fila. */
export function LineRow({ onClick, className, ...props }: LineRowProps) {
  const { code, color, destination, name, ends, lineName, livery, detail, marks, arrival, trailing, ...data } = props;
  return (
    <ListRow onClick={onClick} className={cn(LINE_ROW_CONTAINER, className)} {...data}>
      <LineRowContent
        code={code}
        color={color}
        destination={destination}
        name={name}
        ends={ends}
        lineName={lineName}
        livery={livery}
        detail={detail}
        marks={marks}
        arrival={arrival}
        trailing={trailing}
      />
    </ListRow>
  );
}
