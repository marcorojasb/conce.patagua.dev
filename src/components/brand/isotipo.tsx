import type { SVGProps } from 'react';
import { ISOTIPO_COLOR_PARTS, ISOTIPO_GEOMETRY, ISOTIPO_PATH } from '@/brand/isotipo';

interface Props extends SVGProps<SVGSVGElement> {
  /**
   * `color` (cabecera): la línea en el turquesa de la marca (--brand) y el
   * paradero del color del texto. `ink`: todo del color del texto.
   */
  tone?: 'color' | 'ink';
}

/** Isotipo en su caja de 48 (el margen es el resguardo). */
export function Isotipo({ tone = 'color', ...props }: Props) {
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
      {tone === 'ink' ? (
        <path d={ISOTIPO_PATH} />
      ) : (
        <>
          <path d={ISOTIPO_COLOR_PARTS.band} className="fill-brand" />
          <path d={ISOTIPO_COLOR_PARTS.ring} />
        </>
      )}
    </svg>
  );
}
