// Listas de las fichas: filas separadas por líneas, no una tarjeta con borde
// por fila (AGENTS.md). Con onClick la fila es un botón; sin él es solo
// contenido, un <li> sin acción (nada que tocar que no haga nada).

import { createContext, useContext, type HTMLAttributes, type MouseEvent, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

export { ListRowText } from './list-row-text';

/**
 * Columnas de una lista de filas de línea: la insignia, el texto y lo de la
 * derecha. Las filas las comparten (subgrid), así que las insignias de una
 * lista miden lo que la más ancha y el sentido empieza a la misma altura en
 * todas, como en la barra de recorridos.
 */
export const LINE_COLUMNS = 'grid grid-cols-[max-content_minmax(0,1fr)_auto] gap-x-2';
/**
 * Una fila que toma las columnas de la lista; sin nada a la derecha, el texto
 * usa ese espacio. Una insignia solo con el código (una línea que no se
 * reconoce) va a la izquierda como las otras, no centrada en su ancho.
 * También toma su fila (grid-rows-subgrid), igual que todo lo que haya entre la
 * lista y ella: con filas propias, Safari no vuelve a medirlas cuando la hora o
 * la insignia de otra fila corre las columnas, y los textos se montan. Lo que
 * ocupe más de una fila lo dice con row-span-*.
 */
export const LINE_SUBGRID =
  'col-span-full grid grid-cols-subgrid grid-rows-subgrid items-center [&>:nth-child(2):last-child]:col-span-2 [&>[data-livery]]:justify-start';
/** El <li> de una fila con acción: pasa las columnas y la fila al botón. */
export const LINE_ITEM = 'col-span-full grid grid-cols-subgrid grid-rows-subgrid';
/**
 * Los 44 px de una fila con acción en el teléfono y con el dedo (con su
 * relleno): un poste sin ancho en la celda de la insignia. Un min-h en el botón
 * no sirve: dentro de una grilla, Safari lo deja con el alto que tuvo a otro ancho.
 */
const LINE_POST =
  "before:col-start-1 before:row-start-1 before:h-7 before:content-[''] md:before:h-0 md:coarse:before:h-7 [&>:first-child]:col-start-1 [&>:first-child]:row-start-1";

const LinesContext = createContext(false);

/** Si la fila está dentro de una lista de filas de línea (y toma sus columnas). */
export function useInLineList(): boolean {
  return useContext(LinesContext);
}

/** `lines`: una lista de filas de línea, con las insignias del mismo ancho (LINE_COLUMNS). */
export function List({ className, lines = false, ...props }: HTMLAttributes<HTMLUListElement> & { lines?: boolean }) {
  const list = <ul className={cn('divide-y', lines && LINE_COLUMNS, className)} {...props} />;
  return lines ? <LinesContext.Provider value>{list}</LinesContext.Provider> : list;
}

interface ListRowProps {
  /** En fila: la insignia, un ListRowText y lo de la derecha (hora, precio, estado o chevron). */
  children: ReactNode;
  onClick?: (event: MouseEvent<HTMLButtonElement>) => void;
  className?: string;
  /** Bajo el botón, dentro del mismo <li>: lo que acompaña a la fila sin ser parte de su acción. */
  after?: ReactNode;
  /** Pisos de la fila en una lista de filas de línea: 2 si lleva algo a todo el ancho bajo la insignia. */
  floors?: 1 | 2;
}

/** Filas de la lista que ocupa una fila según sus pisos (con todas las clases escritas, para Tailwind). */
const ROW_SPAN = { 1: undefined, 2: 'row-span-2', 3: 'row-span-3' } as const;

/** Fila de una List. Los data-* que reciba pasan al botón o, sin acción, al <li>. */
export function ListRow({ children, onClick, className, after, floors = 1, ...data }: ListRowProps) {
  const lines = useContext(LinesContext);
  const row = lines ? cn(LINE_SUBGRID, ROW_SPAN[floors]) : 'flex items-center gap-2';
  const item = lines ? cn(LINE_ITEM, after == null ? ROW_SPAN[floors] : ROW_SPAN[floors === 1 ? 2 : 3]) : undefined;
  const below = after != null && lines ? <div className="col-span-full">{after}</div> : after;
  if (!onClick) {
    if (after == null) {
      return (
        <li className={cn(row, 'py-2', className)} {...data}>
          {children}
        </li>
      );
    }
    return (
      <li className={item} {...data}>
        <div className={cn(row, 'py-2', className)}>{children}</div>
        {below}
      </li>
    );
  }
  return (
    <li className={item}>
      {/* El fondo del hover sobresale 8 px a cada lado: el texto queda alineado con el título de la sección. */}
      <button
        type="button"
        onClick={onClick}
        className={cn(
          row,
          '-mx-2 rounded-md px-2 py-2 text-left transition-colors duration-150 hover:bg-muted/60 focus-ring motion-reduce:transition-none',
          // En una grilla el botón ya se estira a los 8 px de cada lado; en una fila flexible hay que darle el ancho.
          lines ? LINE_POST : 'min-h-11 w-[calc(100%+1rem)] md:min-h-0 md:coarse:min-h-11',
          className,
        )}
        {...data}
      >
        {children}
      </button>
      {below}
    </li>
  );
}
