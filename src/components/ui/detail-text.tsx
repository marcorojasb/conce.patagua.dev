// Los datos del piso de abajo de una fila, en un renglón: «a 211 m · patente
// PRUE71», «sale de Coronel 08:05 · luego 08:44 y 08:55». Si no cabe, corta
// entre dos datos y nunca dentro de uno (la cifra lejos de su unidad).

import { Fragment, type ReactNode } from 'react';

interface Props {
  parts: readonly string[];
  /** Delante del primer dato, en su mismo renglón: la marca de la micro que el mapa dibuja. */
  lead?: ReactNode;
  /** Tras el último dato, en su mismo renglón: una marca de esa fila («sin anunciar»). */
  tail?: ReactNode;
}

export function DetailText({ parts, lead, tail }: Props) {
  return (
    <span className="min-w-0">
      {parts.map((text, i) => (
        <Fragment key={text}>
          <span className="whitespace-nowrap">
            {i === 0 && lead}
            {text}
            {i < parts.length - 1 ? ' ·' : tail}
          </span>
          {i < parts.length - 1 && ' '}
        </Fragment>
      ))}
    </span>
  );
}
