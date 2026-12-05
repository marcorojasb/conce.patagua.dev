// Símbolo de accesibilidad junto a una pasada o una micro con acceso
// universal según la fuente en vivo. Misma geometría que el del mapa
// (src/lib/access-symbol.ts). Lleva su nombre para lectores de pantalla y el
// título para quien pasa el puntero.

import { ACCESS_BLUE, ACCESS_GLYPH, ACCESS_HEAD, ACCESS_STROKES, ACCESS_SYMBOL_VIEWBOX } from '@/lib/access-symbol';
import { cn } from '@/lib/utils';

export const ACCESS_SYMBOL_NAME = 'Acceso universal';

export function AccessSymbol({ className }: { className?: string }) {
  return (
    <svg
      role="img"
      aria-label={ACCESS_SYMBOL_NAME}
      viewBox={`0 0 ${ACCESS_SYMBOL_VIEWBOX} ${ACCESS_SYMBOL_VIEWBOX}`}
      className={cn('size-4 shrink-0 rounded-[3px]', className)}
      data-access-symbol
    >
      <title>{ACCESS_SYMBOL_NAME}</title>
      <rect width={ACCESS_SYMBOL_VIEWBOX} height={ACCESS_SYMBOL_VIEWBOX} rx={4} fill={ACCESS_BLUE} />
      <g
        transform={`translate(${ACCESS_GLYPH.tx} ${ACCESS_GLYPH.ty}) scale(${ACCESS_GLYPH.scale})`} fill="none" stroke="#fff" strokeLinecap="round" strokeLinejoin="round">
        <circle cx={ACCESS_HEAD.cx} cy={ACCESS_HEAD.cy} r={ACCESS_HEAD.r} fill="#fff" stroke="none" />
        {ACCESS_STROKES.map((s) => (
          <path key={s.d} d={s.d} strokeWidth={s.width} />
        ))}
      </g>
    </svg>
  );
}
