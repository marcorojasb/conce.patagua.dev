import type { SVGProps } from 'react';
import { ISOTIPO_GEOMETRY, ISOTIPO_PATH } from '@/brand/isotipo';

/** Isotipo de una tinta, del color del texto, en su caja de 48 (el margen es el resguardo). */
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
      <path d={ISOTIPO_PATH} />
    </svg>
  );
}
