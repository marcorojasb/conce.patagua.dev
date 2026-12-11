import { Badge } from '@/components/ui/badge';
import { routeColorVars } from '@/lib/route-colors';
import type { LiveryName } from '@/lib/route-labels';
import { cn } from '@/lib/utils';

interface Props {
  /** Lo que se lee: routePillCode ("30Q/E") para la línea, directionCode ("30E") para un sentido. */
  code: string;
  color: string;
  /**
   * El nombre de la línea al lado del código, en los renglones con que va
   * pintado en la micro (routeLiveryName: «San / Pedro», «Ruta / Las
   * Playas»). Solo en `md`. Sin él (o vacío), solo el código: un sentido
   * dentro de la ficha de su línea, o un recorrido bajo el encabezado de su
   * línea en la barra.
   */
  livery?: LiveryName | readonly [];
  className?: string;
  /** 'sm' para filas densas (insignias de un paradero, Cerca de ti, estado del GPS); 'md' por defecto. */
  size?: 'sm' | 'md';
  /**
   * La línea entera (sus recorridos tienen colores distintos): en gris y con
   * borde. Encabezado de una línea en la barra de recorridos.
   */
  neutral?: boolean;
}

/**
 * Insignia de una línea, «como en la micro»: el código en Roboto Condensed
 * 700 sobre el color de pantalla de la línea (texto negro o blanco según el
 * fondo) y, al lado, el nombre de la línea en Roboto Condensed 500 a 11 px,
 * en los renglones con que va pintado («22 | San / Pedro»). Una sola letra
 * para todas las insignias: la grande (código a 22 px, 30 px de alto), sin
 * nombre o con él, y la chica de las filas densas (13 px).
 *
 * En un teléfono chico (bajo 360 px) va solo el código: con el nombre, la
 * insignia se llevaba la mitad de la fila y el destino se partía letra a
 * letra («a Hualqu / i»).
 *
 * Con nombre mide lo que su código y su nombre, con el contenido a la
 * izquierda como la placa de la micro. En una lista de filas de línea (`<List lines>`, el grupo
 * de recorridos del buscador, la barra) las filas comparten columnas
 * (subgrid) y la insignia se estira a lo que mide la más ancha: el destino de
 * cada fila empieza en la misma columna. El smoke S23 prueba cada nombre y
 * que ninguna pase de 8,5 rem.
 */
export function RouteBadge({ code, color, livery, className, size = 'md', neutral = false }: Props) {
  const colors = neutral
    ? 'border-border bg-muted text-foreground'
    : 'border-transparent bg-[var(--route)] text-[color:var(--route-fg)] dark:bg-[var(--route-dark)] dark:text-[color:var(--route-fg-dark)]';
  const style = neutral ? undefined : routeColorVars(color);
  if (size === 'sm') {
    return (
      <Badge
        variant="outline"
        className={cn(
          'h-[18px] min-w-[2.5rem] shrink-0 justify-center rounded px-1 py-0 font-condensed text-cuerpo font-bold leading-none tabular-nums',
          colors,
          className,
        )}
        style={style}
      >
        {code}
      </Badge>
    );
  }
  const named = !!livery && livery.length > 0;
  return (
    <Badge
      variant="outline"
      data-livery
      className={cn(
        'h-[30px] shrink-0 gap-1.5 rounded-md py-0',
        named
          ? 'justify-start pl-1.5 pr-2 max-[359px]:min-w-[3.75rem] max-[359px]:justify-center max-[359px]:px-1.5'
          : 'min-w-[3.75rem] justify-center px-1.5',
        colors,
        className,
      )}
      style={style}
    >
      <span className="font-condensed text-insignia font-bold leading-none tracking-[-0.01em] tabular-nums">{code}</span>
      {named && (
        <>
          {' '}
          <span data-line-name className="flex flex-col whitespace-nowrap font-condensed text-nota font-medium leading-3 tracking-normal max-[359px]:hidden">
            {livery.map((line, i) => (
              <span key={i}>
                {i > 0 && ' '}
                {line}
              </span>
            ))}
          </span>
        </>
      )}
    </Badge>
  );
}
