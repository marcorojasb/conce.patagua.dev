import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/**
 * Lo que ocupa el ancho de una ListRow: el título y, como hijos, la segunda
 * línea (12 px, gris y con cifras tabulares). Lo que pueda ser largo va en un
 * <span className="truncate">.
 */
export function ListRowText({ title, children, wrap = false }: { title: ReactNode; children?: ReactNode; wrap?: boolean }) {
  return (
    <div className="min-w-0 flex-1">
      {/* wrap: hasta dos renglones parejos (un título de texto, sin partes que se corten solas). */}
      <div className={cn('text-cuerpo font-medium leading-5', wrap ? 'line-clamp-2 break-words text-balance' : 'truncate')}>{title}</div>
      {children != null && (
        <div className="flex min-w-0 items-center gap-1.5 text-detalle leading-4 tabular-nums text-muted-foreground">
          {children}
        </div>
      )}
    </div>
  );
}
