// Fila de línea del sistema gráfico (manual: /wiki/sistema-grafico-interfaz,
// «Filas de paradero y de línea»): la insignia, el sentido como en un letrero
// («a Santa Juana») o, sin sentido, el nombre corto, y a la derecha la llegada
// o lo que la fila necesite. La misma en la ficha del paradero, la del
// recorrido, el buscador, el planificador, la ficha de un lugar y el wiki.

import type { MouseEvent, ReactNode } from 'react';
import { PlacePair } from '@/components/place-pair';
import { RouteBadge } from '@/components/route-badge';
import { ToDestination } from '@/components/to-destination';
import { ListRow, ListRowText, useInLineList } from '@/components/ui/list';
import { cn } from '@/lib/utils';
import type { LiveryName } from '@/lib/route-labels';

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
  /** El nombre de la línea al lado del código, como en la micro (routeLiveryName: «San / Remo»). */
  livery?: LiveryName | readonly [];
  /**
   * Símbolos del recorrido, no de una micro (acceso universal de forma
   * recurrente, RouteAccessSymbol): al lado de la insignia, también en una
   * fila con hora. Los de una micro van en `marks`, junto a su hora.
   */
  routeMarks?: ReactNode;
}

/** Minutos para que llegue: en vivo (GPS) o estimada por la fuente sin GPS. */
export interface LineArrival {
  minutes: number;
  live: boolean;
  /** Con GPS, pero de un dato viejo: sin el verde (y sin «~», que es «sin GPS»). */
  stale?: boolean;
  /** En vez de los minutos, la hora de salida de la cabecera («sale 14:32») o, con `byVisor`, la distancia. */
  label?: string;
  /**
   * Los minutos no son de la fuente: los estima el visor con el GPS de la
   * micro y la velocidad medida («Minutos con el GPS», live-arrivals.ts). Son
   * minutos en vivo, en verde como los de la fuente; sin minutos, `label` es
   * su distancia por el recorrido.
   */
  byVisor?: boolean;
  /**
   * Los minutos de la fuente corregidos con lo que mide el recolector
   * («Minutos de la app corregidos», live-arrivals.ts): se ven como los de la
   * fuente; solo cambian el título y lo que se lee. Con `byVisor`, los del
   * visor corridos con lo medido («Minutos del visor corridos con lo
   * medido»): solo cambia el título.
   */
  corrected?: boolean;
}

/**
 * Los símbolos del recorrido (`routeMarks`), al lado de la insignia: al
 * comienzo de la columna del texto. Una fila sin ellos no guarda su espacio:
 * su texto empieza junto a la insignia.
 */
export function RouteMarks({ children }: { children: ReactNode }) {
  return (
    <span data-route-mark className="flex shrink-0 items-center gap-1.5">
      {children}
    </span>
  );
}

/** La columna del texto de una fila de línea: los símbolos del recorrido, si hay, y después el texto. */
function LineText({ routeMarks, className, children }: { routeMarks?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <span className={cn('flex min-w-0 items-center gap-1.5', className)}>
      {routeMarks && <RouteMarks>{routeMarks}</RouteMarks>}
      {children}
    </span>
  );
}

/**
 * Lo que se lee después de la insignia: «a destino», «termina aquí» o el nombre.
 * `wrap`: pasa de renglón en vez de cortarse con «…» (el buscador, que en un
 * teléfono de 320 px dejaba «Hualqui ↔ Merca…»).
 */
function lineTitle({ destination, name, ends }: Pick<LineIdentity, 'destination' | 'name' | 'ends'>, wrap = false): ReactNode {
  const fit = wrap ? 'min-w-0 text-balance break-words' : 'min-w-0 truncate';
  if (ends) return <span className={cn(fit, 'font-normal text-muted-foreground')}>termina aquí</span>;
  if (destination != null)
    return wrap ? (
      <span className={fit}>
        <span className="to-word">a</span>
        {'\u00a0'}
        {destination}
      </span>
    ) : (
      <ToDestination destination={destination} />
    );
  if (name != null)
    return (
      <span className={fit}>
        <PlacePair>{name}</PlacePair>
      </span>
    );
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
  livery,
  size = 'md',
  className,
  wrap = false,
  routeMarks,
}: LineIdentity & {
  size?: 'sm' | 'md';
  className?: string;
  wrap?: boolean;
}) {
  const title = lineTitle({ destination, name, ends }, wrap);
  return (
    <span className={cn('flex min-w-0 items-center gap-2', className)}>
      <RouteBadge code={code} color={color} livery={livery} size={size} />{' '}
      {/* Una sola pieza con el título: con `contents` (buscador) es la columna del texto. */}
      <LineText routeMarks={routeMarks}>{title}</LineText>
    </span>
  );
}

