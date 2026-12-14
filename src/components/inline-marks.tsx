import type { ReactNode } from 'react';

/**
 * Símbolos tras la última palabra de un texto que pasa de renglón (destino de
 * una fila, título de una ficha), sin espacio que los separe de ella: bajan
 * con esa palabra, nunca solos al renglón siguiente.
 */
export function InlineMarks({ children }: { children: ReactNode }) {
  return (
    <>
      {' '}
      <span className="inline-flex items-center gap-1.5 align-[-2px] [&>svg]:inline-block">{children}</span>
    </>
  );
}
