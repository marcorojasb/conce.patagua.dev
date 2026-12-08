import { Badge } from '@/components/ui/badge';
import { routeColorVars } from '@/lib/route-colors';
import type { LiveryName } from '@/lib/route-labels';
import { cn } from '@/lib/utils';

interface Props {
  /** Lo que se lee: routePillCode ("30Q/E") para la línea, directionCode ("30E") para un sentido. */
  code: string;
  color: string;
  /**
   * Nombre de la línea bajo el código (routeLineName: «San Remo», «Biotrén»).
   * Solo en `md`: las insignias chicas van muchas en un renglón.
   */
  name?: string;
  className?: string;
  /** 'sm' para filas densas (estado del GPS, Cerca de ti), a 11 px como StatusChip; 'md' por defecto. */
  size?: 'sm' | 'md';
  /**
   * Con nombre: la forma según el ancho de la fila (por defecto), o una fija
   * para el manual, que muestra las dos en cualquier pantalla.
   */
  form?: 'auto' | 'narrow' | 'wide';
  /**
   * La línea entera (sus recorridos tienen colores distintos): en gris y con
   * borde, con la misma forma. Encabezado de una línea en la barra de recorridos.
   */
  neutral?: boolean;
  /**
   * La forma «como en la micro»: el código grande y el nombre al lado, en
   * los renglones con que va pintado (routeLiveryName: «San / Pedro»,
   * «Ruta / Las Playas»). Manda sobre `name` y `form`. Vacío, solo el código
   * grande: un recorrido bajo el encabezado de su línea, que ya lo nombra.
   */
  livery?: LiveryName | readonly [];
}

// Con nombre: ancho de la insignia y renglones del nombre, por forma. `auto`
// pasa a un renglón cuando el contenedor de la fila (LINE_ROW_CONTAINER) llega
// a 28 rem: ahí el destino sigue teniendo ~13 rem al lado.
const NAMED_FORMS = {
  auto: [
    'w-[4.25rem] [@container(min-width:28rem)]:w-[6.5rem]',
    'leading-3 [text-wrap:balance] [@container(min-width:28rem)]:whitespace-nowrap [@container(min-width:28rem)]:leading-[13px]',
  ],
  narrow: ['w-[4.25rem]', 'leading-3 [text-wrap:balance]'],
  wide: ['w-[6.5rem]', 'whitespace-nowrap leading-[13px]'],
} as const;

/**
 * Insignia con el código de la línea en su color de pantalla de cada tema
 * (texto negro o blanco según el fondo). El ancho mínimo (3,625 rem en `md`)
 * deja caber "02C-Y", el código más largo, así la columna de nombres queda
 * alineada en la barra, en ⌘K y en las fichas. Con nombre, el código arriba y
 * el nombre debajo, en Roboto Condensed a 11 px (la letra angosta es solo para
 * esto), en un ancho fijo para que el destino de cada fila quede alineado. La
 * forma la decide el ancho de la fila (la consulta de contenedor de
 * LINE_ROW_CONTAINER), no el aparato: la ficha del computador mide 380 px,
 * casi lo mismo que un teléfono.
 *
 * - Fila angosta (toda ficha, el buscador del teléfono, o sin contenedor): dos
 *   pisos en 4,25 rem, el nombre en hasta dos renglones parejos. El ancho lo
 *   fija la palabra más larga («Hualpencillo», 54,6 px): la insignia crece
 *   10 px sobre la de solo código y no le quita el ancho al destino.
 * - Fila desde 28 rem (el buscador del computador, el wiki): un renglón en
 *   6,5 rem; cabe el nombre más largo («Expreso Chiguayante», 91,5 px) con
 *   2,5 px de holgura.
 *
 * Los anchos se midieron con la letra servida (src/fonts.css) y el smoke S23
 * los comprueba con cada nombre; uno nuevo que no quepa se acorta a mano en
 * BADGE_NAMES, nunca se corta.
 */
export function RouteBadge({ code, color, name, className, size = 'md', form = 'auto', neutral = false, livery }: Props) {
  const named = size === 'md' && !!name;
  const [width, lines] = NAMED_FORMS[form];
  const colors = neutral
    ? 'border-border bg-muted text-foreground'
    : 'border-transparent bg-[var(--route)] text-[color:var(--route-fg)] dark:bg-[var(--route-dark)] dark:text-[color:var(--route-fg-dark)]';
  if (livery && size === 'md') {
    return (
      <Badge
        variant="outline"
        data-livery
        className={cn('h-8 shrink-0 justify-start gap-1.5 rounded-md py-0 pl-1.5 pr-2', colors, className)}
        style={neutral ? undefined : routeColorVars(color)}
      >
        <span className="font-condensed text-[25px] font-bold leading-none tracking-[-0.01em]">{code}</span>
        {livery.length > 0 && (
          <>
            {' '}
            <span data-line-name className="flex flex-col whitespace-nowrap font-condensed text-[11px] font-medium leading-3 tracking-normal">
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
  return (
    <Badge
      variant="outline"
      className={cn(
        'shrink-0 justify-center rounded-md font-mono font-medium tabular-nums',
        colors,
        size === 'md' ? 'min-w-[3.625rem] px-1.5 text-xs' : 'min-w-[2.75rem] px-1 py-0 text-[11px] leading-4',
        named && cn('flex-col gap-0 overflow-hidden px-1 py-[3px] leading-4', width),
        className,
      )}
      style={neutral ? undefined : routeColorVars(color)}
    >
      {named ? (
        <>
          <span>{code}</span>
          {/* El espacio no se dibuja (columna) pero se lee: «24M San Remo». */}{' '}
          <span data-line-name className={cn('text-center font-condensed text-[11px] font-medium tracking-normal', lines)}>
            {name}
          </span>
        </>
      ) : (
        code
      )}
    </Badge>
  );
}