const BY_VISOR_TITLE = 'En vivo: minutos del visor con el GPS y la velocidad de la última hora';
const BY_VISOR_CORRECTED_TITLE = 'En vivo: minutos del visor con el GPS, ajustados a su error habitual';
const CORRECTED_TITLE = 'En vivo: hora de la app, ajustada a lo que suele errar aquí a esta hora';

/**
 * Minutos de una llegada, alineados a la derecha. En vivo (con el GPS de la
 * micro, los estime la fuente o el visor) van en verde; sin GPS, con «~»
 * delante: la diferencia no queda solo en el color.
 */
export function ArrivalTime({ minutes, live, stale, label, byVisor, corrected, className }: LineArrival & { className?: string }) {
  const green = live && !stale && label == null;
  const estimate = !live && label == null;
  const title =
    label != null
      ? byVisor
        ? 'Distancia por el recorrido según su GPS: sin velocidad medida para estimar los minutos'
        : 'Espera en la cabecera'
      : live
        ? stale
          ? 'Con GPS, dato viejo'
          : byVisor
            ? corrected
              ? BY_VISOR_CORRECTED_TITLE
              : BY_VISOR_TITLE
            : corrected
              ? CORRECTED_TITLE
              : 'En vivo, con GPS'
        : 'Estimada por la app, sin GPS';
  return (
    <span
      className={cn('shrink-0 text-right font-semibold tabular-nums', green ? 'text-live' : 'text-foreground', className)}
      title={title}
    >
      {estimate && <span aria-hidden>~</span>}
      {/* Con un dato viejo no se sabe si llega o ya pasó: «debía llegar», no «llegando». */}
      {label ?? (minutes <= 0 ? (stale ? 'debía llegar' : 'llegando') : `${minutes} min`)}
      {label == null && (
        <span className="sr-only">
          {live
            ? stale
              ? ', dato viejo'
              : byVisor
                ? ', en vivo, según su GPS'
                : corrected
                  ? ', en vivo, la de la app corregida'
                  : ', en vivo'
            : ', estimada sin GPS'}
        </span>
      )}
      {label != null && byVisor && <span className="sr-only"> por el recorrido, según su GPS</span>}
    </span>
  );
}

interface LineRowContentProps extends LineIdentity {
  /** Segunda línea, a 12 px y en gris: tipo, operador, distancia, fuente. */
  detail?: ReactNode;
  /** Símbolos de la micro (acceso universal, eléctrica): tras el sentido o, en una fila con hora, junto a la hora. */
  marks?: ReactNode;
  /** Minutos de una llegada (en vivo o estimada por la fuente): la fila es una fila con hora. */
  arrival?: LineArrival;
  /**
   * La insignia chica, solo el código: en una tarjeta sobre el mapa (Cerca de
   * ti), donde cada llegada va en un renglón.
   */
  badgeSize?: 'sm';
  /** Una hora que no es una llegada («11:40», «cada ~5 min»): también hace de la fila una fila con hora. */
  time?: ReactNode;
  /**
   * En una fila con hora, lo que sigue a la hora, bajo ella y a la derecha
   * del detalle: «luego 8 y 15 min», «en 12 min».
   */
  timeNote?: ReactNode;
  /** A la derecha, si no es una hora: un estado o el chevron. */
  trailing?: ReactNode;
}

/**
 * Lo de adentro de una fila de línea, sin el contenedor: para un botón que
 * no es una ListRow (el viaje del planificador, que despliega su pase).
 */
export function LineRowContent(props: LineRowContentProps) {
  if (props.arrival != null || props.time != null) return <TimedLineRowContent {...props} />;
  const { code, color, destination, name, ends, livery, detail, marks, routeMarks, trailing } = props;
  // El nombre o «a destino» pasa de renglón (hasta tres, parejos) en vez de
  // cortarse con «…»: lo que distingue dos filas suele ser el final («Terminal
  // Collao ↔ Michaihue» y «Terminal Collao ↔ Av. Michaihue»).
  const wraps = !ends && (name != null || destination != null);
  const title = lineTitle({ destination, name, ends }, wraps);
  // Los de la micro, tras el título.
  const after = marks;
  return (
    <>
      <RouteBadge code={code} color={color} livery={livery} />{' '}
      <LineText routeMarks={routeMarks}>
        <ListRowText
          wrap={wraps}
          title={
            after ? (
              <span className="flex min-w-0 items-center gap-1.5">
                {title}
                {after}
              </span>
            ) : (
              title
            )
          }
        >
          {detail}
        </ListRowText>
      </LineText>
      {/* Lo de la derecha en una sola pieza: en una lista de filas de línea es la tercera columna. */}
      {trailing && <span className="flex shrink-0 items-center justify-end gap-2">{trailing}</span>}
    </>
  );
}

