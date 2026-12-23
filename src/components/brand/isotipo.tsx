import type { SVGProps } from 'react';
import { ISOTIPO_COLOR_PARTS, ISOTIPO_GEOMETRY } from '@/brand/isotipo';

/** Isotipo en su caja de 48 (el margen es el resguardo): la placa del color del texto y la «C» del color del fondo. */
export function Isotipo(props: SVGProps<SVGSVGElement>) {
  const g = ISOTIPO_GEOMETRY.grid;
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`0 0 ${g} ${g}`}
      width={g}
      height={g}
      fill="currentColor"
      aria-hidden
      focusable="false"
      data-brand-mark
      {...props}
    >
      <path d={ISOTIPO_COLOR_PARTS.plate} />
      <path d={ISOTIPO_COLOR_PARTS.letter} className="fill-background" />
    </svg>
  );
}
