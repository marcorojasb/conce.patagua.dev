import type { SVGProps } from 'react';
import { PICTOGRAM_GRID, PICTOGRAM_STROKE, PICTOGRAMS, type PictogramId } from '@/brand/pictograms';
import { cn } from '@/lib/utils';

export type PictogramProps = SVGProps<SVGSVGElement>;

/**
 * Pictograma del sistema gráfico, del color del texto. Mudo para lectores de
 * pantalla salvo que traiga `aria-label` (entonces es una imagen con nombre).
 * Se dimensiona con `size-*` como los íconos de Lucide, que siguen siendo los
 * de las acciones (buscar, cerrar, centrar).
 */
export function Pictogram({ kind, ...props }: { kind: PictogramId } & PictogramProps) {
  const p = PICTOGRAMS[kind];
  const named = props['aria-label'] != null;
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`0 0 ${PICTOGRAM_GRID} ${PICTOGRAM_GRID}`}
      width={PICTOGRAM_GRID}
      height={PICTOGRAM_GRID}
      fill="currentColor"
      role={named ? 'img' : undefined}
      aria-hidden={named ? undefined : true}
      focusable="false"
      data-pictogram={kind}
      {...props}
    >
      {p.fill && <path fillRule="evenodd" d={p.fill} />}
      {p.stroke && (
        <path
          fill="none"
          stroke="currentColor"
          strokeWidth={PICTOGRAM_STROKE}
          strokeLinecap="round"
          strokeLinejoin="round"
          d={p.stroke}
        />
      )}
    </svg>
  );
}

// Componentes con nombre para los lugares que reciben un ícono como
// componente (ROUTE_TYPES, eyebrow de fichas), igual que uno de Lucide.
export const MicroPictogram = (props: PictogramProps) => <Pictogram kind="micro" {...props} />;
export const BiotrenPictogram = (props: PictogramProps) => <Pictogram kind="biotren" {...props} />;
export const TerminalPictogram = (props: PictogramProps) => <Pictogram kind="terminal" {...props} />;

export const ELECTRIC_SYMBOL_NAME = 'Micro eléctrica';

/**
 * Atributo «micro eléctrica» junto a una llegada en vivo o a un recorrido con
 * micros eléctricas (RouteSymbols): placa del color del texto con el rayo al
 * 75 %, como pide el manual para los atributos de la micro. Lleva su nombre
 * para lectores de pantalla y el título para el puntero; `label` lo cambia
 * por uno que diga más.
 */
export function ElectricSymbol({ className, label = ELECTRIC_SYMBOL_NAME }: { className?: string; label?: string }) {
  const g = PICTOGRAM_GRID;
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${g} ${g}`}
      className={cn('size-4 shrink-0', className)}
      data-electric-symbol
    >
      <title>{label}</title>
      <rect width={g} height={g} rx={4} className="fill-foreground" />
      <path
        transform={`translate(${g / 8} ${g / 8}) scale(0.75)`}
        fillRule="evenodd"
        d={PICTOGRAMS.electrica.fill}
        className="fill-background"
      />
    </svg>
  );
}