/**
 * Fila con hora (llegadas en vivo, próximas pasadas, últimas de hoy), en dos
 * pisos. Arriba, lo que se busca de un vistazo: la insignia, «a destino» y la
 * hora. Abajo, a todo el ancho de la fila, el detalle (distancia, patente, de
 * dónde sale) y, a la derecha, lo que sigue a la hora («luego 8 y 15 min»).
 * Con la insignia con nombre (hasta 8,5 rem) en una ficha de ~21 rem, una
 * tercera columna con todo eso dejaba al destino y al detalle en ~5 rem y los
 * partía en cuatro o cinco renglones.
 */
function TimedLineRowContent({
  code,
  color,
  destination,
  name,
  ends,
  livery,
  detail,
  marks,
  routeMarks,
  arrival,
  time,
  timeNote,
  badgeSize,
}: LineRowContentProps) {
  return (
    <>
      {badgeSize === 'sm' ? <RouteBadge code={code} color={color} size="sm" className="self-center" /> : <RouteBadge code={code} color={color} livery={livery} />}{' '}
      {/* El destino puede ocupar dos renglones antes de cortarse: en una fila con hora es lo que más se lee. */}
      <LineText routeMarks={routeMarks} className="text-cuerpo font-medium leading-5">
        <span className="line-clamp-2 min-w-0 break-words">
          {ends ? (
            <span className="font-normal text-muted-foreground">termina aquí</span>
          ) : destination != null ? (
            <>
              {/* Sin espacio que corte: la «a» no queda sola al final del renglón. */}
              <span className="to-word">a</span>
              {'\u00a0'}
              {destination}
            </>
          ) : (
            name
          )}
        </span>
      </LineText>
      {/* Los símbolos son de esa micro, no de la línea: junto a su hora, como en «luego 9 ♿ y 30 min», Cerca de ti y la isla. */}
      <span className="flex shrink-0 items-center justify-end gap-1.5 text-right">
        {marks}
        {detail == null && timeNote != null ? (
          // Sin detalle no hay piso de abajo: lo que sigue a la hora va justo bajo ella.
          <span className="flex flex-col items-end">
            {arrival ? <ArrivalTime {...arrival} className="text-destacado" /> : time}
            <span className={TIME_NOTE}>{timeNote}</span>
          </span>
        ) : arrival ? (
          <ArrivalTime {...arrival} className="text-destacado" />
        ) : (
          time
        )}
      </span>
      {detail != null && (
        <div className={TIMED_ROW_BELOW} data-row-below>
          <span className={cn('flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5', timeNote != null && 'flex-[1_1_9rem]')}>{detail}</span>
          {timeNote != null && <span className="ml-auto shrink-0 text-right">{timeNote}</span>}
        </div>
      )}
    </>
  );
}

const TIME_NOTE = 'text-detalle leading-4 tabular-nums text-muted-foreground';

/**
 * El piso de abajo de una fila con hora: el detalle y, bajo la hora, lo que la
 * sigue. Un detalle largo («sale de Concepción 08:19 · luego 08:48 y 08:59»)
 * pasa de renglón en su columna; solo si le quedan menos de 9 rem, lo de la
 * derecha baja a su propio renglón.
 */
const TIMED_ROW_BELOW =
  'col-span-full mt-1 flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-0.5 text-detalle leading-4 tabular-nums text-muted-foreground';

interface LineRowProps extends LineRowContentProps {
  onClick?: (event: MouseEvent<HTMLButtonElement>) => void;
  className?: string;
}

/**
 * Una fila con hora fuera de una lista de filas de línea (List sin `lines`)
 * arma su propia grilla de tres columnas; dentro de una, toma las de la lista.
 */
const TIMED_ROW = 'grid grid-cols-[max-content_minmax(0,1fr)_auto] gap-x-2';

/** Fila de una List: botón con onClick, contenido sin él (ListRow). Los data-* pasan a la fila. */
export function LineRow({ onClick, className, ...props }: LineRowProps) {
  const { code, color, destination, name, ends, livery, detail, marks, routeMarks, arrival, time, timeNote, trailing, badgeSize, ...data } = props;
  const inLineList = useInLineList();
  const timed = arrival != null || time != null;
  return (
    <ListRow onClick={onClick} className={cn(timed && !inLineList && TIMED_ROW, className)} floors={timed && detail != null ? 2 : 1} {...data}>
      <LineRowContent
        code={code}
        color={color}
        destination={destination}
        name={name}
        ends={ends}
        livery={livery}
        detail={detail}
        marks={marks}
        routeMarks={routeMarks}
        arrival={arrival}
        time={time}
        timeNote={timeNote}
        trailing={trailing}
        badgeSize={badgeSize}
      />
    </ListRow>
  );
}
