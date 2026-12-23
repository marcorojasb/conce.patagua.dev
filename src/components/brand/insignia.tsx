import type { SVGProps } from 'react';
import { logotipoLayout } from '@/brand/logo';

const fmt = (n: number) => String(Math.round(n * 100) / 100);

interface Props extends Omit<SVGProps<SVGSVGElement>, 'viewBox'> {
  /** Sobre un fondo oscuro (la cabecera): turquesa claro con letras en tinta. */
  dark?: boolean;
}

/**
 * La insignia de la marca, «conce · Gran Concepción», con las mismas formas de
 * los archivos de public/brand (logo.ts): no depende de que la letra haya
 * cargado. El alto lo da la clase; el ancho sale de la proporción.
 */
export function BrandInsignia({ dark = false, ...props }: Props) {
  const l = logotipoLayout({ tone: 'color', dark, domain: false });
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`0 0 ${fmt(l.width)} ${fmt(l.height)}`}
      role="img"
      aria-label="conce · Gran Concepción"
      focusable="false"
      data-brand-mark
      {...props}
    >
      {l.shapes.map((s, i) => (
        <path
          key={i}
          fill={s.fill}
          transform={`translate(${fmt(s.x)} ${fmt(s.y)})${s.scale === 1 ? '' : ` scale(${fmt(s.scale)})`}`}
          d={s.d}
        />
      ))}
    </svg>
  );
}
