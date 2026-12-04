import type { ReactNode } from 'react';

/**
 * Lo que ocupa el ancho de una ListRow: el título y, como hijos, la segunda
 * línea (12 px, gris y con cifras tabulares). Lo que pueda ser largo va en un
 * <span className="truncate">.
 */
export function ListRowText({ title, children }: { title: ReactNode; children?: ReactNode }) {
  return (
    <div className="min-w-0 flex-1">
      <div className="truncate text-sm font-medium leading-5">{title}</div>
      {children != null && (
        <div className="flex min-w-0 items-center gap-1.5 text-[12px] leading-4 tabular-nums text-muted-foreground">
          {children}
        </div>
      )}
    </div>
  );
}
