import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

// Salidas de hora fija en una tabla: una fila por tipo de día y una columna
// por cabecera, cada hora en su chip. La fila de hoy va marcada (rótulo
// «hoy» y chips llenos), así no hace falta repetirla aparte. Para servicios
// con pocas salidas (buses rurales, salidas publicadas); con muchas, la barra
// de horas.

export interface ScheduleRow {
  key: string;
  /** El tipo de día: «L a V», «Sáb», «Dom». */
  label: ReactNode;
  /** Una lista de horas por columna, en el orden de `columns`. */
  cells: string[][];
  today?: boolean;
}

interface Props {
  /** Las cabeceras: «desde Lota», «desde Santa Juana». */
  columns: ReactNode[];
  rows: ScheduleRow[];
  /** Nombre de la tabla para el lector de pantalla. */
  label: string;
  /** Rótulo de la fila de hoy. */
  todayLabel?: ReactNode;
  className?: string;
}

export function ScheduleGrid({ columns, rows, label, todayLabel = 'hoy', className }: Props) {
  return (
    <table aria-label={label} className={cn('w-full border-collapse', className)} data-schedule-grid>
      <thead>
        <tr>
          <th className="w-px p-0 pb-1">
            <span className="sr-only">Día</span>
          </th>
          {/* Las cabeceras se reparten el ancho por igual: con el ancho de su texto, una hora por renglón. */}
          {columns.map((column, i) => (
            <th key={i} className="p-0 pb-1 pl-2 text-left align-bottom text-nota font-normal text-muted-foreground" style={{ width: `${100 / columns.length}%` }}>
              {column}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.key} className="border-t first:border-t-0" data-today={row.today ? '' : undefined}>
            <th scope="row" className="py-1.5 pr-1 text-left align-top font-normal">
              <span className={cn('block whitespace-nowrap text-cuerpo leading-tight', row.today && 'font-semibold')}>{row.label}</span>
              {row.today && <span className="block text-nota font-medium leading-tight text-live">{todayLabel}</span>}
            </th>
            {row.cells.map((times, i) => (
              <td key={i} className="py-1.5 pl-2 align-top">
                <span className="flex flex-wrap gap-1">
                  {times.map((time) => (
                    <span
                      key={time}
                      className={cn(
                        'rounded border px-1 text-detalle leading-snug tabular-nums',
                        row.today ? 'border-foreground bg-foreground text-background' : 'border-border text-foreground',
                      )}
                    >
                      {time}
                    </span>
                  ))}
                  {times.length === 0 && <span className="text-detalle text-muted-foreground">·</span>}
                </span>
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
