import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

// Tira de paradas: un recorrido corto dibujado de arriba abajo, una fila por
// parada, con la línea en su color. Las puntas van llenas y en negrita; una
// parada que no está en el mapa va con el punto punteado. Con columnas
// (la tarifa a cada punta de un bus rural) es una tabla; sin ellas, una lista
// (las estaciones de un tramo futuro). Cada fila mide lo mismo para que la
// línea siga entera.

export interface StripStop {
  key: string;
  name: ReactNode;
  /** Un chip corto junto al nombre: «nueva», «sin ubicar», «L2 hoy». */
  tag?: ReactNode;
  /** Parada que no está en el mapa: punto punteado. */
  unplaced?: boolean;
  /** Tramo que todavía no existe: línea punteada hacia esta parada. */
  planned?: boolean;
  /** Una celda por columna, en el orden de `columns`. */
  cells?: ReactNode[];
}

interface Props {
  /** Color del recorrido (el de su insignia o su capa). */
  color: string;
  stops: StripStop[];
  /** Títulos de las columnas de cifras: «a Coronel», «a Santa Juana». */
  columns?: ReactNode[];
  /** Nombre de la tabla o lista para el lector de pantalla. */
  label: string;
  className?: string;
}

export function StopStrip({ color, stops, columns, label, className }: Props) {
  const rows = stops.map((stop, i) => ({ stop, first: i === 0, last: i === stops.length - 1, nextPlanned: !!stops[i + 1]?.planned }));
  if (!columns?.length) {
    return (
      <ol aria-label={label} className={cn('grid', className)} data-stop-strip>
        {rows.map(({ stop, first, last, nextPlanned }) => (
          <li key={stop.key} className="grid h-7 grid-cols-[1.125rem_1fr] items-center gap-x-2">
            <Dot color={color} first={first} last={last} stop={stop} nextPlanned={nextPlanned} />
            <StopName stop={stop} end={first || last} />
          </li>
        ))}
      </ol>
    );
  }
  return (
    <table aria-label={label} className={cn('w-full border-collapse', className)} data-stop-strip>
      <thead>
        <tr>
          <th className="w-[1.125rem] p-0" aria-hidden />
          <th className="p-0 pl-2 text-left text-nota font-normal text-muted-foreground">
            <span className="sr-only">Parada</span>
          </th>
          {columns.map((column, i) => (
            <th key={i} className="whitespace-nowrap p-0 pl-3 text-right text-nota font-normal text-muted-foreground">
              {column}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map(({ stop, first, last, nextPlanned }) => (
          <tr key={stop.key} className="h-7">
            <td className="relative h-7 w-[1.125rem] p-0">
              <Dot color={color} first={first} last={last} stop={stop} nextPlanned={nextPlanned} />
            </td>
            <th scope="row" className="p-0 pl-2 text-left font-normal">
              <StopName stop={stop} end={first || last} />
            </th>
            {columns.map((_, i) => (
              <td key={i} className="whitespace-nowrap p-0 pl-3 text-right text-cuerpo tabular-nums">
                {stop.cells?.[i] ?? <span className="text-muted-foreground">·</span>}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function StopName({ stop, end }: { stop: StripStop; end: boolean }) {
  return (
    <span className={cn('flex min-w-0 flex-wrap items-center gap-1.5 text-cuerpo leading-tight', end && 'font-semibold')}>
      {stop.name}
      {stop.tag}
    </span>
  );
}

function Dot({ color, first, last, stop, nextPlanned }: { color: string; first: boolean; last: boolean; stop: StripStop; nextPlanned: boolean }) {
  const end = first || last;
  const dashed = (planned: boolean | undefined) =>
    planned ? `repeating-linear-gradient(180deg, ${color} 0 5px, transparent 5px 9px)` : color;
  return (
    <span aria-hidden className="relative flex h-7 w-[1.125rem] justify-center">
      {!first && <span className="absolute left-[7px] top-0 h-1/2 w-1" style={{ background: dashed(stop.planned) }} />}
      {!last && <span className="absolute bottom-0 left-[7px] h-1/2 w-1" style={{ background: dashed(nextPlanned) }} />}
      <span
        className={cn('relative my-auto rounded-full border-[3px] bg-background', end ? 'size-3' : 'size-2.5', stop.unplaced && 'border-dashed')}
        style={{ borderColor: color, background: end && !stop.planned ? color : undefined }}
      />
    </span>
  );
}
